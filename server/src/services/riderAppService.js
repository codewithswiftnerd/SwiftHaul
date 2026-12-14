// The rider app. Every query is scoped to the signed-in rider's CURRENT assignments on the server, so a rider can never
// read or update someone else's delivery, whatever id they send (unknown and other riders' orders both return 404).
import { pool, withTransaction } from '../db/pool.js';
import { changeStatus, STATUS_LABELS } from './trackingService.js';
import { audit } from './auditService.js';
import { badRequest, notFound } from '../utils/errors.js';

// What a rider may do from each status. Anything else (approval, cancellation, retries after failure) stays with staff.
export const RIDER_MOVES = {
  awaiting_pickup: ['picked_up', 'delivery_failed'],
  picked_up: ['in_transit', 'delivery_failed'],
  in_transit: ['arrived_at_destination', 'delivery_failed'],
  arrived_at_destination: ['out_for_delivery', 'delivery_failed'],
  out_for_delivery: ['delivered', 'delivery_failed'],
};
const ACTIVE = Object.keys(RIDER_MOVES).concat('delivery_failed');
const DONE = ['delivered', 'delivery_failed', 'cancelled'];

async function riderIdFor(user) {
  const r = (await pool.query('SELECT id FROM riders WHERE user_id = $1', [user.id])).rows[0];
  if (!r) throw notFound('Your rider profile is not set up yet. Ask an administrator.');
  return r.id;
}

const SELECT = `
  SELECT o.id, o.tracking_number, o.status, o.pickup_address, o.destination_address, o.parcel_description, o.instructions,
         o.recipient_name, o.recipient_phone, o.updated_at, c.full_name AS customer_name, c.phone AS customer_phone,
         pl.name AS pickup, dl.name AS destination, pc.name AS category, da.assigned_at
    FROM delivery_assignments da
    JOIN orders o ON o.id = da.order_id
    JOIN customers c ON c.id = o.customer_id
    LEFT JOIN locations pl ON pl.id = o.pickup_location_id
    LEFT JOIN locations dl ON dl.id = o.destination_location_id
    LEFT JOIN parcel_categories pc ON pc.id = o.parcel_category_id`;

const summary = (o) => ({ id: o.id, trackingNumber: o.tracking_number, status: o.status, statusLabel: STATUS_LABELS[o.status],
  pickup: o.pickup ?? o.pickup_address, pickupAddress: o.pickup_address, destination: o.destination ?? o.destination_address,
  destinationAddress: o.destination_address, category: o.category, assignedAt: o.assigned_at, updatedAt: o.updated_at });

export async function dashboard(user) {
  const riderId = await riderIdFor(user);
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE o.status = ANY($2)) AS active,
            COUNT(*) FILTER (WHERE o.status = 'delivered' AND o.updated_at >= date_trunc('day', now())) AS delivered_today,
            COUNT(*) FILTER (WHERE o.status = 'delivered') AS delivered_total
       FROM delivery_assignments da JOIN orders o ON o.id = da.order_id WHERE da.rider_id = $1 AND da.is_current`, [riderId, ACTIVE]);
  return { active: rows[0].active, deliveredToday: rows[0].delivered_today, deliveredTotal: rows[0].delivered_total };
}

export async function listDeliveries(user, { scope, page, pageSize }) {
  const riderId = await riderIdFor(user);
  const statuses = scope === 'history' ? DONE : ACTIVE;
  const w = 'WHERE da.rider_id = $1 AND da.is_current AND o.status = ANY($2)';
  const total = (await pool.query(`SELECT COUNT(*) AS n FROM delivery_assignments da JOIN orders o ON o.id = da.order_id ${w}`, [riderId, statuses])).rows[0].n;
  const order = scope === 'history' ? 'o.updated_at DESC' : 'da.assigned_at ASC';
  const { rows } = await pool.query(`${SELECT} ${w} ORDER BY ${order} LIMIT $3 OFFSET $4`, [riderId, statuses, pageSize, (page - 1) * pageSize]);
  return { total, page, pageSize, rows: rows.map(summary) };
}

async function loadOwn(db, riderId, orderId, lock = false) {
  const o = (await db.query(`${SELECT} WHERE da.order_id = $1 AND da.rider_id = $2 AND da.is_current${lock ? ' FOR UPDATE OF da' : ''}`, [orderId, riderId])).rows[0];
  if (!o) throw notFound('Delivery not found.');
  return o;
}

export async function getDelivery(user, orderId) {
  const riderId = await riderIdFor(user);
  const o = await loadOwn(pool, riderId, orderId);
  const events = (await pool.query('SELECT new_status, note, created_at FROM tracking_events WHERE order_id = $1 ORDER BY id', [orderId])).rows;
  return {
    ...summary(o), parcelDescription: o.parcel_description, instructions: o.instructions,
    customer: { name: o.customer_name, phone: o.customer_phone },
    recipient: o.recipient_name || o.recipient_phone ? { name: o.recipient_name, phone: o.recipient_phone } : null,
    nextSteps: (RIDER_MOVES[o.status] ?? []).map((s) => ({ status: s, label: STATUS_LABELS[s] })),
    events: events.map((e) => ({ status: e.new_status, label: STATUS_LABELS[e.new_status], note: e.note, at: e.created_at })),
  };
}

export async function updateDelivery(user, orderId, { status, note, location, confirmDelivered }, ip) {
  const riderId = await riderIdFor(user);
  await withTransaction(async (db) => {
    const o = await loadOwn(db, riderId, orderId, true);
    if (!(RIDER_MOVES[o.status] ?? []).includes(status)) {
      throw badRequest(`You can't change this delivery from "${STATUS_LABELS[o.status]}" to "${STATUS_LABELS[status]}".`, 'invalid_transition');
    }
    if (status === 'delivery_failed' && (!note || note.length < 3)) throw badRequest('Say why the delivery failed.', 'reason_required');
    if (status === 'delivered' && confirmDelivered !== true) throw badRequest('Confirm that the parcel was handed over.', 'confirmation_required');
    const r = await changeStatus(db, { orderId, to: status, note: note || '', location: location || '', actorId: user.id });
    await audit({ userId: user.id, action: 'rider.status_changed', entityType: 'order', entityId: orderId, metadata: { from: r.previous, to: r.current, note: note || '' }, ip }, db);
  });
  return getDelivery(user, orderId);
}

export async function profile(user) {
  const r = (await pool.query('SELECT vehicle_type, plate_number FROM riders WHERE user_id = $1', [user.id])).rows[0];
  if (!r) throw notFound('Your rider profile is not set up yet. Ask an administrator.');
  return { fullName: user.full_name, email: user.email, phone: user.phone, vehicleType: r.vehicle_type, plateNumber: r.plate_number };
}
