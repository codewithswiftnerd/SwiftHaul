import { pool } from '../db/pool.js';
import { audit } from './auditService.js';
import { notFound } from '../utils/errors.js';

const shape = (e) => ({
  id: Number(e.id), kind: e.kind, fullName: e.full_name, email: e.email, phone: e.phone,
  from: e.ship_from, to: e.ship_to, cargo: e.cargo, trackingRef: e.tracking_ref, message: e.message,
  status: e.status, staffNote: e.staff_note, handledBy: e.handled_by_name ?? null, createdAt: e.created_at, updatedAt: e.updated_at,
});

/** A message from the website's contact form. */
export async function createEnquiry(input) {
  const { rows } = await pool.query(
    `INSERT INTO enquiries(kind, full_name, email, phone, ship_from, ship_to, cargo, tracking_ref, message)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [input.kind, input.fullName, input.email, input.phone || '', input.from || '', input.to || '', input.cargo || '', input.trackingRef || '', input.message]);
  return { id: Number(rows[0].id) };
}

export async function listEnquiries({ status, page, pageSize }) {
  const params = []; let w = '';
  if (status) { params.push(status); w = 'WHERE e.status = $1'; }
  const total = Number((await pool.query(`SELECT COUNT(*) AS n FROM enquiries e ${w}`, params)).rows[0].n);
  const unread = Number((await pool.query("SELECT COUNT(*) AS n FROM enquiries WHERE status = 'new'")).rows[0].n);
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await pool.query(
    `SELECT e.*, u.full_name AS handled_by_name FROM enquiries e LEFT JOIN users u ON u.id = e.handled_by
      ${w} ORDER BY e.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { total, unread, page, pageSize, rows: rows.map(shape) };
}

export async function updateEnquiry(id, { status, staffNote }, actor) {
  const cur = (await pool.query('SELECT * FROM enquiries WHERE id = $1', [id])).rows[0];
  if (!cur) throw notFound('Message not found.');
  const { rows } = await pool.query(
    `UPDATE enquiries SET status = $2, staff_note = $3, handled_by = $4, updated_at = now() WHERE id = $1 RETURNING *`,
    [id, status ?? cur.status, staffNote ?? cur.staff_note, actor.id]);
  await audit({ userId: actor.id, action: 'enquiry.updated', entityType: 'enquiry', entityId: id,
    metadata: { from: cur.status, to: rows[0].status }, ip: actor.ip });
  return shape({ ...rows[0], handled_by_name: actor.name ?? null });
}
