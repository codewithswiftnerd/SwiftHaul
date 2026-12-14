import { pool, withTransaction } from '../db/pool.js';
import { hashPassword } from './authService.js';
import { audit } from './auditService.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';

const STAFF_ROLES = ['super_admin', 'admin', 'dispatcher'];
export const isStaffRole = (r) => STAFF_ROLES.includes(r);

const SELECT = `SELECT u.id, u.email, u.full_name, u.phone, u.is_active, u.last_login_at, u.created_at, r.name AS role, r.label AS role_label
                  FROM users u JOIN roles r ON r.id = u.role_id`;
const shape = (u) => ({ id: u.id, email: u.email, fullName: u.full_name, phone: u.phone, isActive: u.is_active,
  lastLoginAt: u.last_login_at, createdAt: u.created_at, role: u.role, roleLabel: u.role_label });

export async function listStaff() {
  const { rows } = await pool.query(`${SELECT} WHERE r.name <> 'rider' ORDER BY u.is_active DESC, u.full_name`);
  return rows.map(shape);
}

async function activeSuperAdminCount(db, excludeId = null) {
  const { rows } = await db.query(
    "SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'super_admin' AND u.is_active AND ($1::bigint IS NULL OR u.id <> $1)", [excludeId]);
  return rows[0].n;
}

export async function createStaff({ email, fullName, phone, role, password }, actor) {
  if (!isStaffRole(role)) throw badRequest('Riders are registered from Rider Management.', 'invalid_role');
  const hash = await hashPassword(password);
  try {
    return await withTransaction(async (db) => {
      const { rows } = await db.query(
        'INSERT INTO users(email,password_hash,full_name,phone,role_id) VALUES($1,$2,$3,$4,(SELECT id FROM roles WHERE name=$5)) RETURNING id',
        [email, hash, fullName, phone ?? null, role]);
      await audit({ userId: actor.id, action: 'user.created', entityType: 'user', entityId: rows[0].id, metadata: { email, role }, ip: actor.ip }, db);
      return shape((await db.query(`${SELECT} WHERE u.id = $1`, [rows[0].id])).rows[0]);
    });
  } catch (e) {
    if (e.code === '23505') throw conflict('A user with that email already exists.', 'email_taken');
    throw e;
  }
}

export async function updateStaff(id, patch, actor) {
  return withTransaction(async (db) => {
    const cur = (await db.query(`${SELECT} WHERE u.id = $1 FOR UPDATE OF u`, [id])).rows[0];
    if (!cur || cur.role === 'rider') throw notFound('User not found.');
    const nextRole = patch.role ?? cur.role;
    const nextActive = patch.isActive ?? cur.is_active;
    if (!isStaffRole(nextRole)) throw badRequest('Invalid role.', 'invalid_role');
    if (id === actor.id && (nextRole !== cur.role || nextActive === false)) {
      throw badRequest('You cannot change your own role or deactivate your own account.', 'self_change');
    }
    const losesSuper = cur.role === 'super_admin' && cur.is_active && (nextRole !== 'super_admin' || !nextActive);
    if (losesSuper && (await activeSuperAdminCount(db, id)) === 0) {
      throw badRequest('At least one active Super Admin is required.', 'last_super_admin');
    }
    await db.query(
      `UPDATE users SET full_name = $2, phone = $3, is_active = $4, role_id = (SELECT id FROM roles WHERE name = $5),
              token_version = token_version + CASE WHEN $4 = FALSE OR $5 <> $6 THEN 1 ELSE 0 END, updated_at = now() WHERE id = $1`,
      [id, patch.fullName ?? cur.full_name, patch.phone === undefined ? cur.phone : patch.phone, nextActive, nextRole, cur.role]);
    await audit({ userId: actor.id, action: 'user.updated', entityType: 'user', entityId: id,
      metadata: { before: { role: cur.role, isActive: cur.is_active }, after: { role: nextRole, isActive: nextActive } }, ip: actor.ip }, db);
    return shape((await db.query(`${SELECT} WHERE u.id = $1`, [id])).rows[0]);
  });
}

export async function resetStaffPassword(id, newPassword, actor) {
  const hash = await hashPassword(newPassword);
  const { rowCount } = await pool.query(
    `UPDATE users SET password_hash = $2, token_version = token_version + 1, failed_logins = 0, locked_until = NULL, updated_at = now()
      WHERE id = $1 AND role_id <> (SELECT id FROM roles WHERE name = 'rider')`, [id, hash]);
  if (!rowCount) throw notFound('User not found.');
  await audit({ userId: actor.id, action: 'user.password_reset', entityType: 'user', entityId: id, ip: actor.ip });
}
