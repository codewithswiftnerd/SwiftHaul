import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, pool, seedPricing, placeOrder, settleBackground } from './helpers.js';
import { setSmsProvider, createTermiiProvider } from '../src/integrations/sms.js';

before(async () => { await resetDb(); await seedPricing(); });
afterEach(async () => { await settleBackground(); setSmsProvider(null); });
after(async () => { await settleBackground(); await closeDb(); });

const smsFor = async (orderId) => (await pool.query('SELECT event, status, provider, provider_ref, error, recipient, body FROM notifications WHERE order_id = $1 ORDER BY id', [orderId])).rows;

test('with no provider configured, messages are logged as skipped and never as sent', async () => {
  const o = await placeOrder();
  await settleBackground();
  const [n] = await smsFor(o.id);
  assert.deepEqual([n.event, n.status, n.provider], ['booking_received', 'skipped', 'none']);
  assert.match(n.error, /No SMS provider configured/);
  assert.equal(n.recipient, '+2348031234567');
});

test('a configured provider sends; the message uses the business name and tracking link from settings', async () => {
  const sent = [];
  setSmsProvider({ name: 'mock', configured: true, async send(m) { sent.push(m); return { ref: `mock-${sent.length}` }; } });
  const o = await placeOrder();
  await settleBackground();
  const [n] = await smsFor(o.id);
  assert.deepEqual([n.status, n.provider, n.provider_ref], ['sent', 'mock', 'mock-1']);
  assert.match(sent[0].body, /^Bluecrest Logistics: booking BC-/);
  assert.match(sent[0].body, new RegExp(`/track\\?code=${o.trackingNumber}`));
});

test('a failing SMS provider never breaks the booking or status change, and the failure is logged', async () => {
  setSmsProvider({ name: 'mock', configured: true, async send() { throw new Error('Gateway down'); } });
  const o = await placeOrder();
  assert.ok(o.trackingNumber, 'booking still succeeded');
  const sa = await agentAs('super_admin');
  await pool.query("UPDATE orders SET status = 'payment_confirmed', payment_status = 'paid' WHERE id = $1", [o.id]);
  const res = await sa.agent.post(`/api/admin/orders/${o.id}/approve`).send({});
  assert.equal(res.status, 200, 'approval still succeeded');
  await settleBackground();
  const rows = await smsFor(o.id);
  assert.deepEqual(rows.map((r) => [r.event, r.status]), [['booking_received', 'failed'], ['booking_approved', 'failed']]);
  assert.match(rows[0].error, /Gateway down/);
});

test('notification settings are respected', async () => {
  const sent = [];
  setSmsProvider({ name: 'mock', configured: true, async send(m) { sent.push(m); return { ref: 'x' }; } });
  const sa = await agentAs('super_admin');
  const current = (await sa.agent.get('/api/admin/settings')).body.notifications;
  await sa.agent.put('/api/admin/settings/notifications').send({ ...current, events: { ...current.events, booking_received: false } });
  const a = await placeOrder(); await settleBackground();
  assert.deepEqual((await smsFor(a.id)).map((r) => r.status), ['skipped']);
  await sa.agent.put('/api/admin/settings/notifications').send({ ...current, smsEnabled: false });
  const b = await placeOrder(); await settleBackground();
  assert.match((await smsFor(b.id))[0].error, /switched off in Settings/);
  assert.equal(sent.length, 0);
  await sa.agent.put('/api/admin/settings/notifications').send(current);
});

test('admins can read the notification log; dispatchers and riders cannot', async () => {
  const admin = await agentAs('admin');
  const res = await admin.agent.get('/api/admin/notifications?status=skipped');
  assert.equal(res.status, 200);
  assert.ok(res.body.rows.length >= 1);
  assert.ok(res.body.rows.every((r) => r.status === 'skipped'));
  assert.equal((await (await agentAs('dispatcher')).agent.get('/api/admin/notifications')).status, 403);
  assert.equal((await (await agentAs('rider')).agent.get('/api/admin/notifications')).status, 403);
});

test('Termii adapter sends the documented request shape and reports errors', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ code: 'ok', message_id: '9122821270554876574', message: 'Successfully Sent' }) }; };
  const termii = createTermiiProvider({ apiKey: 'test-key', senderId: 'Kanzy', baseUrl: 'https://termii.example', channel: 'dnd', fetchImpl });
  const r = await termii.send({ to: '+2348031234567', body: 'Hello' });
  assert.equal(r.ref, '9122821270554876574');
  assert.equal(calls[0].url, 'https://termii.example/api/sms/send');
  assert.deepEqual(calls[0].body, { api_key: 'test-key', to: '2348031234567', from: 'Kanzy', sms: 'Hello', type: 'plain', channel: 'dnd' });
  const bad = createTermiiProvider({ apiKey: 'k', senderId: 'Kanzy', baseUrl: 'https://termii.example', fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ message: 'Invalid API key' }) }) });
  await assert.rejects(bad.send({ to: '+2348031234567', body: 'x' }), /Invalid API key/);
});
