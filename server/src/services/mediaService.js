import { pool } from '../db/pool.js';
import { audit } from './auditService.js';
import { badRequest, notFound } from '../utils/errors.js';

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** Identify the image type from its first bytes. The Content-Type header is not trusted. */
export function sniffImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

export async function saveImage(buf, actor) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw badRequest('Choose an image to upload.', 'no_file');
  if (buf.length > MAX_IMAGE_BYTES) throw badRequest('That image is larger than 3 MB.', 'too_large');
  const mime = sniffImage(buf);
  if (!mime) throw badRequest('Only JPEG, PNG or WebP images can be uploaded.', 'bad_image');
  const { rows } = await pool.query(
    'INSERT INTO media(mime, bytes, size_bytes, uploaded_by) VALUES($1,$2,$3,$4) RETURNING id', [mime, buf, buf.length, actor.id]);
  const id = String(rows[0].id);
  await audit({ userId: actor.id, action: 'media.uploaded', entityType: 'media', entityId: id, metadata: { mime, bytes: buf.length }, ip: actor.ip });
  return { id: Number(id), url: `/api/media/${id}` };
}

export async function getImage(id) {
  const { rows } = await pool.query('SELECT mime, bytes FROM media WHERE id = $1', [id]);
  if (!rows[0]) throw notFound('Image not found.');
  return rows[0];
}
