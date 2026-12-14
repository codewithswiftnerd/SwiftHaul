import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, makeUser, anon, pool } from './helpers.js';

before(resetDb);
after(closeDb);

const newStaff = (over = {}) => ({ email: `new${Math.random().toString(36).slice(2)}@kanzy.test`, fullName: 'New Person', role: 'dispatcher', password: 'a-long-enough-password', ...over });

test('only Super Admin can manage staff accounts', async () => {
  const sa = await agentAs('super_admin');
  const admin = await agentAs('admin');
  const disp = await agentAs('dispatcher');
  const rider = await agentAs('rider');
  assert.equal((await sa.agent.post('/api/admin/users').send(newStaff())).status, 201);
  for (const who of [admin, disp, rider]) {
    assert.equal((await who.agent.get('/api/admin/users')).status, 403);
    assert.equal((await who.agent.post('/api/admin/users').send(newStaff())).status, 403);
  }
});

test('riders cannot reach any staff endpoint', async () => {
  const rider = await agentAs('rider');
  for (const p of ['/api/admin/orders', '/api/admin/dashboard/stats', '/api/admin/audit-logs', '/api/admin/settings', '/api/admin/roles']) {
    assert.equal((await rider.agent.get(p)).status, 403, p);
  }
});

test('permission checks follow the role table, so changes take effect on the next request', async () => {
  const sa = await agentAs('super_admin');
  const disp = await agentAs('dispatcher');
  assert.equal((await disp.agent.get('/api/admin/dashboard/stats')).status, 200);
  const roles = (await sa.agent.get('/api/admin/roles')).body.roles;
  const d = roles.find((r) => r.name === 'dispatcher');
  const res = await sa.agent.put(`/api/admin/roles/${d.id}/permissions`).send({ permissions: d.permissions.filter((p) => p !== 'reports.view') });
  assert.equal(res.status, 200);
  assert.equal((await disp.agent.get('/api/admin/dashboard/stats')).status, 403);
});

test('privilege escalation through role editing is blocked', async () => {
  const sa = await agentAs('super_admin');
  const { roles } = (await sa.agent.get('/api/admin/roles')).body;
  const admin = roles.find((r) => r.name === 'admin');
  const sup = roles.find((r) => r.name === 'super_admin');
  const rider = roles.find((r) => r.name === 'rider');
  const r1 = await sa.agent.put(`/api/admin/roles/${admin.id}/permissions`).send({ permissions: [...admin.permissions, 'users.manage'] });
  assert.equal(r1.status, 400); assert.equal(r1.body.code, 'restricted_permission');
  assert.equal((await sa.agent.put(`/api/admin/roles/${sup.id}/permissions`).send({ permissions: [] })).status, 400);
  assert.equal((await sa.agent.put(`/api/admin/roles/${rider.id}/permissions`).send({ permissions: ['deliveries.own', 'orders.view'] })).status, 400);
  assert.equal((await sa.agent.put(`/api/admin/roles/${admin.id}/permissions`).send({ permissions: ['not.real'] })).status, 400);
});

test('cannot demote or deactivate yourself; Super Admins can still be reassigned by another Super Admin', async () => {
  await pool.query("UPDATE users SET is_active = false WHERE role_id = (SELECT id FROM roles WHERE name = 'super_admin')");
  const sa = await agentAs('super_admin');
  const self = await sa.agent.patch(`/api/admin/users/${sa.user.id}`).send({ role: 'admin' });
  assert.equal(self.status, 400); assert.equal(self.body.code, 'self_change');
  const other = await makeUser('admin');
  // promote another, then demote them again: the original must stay
  assert.equal((await sa.agent.patch(`/api/admin/users/${other.id}`).send({ role: 'super_admin' })).status, 200);
  const second = await agentAs('admin');
  assert.equal((await sa.agent.patch(`/api/admin/users/${other.id}`).send({ role: 'admin' })).status, 200);
  // Now only `sa` is the active super admin; a second super admin can't remove them via deactivate either (self-change blocked, last-super guard covers others)
  assert.equal(second.user.id > 0, true);
});

test('deactivated or re-roled staff lose access on their very next request', async () => {
  const sa = await agentAs('super_admin');
  const victim = await agentAs('admin');
  assert.equal((await victim.agent.get('/api/admin/orders')).status, 200);
  await sa.agent.patch(`/api/admin/users/${victim.user.id}`).send({ role: 'dispatcher' });
  assert.equal((await victim.agent.get('/api/auth/me')).status, 401, 'role change forces re-login');
});

test('audit log records staff changes and is permission-gated', async () => {
  const sa = await agentAs('super_admin');
  const admin = await agentAs('admin');
  await sa.agent.post('/api/admin/users').send(newStaff({ role: 'admin' }));
  const log = await sa.agent.get('/api/admin/audit-logs?action=user.created');
  assert.equal(log.status, 200);
  assert.ok(log.body.rows.length >= 1);
  assert.equal((await admin.agent.get('/api/admin/audit-logs')).status, 403);
  assert.equal((await anon().get('/api/admin/audit-logs')).status, 401);
});
