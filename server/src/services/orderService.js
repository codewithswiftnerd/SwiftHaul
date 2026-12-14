import { pool, withTransaction } from '../db/pool.js';
import { newTrackingCode } from '../utils/trackingCode.js';
import { audit } from './auditService.js';
import { changeStatus, nextStatuses, onStatusCommitted, STATUS_LABELS, MANAGE_TARGETS } from './trackingService.js';
import { quote } from './pricingService.js';
import { listPhotos } from './shipmentService.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';

/**
 * Create a booking. The price is looked up with quote() inside the same transaction and frozen on the order as a
 * snapshot, so later price edits never change existing orders. The customer never sends a price.
 * An Idempotency-Key makes a double-click or a retry return the same order instead of creating a second one.
 */
export async function createBooking(input, idempotencyKey) {
  const existingByKey = async () => {
    const r = (await pool.query('SELECT tracking_number, price_kobo, currency FROM orders WHERE idempotency_key = $1', [idempotencyKey])).rows[0];
    return r && { trackingNumber: r.tracking_number, priceKobo: r.price_kobo, currency: r.currency, duplicate: true };
  };
  if (idempotencyKey) { const dup = await existingByKey(); if (dup) return dup; }
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newTrackingCode();
    try {
      return await withTransaction(async (db) => {
        const q = await quote(input, db);
        const snapshot = {
          routeId: q.routeId, kind: q.kind, kindLabel: q.kindLabel, pickup: q.pickup, destination: q.destination,
          category: q.category, priceKobo: q.priceKobo, currency: q.currency, quotedAt: new Date().toISOString(),
        };
        const c = (await db.query(
          `INSERT INTO customers(full_name, phone, email) VALUES($1,$2,$3)
           ON CONFLICT (phone) DO UPDATE SET full_name = EXCLUDED.full_name, email = COALESCE(EXCLUDED.email, customers.email), updated_at = now()
           RETURNING id`, [input.fullName, input.phone, input.email || null])).rows[0];
        const o = (await db.query(
          `INSERT INTO orders(tracking_number, customer_id, route_id, pickup_location_id, destination_location_id, pickup_address,
              destination_address, recipient_name, recipient_phone, parcel_category_id, parcel_description, instructions,
              price_kobo, currency, price_snapshot, idempotency_key)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
          [code, c.id, q.routeId, q.pickup.id, q.destination.id, input.pickupAddress, input.destinationAddress,
            input.recipientName || null, input.recipientPhone || null, q.category.id, input.parcelDescription, input.instructions,
            q.priceKobo, q.currency, JSON.stringify(snapshot), idempotencyKey || null])).rows[0];
        await db.query(
          "INSERT INTO tracking_events(order_id, previous_status, new_status, note) VALUES($1, NULL, 'booking_received', 'Booking received')", [o.id]);
        onStatusCommitted(db, o.id, 'booking_received');
        return { trackingNumber: code, priceKobo: q.priceKobo, currency: q.currency, duplicate: false };
      });
    } catch (e) {
      if (e.code !== '23505') throw e;
      if (String(e.constraint).includes('idempotency')) return existingByKey();
      // tracking_number collision: loop and try a fresh code
    }
  }
  throw new Error('Could not generate a unique tracking number');
}

const hasFullView = (user) => user.permissions.includes('orders.view');
// Dispatchers only see bookings that are paid and approved (or further along, or terminal after approval).
const HIDDEN_FROM_DISPATCH = ['booking_received', 'payment_confirmed'];

const LIST_SQL = `
  SELECT o.id, o.tracking_number, o.status, o.payment_status, o.price_kobo, o.created_at,
         c.full_name AS customer_name, c.phone AS customer_phone,
         COALESCE(pl.name || ', ' || pl.city, o.pickup_address) AS pickup,
         COALESCE(dl.name || ', ' || dl.city, o.destination_address) AS destination,
         ru.full_name AS rider_name
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    LEFT JOIN locations pl ON pl.id = o.pickup_location_id
    LEFT JOIN locations dl ON dl.id = o.destination_location_id
    LEFT JOIN delivery_assignments da ON da.order_id = o.id AND da.is_current
    LEFT JOIN riders r ON r.id = da.rider_id
    LEFT JOIN users ru ON ru.id = r.user_id`;

export async function listOrders(user, { q, status, from, to, page, pageSize }) {
  const where = []; const params = [];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (!hasFullView(user)) where.push(`o.status NOT IN ('booking_received','payment_confirmed')`);
  if (status) add('o.status = ?', status);
  if (from) add('o.created_at >= ?::date', from);
  if (to) add("o.created_at < (?::date + 1)", to);
  if (q && /^BC-[A-Z0-9]{3,12}$/i.test(q)) {
    add('o.tracking_number = ?', q.toUpperCase()); // exact tracking number: unique index instead of a scan
  } else if (q) {
    params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
    const n = params.length;
    where.push(`(o.tracking_number ILIKE $${n} OR c.full_name ILIKE $${n} OR c.phone ILIKE $${n})`);
  }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = (await pool.query(`SELECT COUNT(*) AS n FROM orders o JOIN customers c ON c.id = o.customer_id ${w}`, params)).rows[0].n;
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await pool.query(`${LIST_SQL} ${w} ORDER BY o.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return {
    total, page, pageSize,
    rows: rows.map((r) => ({
      id: r.id, trackingNumber: r.tracking_number, status: r.status, statusLabel: STATUS_LABELS[r.status],
      paymentStatus: r.payment_status, priceKobo: r.price_kobo, createdAt: r.created_at,
      customerName: r.customer_name, customerPhone: r.customer_phone, pickup: r.pickup, destination: r.destination, riderName: r.rider_name,
    })),
  };
}

export async function getOrder(user, id) {
  const o = (await pool.query(
    `SELECT o.*, c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            pl.name AS pickup_name, dl.name AS destination_name, pc.name AS category_name
       FROM orders o JOIN customers c ON c.id = o.customer_id
       LEFT JOIN parcel_categories pc ON pc.id = o.parcel_category_id
       LEFT JOIN locations pl ON pl.id = o.pickup_location_id LEFT JOIN locations dl ON dl.id = o.destination_location_id
      WHERE o.id = $1`, [id])).rows[0];
  if (!o || (!hasFullView(user) && HIDDEN_FROM_DISPATCH.includes(o.status))) throw notFound('Order not found.');
  const events = (await pool.query(
    `SELECT t.id, t.previous_status, t.new_status, t.note, t.location, t.created_at, u.full_name AS by_name
       FROM tracking_events t LEFT JOIN users u ON u.id = t.created_by WHERE t.order_id = $1 ORDER BY t.id`, [id])).rows;
  const payments = user.permissions.includes('payments.view')
    ? (await pool.query(
      `SELECT id, reference, provider, method, amount_kobo, status, channel, paid_at, failure_reason, needs_refund, created_at
         FROM payments WHERE order_id = $1 ORDER BY id DESC`, [id])).rows
    : [];
  const assignment = (await pool.query(
    `SELECT da.id, da.assigned_at, da.rider_id, ru.full_name AS rider_name, ru.phone AS rider_phone
       FROM delivery_assignments da JOIN riders r ON r.id = da.rider_id JOIN users ru ON ru.id = r.user_id
      WHERE da.order_id = $1 AND da.is_current`, [id])).rows[0] ?? null;
  const can = (k) => user.permissions.includes(k);
  return {
    id: o.id, trackingNumber: o.tracking_number, status: o.status, statusLabel: STATUS_LABELS[o.status],
    actions: {
      approve: can('orders.manage') && o.status === 'payment_confirmed',
      reject: can('orders.manage') && REJECTABLE.includes(o.status),
      cancel: can('orders.manage') && nextStatuses(o.status).includes('cancelled'),
      assign: can('orders.assign') && ASSIGNABLE.includes(o.status),
      recordPayment: can('payments.manage') && o.payment_status !== 'paid' && o.price_kobo != null && !['cancelled', 'delivered'].includes(o.status),
      markRefunded: can('payments.manage') && o.payment_status === 'refund_required',
    },
    category: o.category_name ?? null, priceSnapshot: o.price_snapshot, closedKind: o.closed_kind, closedReason: o.closed_reason,
    allowedNext: nextStatuses(o.status).filter((s) => !MANAGE_TARGETS.includes(s) || user.permissions.includes('orders.manage')),
    paymentStatus: o.payment_status, priceKobo: o.price_kobo, currency: o.currency, createdAt: o.created_at,
    customer: { name: o.customer_name, phone: o.customer_phone, email: o.customer_email },
    pickup: o.pickup_name ?? null, pickupAddress: o.pickup_address,
    destination: o.destination_name ?? null, destinationAddress: o.destination_address,
    recipientName: o.recipient_name, recipientPhone: o.recipient_phone,
    parcelDescription: o.parcel_description, instructions: o.instructions,
    assignment, payments,
    weightKg: o.weight_kg == null ? null : Number(o.weight_kg), estimatedDeliveryAt: o.estimated_delivery_at ?? null,
    photos: await listPhotos(o.id),
    canEditShipment: can('orders.update_status') || can('orders.manage'),
    events: events.map((e) => ({ id: e.id, previous: e.previous_status, status: e.new_status, label: STATUS_LABELS[e.new_status],
      note: e.note, location: e.location, at: e.created_at, by: e.by_name ?? 'System' })),
  };
}

/** Staff status change. Permission rules: approve/cancel need orders.manage; everything else needs orders.update_status. */
export async function updateOrderStatus(user, id, { status, note, location = '' }, ip) {
  // Cancelling from the generic status menu goes through cancelOrder so the rider is released and the reason is stored.
  if (status === 'cancelled' && note && user.permissions.includes('orders.manage')) return cancelOrder(user, id, { reason: note }, ip);
  if (['booking_approved', 'cancelled'].includes(status) && !user.permissions.includes('orders.manage')) throw forbidden();
  if (!user.permissions.includes('orders.update_status') && !user.permissions.includes('orders.manage')) throw forbidden();
  return withTransaction(async (db) => {
    if (!hasFullView(user)) {
      const cur = (await db.query('SELECT status FROM orders WHERE id = $1', [id])).rows[0];
      if (!cur || HIDDEN_FROM_DISPATCH.includes(cur.status)) throw notFound('Order not found.');
    }
    if (status === 'cancelled' && !note) throw badRequest('Add a reason when cancelling a booking.', 'note_required');
    const r = await changeStatus(db, { orderId: id, to: status, note, location, actorId: user.id });
    await audit({ userId: user.id, action: 'order.status_changed', entityType: 'order', entityId: id,
      metadata: { from: r.previous, to: r.current, note, location }, ip }, db);
    return r;
  });
}

// ---------- Explicit order actions (Phase 2). Each runs in one transaction with a tracking event and an audit entry. ----------

const REJECTABLE = ['booking_received', 'payment_confirmed'];
// A rider can be (re)assigned from approval until the parcel is delivered.
export const ASSIGNABLE = ['booking_approved', 'awaiting_pickup', 'picked_up', 'in_transit', 'arrived_at_destination', 'out_for_delivery', 'delivery_failed'];

async function lockVisibleOrder(db, user, id) {
  const o = (await db.query('SELECT id, status, payment_status, tracking_number FROM orders WHERE id = $1 FOR UPDATE', [id])).rows[0];
  if (!o || (!hasFullView(user) && HIDDEN_FROM_DISPATCH.includes(o.status))) throw notFound('Order not found.');
  return o;
}

/** Approve a paid booking. Only possible from "Payment confirmed", which only a verified payment can set. */
export async function approveOrder(user, id, { note = '' }, ip) {
  return withTransaction(async (db) => {
    const o = await lockVisibleOrder(db, user, id);
    if (o.status !== 'payment_confirmed') {
      throw badRequest(o.status === 'booking_received' ? 'This booking cannot be approved until its payment is confirmed.' : 'Only paid bookings waiting for approval can be approved.', 'not_approvable');
    }
    await changeStatus(db, { orderId: id, to: 'booking_approved', note: note || 'Booking approved', actorId: user.id });
    await audit({ userId: user.id, action: 'order.approved', entityType: 'order', entityId: id, metadata: { note }, ip }, db);
  });
}

async function close(user, id, kind, reason, ip) {
  return withTransaction(async (db) => {
    const o = await lockVisibleOrder(db, user, id);
    if (kind === 'rejected' && !REJECTABLE.includes(o.status)) {
      throw badRequest('Only bookings that have not been approved yet can be rejected. Use Cancel instead.', 'not_rejectable');
    }
    const r = await changeStatus(db, { orderId: id, to: 'cancelled', note: reason, actorId: user.id });
    await db.query('UPDATE orders SET closed_kind = $2, closed_reason = $3 WHERE id = $1', [id, kind, reason]);
    const released = await db.query(
      'UPDATE delivery_assignments SET is_current = FALSE, released_at = now() WHERE order_id = $1 AND is_current RETURNING rider_id', [id]);
    await audit({ userId: user.id, action: kind === 'rejected' ? 'order.rejected' : 'order.cancelled', entityType: 'order', entityId: id,
      metadata: { from: r.previous, reason, paymentStatus: r.paymentStatus, releasedRiderId: released.rows[0]?.rider_id ?? null }, ip }, db);
    return r;
  });
}
export const rejectOrder = (user, id, { reason }, ip) => close(user, id, 'rejected', reason, ip);
export const cancelOrder = (user, id, { reason }, ip) => close(user, id, 'cancelled', reason, ip);

/** Assign or reassign a rider. Approved bookings move to "Awaiting pickup" on first assignment. */
export async function assignRider(user, id, { riderId, note = '' }, ip) {
  return withTransaction(async (db) => {
    const o = await lockVisibleOrder(db, user, id);
    if (!ASSIGNABLE.includes(o.status)) {
      throw badRequest(o.status === 'delivered' || o.status === 'cancelled' ? 'This booking is closed.' : 'Riders can be assigned once the booking is approved.', 'not_assignable');
    }
    const rider = (await db.query(
      'SELECT r.id, u.full_name, u.is_active FROM riders r JOIN users u ON u.id = r.user_id WHERE r.id = $1 FOR SHARE OF r', [riderId])).rows[0];
    if (!rider) throw badRequest('Rider not found.', 'unknown_rider');
    if (!rider.is_active) throw badRequest('That rider is deactivated.', 'rider_inactive');
    const current = (await db.query('SELECT id, rider_id FROM delivery_assignments WHERE order_id = $1 AND is_current FOR UPDATE', [id])).rows[0];
    if (current?.rider_id === riderId) throw badRequest('This rider is already assigned to the booking.', 'already_assigned');
    if (current) await db.query('UPDATE delivery_assignments SET is_current = FALSE, released_at = now() WHERE id = $1', [current.id]);
    await db.query('INSERT INTO delivery_assignments(order_id, rider_id, assigned_by) VALUES($1,$2,$3)', [id, riderId, user.id]);
    if (o.status === 'booking_approved') {
      await changeStatus(db, { orderId: id, to: 'awaiting_pickup', note: 'A rider has been assigned', actorId: user.id });
    }
    await audit({ userId: user.id, action: current ? 'order.reassigned' : 'order.assigned', entityType: 'order', entityId: id,
      metadata: { riderId, previousRiderId: current?.rider_id ?? null, note }, ip }, db);
  });
}

/** Dispatcher queue: bookings that need or have a rider, unassigned first, oldest first. */
export async function dispatchQueue({ page, pageSize, unassignedOnly = false }) {
  const params = [ASSIGNABLE];
  const w = `WHERE o.status = ANY($1)${unassignedOnly ? ' AND da.id IS NULL' : ''}`;
  const total = (await pool.query(
    `SELECT COUNT(*) AS n FROM orders o LEFT JOIN delivery_assignments da ON da.order_id = o.id AND da.is_current ${w}`, params)).rows[0].n;
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await pool.query(
    `SELECT o.id, o.tracking_number, o.status, o.created_at, o.pickup_address, o.destination_address,
            pl.name AS pickup, dl.name AS destination, pc.name AS category, da.rider_id, ru.full_name AS rider_name
       FROM orders o
       LEFT JOIN delivery_assignments da ON da.order_id = o.id AND da.is_current
       LEFT JOIN riders r ON r.id = da.rider_id LEFT JOIN users ru ON ru.id = r.user_id
       LEFT JOIN locations pl ON pl.id = o.pickup_location_id LEFT JOIN locations dl ON dl.id = o.destination_location_id
       LEFT JOIN parcel_categories pc ON pc.id = o.parcel_category_id
       ${w}
      ORDER BY (da.id IS NULL) DESC, o.created_at ASC LIMIT $2 OFFSET $3`, params);
  return {
    total, page, pageSize,
    rows: rows.map((r) => ({
      id: r.id, trackingNumber: r.tracking_number, status: r.status, statusLabel: STATUS_LABELS[r.status], createdAt: r.created_at,
      pickup: r.pickup ?? r.pickup_address, pickupAddress: r.pickup_address, destination: r.destination ?? r.destination_address,
      destinationAddress: r.destination_address, category: r.category, riderId: r.rider_id, riderName: r.rider_name,
    })),
  };
}
