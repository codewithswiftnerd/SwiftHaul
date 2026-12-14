import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, anon, booking, pool, seedPricing, PRICE_KOBO } from './helpers.js';

before(async () => { await resetDb(); await seedPricing(); });
after(closeDb);

const place = async (over, key) => {
  const r = anon().post('/api/orders'); if (key) r.set('Idempotency-Key', key);
  return r.send(booking(over));
};
const moveTo = async (orderId, status) => pool.query('UPDATE orders SET status = $2 WHERE id = $1', [orderId, status]);

test('booking creates a customer, an order, a tracking number and the first tracking event', async () => {
  const res = await place();
  assert.equal(res.status, 201);
  assert.match(res.body.trackingNumber, /^BC-[A-Z2-9]{6}$/);
  const { rows } = await pool.query('SELECT o.status, c.phone FROM orders o JOIN customers c ON c.id=o.customer_id WHERE tracking_number=$1', [res.body.trackingNumber]);
  assert.equal(rows[0].status, 'booking_received');
  assert.equal(rows[0].phone, '+2348031234567');
  const ev = await pool.query('SELECT previous_status, new_status FROM tracking_events te JOIN orders o ON o.id=te.order_id WHERE o.tracking_number=$1', [res.body.trackingNumber]);
  assert.deepEqual(ev.rows, [{ previous_status: null, new_status: 'booking_received' }]);
});

test('repeating a booking with the same Idempotency-Key returns the same order', async () => {
  const a = await place({ fullName: 'Idem Potent' }, 'key-123');
  const b = await place({ fullName: 'Idem Potent' }, 'key-123');
  assert.equal(a.status, 201); assert.equal(b.status, 200);
  assert.equal(a.body.trackingNumber, b.body.trackingNumber);
  const n = await pool.query("SELECT COUNT(*) AS n FROM orders WHERE idempotency_key = 'key-123'");
  assert.equal(n.rows[0].n, 1);
});

test('booking validates input on the server', async () => {
  assert.equal((await place({ phone: '12345' })).status, 400);
  assert.equal((await place({ fullName: '' })).status, 400);
  assert.equal((await place({ email: 'not-an-email' })).status, 400);
  assert.equal((await place({ website: 'http://spam' })).status, 400, 'honeypot');
  assert.equal((await place({ price: 1, priceKobo: 1 })).status, 201, 'unknown fields such as a client-sent price are ignored');
  const row = (await pool.query('SELECT price_kobo FROM orders ORDER BY id DESC LIMIT 1')).rows[0];
  assert.equal(row.price_kobo, PRICE_KOBO, 'customers can never set a price: it always comes from the pricing table');
});

test('public tracking shows the timeline but no personal details', async () => {
  const { body } = await place({ fullName: 'Secret Name', phone: '08099887766', email: 'secret@example.com', instructions: 'gate code 1234' });
  const res = await anon().get(`/api/track/${body.trackingNumber.toLowerCase()}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.statusLabel, 'Booking received');
  assert.equal(res.body.events.length, 1);
  const raw = JSON.stringify(res.body);
  for (const secret of ['Secret Name', '8099887766', 'secret@example.com', '1234']) assert.ok(!raw.includes(secret), `leaked ${secret}`);
  assert.equal((await anon().get('/api/track/BC-ZZZZZZ')).status, 404);
});

test('status changes follow the state machine and are recorded with previous status, user and note', async () => {
  const sa = await agentAs('super_admin');
  const { body } = await place();
  const id = (await pool.query('SELECT id FROM orders WHERE tracking_number=$1', [body.trackingNumber])).rows[0].id;
  const jump = await sa.agent.post(`/api/admin/orders/${id}/status`).send({ status: 'delivered' });
  assert.equal(jump.status, 400); assert.equal(jump.body.code, 'invalid_transition');
  const approveUnpaid = await sa.agent.post(`/api/admin/orders/${id}/status`).send({ status: 'booking_approved' });
  assert.equal(approveUnpaid.status, 400, 'cannot approve before payment is confirmed');
  const manualPay = await sa.agent.post(`/api/admin/orders/${id}/status`).send({ status: 'payment_confirmed' });
  assert.equal(manualPay.body.code, 'system_only_status', 'people cannot fake a payment from the status menu');

  await moveTo(id, 'payment_confirmed'); // stands in for a verified payment (Phase 3)
  const ok = await sa.agent.post(`/api/admin/orders/${id}/status`).send({ status: 'booking_approved', note: 'Looks good' });
  assert.equal(ok.status, 200);
  const last = ok.body.order.events.at(-1);
  assert.deepEqual([last.previous, last.status, last.note, last.by], ['payment_confirmed', 'booking_approved', 'Looks good', 'Test super_admin']);
  const pub = await anon().get(`/api/track/${body.trackingNumber}`);
  assert.equal(pub.body.status, 'booking_approved');
  assert.ok(!JSON.stringify(pub.body).includes('Test super_admin'), 'staff names are not public');
});

test('cancelling needs a reason, and cancelling a paid order flags a refund', async () => {
  const sa = await agentAs('super_admin');
  const { body } = await place();
  const id = (await pool.query('SELECT id FROM orders WHERE tracking_number=$1', [body.trackingNumber])).rows[0].id;
  await pool.query("UPDATE orders SET status='payment_confirmed', payment_status='paid' WHERE id=$1", [id]);
  assert.equal((await sa.agent.post(`/api/admin/orders/${id}/status`).send({ status: 'cancelled' })).status, 400);
  const res = await sa.agent.post(`/api/admin/orders/${id}/status`).send({ status: 'cancelled', note: 'Customer asked' });
  assert.equal(res.status, 200);
  assert.equal(res.body.order.paymentStatus, 'refund_required');
});

test('dispatchers see only approved bookings and cannot approve or cancel', async () => {
  const sa = await agentAs('super_admin');
  const disp = await agentAs('dispatcher');
  const a = (await place({ fullName: 'Unpaid Person' })).body.trackingNumber;
  const b = (await place({ fullName: 'Approved Person' })).body.trackingNumber;
  const idOf = async (t) => (await pool.query('SELECT id FROM orders WHERE tracking_number=$1', [t])).rows[0].id;
  await moveTo(await idOf(b), 'booking_approved');
  const list = await disp.agent.get('/api/admin/orders?pageSize=100');
  const codes = list.body.rows.map((r) => r.trackingNumber);
  assert.ok(codes.includes(b)); assert.ok(!codes.includes(a));
  assert.equal((await disp.agent.get(`/api/admin/orders/${await idOf(a)}`)).status, 404);
  assert.equal((await disp.agent.post(`/api/admin/orders/${await idOf(b)}/status`).send({ status: 'cancelled', note: 'x' })).status, 403);
  assert.equal((await disp.agent.post(`/api/admin/orders/${await idOf(b)}/status`).send({ status: 'awaiting_pickup' })).status, 200);
  assert.equal((await disp.agent.post(`/api/admin/orders/${await idOf(a)}/status`).send({ status: 'cancelled', note: 'x' })).status, 403);
  assert.ok(sa);
});

test('order search and filters work', async () => {
  const sa = await agentAs('super_admin');
  const t = (await place({ fullName: 'Zebedee Findme' })).body.trackingNumber;
  assert.equal((await sa.agent.get('/api/admin/orders?q=Zebedee')).body.rows[0].trackingNumber, t);
  assert.equal((await sa.agent.get(`/api/admin/orders?q=${t}`)).body.total, 1);
  assert.equal((await sa.agent.get('/api/admin/orders?status=delivered')).body.total, 0);
  assert.equal((await sa.agent.get('/api/admin/orders?status=bogus')).status, 400);
  assert.equal((await sa.agent.get("/api/admin/orders?q=%25%27%3B--")).status, 200, 'special characters are safe');
});

test('dashboard stats count real data', async () => {
  const sa = await agentAs('admin');
  const s = (await sa.agent.get('/api/admin/dashboard/stats')).body;
  assert.ok(s.totalBookings >= 1);
  assert.equal(typeof s.paymentsReceivedKobo, 'number');
});
