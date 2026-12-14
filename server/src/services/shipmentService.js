import { pool, withTransaction } from '../db/pool.js';
import { audit } from './auditService.js';
import { saveImage } from './mediaService.js';
import { badRequest, notFound } from '../utils/errors.js';

export const MAX_PHOTOS_PER_ORDER = 8;

async function ensureOrder(db, id) {
  const o = (await db.query('SELECT id FROM orders WHERE id = $1', [id])).rows[0];
  if (!o) throw notFound('Order not found.');
  return o;
}

export async function listPhotos(orderId, db = pool) {
  const { rows } = await db.query(
    'SELECT id, media_id, caption, created_at FROM order_photos WHERE order_id = $1 ORDER BY id', [orderId]);
  return rows.map((p) => ({ id: Number(p.id), url: `/api/media/${p.media_id}`, caption: p.caption, at: p.created_at }));
}

/** Weight and estimated delivery date. Either can be cleared with null. */
export async function updateShipment(orderId, { weightKg, estimatedDeliveryAt }, actor) {
  return withTransaction(async (db) => {
    await ensureOrder(db, orderId);
    const sets = []; const vals = [orderId];
    if (weightKg !== undefined) { vals.push(weightKg); sets.push(`weight_kg = $${vals.length}`); }
    if (estimatedDeliveryAt !== undefined) { vals.push(estimatedDeliveryAt); sets.push(`estimated_delivery_at = $${vals.length}`); }
    if (!sets.length) throw badRequest('Nothing to update.', 'empty_update');
    await db.query(`UPDATE orders SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, vals);
    await audit({ userId: actor.id, action: 'order.shipment_updated', entityType: 'order', entityId: orderId,
      metadata: { weightKg, estimatedDeliveryAt }, ip: actor.ip }, db);
  });
}

export async function addPhoto(orderId, buf, caption, actor) {
  await ensureOrder(pool, orderId);
  const count = Number((await pool.query('SELECT count(*) FROM order_photos WHERE order_id = $1', [orderId])).rows[0].count);
  if (count >= MAX_PHOTOS_PER_ORDER) throw badRequest(`A booking can have up to ${MAX_PHOTOS_PER_ORDER} photos. Remove one first.`, 'too_many_photos');
  const img = await saveImage(buf, actor);
  const cap = String(caption ?? '').trim().slice(0, 120);
  const { rows } = await pool.query(
    'INSERT INTO order_photos(order_id, media_id, caption, created_by) VALUES($1,$2,$3,$4) RETURNING id',
    [orderId, img.id, cap, actor.id]);
  await audit({ userId: actor.id, action: 'order.photo_added', entityType: 'order', entityId: orderId,
    metadata: { photoId: Number(rows[0].id), mediaId: img.id }, ip: actor.ip });
  return listPhotos(orderId);
}

export async function removePhoto(orderId, photoId, actor) {
  const { rowCount } = await pool.query('DELETE FROM order_photos WHERE id = $1 AND order_id = $2', [photoId, orderId]);
  if (!rowCount) throw notFound('Photo not found.');
  await audit({ userId: actor.id, action: 'order.photo_removed', entityType: 'order', entityId: orderId,
    metadata: { photoId }, ip: actor.ip });
  return listPhotos(orderId);
}
