import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  resetDb, closeDb, agentAs, anon, pool, seedPricing, placeOrder, PRICE_KOBO, installMockPaystack, removePaystack,
  sendWebhook, chargeSuccess, sign, startPayment, settleBackground,
} from './helpers.js';

let ps;
before(async () => { await resetDb(); await seedPricing(); });
beforeEach(() => { ps = installMockPaystack(); });
after(async () => { await settleBackground(); await closeDb(); });

const order = async (id) => (await pool.query('SELECT status, payment_status FROM orders WHERE id = $1', [id])).rows[0];
const payments = async (id) => (await pool.query('SELECT reference, status, amount_kobo, needs_refund, failure_reason FROM payments WHERE order_id = $1 ORDER BY id', [id])).rows;
const events = async (id, status) => (await pool.query('SELECT created_by FROM tracking_events WHERE order_id = $1 AND new_status = $2', [id, status])).rows;

test('online payment fails visibly when Paystack is not configured', async () => {
  const o = await placeOrder();
  removePaystack();
  const res = await anon().post('/api/payments/init').send({ trackingNumber: o.trackingNumber, email: 'a@example.com' });
  assert.equal(res.status, 503); assert.equal(res.body.code, 'payments_not_configured');
  const wh = await sendWebhook({ event: 'charge.success', data: { id: 1, reference: 'x' } });
  assert.equal(wh.status, 503, 'webhooks are refused (and retried by Paystack) rather than silently dropped');
});

test('init uses the stored price, ignores any amount sent by the browser, and never exposes the secret key', async () => {
  const o = await placeOrder();
  const res = await anon().post('/api/payments/init').send({ trackingNumber: o.trackingNumber.toLowerCase(), email: 'Pay@Example.com', amount: 100, amountKobo: 100 });
  assert.equal(res.status, 200);
  assert.match(res.body.authorizationUrl, /^https:\/\/checkout\.paystack\.test\//);
  assert.ok(!JSON.stringify(res.body).includes('sk_test'), 'secret never sent to the browser');
  const call = ps.calls.initialize.at(-1);
  assert.equal(call.amountKobo, PRICE_KOBO);
  assert.equal(call.email, 'pay@example.com');
  assert.equal(call.callbackUrl, 'http://localhost:5173/payment/callback');
  assert.match(call.reference, /^BC-[A-Z0-9]+-[a-f0-9]{10}$/);
  const [p] = await payments(o.id);
  assert.deepEqual([p.status, p.amount_kobo], ['initialized', PRICE_KOBO]);
  assert.equal((await anon().post('/api/payments/init').send({ trackingNumber: 'BC-NOPE99', email: 'a@example.com' })).status, 404);
  assert.equal((await anon().post('/api/payments/init').send({ trackingNumber: o.trackingNumber, email: 'bad' })).status, 400);
});

test('returning to the callback page never marks a booking paid by itself: it asks Paystack', async () => {
  const o = await placeOrder();
  const { reference } = await startPayment(o.trackingNumber);
  const early = await anon().get(`/api/payments/verify/${reference}`);
  assert.equal(early.body.status, 'abandoned', 'customer came back without paying');
  assert.equal((await order(o.id)).payment_status, 'abandoned');
  assert.ok(ps.calls.verify.includes(reference), 'server-side Verify API was called');
  assert.equal((await anon().get('/api/payments/verify/not-a-real-ref')).status, 404);
});

test('signed charge.success webhook confirms payment once, via changeStatus as a system event, and queues the SMS', async () => {
  const o = await placeOrder();
  const { reference } = await startPayment(o.trackingNumber);
  const tx = ps.pay(reference);
  const res = await sendWebhook(chargeSuccess(tx));
  assert.equal(res.status, 200);
  assert.ok(ps.calls.verify.includes(reference), 'webhook data is re-verified with the Verify API');
  assert.deepEqual(await order(o.id), { status: 'payment_confirmed', payment_status: 'paid' });
  assert.equal((await payments(o.id))[0].status, 'success');
  const ev = await events(o.id, 'payment_confirmed');
  assert.equal(ev.length, 1); assert.equal(ev[0].created_by, null, 'system event, no user');
  await settleBackground();
  const sms = (await pool.query("SELECT status FROM notifications WHERE order_id = $1 AND event = 'payment_confirmed'", [o.id])).rows;
  assert.equal(sms.length, 1);

  // the customer then lands on the callback page: it just reports
  const cb = await anon().get(`/api/payments/verify/${reference}`);
  assert.deepEqual([cb.body.status, cb.body.trackingNumber], ['success', o.trackingNumber]);
  const pub = await anon().get(`/api/track/${o.trackingNumber}`);
  assert.equal(pub.body.status, 'payment_confirmed');
  assert.equal(pub.body.payment.canPay, false);
});

test('duplicate webhooks are processed exactly once', async () => {
  const o = await placeOrder();
  const { reference } = await startPayment(o.trackingNumber);
  const payload = chargeSuccess(ps.pay(reference));
  const first = await sendWebhook(payload);
  const second = await sendWebhook(payload);
  const third = await sendWebhook(payload);
  assert.deepEqual([first.status, second.status, third.status], [200, 200, 200]);
  assert.equal(second.body.duplicate, true);
  assert.equal((await payments(o.id)).filter((p) => p.status === 'success').length, 1);
  assert.equal((await events(o.id, 'payment_confirmed')).length, 1);
  assert.equal((await pool.query("SELECT COUNT(*) AS n FROM webhook_events WHERE event_key = $1", [`charge.success:${payload.data.id}`])).rows[0].n, 1);
  await settleBackground();
  assert.equal((await pool.query("SELECT COUNT(*) AS n FROM notifications WHERE order_id = $1 AND event = 'payment_confirmed'", [o.id])).rows[0].n, 1);
});

test('webhook and callback arriving at the same moment still confirm the order once', async () => {
  const o = await placeOrder();
  const { reference } = await startPayment(o.trackingNumber);
  const payload = chargeSuccess(ps.pay(reference));
  const results = await Promise.all([sendWebhook(payload), anon().get(`/api/payments/verify/${reference}`), anon().get(`/api/payments/verify/${reference}`)]);
  assert.ok(results.every((r) => r.status === 200));
  assert.equal((await events(o.id, 'payment_confirmed')).length, 1);
  assert.equal((await payments(o.id)).filter((p) => p.status === 'success').length, 1);
});

test('bad, missing or replayed-with-tampering signatures are rejected before anything happens', async () => {
  const o = await placeOrder();
  const { reference } = await startPayment(o.trackingNumber);
  const payload = chargeSuccess(ps.pay(reference));
  const raw = JSON.stringify(payload);
  assert.equal((await sendWebhook(payload, { signature: 'f'.repeat(128) })).status, 401);
  assert.equal((await sendWebhook(payload, { signature: '' })).status, 401);
  assert.equal((await sendWebhook(payload, { signature: sign(raw, 'sk_test_someoneelse') })).status, 401);
  const tampered = raw.replace(`"amount":${PRICE_KOBO}`, '"amount":1');
  assert.equal((await sendWebhook(null, { raw: tampered, signature: sign(raw) })).status, 401, 'signature is over the raw bytes');
  // re-serialising changes the bytes: a signature over differently formatted JSON must not pass
  assert.equal((await sendWebhook(null, { raw: JSON.stringify(payload, null, 2), signature: sign(raw) })).status, 401);
  assert.equal(ps.calls.verify.filter((r) => r === reference).length, 0, 'nothing was verified or processed');
  assert.equal((await order(o.id)).payment_status, 'unpaid');
  assert.equal((await pool.query('SELECT COUNT(*) AS n FROM webhook_events')).rows[0].n >= 0, true);
  const stored = (await pool.query("SELECT COUNT(*) AS n FROM webhook_events WHERE payload->'data'->>'reference' = $1", [reference])).rows[0].n;
  assert.equal(stored, 0, 'unsigned events are not even stored');
});

test('amount or currency mismatch is never accepted as payment and is flagged for staff', async () => {
  const o = await placeOrder();
  const { reference } = await startPayment(o.trackingNumber);
  ps.pay(reference, { amount: PRICE_KOBO - 100 });
  // even if the webhook body claims the right amount, the Verify API result is what counts
  const res = await sendWebhook({ event: 'charge.success', data: { id: ps.txs.get(reference).id, reference, amount: PRICE_KOBO, currency: 'NGN' } });
  assert.equal(res.status, 200);
  assert.deepEqual(await order(o.id), { status: 'booking_received', payment_status: 'unpaid' });
  const [p] = await payments(o.id);
  assert.equal(p.status, 'failed'); assert.equal(p.needs_refund, true); assert.match(p.failure_reason, /Mismatch/);
  assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE action = 'payment.mismatch'")).rowCount);

  const o2 = await placeOrder();
  const r2 = (await startPayment(o2.trackingNumber)).reference;
  ps.pay(r2, { currency: 'USD' });
  await anon().get(`/api/payments/verify/${r2}`);
  assert.equal((await order(o2.id)).payment_status, 'unpaid', 'wrong currency is rejected too');
});

test('failed payments are recorded, and a retry reuses the same booking without duplicating it', async () => {
  const o = await placeOrder();
  const before = (await pool.query('SELECT COUNT(*) AS n FROM orders')).rows[0].n;
  const first = await startPayment(o.trackingNumber);
  ps.override(first.reference, { status: 'failed', gateway_response: 'Declined' });
  await sendWebhook({ event: 'charge.failed', data: { id: 1, reference: first.reference } }); // not charge.success: stored, ignored
  await anon().get(`/api/payments/verify/${first.reference}`);
  assert.equal((await order(o.id)).payment_status, 'failed');
  const pub = await anon().get(`/api/track/${o.trackingNumber}`);
  assert.equal(pub.body.payment.canPay, true, 'customer can retry from the tracking page');

  const second = await startPayment(o.trackingNumber);
  assert.notEqual(second.reference, first.reference);
  assert.equal((await pool.query('SELECT COUNT(*) AS n FROM orders')).rows[0].n, before, 'no new booking');
  await sendWebhook(chargeSuccess(ps.pay(second.reference)));
  const rows = await payments(o.id);
  assert.deepEqual(rows.map((p) => p.status), ['failed', 'success']);
  assert.equal((await order(o.id)).status, 'payment_confirmed');
  const again = await anon().post('/api/payments/init').send({ trackingNumber: o.trackingNumber, email: 'a@example.com' });
  assert.equal(again.status, 409); assert.equal(again.body.code, 'already_paid');
});

test('retrying after a payment that actually went through settles it instead of charging again', async () => {
  const o = await placeOrder();
  const first = await startPayment(o.trackingNumber);
  ps.pay(first.reference); // paid, but the webhook has not arrived yet
  const retry = await anon().post('/api/payments/init').send({ trackingNumber: o.trackingNumber, email: 'a@example.com' });
  assert.equal(retry.status, 409); assert.equal(retry.body.code, 'already_paid');
  assert.equal((await order(o.id)).status, 'payment_confirmed');
  assert.equal(ps.calls.initialize.length, 1, 'no second checkout was created');
});

test('a second successful payment for an already-paid booking is flagged for refund, never double-counted', async () => {
  const o = await placeOrder();
  const a = await startPayment(o.trackingNumber);
  const pa = ps.calls.initialize.length;
  // customer opened two checkouts (e.g. two tabs) before either completed
  await pool.query("UPDATE payments SET status = 'initialized' WHERE reference = $1", [a.reference]);
  const bRef = `${o.trackingNumber}-tab2tab2ab`;
  await pool.query("INSERT INTO payments(order_id, reference, amount_kobo) VALUES($1,$2,$3)", [o.id, bRef, PRICE_KOBO]);
  ps.txs.set(bRef, { id: 777000 + pa, status: 'success', reference: bRef, amount: PRICE_KOBO, currency: 'NGN', channel: 'card', paid_at: new Date().toISOString() });
  await sendWebhook(chargeSuccess(ps.pay(a.reference)));
  await sendWebhook(chargeSuccess(ps.txs.get(bRef)));
  const rows = await payments(o.id);
  assert.equal(rows.filter((p) => p.status === 'success').length, 1);
  const dup = rows.find((p) => p.reference === bRef);
  assert.equal(dup.needs_refund, true); assert.match(dup.failure_reason, /Duplicate payment/);
  const admin = await agentAs('admin');
  const list = await admin.agent.get('/api/admin/payments?status=needs_refund');
  assert.ok(list.body.rows.some((p) => p.reference === bRef));
  const sa = await agentAs('super_admin');
  const pid = list.body.rows.find((p) => p.reference === bRef).id;
  assert.equal((await admin.agent.post(`/api/admin/payments/${pid}/mark-refunded`).send({})).status, 403);
  assert.equal((await sa.agent.post(`/api/admin/payments/${pid}/mark-refunded`).send({})).status, 200);
});

test('webhooks for unknown references or other events are acknowledged and ignored', async () => {
  ps.txs.set('UNKNOWN-REF-1', { id: 5, status: 'success', reference: 'UNKNOWN-REF-1', amount: 100, currency: 'NGN' });
  assert.equal((await sendWebhook({ event: 'charge.success', data: { id: 5, reference: 'UNKNOWN-REF-1' } })).status, 200);
  assert.equal((await sendWebhook({ event: 'transfer.success', data: { id: 6, reference: 'T1' } })).status, 200);
  assert.equal((await sendWebhook({ nope: true })).status, 400, 'malformed but signed');
});

test('Super Admin can record a manual payment (audited); other roles cannot', async () => {
  const sa = await agentAs('super_admin');
  const admin = await agentAs('admin');
  const o = await placeOrder();
  const body = { method: 'bank_transfer', reference: 'BANK-123', note: 'Seen in the business account today', amountKobo: 1 };
  assert.equal((await admin.agent.post(`/api/admin/orders/${o.id}/manual-payment`).send(body)).status, 403);
  assert.equal((await sa.agent.post(`/api/admin/orders/${o.id}/manual-payment`).send({ method: 'cheque', note: 'x y z' })).status, 400);
  const res = await sa.agent.post(`/api/admin/orders/${o.id}/manual-payment`).send(body);
  assert.equal(res.status, 200);
  assert.equal(res.body.order.status, 'payment_confirmed');
  const [p] = await payments(o.id);
  assert.deepEqual([p.status, p.amount_kobo], ['success', PRICE_KOBO], 'amount is the booked price, not anything sent');
  const log = (await pool.query("SELECT user_id, metadata FROM audit_logs WHERE action = 'payment.manual_recorded'")).rows[0];
  assert.equal(log.user_id, sa.user.id); assert.equal(log.metadata.reference, 'BANK-123');
  assert.equal((await sa.agent.post(`/api/admin/orders/${o.id}/manual-payment`).send(body)).status, 409);
  assert.equal((await anon().post('/api/payments/init').send({ trackingNumber: o.trackingNumber, email: 'a@example.com' })).status, 409);
});

test('a paid booking that is cancelled needs a refund, which Super Admin marks as done', async () => {
  const sa = await agentAs('super_admin');
  const o = await placeOrder();
  await sendWebhook(chargeSuccess(ps.pay((await startPayment(o.trackingNumber)).reference)));
  await sa.agent.post(`/api/admin/orders/${o.id}/cancel`).send({ reason: 'Customer no longer needs it' });
  assert.equal((await order(o.id)).payment_status, 'refund_required');
  const r = await sa.agent.post(`/api/admin/orders/${o.id}/mark-refunded`).send({});
  assert.equal(r.status, 200); assert.equal(r.body.order.paymentStatus, 'refunded');
  assert.equal((await sa.agent.post(`/api/admin/orders/${o.id}/mark-refunded`).send({})).status, 400);
});
