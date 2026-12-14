import { pool, withTransaction } from '../db/pool.js';
import { audit } from './auditService.js';
import { badRequest, notFound } from '../utils/errors.js';

// Only the Super Admin role may ever hold these, so no other role can be used to escalate privileges.
export const RESTRICTED = ['users.manage', 'roles.manage'];

export async function listRoles() {
  const roles = (await pool.query('SELECT id, name, label, description FROM roles ORDER BY id')).rows;
  const perms = (await pool.query(
    'SELECT rp.role_id, p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id ORDER BY p.key')).rows;
  return roles.map((r) => ({ ...r, locked: r.name === 'super_admin', permissions: perms.filter((p) => p.role_id === r.id).map((p) => p.key) }));
}

export async function listPermissions() {
  return (await pool.query('SELECT key, description FROM permissions ORDER BY key')).rows
    .map((p) => ({ ...p, restricted: RESTRICTED.includes(p.key) }));
}

export async function setRolePermissions(roleId, keys, actor) {
  return withTransaction(async (db) => {
    const role = (await db.query('SELECT id, name FROM roles WHERE id = $1', [roleId])).rows[0];
    if (!role) throw notFound('Role not found.');
    if (role.name === 'super_admin') throw badRequest('Super Admin permissions cannot be changed.', 'locked_role');
    const unique = [...new Set(keys)];
    if (unique.some((k) => RESTRICTED.includes(k))) throw badRequest('Those permissions can only belong to Super Admin.', 'restricted_permission');
    if (role.name === 'rider' && unique.some((k) => k !== 'deliveries.own')) {
      throw badRequest('Riders can only hold the rider delivery permission.', 'rider_permissions');
    }
    const found = (await db.query('SELECT id, key FROM permissions WHERE key = ANY($1)', [unique])).rows;
    if (found.length !== unique.length) throw badRequest('Unknown permission.', 'unknown_permission');
    const before = (await db.query('SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1', [roleId])).rows.map((r) => r.key);
    await db.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
    for (const p of found) await db.query('INSERT INTO role_permissions(role_id, permission_id) VALUES($1,$2)', [roleId, p.id]);
    await audit({ userId: actor.id, action: 'role.permissions_changed', entityType: 'role', entityId: roleId,
      metadata: { role: role.name, before: before.sort(), after: unique.sort() }, ip: actor.ip }, db);
  });
}
