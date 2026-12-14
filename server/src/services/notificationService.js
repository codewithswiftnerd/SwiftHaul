// Customer SMS for key delivery events. Sending happens AFTER the database transaction commits (see withTransaction),
// errors are caught, and every attempt is logged in `notifications` as sent, failed or skipped.
import { pool } from '../db/pool.js';
import { config } from '../config/index.js';
import { getSmsProvider } from '../integrations/sms.js';
import { onStatusChange } from './trackingService.js';
import { getAll } from './settingsService.js';
import { formatNaira } from '../utils/money.js';

export const SMS_EVENTS = ['booking_received', 'payment_confirmed', 'booking_approved', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'delivery_failed'];

const TEMPLATES = {
  booking_received: (o) => `booking ${o.tracking_number} received. Amount: ${formatNaira(o.price_kobo)}. Pay online to confirm.`,
  payment_confirmed: (o) => `payment for ${o.tracking_number} confirmed. We will review and approve your booking shortly.`,
  booking_approved: (o) => `booking ${o.tracking_number} approved. A rider will be assigned for pickup.`,
  picked_up: (o) => `your parcel ${o.tracking_number} has been picked up.`,
  in_transit: (o) => `your parcel ${o.tracking_number} is in transit.`,
  out_for_delivery: (o) => `your parcel ${o.tracking_number} is out for delivery.`,
  delivered: (o) => `your parcel ${o.tracking_number} has been delivered. Thank you.`,
  delivery_failed: (o) => `we could not complete delivery of ${o.tracking_number}. We will contact you.`,
};

export function buildMessage(event, order, businessName) {
  const track = `${config.publicUrl}/track?code=${order.tracking_number}`;
  return `${businessName}: ${TEMPLATES[event](order)} Track: ${track}`;
}

async function log(row) {
  const { rows } = await pool.query(
    `INSERT INTO notifications(order_id, channel, recipient, template, event, body, status, provider, provider_ref, error, sent_at)
     VALUES($1,'sms',$2,$3,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [row.orderId, row.recipient, row.event, row.body, row.status, row.provider ?? null, row.ref ?? null, row.error ?? null, row.status === 'sent' ? new Date() : null]);
  return rows[0].id;
}

/** Send (or log as skipped) the SMS for one order event. Never throws. */
export async function notifyOrderEvent({ orderId, status: event }) {
  if (!SMS_EVENTS.includes(event)) return null;
  try {
    const o = (await pool.query(
      'SELECT o.id, o.tracking_number, o.price_kobo, c.phone FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = $1', [orderId])).rows[0];
    if (!o) return null;
    const s = await getAll(['notifications', 'business']);
    const body = buildMessage(event, o, s.business?.name || 'Delivery update');
    const base = { orderId, recipient: o.phone, event, body };
    if (!s.notifications?.smsEnabled) return log({ ...base, status: 'skipped', error: 'SMS is switched off in Settings' });
    if (s.notifications?.events?.[event] === false) return log({ ...base, status: 'skipped', error: 'This message type is switched off in Settings' });
    if (o.phone.startsWith('legacy:')) return log({ ...base, status: 'skipped', error: 'Customer phone number is not valid' });
    const provider = getSmsProvider();
    if (!provider.configured) return log({ ...base, status: 'skipped', provider: provider.name, error: 'No SMS provider configured (SMS_PROVIDER=none)' });
    try {
      const { ref } = await provider.send({ to: o.phone, body });
      return log({ ...base, status: 'sent', provider: provider.name, ref });
    } catch (e) {
      return log({ ...base, status: 'failed', provider: provider.name, error: String(e.message || e).slice(0, 300) });
    }
  } catch (e) {
    console.error(`[sms] could not log notification for order ${orderId}/${event}:`, e.message);
    return null;
  }
}

let registered = false;
/** Hook SMS into status changes. Called once from createApp(). */
export function registerNotificationListeners() {
  if (registered) return;
  registered = true;
  onStatusChange(notifyOrderEvent);
}

export async function listNotifications({ q, status, page, pageSize }) {
  const where = []; const params = [];
  if (status) { params.push(status); where.push(`n.status = $${params.length}`); }
  if (q) { params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`); where.push(`(n.recipient ILIKE $${params.length} OR o.tracking_number ILIKE $${params.length})`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = 'FROM notifications n LEFT JOIN orders o ON o.id = n.order_id';
  const total = (await pool.query(`SELECT COUNT(*) AS n ${from} ${w}`, params)).rows[0].n;
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await pool.query(
    `SELECT n.id, n.order_id, o.tracking_number, n.recipient, n.event, n.body, n.status, n.provider, n.provider_ref, n.error, n.created_at, n.sent_at
       ${from} ${w} ORDER BY n.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { total, page, pageSize, provider: getSmsProvider().name, rows: rows.map((n) => ({ id: n.id, orderId: n.order_id, trackingNumber: n.tracking_number,
    recipient: n.recipient, event: n.event, body: n.body, status: n.status, provider: n.provider, providerRef: n.provider_ref, error: n.error,
    createdAt: n.created_at, sentAt: n.sent_at })) };
}
