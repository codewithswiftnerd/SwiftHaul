import { pool } from '../db/pool.js';
import { STATUS_LABELS } from './trackingService.js';
import { notFound } from '../utils/errors.js';

const like = (q) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

export async function listCustomers({ q, page, pageSize }) {
  const params = []; let w = '';
  if (q) { params.push(like(q)); w = 'WHERE c.full_name ILIKE $1 OR c.phone ILIKE $1 OR c.email ILIKE $1'; }
  const total = (await pool.query(`SELECT COUNT(*) AS n FROM customers c ${w}`, params)).rows[0].n;
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await pool.query(
    `SELECT c.id, c.full_name, c.phone, c.email, c.created_at,
            (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS bookings,
            (SELECT MAX(created_at) FROM orders o WHERE o.customer_id = c.id) AS last_booking_at
       FROM customers c ${w} ORDER BY c.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { total, page, pageSize, rows: rows.map((c) => ({ id: c.id, fullName: c.full_name, phone: c.phone, email: c.email,
    createdAt: c.created_at, bookings: c.bookings, lastBookingAt: c.last_booking_at })) };
}

export async function getCustomer(id, { page, pageSize }) {
  const c = (await pool.query('SELECT id, full_name, phone, email, created_at FROM customers WHERE id = $1', [id])).rows[0];
  if (!c) throw notFound('Customer not found.');
  const total = (await pool.query('SELECT COUNT(*) AS n FROM orders WHERE customer_id = $1', [id])).rows[0].n;
  const { rows } = await pool.query(
    `SELECT o.id, o.tracking_number, o.status, o.payment_status, o.price_kobo, o.created_at,
            COALESCE(pl.name, o.pickup_address) AS pickup, COALESCE(dl.name, o.destination_address) AS destination
       FROM orders o LEFT JOIN locations pl ON pl.id = o.pickup_location_id LEFT JOIN locations dl ON dl.id = o.destination_location_id
      WHERE o.customer_id = $1 ORDER BY o.id DESC LIMIT $2 OFFSET $3`, [id, pageSize, (page - 1) * pageSize]);
  return {
    customer: { id: c.id, fullName: c.full_name, phone: c.phone, email: c.email, createdAt: c.created_at },
    bookings: { total, page, pageSize, rows: rows.map((o) => ({ id: o.id, trackingNumber: o.tracking_number, status: o.status,
      statusLabel: STATUS_LABELS[o.status], paymentStatus: o.payment_status, priceKobo: o.price_kobo, createdAt: o.created_at,
      pickup: o.pickup, destination: o.destination })) },
  };
}
