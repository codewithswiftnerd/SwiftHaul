import { pool } from '../db/pool.js';

export async function dashboardStats() {
  const { rows } = await pool.query(`
    SELECT
      COUNT(*)                                                                                    AS total,
      COUNT(*) FILTER (WHERE status IN ('booking_received','payment_confirmed'))                  AS pending,
      COUNT(*) FILTER (WHERE status IN ('booking_approved','awaiting_pickup'))                    AS confirmed,
      COUNT(*) FILTER (WHERE status IN ('picked_up','in_transit','arrived_at_destination','out_for_delivery')) AS in_transit,
      COUNT(*) FILTER (WHERE status = 'delivered')                                                AS completed,
      COUNT(*) FILTER (WHERE status = 'delivery_failed')                                          AS failed
    FROM orders`);
  const paid = (await pool.query("SELECT COALESCE(SUM(amount_kobo),0)::bigint AS kobo FROM payments WHERE status = 'success'")).rows[0].kobo;
  const riders = (await pool.query('SELECT COUNT(*) AS n FROM riders r JOIN users u ON u.id = r.user_id WHERE u.is_active')).rows[0].n;
  const s = rows[0];
  return {
    totalBookings: s.total, pendingBookings: s.pending, confirmedBookings: s.confirmed, inTransit: s.in_transit,
    completed: s.completed, failed: s.failed, paymentsReceivedKobo: paid, registeredRiders: riders,
  };
}
