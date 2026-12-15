import { z } from 'zod';
import { pool } from '../db/pool.js';
import { audit } from './auditService.js';
import { notFound, badRequest } from '../utils/errors.js';

const str = (max) => z.string().trim().max(max);
/** An uploaded image (see mediaService), or '' to use the built-in picture. Nothing from other sites. */
const imageRef = z.union([z.literal(''), z.string().regex(/^\/api\/media\/\d{1,12}$/, 'Upload the image here first')]);
const PAGE_KEYS = ['about', 'services', 'calculator', 'track', 'contact', 'book'];
export const SETTING_SCHEMAS = {
  business: z.object({
    name: str(80).min(1), tagline: str(160), phone: str(40), whatsapp: str(20).regex(/^\d*$/, 'Digits only, e.g. 2347085157181'),
    email: z.union([z.literal(''), z.string().trim().email()]), address: str(240),
    instagram: str(60), tiktok: str(60), hours: str(160),
  }),
  services: z.array(z.object({ name: str(80).min(1), description: str(400), image: imageRef.optional().default('') })).max(12),
  images: z.object({
    hero: imageRef, cta: imageRef,
    pages: z.object(Object.fromEntries(PAGE_KEYS.map((k) => [k, imageRef.optional().default('')]))).default({}),
  }),
  delivery: z.object({ allowIntraLagos: z.boolean(), coverageNote: str(600) }),
  showcase: z.object({
    showCounters: z.boolean(),
    staffBase: z.number().int().min(0).max(1_000_000),
    deliveriesBase: z.number().int().min(0).max(100_000_000),
  }),
  figures: z.array(z.object({
    value: z.number().min(0, 'Use 0 or more').max(1_000_000_000).refine((v) => Math.round(v * 10) === v * 10, 'Use at most one decimal place, e.g. 10.2'),
    suffix: str(4), label: str(40).min(1, 'Enter what the number counts'),
  })).max(4),
  reviews: z.array(z.object({
    name: str(60).min(1, 'Enter the customer name'), text: str(500).min(1, 'Enter the review'),
    rating: z.number().int().min(1).max(5), source: str(60),
  })).max(12),
  notifications: z.object({
    smsEnabled: z.boolean(),
    events: z.record(z.string(), z.boolean()),
  }),
};
const PUBLIC_KEYS = ['business', 'services', 'delivery', 'showcase', 'reviews', 'images', 'figures'];

export async function getAll(keys, db = pool) {
  const { rows } = await db.query('SELECT key, value FROM system_settings WHERE key = ANY($1)', [keys]);
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
export const getAllSettings = () => getAll(Object.keys(SETTING_SCHEMAS));

/** Live totals for the homepage counters: active staff and rider accounts, and delivered orders. Counts only, no personal data. */
async function liveCounts() {
  const { rows } = await pool.query(
    `SELECT (SELECT count(*) FROM users WHERE is_active)::int AS staff,
            (SELECT count(*) FROM orders WHERE status = 'delivered')::int AS deliveries`);
  return rows[0];
}

export async function getPublicSettings() {
  const s = await getAll(PUBLIC_KEYS);
  const sc = s.showcase;
  let stats = null;
  if (sc?.showCounters) {
    const live = await liveCounts();
    stats = { staff: live.staff + (sc.staffBase || 0), deliveries: live.deliveries + (sc.deliveriesBase || 0) };
  }
  return {
    business: s.business, services: s.services, delivery: { coverageNote: s.delivery?.coverageNote ?? '' },
    stats, figures: s.figures ?? [], reviews: s.reviews ?? [], images: s.images ?? { hero: '', cta: '', pages: {} },
  };
}

export async function updateSetting(key, value, actor) {
  const schema = SETTING_SCHEMAS[key];
  if (!schema) throw notFound('Unknown setting.');
  const r = schema.safeParse(value);
  if (!r.success) throw badRequest(r.error.issues[0].message, 'validation_error', r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  const parsed = r.data;
  await pool.query(
    `INSERT INTO system_settings(key,value,updated_by,updated_at) VALUES($1,$2,$3,now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [key, JSON.stringify(parsed), actor.id]);
  await audit({ userId: actor.id, action: 'settings.updated', entityType: 'setting', entityId: key, ip: actor.ip });
  return parsed;
}
