import { pool } from '../db/pool.js';

/** Record who did what. Pass a transaction client as `db` to make the log part of the same transaction. */
export async function audit({ userId = null, action, entityType = null, entityId = null, metadata = {}, ip = null }, db = pool) {
  await db.query(
    'INSERT INTO audit_logs(user_id,action,entity_type,entity_id,metadata,ip) VALUES($1,$2,$3,$4,$5,$6)',
    [userId, action, entityType, entityId == null ? null : String(entityId), JSON.stringify(metadata), ip],
  );
}

export async function listAudit({ page, pageSize, action, entityType }) {
  const where = []; const params = [];
  if (action) { params.push(action); where.push(`a.action = $${params.length}`); }
  if (entityType) { params.push(entityType); where.push(`a.entity_type = $${params.length}`); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = (await pool.query(`SELECT COUNT(*) AS n FROM audit_logs a ${w}`, params)).rows[0].n;
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await pool.query(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.ip, a.created_at, u.full_name AS user_name, u.email AS user_email
       FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ${w}
       ORDER BY a.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { total, page, pageSize, rows };
}
