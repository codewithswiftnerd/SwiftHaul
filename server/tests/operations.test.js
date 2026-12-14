import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, anon, pool, seedPricing, placeOrder, makeRider, PASSWORD } from './helpers.js';

before(async () => { await resetDb(); await seedPricing(); });
after(closeDb);

const markPaid = (id) => pool.query("UPDATE orders SET status = 'payment_confirmed', payment_status = 'paid' WHERE id = $1", [id]);
const statusOf = async (id) => (await pool.query('SELECT status, payment_status, closed_kind, closed_reason FROM orders WHERE id = $1', [id])).rows[0];

test('approval is blocked until payment is confirmed, then works and is audited', async () => {
  const sa = await agentAs('super_admin');
  const o = await placeOrder();
  const early = await sa.agent.post(`/api/admin/orders/${o.id}/approve`).send({});
  assert.equal(early.status, 400); assert.equal(early.body.code, 'not_approvable');
  await markPaid(o.id);
  const ok = await sa.agent.post(`/api/admin/orders/${o.id}/approve`).send({ note: 'All good' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.order.status, 'booking_approved');
  assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE action = 'order.approved' AND entity_id = $1", [String(o.id)])).rowCount);
  const disp = await agentAs('dispatcher');
  assert.equal((await disp.agent.post(`/api/admin/orders/${o.id}/approve`).send({})).status, 403);
});

test('reject needs a reason, only applies before approval, and records why', async () => {
  const admin = await agentAs('admin');
  const o = await placeOrder();
  assert.equal((await admin.agent.post(`/api/admin/orders/${o.id}/reject`).send({})).status, 400);
  const r = await admin.agent.post(`/api/admin/orders/${o.id}/reject`).send({ reason: 'Prohibited item' });
  assert.equal(r.status, 200);
  assert.deepEqual(await statusOf(o.id), { status: 'cancelled', payment_status: 'unpaid', closed_kind: 'rejected', closed_reason: 'Prohibited item' });
  assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE action = 'order.rejected'")).rowCount);

  const paid = await placeOrder(); await markPaid(paid.id);
  await admin.agent.post(`/api/admin/orders/${paid.id}/approve`).send({});
  const late = await admin.agent.post(`/api/admin/orders/${paid.id}/reject`).send({ reason: 'Too late' });
  assert.equal(late.body.code, 'not_rejectable');
});

test('assigning a rider: dispatcher can do it, booking moves to awaiting pickup, reassign releases the old rider', async () => {
  const sa = await agentAs('super_admin');
  const disp = await agentAs('dispatcher');
  const admin = await agentAs('admin');
  const r1 = await makeRider({ fullName: 'Rider One' });
  const r2 = await makeRider({ fullName: 'Rider Two' });
  const o = await placeOrder();

  assert.equal((await disp.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: r1.riderId })).status, 404, 'dispatcher cannot see unpaid bookings');
  assert.equal((await sa.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: r1.riderId })).body.code, 'not_assignable');
  await markPaid(o.id); await sa.agent.post(`/api/admin/orders/${o.id}/approve`).send({});

  assert.equal((await admin.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: r1.riderId })).status, 403, 'admin role lacks orders.assign by default');
  const a1 = await disp.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: r1.riderId });
  assert.equal(a1.status, 200);
  assert.equal(a1.body.order.status, 'awaiting_pickup');
  assert.equal(a1.body.order.assignment.rider_name, 'Rider One');
  assert.equal((await disp.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: r1.riderId })).body.code, 'already_assigned');

  const a2 = await disp.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: r2.riderId });
  assert.equal(a2.body.order.assignment.rider_name, 'Rider Two');
  const rows = (await pool.query('SELECT rider_id, is_current, released_at FROM delivery_assignments WHERE order_id = $1 ORDER BY id', [o.id])).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].is_current, false); assert.ok(rows[0].released_at);
  assert.equal(rows[1].is_current, true);
  assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE action = 'order.reassigned'")).rowCount);
  // (payment_confirmed was set directly in SQL by markPaid, so it has no tracking event here)
  const events = (await anon().get(`/api/track/${o.trackingNumber}`)).body.events.map((e) => e.status);
  assert.deepEqual(events, ['booking_received', 'booking_approved', 'awaiting_pickup']);

  await pool.query('UPDATE users SET is_active = false WHERE id = $1', [r1.userId]);
  assert.equal((await disp.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: r1.riderId })).body.code, 'rider_inactive');
});

test('cancelling releases the rider and flags a refund for paid bookings', async () => {
  const sa = await agentAs('super_admin');
  const r = await makeRider();
  const o = await placeOrder(); await markPaid(o.id);
  await sa.agent.post(`/api/admin/orders/${o.id}/approve`).send({});
  await sa.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: r.riderId });
  assert.equal((await sa.agent.post(`/api/admin/orders/${o.id}/cancel`).send({ reason: 'x' })).status, 400, 'reason too short');
  const c = await sa.agent.post(`/api/admin/orders/${o.id}/cancel`).send({ reason: 'Customer changed plans' });
  assert.equal(c.status, 200);
  assert.equal(c.body.order.paymentStatus, 'refund_required');
  assert.equal(c.body.order.assignment, null);
  assert.equal((await statusOf(o.id)).closed_kind, 'cancelled');
});

test('rider registration creates a user and a riders row together; only riders.manage may do it', async () => {
  const sa = await agentAs('super_admin');
  const admin = await agentAs('admin');
  const body = { email: 'new.rider@kanzy.test', fullName: 'New Rider', phone: '0803 222 3333', password: 'rider-password-1', vehicleType: 'Motorbike', plateNumber: 'TEST-123' };
  assert.equal((await admin.agent.post('/api/admin/riders').send(body)).status, 403);
  assert.equal((await admin.agent.get('/api/admin/riders')).status, 200, 'admin can view riders');
  assert.equal((await admin.agent.get('/api/admin/riders?q=nobody&active=true')).body.total, 0);
  const res = await sa.agent.post('/api/admin/riders').send(body);
  assert.equal(res.status, 201);
  const row = (await pool.query("SELECT u.email, r.name AS role, rd.plate_number FROM users u JOIN roles r ON r.id = u.role_id JOIN riders rd ON rd.user_id = u.id WHERE u.email = 'new.rider@kanzy.test'")).rows[0];
  assert.deepEqual(row, { email: 'new.rider@kanzy.test', role: 'rider', plate_number: 'TEST-123' });
  assert.equal((await sa.agent.post('/api/admin/riders').send(body)).status, 409);
  assert.equal((await sa.agent.post('/api/admin/riders').send({ ...body, email: 'x@kanzy.test', phone: 'bad' })).status, 400);
  // a failed second insert must not leave a half-created user
  assert.equal((await pool.query("SELECT COUNT(*) AS n FROM users WHERE email = 'x@kanzy.test'")).rows[0].n, 0);
  const login = await anon().post('/api/auth/login').send({ email: body.email, password: body.password });
  assert.equal(login.body.user.role, 'rider');
});

test('a rider with active deliveries cannot be deactivated until they are reassigned; deactivation ends their session', async () => {
  const sa = await agentAs('super_admin');
  const r = await agentAs('rider');
  const riderId = (await pool.query('INSERT INTO riders(user_id) VALUES($1) RETURNING id', [r.user.id])).rows[0].id;
  const other = await makeRider();
  const o = await placeOrder(); await markPaid(o.id);
  await sa.agent.post(`/api/admin/orders/${o.id}/approve`).send({});
  await sa.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId });
  const blocked = await sa.agent.patch(`/api/admin/riders/${riderId}`).send({ isActive: false });
  assert.equal(blocked.body.code, 'rider_has_deliveries');
  const detail = await sa.agent.get(`/api/admin/riders/${riderId}`);
  assert.equal(detail.body.current.length, 1);
  await sa.agent.post(`/api/admin/orders/${o.id}/assign`).send({ riderId: other.riderId });
  assert.equal((await sa.agent.patch(`/api/admin/riders/${riderId}`).send({ isActive: false })).status, 200);
  assert.equal((await r.agent.get('/api/auth/me')).status, 401);
  const hist = await sa.agent.get(`/api/admin/riders/${riderId}`);
  assert.equal(hist.body.history.rows.length, 1, 'the reassigned delivery shows in history');
});

test('customers page lists customers with their bookings (customers.view only)', async () => {
  const admin = await agentAs('admin');
  const disp = await agentAs('dispatcher');
  await placeOrder({ fullName: 'Customer Findme', phone: '0705 111 2222' });
  const list = await admin.agent.get('/api/admin/customers?q=Findme');
  assert.equal(list.body.total, 1);
  const c = await admin.agent.get(`/api/admin/customers/${list.body.rows[0].id}`);
  assert.equal(c.body.bookings.total, 1);
  assert.equal((await disp.agent.get('/api/admin/customers')).status, 403);
});

test('dispatch queue shows approved bookings with unassigned ones first', async () => {
  const sa = await agentAs('super_admin');
  const disp = await agentAs('dispatcher');
  const r = await makeRider();
  const a = await placeOrder(); const b = await placeOrder(); const hidden = await placeOrder();
  for (const o of [a, b]) { await markPaid(o.id); await sa.agent.post(`/api/admin/orders/${o.id}/approve`).send({}); }
  await sa.agent.post(`/api/admin/orders/${a.id}/assign`).send({ riderId: r.riderId });
  const q = await disp.agent.get('/api/admin/dispatch?pageSize=100');
  assert.equal(q.status, 200);
  const ids = q.body.rows.map((x) => x.id);
  assert.ok(ids.indexOf(b.id) < ids.indexOf(a.id), 'unassigned first');
  assert.ok(!ids.includes(hidden.id), 'unpaid bookings are not in the dispatch queue');
  const firstAssigned = q.body.rows.findIndex((x) => x.riderId);
  assert.ok(q.body.rows.slice(firstAssigned).every((x) => x.riderId));
  assert.ok(q.body.riders.some((x) => x.id === r.riderId));
  assert.equal((await (await agentAs('admin')).agent.get('/api/admin/dispatch')).status, 403);
});

test('payments list is permission-gated and can show only problem payments', async () => {
  const admin = await agentAs('admin');
  const disp = await agentAs('dispatcher');
  const o = await placeOrder();
  await pool.query(`INSERT INTO payments(order_id, reference, amount_kobo, status, failure_reason) VALUES
    ($1, 'KZP-TEST-FAILED', 250000, 'failed', 'Declined'), ($1, 'KZP-TEST-INIT', 250000, 'initialized', NULL)`, [o.id]);
  const all = await admin.agent.get(`/api/admin/payments?q=${o.trackingNumber}`);
  assert.equal(all.body.total, 2);
  const problems = await admin.agent.get('/api/admin/payments?status=problems');
  assert.ok(problems.body.rows.every((p) => p.isProblem));
  assert.ok(problems.body.rows.some((p) => p.reference === 'KZP-TEST-FAILED'));
  assert.equal((await disp.agent.get('/api/admin/payments')).status, 403);
  assert.ok(PASSWORD);
});
