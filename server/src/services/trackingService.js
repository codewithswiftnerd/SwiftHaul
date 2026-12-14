import { badRequest, notFound } from '../utils/errors.js';
import { pool } from '../db/pool.js';

export const STATUS_LABELS = {
  booking_received: 'Booking received',
  payment_confirmed: 'Payment confirmed',
  booking_approved: 'Booking approved',
  awaiting_pickup: 'Awaiting pickup',
  picked_up: 'Picked up',
  in_transit: 'In transit',
  arrived_at_destination: 'Arrived at destination',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  delivery_failed: 'Delivery failed',
  cancelled: 'Cancelled',
};
export const STATUSES = Object.keys(STATUS_LABELS);

// The allowed moves. Anything not listed is rejected, so a parcel cannot jump from "received" to "delivered".
export const TRANSITIONS = {
  booking_received: ['payment_confirmed', 'cancelled'],
  payment_confirmed: ['booking_approved', 'cancelled'],
  booking_approved: ['awaiting_pickup', 'cancelled'],
  awaiting_pickup: ['picked_up', 'delivery_failed', 'cancelled'],
  picked_up: ['in_transit', 'delivery_failed'],
  in_transit: ['arrived_at_destination', 'delivery_failed'],
  arrived_at_destination: ['out_for_delivery', 'delivery_failed'],
  out_for_delivery: ['delivered', 'delivery_failed'],
  delivery_failed: ['out_for_delivery', 'awaiting_pickup', 'cancelled'],
  delivered: [],
  cancelled: [],
};
// Moves only the system may make (a verified payment), never a person clicking a button.
export const SYSTEM_ONLY = ['payment_confirmed'];
// Moves that approve or reject a booking need the "manage" permission rather than plain status updates.
export const MANAGE_TARGETS = ['booking_approved', 'cancelled'];

// Listeners run after the transaction that changed a status COMMITS (see withTransaction). Used for SMS.
const listeners = [];
export const onStatusChange = (fn) => { listeners.push(fn); };
/** Schedule status listeners for after the current transaction commits. Outside a transaction it does nothing. */
export function onStatusCommitted(db, orderId, status) {
  if (!Array.isArray(db?.afterCommit)) return;
  for (const fn of listeners) db.afterCommit.push(() => fn({ orderId, status }));
}

export const nextStatuses = (from, { system = false } = {}) =>
  (TRANSITIONS[from] ?? []).filter((s) => system || !SYSTEM_ONLY.includes(s));

/**
 * Move an order to a new status, inside the caller's transaction. Locks the order row, validates the move,
 * and writes the tracking event. `actorId` is null for system events.
 */
export async function changeStatus(db, { orderId, to, note = '', location = '', actorId = null, system = false }) {
  const order = (await db.query('SELECT id, status, payment_status FROM orders WHERE id = $1 FOR UPDATE', [orderId])).rows[0];
  if (!order) throw notFound('Order not found.');
  if (!STATUSES.includes(to)) throw badRequest('Unknown status.', 'invalid_status');
  if (SYSTEM_ONLY.includes(to) && !system) {
    throw badRequest('Payment is confirmed automatically once it is verified.', 'system_only_status');
  }
  if (!(TRANSITIONS[order.status] ?? []).includes(to)) {
    throw badRequest(`Cannot change status from "${STATUS_LABELS[order.status]}" to "${STATUS_LABELS[to]}".`, 'invalid_transition');
  }
  const paymentStatus = to === 'cancelled' && order.payment_status === 'paid' ? 'refund_required' : order.payment_status;
  await db.query('UPDATE orders SET status = $2, payment_status = $3, updated_at = now() WHERE id = $1', [orderId, to, paymentStatus]);
  await db.query(
    'INSERT INTO tracking_events(order_id, previous_status, new_status, note, location, created_by) VALUES($1,$2,$3,$4,$5,$6)',
    [orderId, order.status, to, note, String(location || '').trim().slice(0, 120), actorId]);
  onStatusCommitted(db, orderId, to);
  return { previous: order.status, current: to, paymentStatus };
}

/** Public tracking: no names, phone numbers or emails; internal user ids are never exposed. */
export async function getPublicTracking(code) {
  const o = (await pool.query(
    `SELECT o.id, o.tracking_number, o.status, o.created_at, o.payment_status, o.price_kobo,
            o.weight_kg, o.estimated_delivery_at, pc.name AS category,
            COALESCE(pl.name || ', ' || pl.city, o.pickup_address) AS pickup,
            COALESCE(dl.name || ', ' || dl.city, o.destination_address) AS destination
       FROM orders o LEFT JOIN parcel_categories pc ON pc.id = o.parcel_category_id
       LEFT JOIN locations pl ON pl.id = o.pickup_location_id LEFT JOIN locations dl ON dl.id = o.destination_location_id
      WHERE o.tracking_number = $1`, [code])).rows[0];
  if (!o) throw notFound('No delivery found with that tracking number.');
  const events = (await pool.query(
    'SELECT new_status, note, location, created_at FROM tracking_events WHERE order_id = $1 ORDER BY id', [o.id])).rows;
  const photos = (await pool.query(
    'SELECT media_id, caption FROM order_photos WHERE order_id = $1 ORDER BY id', [o.id])).rows;
  return {
    trackingNumber: o.tracking_number, status: o.status, statusLabel: STATUS_LABELS[o.status],
    pickup: o.pickup, destination: o.destination, bookedAt: o.created_at,
    // Shipment facts only. Still no names, phone numbers or emails.
    category: o.category ?? null, weightKg: o.weight_kg == null ? null : Number(o.weight_kg),
    estimatedDeliveryAt: o.estimated_delivery_at ?? null,
    photos: photos.map((p) => ({ url: `/api/media/${p.media_id}`, caption: p.caption })),
    // Lets the customer retry payment from the tracking page. Amount only; no personal data.
    payment: { status: o.payment_status, amountKobo: o.price_kobo,
      canPay: o.status === 'booking_received' && o.price_kobo != null && ['unpaid', 'failed', 'abandoned'].includes(o.payment_status) },
    latest: events.at(-1) ? { status: events.at(-1).new_status, label: STATUS_LABELS[events.at(-1).new_status], at: events.at(-1).created_at, location: events.at(-1).location } : null,
    events: events.map((e) => ({ status: e.new_status, label: STATUS_LABELS[e.new_status], note: e.note, location: e.location, at: e.created_at })),
  };
}
