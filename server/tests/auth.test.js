import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, makeUser, agentAs, anon, pool, PASSWORD } from './helpers.js';

before(resetDb);
after(closeDb);

test('login sets an httpOnly session cookie and /me returns role and permissions', async () => {
  const u = await makeUser('admin');
  const agent = (await import('supertest')).default.agent((await import('./helpers.js')).app);
  const res = await agent.post('/api/auth/login').send({ email: u.email.toUpperCase(), password: PASSWORD });
  assert.equal(res.status, 200);
  const cookie = res.headers['set-cookie'].join(';');
  assert.match(cookie, /kz_session=/); assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Strict/i);
  assert.equal(res.body.token, undefined, 'token must not be in the body');
  assert.equal(res.body.user.role, 'admin');
  const me = await agent.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.ok(me.body.user.permissions.includes('orders.update_status'));
  assert.equal(me.body.user.password_hash, undefined);
});

test('wrong password and unknown email give the same generic 401', async () => {
  const u = await makeUser('admin');
  const a = await anon().post('/api/auth/login').send({ email: u.email, password: 'nope-nope-nope' });
  const b = await anon().post('/api/auth/login').send({ email: 'ghost@kanzy.test', password: 'nope-nope-nope' });
  assert.equal(a.status, 401); assert.equal(b.status, 401);
  assert.equal(a.body.error, b.body.error);
});

test('account locks after 5 failed attempts, even with the right password', async () => {
  const u = await makeUser('dispatcher');
  for (let i = 0; i < 5; i++) await anon().post('/api/auth/login').send({ email: u.email, password: 'wrong-wrong-wrong' });
  const res = await anon().post('/api/auth/login').send({ email: u.email, password: PASSWORD });
  assert.equal(res.status, 429);
});

test('protected routes reject requests with no session', async () => {
  assert.equal((await anon().get('/api/auth/me')).status, 401);
  assert.equal((await anon().get('/api/admin/orders')).status, 401);
});

test('deactivating a user ends their existing session immediately', async () => {
  const { agent, user } = await agentAs('admin');
  assert.equal((await agent.get('/api/auth/me')).status, 200);
  await pool.query('UPDATE users SET is_active = false WHERE id = $1', [user.id]);
  assert.equal((await agent.get('/api/auth/me')).status, 401);
});

test('changing password signs out other sessions but keeps this one', async () => {
  const { agent: a, user } = await agentAs('admin');
  const supertest = (await import('supertest')).default;
  const { app } = await import('./helpers.js');
  const other = supertest.agent(app);
  await other.post('/api/auth/login').send({ email: user.email, password: PASSWORD });
  const r = await a.post('/api/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'a-brand-new-password' });
  assert.equal(r.status, 200);
  assert.equal((await a.get('/api/auth/me')).status, 200);
  assert.equal((await other.get('/api/auth/me')).status, 401);
  const bad = await a.post('/api/auth/change-password').send({ currentPassword: 'wrong-wrong-wrong', newPassword: 'another-new-password' });
  assert.equal(bad.status, 400);
});

test('cross-origin writes are blocked', async () => {
  const { agent } = await agentAs('super_admin');
  const res = await agent.post('/api/auth/change-password').set('Origin', 'https://evil.example').send({ currentPassword: 'x', newPassword: 'y'.repeat(12) });
  assert.equal(res.status, 403);
});
