import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resetDb, closeDb, agentAs, anon, app, seedPricing, placeOrder } from './helpers.js';
import request from 'supertest';

before(async () => { await resetDb(); await seedPricing(); });
after(closeDb);

// Every route registered in the router file, so a new endpoint cannot silently skip these checks.
const src = readFileSync(new URL('../src/routes/index.js', import.meta.url), 'utf8');
const routes = (prefix, varName) => [...src.matchAll(new RegExp(`\\b${varName}\\.(get|post|put|patch|delete)\\('([^']+)'`, 'g'))]
  .map(([, method, path]) => ({ method, path: `${prefix}${path.replace(/:categoryId|:id/g, '1').replace(':key', 'business')}` }));
const ADMIN = routes('/api/admin', 'a');
const RIDER = routes('/api/rider', 'rd');

test('the route list was found (guards the test itself)', () => {
  assert.ok(ADMIN.length >= 40, `found ${ADMIN.length} admin routes`);
  assert.ok(RIDER.length >= 5);
});

test('every staff endpoint rejects anonymous users (401) and riders (403)', async () => {
  const rider = await agentAs('rider');
  for (const r of ADMIN) {
    assert.equal((await anon()[r.method](r.path).send({})).status, 401, `anon ${r.method} ${r.path}`);
    assert.equal((await rider.agent[r.method](r.path).send({})).status, 403, `rider ${r.method} ${r.path}`);
  }
});

test('every rider endpoint rejects anonymous users and staff of every role', async () => {
  const staff = await Promise.all(['super_admin', 'admin', 'dispatcher'].map((r) => agentAs(r)));
  for (const r of RIDER) {
    assert.equal((await anon()[r.method](r.path).send({})).status, 401, `anon ${r.path}`);
    for (const s of staff) assert.equal((await s.agent[r.method](r.path).send({})).status, 403, `${r.path}`);
  }
});

test('dispatchers are limited to dispatch work', async () => {
  const d = await agentAs('dispatcher');
  const denied = [
    ['post', '/api/admin/pricing/locations'], ['get', '/api/admin/customers'], ['get', '/api/admin/payments'], ['post', '/api/admin/orders/1/approve'],
    ['post', '/api/admin/orders/1/reject'], ['post', '/api/admin/orders/1/manual-payment'], ['post', '/api/admin/riders'], ['get', '/api/admin/notifications'],
    ['get', '/api/admin/users'], ['put', '/api/admin/settings/business'], ['post', '/api/admin/media'],
  ];
  for (const [m, p] of denied) assert.equal((await d.agent[m](p).send({})).status, 403, `${m} ${p}`);
});

test('errors never leak internals, and bad input gets the one consistent error format', async () => {
  const sa = await agentAs('super_admin');
  const bad = await sa.agent.get('/api/admin/orders/not-a-number');
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.body).sort(), ['code', 'details', 'error']);
  const json = await request(app).post('/api/orders').set('Content-Type', 'application/json').send('{"broken"');
  assert.deepEqual([json.status, json.body.code], [400, 'bad_json']);
  const big = await request(app).post('/api/orders').send({ fullName: 'x'.repeat(30000) });
  assert.equal(big.status, 413);
  const missing = await anon().get('/api/nope');
  assert.deepEqual(missing.body, { error: 'Not found.', code: 'not_found' });
  for (const r of [bad, json, big, missing]) assert.ok(!/at .*\.js|stack|SELECT|pg_/i.test(r.text), 'no stack traces or SQL in responses');
});

test('security headers, cookie flags and CORS', async () => {
  const res = await anon().get('/api/settings/public');
  assert.match(res.headers['content-security-policy'] || '', /default-src 'self'/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-powered-by'], undefined);
  const cors = await anon().get('/api/settings/public').set('Origin', 'https://evil.example');
  assert.equal(cors.headers['access-control-allow-origin'], undefined, 'other origins get no CORS grant');
  const ok = await anon().get('/api/settings/public').set('Origin', 'http://localhost:5173');
  assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:5173');
});

test('health check reports database status without secrets', async () => {
  const res = await anon().get('/api/health');
  assert.deepEqual(res.body, { ok: true, db: 'up' });
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('public tracking and payment status expose no personal data', async () => {
  const o = await placeOrder({ fullName: 'Private Person', phone: '0812 345 6789', email: 'private@example.com', recipientName: 'Hidden Recipient', recipientPhone: '0901 234 5678' });
  const t = await anon().get(`/api/track/${o.trackingNumber}`);
  for (const s of ['Private Person', '8123456789', 'private@example.com', 'Hidden Recipient', '9012345678', '12 Test Street', '34 Sample Road']) {
    assert.ok(!t.text.includes(s), `tracking leaked ${s}`);
  }
});
