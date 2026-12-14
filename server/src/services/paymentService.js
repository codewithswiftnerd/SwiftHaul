import { pool, withTransaction } from '../db/pool.js';
import { randomBytes } from 'node:crypto';
import { config } from '../config/index.js';
import { getPaystack, paystackMode, PaystackError } from '../integrations/paystack.js';
import { changeStatus } from './trackingService.js';
import { audit } from './auditService.js';
import { AppError, conflict, notFound, unavailable, badRequest } from '../utils/errors.js';
import { formatNaira } from '../utils/money.js';


const like = (q) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
// Failed, abandoned and refund-needed payments are what staff must look at, so the list can filter on "problems".
const PROBLEM = "(p.status IN ('failed','abandoned') OR p.needs_refund)";

export async function listPayments({ q, status, page, pageSize }) {
  const where = []; const params = [];
  if (status === 'problems') where.push(PROBLEM);
  else if (status === 'needs_refund') where.push('p.needs_refund AND p.refunded_at IS NULL');
  else if (status) { params.push(status); where.push(`p.status = $${params.length}`); }
  if (q) {
    params.push(like(q));
    where.push(`(p.reference ILIKE $${params.length} OR o.tracking_number ILIKE $${params.length} OR c.phone ILIKE $${params.length} OR c.full_name ILIKE $${params.length})`);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = 'FROM payments p JOIN orders o ON o.id = p.order_id JOIN customers c ON c.id = o.customer_id';
  const total = (await pool.query(`SELECT COUNT(*) AS n ${from} ${w}`, params)).rows[0].n;
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await pool.query(
    `SELECT p.id, p.reference, p.provider, p.method, p.amount_kobo, p.currency, p.status, p.channel, p.paid_at, p.failure_reason,
            p.needs_refund, p.refunded_at, p.created_at, p.order_id, o.tracking_number, o.status AS order_status, o.payment_status,
            c.full_name AS customer_name, c.phone AS customer_phone, ${PROBLEM} AS is_problem
       ${from} ${w} ORDER BY p.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return {
    total, page, pageSize,
    rows: rows.map((p) => ({
      id: p.id, reference: p.reference, provider: p.provider, method: p.method, amountKobo: p.amount_kobo, currency: p.currency,
      status: p.status, channel: p.channel, paidAt: p.paid_at, failureReason: p.failure_reason, needsRefund: p.needs_refund,
      refundedAt: p.refunded_at, createdAt: p.created_at, isProblem: p.is_problem,
      order: { id: p.order_id, trackingNumber: p.tracking_number, status: p.order_status, paymentStatus: p.payment_status },
      customer: { name: p.customer_name, phone: p.customer_phone },
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase 3: Paystack. The amount always comes from the order's stored price; nothing the browser sends can change it.
// ---------------------------------------------------------------------------------------------------------------------
export const paymentConfig = () => ({ configured: !!getPaystack(), mode: paystackMode() });
const PAID_STATES = ['paid', 'refund_required', 'refunded'];
const newReference = (trackingNumber) => `${trackingNumber}-${randomBytes(5).toString('hex')}`; // Paystack allows A-Z a-z 0-9 - . =

function requirePaystack() {
  const ps = getPaystack();
  if (!ps) throw unavailable('Online payment is not set up yet. Please contact us to pay by another method.', 'payments_not_configured');
  return ps;
}

/** Start (or retry) a Paystack payment for an existing booking. Retrying reuses the booking; it never creates a new one. */
export async function initPayment({ trackingNumber, email }, ip) {
  const ps = requirePaystack();
  const o = (await pool.query(
    'SELECT o.id, o.status, o.payment_status, o.price_kobo, o.currency FROM orders o WHERE o.tracking_number = $1', [trackingNumber])).rows[0];
  if (!o) throw notFound('No booking found with that tracking number.');
  if (PAID_STATES.includes(o.payment_status)) throw conflict('This booking is already paid.', 'already_paid');
  if (o.status !== 'booking_received') throw conflict('This booking can no longer be paid online.', 'not_payable');
  if (o.price_kobo == null) throw conflict('This booking has no price yet. Please contact us.', 'no_price');

  // If the last attempt actually succeeded (webhook not arrived yet), settle it instead of charging the customer again.
  const last = (await pool.query("SELECT reference FROM payments WHERE order_id = $1 AND status = 'initialized' AND method = 'paystack' ORDER BY id DESC LIMIT 1", [o.id])).rows[0];
  if (last) {
    const r = await verifyAndProcess(last.reference, 'retry-check').catch(() => null);
    if (r?.status === 'success') throw conflict('This booking is already paid.', 'already_paid');
  }

  const reference = newReference(trackingNumber);
  await withTransaction(async (db) => {
    // Earlier unfinished attempts are superseded by this one.
    await db.query("UPDATE payments SET status = 'abandoned', failure_reason = 'Replaced by a new payment attempt', updated_at = now() WHERE order_id = $1 AND status = 'initialized' AND method = 'paystack'", [o.id]);
    await db.query('INSERT INTO payments(order_id, provider, method, reference, amount_kobo, currency, status) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [o.id, 'paystack', 'paystack', reference, o.price_kobo, o.currency, 'initialized']);
    await db.query("UPDATE orders SET payment_status = 'unpaid', updated_at = now() WHERE id = $1 AND payment_status IN ('failed','abandoned')", [o.id]);
    await audit({ action: 'payment.initialized', entityType: 'order', entityId: o.id, metadata: { reference, amountKobo: o.price_kobo }, ip }, db);
  });
  try {
    const data = await ps.initialize({ email, amountKobo: o.price_kobo, reference, currency: o.currency,
      callbackUrl: `${config.publicUrl}/payment/callback`, metadata: { orderId: o.id, trackingNumber } });
    await pool.query('UPDATE payments SET access_code = $2, updated_at = now() WHERE reference = $1', [reference, data.access_code ?? null]);
    return { authorizationUrl: data.authorization_url, reference };
  } catch (e) {
    await pool.query("UPDATE payments SET status = 'failed', failure_reason = $2, updated_at = now() WHERE reference = $1", [reference, `Could not start payment: ${e.message}`.slice(0, 300)]);
    if (e instanceof PaystackError) throw new AppError(502, 'We could not start the payment with Paystack. Please try again in a moment.', 'paystack_error');
    throw e;
  }
}

/**
 * Apply a transaction that Paystack itself reported (via the Verify API). This is the ONLY code that marks money as
 * received. It locks the payment and the order, so each order is confirmed exactly once even if the webhook and the
 * callback page arrive together or Paystack retries.
 */
export async function processVerifiedTransaction(reference, tx, source) {
  return withTransaction(async (db) => {
    const p = (await db.query('SELECT * FROM payments WHERE reference = $1 FOR UPDATE', [reference])).rows[0];
    if (!p) return { status: 'unknown_reference' };
    const o = (await db.query('SELECT id, status, payment_status, price_kobo, currency, tracking_number FROM orders WHERE id = $1 FOR UPDATE', [p.order_id])).rows[0];
    if (p.status === 'success') return { status: 'success', duplicate: true, trackingNumber: o.tracking_number };
    const base = { trackingNumber: o.tracking_number, amountKobo: p.amount_kobo };
    const set = (fields) => db.query(
      `UPDATE payments SET status = $2, failure_reason = $3, needs_refund = $4, provider_txn_id = $5, channel = $6, paid_at = $7,
              raw_response = $8, verified_at = now(), updated_at = now() WHERE id = $1`,
      [p.id, fields.status, fields.failureReason ?? null, fields.needsRefund ?? false, tx.id == null ? null : String(tx.id), tx.channel ?? null,
        fields.paidAt ?? null, JSON.stringify({ status: tx.status, reference: tx.reference, amount: tx.amount, currency: tx.currency, gateway_response: tx.gateway_response, paid_at: tx.paid_at, channel: tx.channel })]);

    if (tx.status === 'success') {
      const amountOk = Number(tx.amount) === Number(p.amount_kobo) && Number(p.amount_kobo) === Number(o.price_kobo);
      const currencyOk = tx.currency === p.currency && p.currency === o.currency;
      if (!amountOk || !currencyOk || tx.reference !== reference) {
        await set({ status: 'failed', needsRefund: true, failureReason: `Mismatch: expected ${formatNaira(o.price_kobo)} ${o.currency}, Paystack reported ${tx.amount} ${tx.currency} for ${tx.reference}. Check in Paystack before refunding.` });
        await audit({ action: 'payment.mismatch', entityType: 'order', entityId: o.id, metadata: { reference, source, expectedKobo: o.price_kobo, reportedAmount: tx.amount, reportedCurrency: tx.currency } }, db);
        return { ...base, status: 'mismatch' };
      }
      if (o.payment_status === 'paid' || o.payment_status === 'refund_required' || o.payment_status === 'refunded') {
        // Money arrived twice for one booking. The unique index allows one successful payment per order, so this one is flagged for refund.
        await set({ status: 'failed', needsRefund: true, paidAt: tx.paid_at, failureReason: 'Duplicate payment: the booking was already paid. Refund this payment in Paystack.' });
        await audit({ action: 'payment.duplicate', entityType: 'order', entityId: o.id, metadata: { reference, source } }, db);
        return { ...base, status: 'success', duplicatePayment: true };
      }
      await set({ status: 'success', paidAt: tx.paid_at ?? new Date().toISOString() });
      if (o.status === 'cancelled') {
        await db.query("UPDATE orders SET payment_status = 'refund_required', updated_at = now() WHERE id = $1", [o.id]);
      } else {
        await db.query("UPDATE orders SET payment_status = 'paid', updated_at = now() WHERE id = $1", [o.id]);
        if (o.status === 'booking_received') await changeStatus(db, { orderId: o.id, to: 'payment_confirmed', note: 'Payment confirmed', system: true });
      }
      await audit({ action: 'payment.succeeded', entityType: 'order', entityId: o.id, metadata: { reference, source, amountKobo: p.amount_kobo, channel: tx.channel } }, db);
      return { ...base, status: 'success' };
    }
    if (tx.status === 'failed' || tx.status === 'abandoned') {
      await set({ status: tx.status, failureReason: (tx.gateway_response || `Payment ${tx.status}`).slice(0, 300) });
      await db.query("UPDATE orders SET payment_status = $2, updated_at = now() WHERE id = $1 AND payment_status IN ('unpaid','failed','abandoned')", [o.id, tx.status]);
      await audit({ action: `payment.${tx.status}`, entityType: 'order', entityId: o.id, metadata: { reference, source, gatewayResponse: tx.gateway_response } }, db);
      return { ...base, status: tx.status };
    }
    return { ...base, status: 'pending' }; // ongoing / pending / processing: nothing to record yet
  });
}

/** Ask Paystack for the truth about a reference, then apply it. */
export async function verifyAndProcess(reference, source) {
  const tx = await requirePaystack().verify(reference);
  return processVerifiedTransaction(reference, tx, source);
}

/**
 * Called by the customer's return page. It never trusts the browser: it re-checks with Paystack's Verify API on the
 * server and only reports the result.
 */
export async function verifyForCustomer(reference) {
  const p = (await pool.query('SELECT p.status, p.amount_kobo, o.tracking_number FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.reference = $1', [reference])).rows[0];
  if (!p) throw notFound('Payment not found.');
  if (p.status === 'success') return { status: 'success', trackingNumber: p.tracking_number, amountKobo: p.amount_kobo };
  try {
    const r = await verifyAndProcess(reference, 'callback');
    const status = r.status === 'mismatch' ? 'failed' : r.status;
    return { status, trackingNumber: p.tracking_number, amountKobo: p.amount_kobo, ...(r.duplicatePayment ? { duplicatePayment: true } : {}) };
  } catch (e) {
    if (e instanceof PaystackError) return { status: 'pending', trackingNumber: p.tracking_number, amountKobo: p.amount_kobo };
    throw e;
  }
}

/**
 * Paystack webhook. Signature is checked by the controller on the raw body BEFORE this runs.
 * Each event is recorded once in webhook_events; charge.success is re-verified with the Verify API before anything changes.
 */
export async function handleWebhookEvent(event) {
  const data = event?.data ?? {};
  if (typeof event?.event !== 'string' || (data.id == null && !data.reference)) throw badRequest('Malformed event.', 'bad_event');
  const key = `${event.event}:${data.id ?? data.reference}`;
  const ins = await pool.query(
    `INSERT INTO webhook_events(provider, event_key, event_type, payload) VALUES('paystack', $1, $2, $3)
     ON CONFLICT (provider, event_key) DO NOTHING RETURNING id`, [key, event.event, JSON.stringify(event)]);
  let id = ins.rows[0]?.id;
  if (!id) {
    const prev = (await pool.query("SELECT id, processed_at FROM webhook_events WHERE provider = 'paystack' AND event_key = $1", [key])).rows[0];
    if (prev.processed_at) return { duplicate: true };
    id = prev.id; // an earlier attempt failed part-way: process again (processing itself is idempotent)
  }
  let result = { ignored: true };
  if (event.event === 'charge.success' && typeof data.reference === 'string') result = await verifyAndProcess(data.reference, 'webhook');
  await pool.query('UPDATE webhook_events SET processed_at = now() WHERE id = $1', [id]);
  return result;
}

/** Super Admin: record a bank transfer or cash payment for the booked price. Audit-logged. */
export async function recordManualPayment(user, orderId, { method, reference, note }, ip) {
  return withTransaction(async (db) => {
    const o = (await db.query('SELECT id, status, payment_status, price_kobo, currency, tracking_number FROM orders WHERE id = $1 FOR UPDATE', [orderId])).rows[0];
    if (!o) throw notFound('Order not found.');
    if (PAID_STATES.includes(o.payment_status)) throw conflict('This booking is already paid.', 'already_paid');
    if (['cancelled', 'delivered'].includes(o.status)) throw conflict('This booking is closed.', 'order_closed');
    if (o.price_kobo == null) throw conflict('This booking has no price, so a payment cannot be recorded against it.', 'no_price');
    const ref = `MANUAL-${o.tracking_number}-${randomBytes(4).toString('hex')}`;
    await db.query("UPDATE payments SET status = 'abandoned', failure_reason = 'Superseded by a manual payment', updated_at = now() WHERE order_id = $1 AND status = 'initialized'", [o.id]);
    await db.query(
      `INSERT INTO payments(order_id, provider, method, reference, amount_kobo, currency, status, paid_at, verified_at, recorded_by, note)
       VALUES($1,'manual',$2,$3,$4,$5,'success',now(),now(),$6,$7)`,
      [o.id, method, ref, o.price_kobo, o.currency, user.id, [reference && `Ref: ${reference}`, note].filter(Boolean).join(' · ')]);
    await db.query("UPDATE orders SET payment_status = 'paid', updated_at = now() WHERE id = $1", [o.id]);
    if (o.status === 'booking_received') await changeStatus(db, { orderId: o.id, to: 'payment_confirmed', note: 'Payment confirmed', actorId: user.id, system: true });
    await audit({ userId: user.id, action: 'payment.manual_recorded', entityType: 'order', entityId: o.id,
      metadata: { method, reference: reference ?? null, note, amountKobo: o.price_kobo, paymentReference: ref }, ip }, db);
  });
}

/** Super Admin: confirm that a refund was made outside the system (Paystack dashboard or bank transfer). */
export async function markOrderRefunded(user, orderId, ip) {
  return withTransaction(async (db) => {
    const o = (await db.query('SELECT id, payment_status FROM orders WHERE id = $1 FOR UPDATE', [orderId])).rows[0];
    if (!o) throw notFound('Order not found.');
    if (o.payment_status !== 'refund_required') throw badRequest('This booking is not waiting for a refund.', 'no_refund_due');
    await db.query("UPDATE orders SET payment_status = 'refunded', updated_at = now() WHERE id = $1", [o.id]);
    await db.query("UPDATE payments SET refunded_at = now(), updated_at = now() WHERE order_id = $1 AND status = 'success'", [o.id]);
    await audit({ userId: user.id, action: 'payment.order_refunded', entityType: 'order', entityId: o.id, ip }, db);
  });
}

export async function markPaymentRefunded(user, paymentId, ip) {
  return withTransaction(async (db) => {
    const p = (await db.query('SELECT id, order_id, needs_refund, refunded_at FROM payments WHERE id = $1 FOR UPDATE', [paymentId])).rows[0];
    if (!p) throw notFound('Payment not found.');
    if (!p.needs_refund || p.refunded_at) throw badRequest('This payment is not waiting for a refund.', 'no_refund_due');
    await db.query('UPDATE payments SET refunded_at = now(), updated_at = now() WHERE id = $1', [p.id]);
    await audit({ userId: user.id, action: 'payment.refunded', entityType: 'payment', entityId: p.id, metadata: { orderId: p.order_id }, ip }, db);
  });
}
