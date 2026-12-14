import { pool, withTransaction } from '../db/pool.js';
import { hashPassword } from './authService.js';
import { audit } from './auditService.js';
import { STATUS_LABELS } from './trackingService.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';

const ACTIVE_STATUSES = ['awaiting_pickup', 'picked_up', 'in_transit', 'arrived_at_destination', 'out_for_delivery', 'delivery_failed', 'booking_approved'];

const shape = (r) => ({
  id: r.id, userId: r.user_id, fullName: r.full_name, email: r.email, phone: r.phone, isActive: r.is_active,
  vehicleType: r.vehicle_type, plateNumber: r.plate_number, notes: r.notes, lastLoginAt: r.last_login_at, createdAt: r.created_at,
  activeDeliveries: r.active_count ?? 0, deliveredCount: r.delivered_count ?? 0,
});

const BASE = `
  SELECT r.id, r.user_id, r.vehicle_type, r.plate_number, r.notes, r.created_at, u.full_name, u.email, u.phone, u.is_active, u.last_login_at,
         (SELECT COUNT(*) FROM delivery_assignments da JOIN orders o ON o.id = da.order_id
           WHERE da.rider_id = r.id AND da.is_current AND o.status = ANY($1)) AS active_count,
         (SELECT COUNT(*) FROM delivery_assignments da JOIN orders o ON o.id = da.order_id
           WHERE da.rider_id = r.id AND da.is_current AND o.status = 'delivered') AS delivered_count
    FROM riders r JOIN users u ON u.id = r.user_id`;

export async function listRiders({ q, active, page, pageSize }) {
  const where = []; const vals = [];
  if (active !== undefined) { vals.push(active); where.push('u.is_active = ?'); }
  if (q) {
    vals.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
    where.push('(u.full_name ILIKE ?1 OR u.email ILIKE ?1 OR u.phone ILIKE ?1 OR r.plate_number ILIKE ?1)');
  }
  // Number the placeholders from `start`, so the same filters work with and without the leading status-list parameter.
  const sql = (start) => {
    let i = start - 1;
    return where.length ? 'WHERE ' + where.map((c) => { i++; return c.replace(/\?1?/g, `$${i}`); }).join(' AND ') : '';
  };
  const total = (await pool.query(`SELECT COUNT(*) AS n FROM riders r JOIN users u ON u.id = r.user_id ${sql(1)}`, vals)).rows[0].n;
  const params = [ACTIVE_STATUSES, ...vals, pageSize, (page - 1) * pageSize];
  const { rows } = await pool.query(`${BASE} ${sql(2)} ORDER BY u.is_active DESC, u.full_name LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { total, page, pageSize, rows: rows.map(shape) };
}

/** Active riders with their current load, for the assignment picker. */
export async function assignableRiders() {
  const { rows } = await pool.query(`${BASE} WHERE u.is_active ORDER BY active_count, u.full_name`, [ACTIVE_STATUSES]);
  return rows.map((r) => ({ id: r.id, fullName: r.full_name, phone: r.phone, vehicleType: r.vehicle_type, activeDeliveries: r.active_count }));
}

export async function getRider(id, { page = 1, pageSize = 25 } = {}) {
  const r = (await pool.query(`${BASE} WHERE r.id = $2`, [ACTIVE_STATUSES, id])).rows[0];
  if (!r) throw notFound('Rider not found.');
  const deliveryRow = (x) => ({ orderId: x.id, trackingNumber: x.tracking_number, status: x.status, statusLabel: STATUS_LABELS[x.status],
    pickup: x.pickup ?? x.pickup_address, destination: x.destination ?? x.destination_address, assignedAt: x.assigned_at,
    releasedAt: x.released_at, isCurrent: x.is_current, updatedAt: x.updated_at });
  const SQL = `SELECT o.id, o.tracking_number, o.status, o.pickup_address, o.destination_address, o.updated_at, da.assigned_at, da.released_at, da.is_current,
                      pl.name AS pickup, dl.name AS destination
                 FROM delivery_assignments da JOIN orders o ON o.id = da.order_id
                 LEFT JOIN locations pl ON pl.id = o.pickup_location_id LEFT JOIN locations dl ON dl.id = o.destination_location_id`;
  const current = (await pool.query(`${SQL} WHERE da.rider_id = $1 AND da.is_current AND o.status = ANY($2) ORDER BY da.assigned_at`, [id, ACTIVE_STATUSES])).rows;
  const histWhere = `WHERE da.rider_id = $1 AND NOT (da.is_current AND o.status = ANY($2))`;
  const total = (await pool.query(`SELECT COUNT(*) AS n FROM delivery_assignments da JOIN orders o ON o.id = da.order_id ${histWhere}`, [id, ACTIVE_STATUSES])).rows[0].n;
  const history = (await pool.query(`${SQL} ${histWhere} ORDER BY da.assigned_at DESC LIMIT $3 OFFSET $4`, [id, ACTIVE_STATUSES, pageSize, (page - 1) * pageSize])).rows;
  return { rider: shape(r), current: current.map(deliveryRow), history: { total, page, pageSize, rows: history.map(deliveryRow) } };
}

/** A rider is a user with the rider role plus a riders row, created together in one transaction. */
export async function createRider({ email, fullName, phone, password, vehicleType, plateNumber, notes }, actor) {
  const hash = await hashPassword(password);
  try {
    return await withTransaction(async (db) => {
      const u = (await db.query(
        "INSERT INTO users(email, password_hash, full_name, phone, role_id) VALUES($1,$2,$3,$4,(SELECT id FROM roles WHERE name = 'rider')) RETURNING id",
        [email, hash, fullName, phone])).rows[0];
      const r = (await db.query('INSERT INTO riders(user_id, vehicle_type, plate_number, notes) VALUES($1,$2,$3,$4) RETURNING id',
        [u.id, vehicleType || null, plateNumber || null, notes || null])).rows[0];
      await audit({ userId: actor.id, action: 'rider.created', entityType: 'rider', entityId: r.id, metadata: { email, userId: u.id }, ip: actor.ip }, db);
      return shape((await db.query(`${BASE} WHERE r.id = $2`, [ACTIVE_STATUSES, r.id])).rows[0]);
    });
  } catch (e) {
    if (e.code === '23505') throw conflict('A user with that email already exists.', 'email_taken');
    throw e;
  }
}

export async function updateRider(id, patch, actor) {
  return withTransaction(async (db) => {
    const cur = (await db.query(`${BASE} WHERE r.id = $2`, [ACTIVE_STATUSES, id])).rows[0];
    if (!cur) throw notFound('Rider not found.');
    await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [cur.user_id]);
    const nextActive = patch.isActive ?? cur.is_active;
    if (cur.is_active && !nextActive && cur.active_count > 0) {
      throw badRequest(`This rider has ${cur.active_count} active ${cur.active_count === 1 ? 'delivery' : 'deliveries'}. Reassign them first.`, 'rider_has_deliveries');
    }
    await db.query(
      `UPDATE users SET full_name = $2, phone = $3, is_active = $4,
              token_version = token_version + CASE WHEN $4 = FALSE THEN 1 ELSE 0 END, updated_at = now() WHERE id = $1`,
      [cur.user_id, patch.fullName ?? cur.full_name, patch.phone ?? cur.phone, nextActive]);
    await db.query('UPDATE riders SET vehicle_type = $2, plate_number = $3, notes = $4, updated_at = now() WHERE id = $1',
      [id, patch.vehicleType === undefined ? cur.vehicle_type : patch.vehicleType || null,
        patch.plateNumber === undefined ? cur.plate_number : patch.plateNumber || null,
        patch.notes === undefined ? cur.notes : patch.notes || null]);
    await audit({ userId: actor.id, action: 'rider.updated', entityType: 'rider', entityId: id,
      metadata: { before: { isActive: cur.is_active, fullName: cur.full_name }, after: { isActive: nextActive, fullName: patch.fullName ?? cur.full_name } }, ip: actor.ip }, db);
    return shape((await db.query(`${BASE} WHERE r.id = $2`, [ACTIVE_STATUSES, id])).rows[0]);
  });
}

export async function resetRiderPassword(id, newPassword, actor) {
  const hash = await hashPassword(newPassword);
  const { rowCount } = await pool.query(
    `UPDATE users SET password_hash = $2, token_version = token_version + 1, failed_logins = 0, locked_until = NULL, updated_at = now()
      WHERE id = (SELECT user_id FROM riders WHERE id = $1)`, [id, hash]);
  if (!rowCount) throw notFound('Rider not found.');
  await audit({ userId: actor.id, action: 'rider.password_reset', entityType: 'rider', entityId: id, ip: actor.ip });
}
