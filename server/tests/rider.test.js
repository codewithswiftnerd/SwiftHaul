import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, anon, pool, seedPricing, placeOrder, settleBackground } from './helpers.js';

before(async () => { await resetDb(); await seedPricing(); });
after(async () => { await settleBackground(); await closeDb(); });

/** A signed-in rider with a riders row. */
async function riderAgent(name) {
  const r = await agentAs('rider', { fullName: name });
  r.riderId = (await pool.query('INSERT INTO riders(user_id) VALUES($1) RETURNING id', [r.user.id])).rows[0].id;
  return r;
}
/** A paid, approved booking assigned to the rider. */
async function assignedTo(sa, rider, over) {
  const o = await placeOrder(over);
  await pool.query("UPDATE orders SET status = 'payment_confirmed', payment_status = 'paid' WHERE id = $1", [o.id]);
  await sa.agent.post(`/api/admin/orders/${o.id}/approve`).send({});
  await sa.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: rider.riderId });
  return o;
}

test('riders see only their own deliveries, with contacts they can call', async () => {
  const sa = await agentAs('super_admin');
  const a = await riderAgent('Rider A');
  const b = await riderAgent('Rider B');
  const mine = await assignedTo(sa, a, { recipientName: 'Recipient Person', recipientPhone: '0809 111 2222' });
  const theirs = await assignedTo(sa, b);
  const unassigned = await placeOrder();

  const list = await a.agent.get('/api/rider/deliveries');
  assert.deepEqual(list.body.rows.map((r) => r.id), [mine.id]);
  const d = (await a.agent.get(`/api/rider/deliveries/${mine.id}`)).body.delivery;
  assert.equal(d.customer.phone, '+2348031234567');
  assert.deepEqual(d.recipient, { name: 'Recipient Person', phone: '+2348091112222' });
  assert.deepEqual(d.nextSteps.map((s) => s.status), ['picked_up', 'delivery_failed']);

  for (const other of [theirs.id, unassigned.id, 999999]) {
    assert.equal((await a.agent.get(`/api/rider/deliveries/${other}`)).status, 404, `read ${other}`);
    assert.equal((await a.agent.post(`/api/rider/deliveries/${other}/status`).send({ status: 'picked_up' })).status, 404, `update ${other}`);
  }
  assert.equal((await pool.query('SELECT status FROM orders WHERE id = $1', [theirs.id])).rows[0].status, 'awaiting_pickup', "other rider's delivery untouched");
});

test('riders move a delivery step by step to Delivered; every step appears on public tracking and is SMS-logged', async () => {
  const sa = await agentAs('super_admin');
  const r = await riderAgent('Rider Steps');
  const o = await assignedTo(sa, r);
  const step = (status, extra = {}) => r.agent.post(`/api/rider/deliveries/${o.id}/status`).send({ status, ...extra });

  assert.equal((await step('delivered', { confirmDelivered: true })).body.code, 'invalid_transition', 'cannot skip steps');
  for (const s of ['picked_up', 'in_transit', 'arrived_at_destination', 'out_for_delivery']) assert.equal((await step(s)).status, 200, s);
  assert.equal((await step('delivered')).body.code, 'confirmation_required', 'Delivered needs an explicit confirmation');
  const done = await step('delivered', { confirmDelivered: true });
  assert.equal(done.status, 200);
  assert.equal(done.body.delivery.nextSteps.length, 0);

  const pub = (await anon().get(`/api/track/${o.trackingNumber}`)).body;
  assert.deepEqual(pub.events.map((e) => e.status).slice(-5), ['picked_up', 'in_transit', 'arrived_at_destination', 'out_for_delivery', 'delivered']);
  assert.ok(!JSON.stringify(pub).includes('Rider Steps'), 'rider name is not public');
  await settleBackground();
  const sms = (await pool.query('SELECT event FROM notifications WHERE order_id = $1 ORDER BY id', [o.id])).rows.map((x) => x.event);
  assert.deepEqual(sms, ['booking_received', 'booking_approved', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered'], 'arrived_at_destination and awaiting_pickup have no SMS');
  const hist = await r.agent.get('/api/rider/deliveries?scope=history');
  assert.ok(hist.body.rows.some((x) => x.id === o.id));
  assert.equal((await r.agent.get('/api/rider/dashboard')).body.deliveredTotal, 1);
  assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE action = 'rider.status_changed' AND user_id = $1", [r.user.id])).rowCount);
});

test('reporting a failed delivery needs a reason; after that only staff can retry', async () => {
  const sa = await agentAs('super_admin');
  const r = await riderAgent('Rider Fail');
  const o = await assignedTo(sa, r);
  assert.equal((await r.agent.post(`/api/rider/deliveries/${o.id}/status`).send({ status: 'delivery_failed' })).body.code, 'reason_required');
  const res = await r.agent.post(`/api/rider/deliveries/${o.id}/status`).send({ status: 'delivery_failed', note: 'Nobody at the pickup address' });
  assert.equal(res.status, 200);
  assert.equal((await anon().get(`/api/track/${o.trackingNumber}`)).body.events.at(-1).note, 'Nobody at the pickup address');
  assert.equal((await r.agent.post(`/api/rider/deliveries/${o.id}/status`).send({ status: 'out_for_delivery' })).body.code, 'invalid_transition');
});

test('a rider loses access as soon as the delivery is reassigned', async () => {
  const sa = await agentAs('super_admin');
  const a = await riderAgent('Rider Old');
  const b = await riderAgent('Rider New');
  const o = await assignedTo(sa, a);
  assert.equal((await a.agent.get(`/api/rider/deliveries/${o.id}`)).status, 200);
  await sa.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: b.riderId });
  assert.equal((await a.agent.get(`/api/rider/deliveries/${o.id}`)).status, 404);
  assert.equal((await a.agent.post(`/api/rider/deliveries/${o.id}/status`).send({ status: 'picked_up' })).status, 404);
  assert.equal((await b.agent.post(`/api/rider/deliveries/${o.id}/status`).send({ status: 'picked_up' })).status, 200);
});

test('staff cannot use rider endpoints and riders cannot use staff endpoints', async () => {
  const disp = await agentAs('dispatcher');
  assert.equal((await disp.agent.get('/api/rider/deliveries')).status, 403);
  const r = await riderAgent('Rider X');
  assert.equal((await r.agent.get('/api/admin/dispatch')).status, 403);
  assert.equal((await r.agent.post('/api/admin/orders/1/assign').send({ riderId: r.riderId })).status, 403);
  assert.equal((await anon().get('/api/rider/deliveries')).status, 401);
  const noProfile = await agentAs('rider');
  assert.equal((await noProfile.agent.get('/api/rider/deliveries')).status, 404, 'rider account without a riders row gets a clear message');
});
