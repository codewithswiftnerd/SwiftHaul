// The whole journey through the HTTP API, the way the browser apps use it:
// staff set up pricing -> customer quotes, books and pays (mocked Paystack, signed webhook) -> admin approves ->
// dispatcher assigns -> rider delivers -> public tracking shows every step -> an SMS record exists for each event.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, anon, pool, installMockPaystack, sendWebhook, chargeSuccess, settleBackground } from './helpers.js';
import { setSmsProvider } from '../src/integrations/sms.js';

const sent = [];
before(async () => {
  await resetDb();
  setSmsProvider({ name: 'mock', configured: true, async send(m) { sent.push(m); return { ref: `m${sent.length}` }; } });
});
after(async () => { await settleBackground(); setSmsProvider(null); await closeDb(); });

test('full journey: quote, book, pay, approve, assign, deliver, track, SMS', async () => {
  const ps = installMockPaystack();
  const sa = await agentAs('super_admin');
  const admin = await agentAs('admin');
  const dispatcher = await agentAs('dispatcher');

  // 1. Super Admin sets up pricing in the admin screens (the system starts empty).
  const from = (await sa.agent.post('/api/admin/pricing/locations').send({ name: 'Journey Pickup', serviceArea: 'Port Harcourt' })).body.location;
  const to = (await sa.agent.post('/api/admin/pricing/locations').send({ name: 'Journey Drop', serviceArea: 'Lagos' })).body.location;
  const cat = (await sa.agent.post('/api/admin/pricing/categories').send({ name: 'Journey Parcel' })).body.category;
  const route = (await sa.agent.post('/api/admin/pricing/routes').send({ originLocationId: from.id, destinationLocationId: to.id })).body.route;
  assert.equal((await sa.agent.put(`/api/admin/pricing/routes/${route.id}/prices/${cat.id}`).send({ priceKobo: 1234500 })).status, 200);

  // 2. Super Admin registers a rider (user + riders row).
  const riderReg = await sa.agent.post('/api/admin/riders').send({ email: 'journey.rider@kanzy.test', fullName: 'Journey Rider', phone: '0803 000 0001', password: 'rider-journey-pass' });
  assert.equal(riderReg.status, 201);
  const supertest = (await import('supertest')).default;
  const { app } = await import('./helpers.js');
  const rider = supertest.agent(app);
  assert.equal((await rider.post('/api/auth/login').send({ email: 'journey.rider@kanzy.test', password: 'rider-journey-pass' })).status, 200);

  // 3. Customer: options -> quote -> book (a tampered price is ignored).
  const opts = (await anon().get('/api/pricing/options')).body;
  assert.ok(opts.routes.some((r) => r.pickupLocationId === from.id && r.destinationLocationId === to.id));
  const ids = { pickupLocationId: from.id, destinationLocationId: to.id, parcelCategoryId: cat.id };
  const quote = (await anon().post('/api/pricing/quote').send({ ...ids, priceKobo: 100 })).body.quote;
  assert.equal(quote.priceKobo, 1234500); assert.equal(quote.kind, 'Port Harcourt to Lagos');
  const booking = await anon().post('/api/orders').set('Idempotency-Key', 'journey-1').send({
    ...ids, fullName: 'Journey Customer', phone: '0803 555 0000', email: 'journey@example.com', pickupAddress: '1 Start Road',
    destinationAddress: '2 End Street', recipientName: 'Journey Recipient', recipientPhone: '0809 555 0000', parcelDescription: 'Documents', priceKobo: 1, price: 1,
  });
  assert.equal(booking.status, 201);
  const code = booking.body.trackingNumber;
  assert.equal(booking.body.priceKobo, 1234500, 'price tampering ignored');
  const orderId = (await pool.query('SELECT id FROM orders WHERE tracking_number = $1', [code])).rows[0].id;

  // 4. Customer pays: init -> Paystack checkout (mock) -> signed webhook -> callback page shows the result.
  assert.equal((await admin.agent.post(`/api/admin/orders/${orderId}/approve`).send({})).body.code, 'not_approvable', 'cannot approve before payment');
  const init = await anon().post('/api/payments/init').send({ trackingNumber: code, email: 'journey@example.com', amount: 1 });
  assert.equal(ps.calls.initialize.at(-1).amountKobo, 1234500);
  const tx = ps.pay(init.body.reference);
  assert.equal((await sendWebhook(chargeSuccess(tx))).status, 200);
  assert.equal((await sendWebhook(chargeSuccess(tx))).body.duplicate, true, 'Paystack retry is harmless');
  assert.equal((await anon().get(`/api/payments/verify/${init.body.reference}`)).body.status, 'success');

  // 5. Admin approves; dispatcher sees it first in the queue (unassigned) and assigns the rider.
  assert.equal((await admin.agent.post(`/api/admin/orders/${orderId}/approve`).send({ note: 'Approved' })).status, 200);
  const queue = (await dispatcher.agent.get('/api/admin/dispatch')).body;
  assert.equal(queue.rows[0].id, orderId);
  const riderId = queue.riders.find((r) => r.fullName === 'Journey Rider').id;
  assert.equal((await dispatcher.agent.post(`/api/admin/orders/${orderId}/assign`).send({ riderId })).body.order.status, 'awaiting_pickup');

  // 6. Rider works the delivery to the end.
  const mine = (await rider.get('/api/rider/deliveries')).body.rows;
  assert.deepEqual(mine.map((d) => d.trackingNumber), [code]);
  for (const status of ['picked_up', 'in_transit', 'arrived_at_destination', 'out_for_delivery']) {
    assert.equal((await rider.post(`/api/rider/deliveries/${orderId}/status`).send({ status })).status, 200, status);
  }
  assert.equal((await rider.post(`/api/rider/deliveries/${orderId}/status`).send({ status: 'delivered', confirmDelivered: true, note: 'Handed to recipient' })).status, 200);

  // 7. Public tracking shows every step, in order, without personal data.
  const pub = (await anon().get(`/api/track/${code.toLowerCase()}`)).body;
  assert.deepEqual(pub.events.map((e) => e.status), ['booking_received', 'payment_confirmed', 'booking_approved', 'awaiting_pickup', 'picked_up',
    'in_transit', 'arrived_at_destination', 'out_for_delivery', 'delivered']);
  assert.equal(pub.statusLabel, 'Delivered');
  assert.ok(!/Journey (Customer|Recipient|Rider)|5550000|journey@example/.test(JSON.stringify(pub)));

  // 8. SMS: one record per notifiable event, all sent through the provider after their transactions committed.
  await settleBackground();
  const sms = (await pool.query('SELECT event, status FROM notifications WHERE order_id = $1 ORDER BY id', [orderId])).rows;
  assert.deepEqual(sms.map((s) => s.event), ['booking_received', 'payment_confirmed', 'booking_approved', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered']);
  assert.ok(sms.every((s) => s.status === 'sent'));
  assert.ok(sent.every((m) => m.to === '+2348035550000'));

  // 9. The audit trail covers the money and the decisions.
  const actions = (await pool.query('SELECT DISTINCT action FROM audit_logs')).rows.map((r) => r.action);
  for (const a of ['pricing.price_changed', 'rider.created', 'payment.initialized', 'payment.succeeded', 'order.approved', 'order.assigned', 'rider.status_changed']) {
    assert.ok(actions.includes(a), a);
  }
  const order = (await sa.agent.get(`/api/admin/orders/${orderId}`)).body.order;
  assert.deepEqual([order.status, order.paymentStatus, order.priceKobo, order.priceSnapshot.priceKobo], ['delivered', 'paid', 1234500, 1234500]);
});
