import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';
import { config } from '../config/index.js';
import { audit } from './auditService.js';
import { AppError, unauthorized, badRequest } from '../utils/errors.js';

export const COOKIE_NAME = 'kz_session';
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export const hashPassword = (pw) => bcrypt.hash(pw, BCRYPT_ROUNDS);

export function signSession(user) {
  return jwt.sign({ sub: String(user.id), tv: user.token_version }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

export const cookieOptions = () => ({
  httpOnly: true, sameSite: 'strict', secure: config.isProd, path: '/',
  maxAge: 8 * 60 * 60 * 1000,
});

/** Load an active user with role and permission keys; null if missing. Used on every authenticated request. */
export async function loadAuthUser(id) {
  const { rows } = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.phone, u.is_active, u.token_version, r.id AS role_id, r.name AS role, r.label AS role_label,
            COALESCE(array_agg(p.key ORDER BY p.key) FILTER (WHERE p.key IS NOT NULL), '{}') AS permissions
       FROM users u JOIN roles r ON r.id = u.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
      WHERE u.id = $1 GROUP BY u.id, r.id`, [id]);
  return rows[0] ?? null;
}

export const publicUser = (u) => ({
  id: u.id, email: u.email, fullName: u.full_name, phone: u.phone,
  role: u.role, roleLabel: u.role_label, permissions: u.permissions,
});

export async function login({ email, password, ip }) {
  const { rows } = await pool.query('SELECT id, password_hash, is_active, failed_logins, locked_until FROM users WHERE email = $1', [email]);
  const u = rows[0];
  if (u?.locked_until && new Date(u.locked_until) > new Date()) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw new AppError(429, 'Too many failed attempts. Try again in a few minutes.', 'locked');
  }
  const ok = await bcrypt.compare(password, u?.password_hash ?? DUMMY_HASH);
  if (!u || !ok || !u.is_active) {
    if (u && !ok) {
      const lock = u.failed_logins + 1 >= MAX_FAILED;
      await pool.query(
        `UPDATE users SET failed_logins = $2, locked_until = CASE WHEN $3 THEN now() + make_interval(mins => $4) ELSE locked_until END WHERE id = $1`,
        [u.id, lock ? 0 : u.failed_logins + 1, lock, LOCK_MINUTES]);
      await audit({ userId: u.id, action: lock ? 'auth.locked' : 'auth.login_failed', entityType: 'user', entityId: u.id, ip });
    }
    throw unauthorized('Wrong email or password.');
  }
  await pool.query('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
  const user = await loadAuthUser(u.id);
  await audit({ userId: u.id, action: 'auth.login', entityType: 'user', entityId: u.id, ip });
  return { user, token: signSession(user) };
}

export async function changePassword({ userId, currentPassword, newPassword, ip }) {
  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) throw badRequest('Current password is incorrect.', 'wrong_password');
  const hash = await hashPassword(newPassword);
  // Bumping token_version signs the user out everywhere else.
  const { rows: r2 } = await pool.query(
    'UPDATE users SET password_hash = $2, token_version = token_version + 1, updated_at = now() WHERE id = $1 RETURNING id, token_version', [userId, hash]);
  await audit({ userId, action: 'auth.password_changed', entityType: 'user', entityId: userId, ip });
  return signSession(r2[0]);
}

export async function logoutEverywhere(userId) {
  await pool.query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [userId]);
}

/** Create the first Super Admin from env, only if none exists. Never overwrites an existing account. */
export async function bootstrapSuperAdmin(log = console.log) {
  if (!config.bootstrapAdmin) return;
  const { rows } = await pool.query(
    "SELECT 1 FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'super_admin' LIMIT 1");
  if (rows.length) return;
  const { email, name, password } = config.bootstrapAdmin;
  await pool.query(
    "INSERT INTO users(email,password_hash,full_name,role_id) VALUES($1,$2,$3,(SELECT id FROM roles WHERE name='super_admin')) ON CONFLICT (email) DO NOTHING",
    [email, await hashPassword(password), name]);
  await audit({ action: 'system.bootstrap_super_admin', entityType: 'user', metadata: { email } });
  log(`Created first Super Admin: ${email}`);
}
