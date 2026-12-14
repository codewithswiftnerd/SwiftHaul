import { pool, withTransaction } from '../db/pool.js';
import { audit } from './auditService.js';
import { getAll } from './settingsService.js';
import { badRequest, conflict, notFound, unprocessable } from '../utils/errors.js';

// A location belongs to a region (a country, state or city the company serves), typed in by staff.
// Routes are described from the two regions: "Within Nigeria" or "Nigeria to United States".
export const routeKind = (from, to) => (from === to ? `Within ${from}` : `${from} to ${to}`);

const uniqueViolation = (e, msg, code) => { if (e.code === '23505') throw conflict(msg, code); throw e; };
// ---------- Locations ----------
const locShape = (l) => ({ id: l.id, name: l.name, serviceArea: l.service_area, areaLabel: l.service_area,
  city: l.city, state: l.state, isActive: l.is_active, updatedAt: l.updated_at });

export async function listLocations({ includeInactive = true } = {}) {
  const { rows } = await pool.query(
    `SELECT * FROM locations ${includeInactive ? '' : 'WHERE is_active'} ORDER BY service_area, name`);
  return rows.map(locShape);
}

export async function createLocation({ name, serviceArea, isActive = true }, actor) {
  const area = { city: serviceArea, state: '' };
  try {
    return await withTransaction(async (db) => {
      const l = (await db.query(
        'INSERT INTO locations(name, city, state, service_area, is_active) VALUES($1,$2,$3,$4,$5) RETURNING *',
        [name, area.city, area.state, serviceArea, isActive])).rows[0];
      await audit({ userId: actor.id, action: 'pricing.location_created', entityType: 'location', entityId: l.id,
        metadata: { name, serviceArea, isActive }, ip: actor.ip }, db);
      return locShape(l);
    });
  } catch (e) { return uniqueViolation(e, 'A location with that name already exists in that area.', 'location_exists'); }
}

export async function updateLocation(id, patch, actor) {
  try {
    return await withTransaction(async (db) => {
      const cur = (await db.query('SELECT * FROM locations WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!cur) throw notFound('Location not found.');
      const serviceArea = patch.serviceArea ?? cur.service_area;
      if (serviceArea !== cur.service_area) {
        const used = (await db.query('SELECT 1 FROM delivery_routes WHERE origin_location_id = $1 OR destination_location_id = $1 LIMIT 1', [id])).rowCount;
        if (used) throw badRequest('This location already has routes. Create a new location instead of moving it to another area.', 'location_in_use');
      }
      const area = { city: serviceArea, state: '' };
      const l = (await db.query(
        `UPDATE locations SET name = $2, service_area = $3, city = $4, state = $5, is_active = $6, updated_at = now() WHERE id = $1 RETURNING *`,
        [id, patch.name ?? cur.name, serviceArea, area.city, area.state, patch.isActive ?? cur.is_active])).rows[0];
      await audit({ userId: actor.id, action: 'pricing.location_updated', entityType: 'location', entityId: id,
        metadata: { before: { name: cur.name, serviceArea: cur.service_area, isActive: cur.is_active },
          after: { name: l.name, serviceArea: l.service_area, isActive: l.is_active } }, ip: actor.ip }, db);
      return locShape(l);
    });
  } catch (e) { return uniqueViolation(e, 'A location with that name already exists in that area.', 'location_exists'); }
}

// ---------- Parcel categories ----------
const catShape = (c) => ({ id: c.id, name: c.name, description: c.description, sortOrder: c.sort_order, isActive: c.is_active });

export async function listCategories({ includeInactive = true } = {}) {
  const { rows } = await pool.query(`SELECT * FROM parcel_categories ${includeInactive ? '' : 'WHERE is_active'} ORDER BY sort_order, name`);
  return rows.map(catShape);
}

export async function createCategory({ name, description = '', sortOrder = 0, isActive = true }, actor) {
  try {
    return await withTransaction(async (db) => {
      const c = (await db.query(
        'INSERT INTO parcel_categories(name, description, sort_order, is_active) VALUES($1,$2,$3,$4) RETURNING *',
        [name, description, sortOrder, isActive])).rows[0];
      await audit({ userId: actor.id, action: 'pricing.category_created', entityType: 'parcel_category', entityId: c.id,
        metadata: { name, isActive }, ip: actor.ip }, db);
      return catShape(c);
    });
  } catch (e) { return uniqueViolation(e, 'A parcel category with that name already exists.', 'category_exists'); }
}

export async function updateCategory(id, patch, actor) {
  try {
    return await withTransaction(async (db) => {
      const cur = (await db.query('SELECT * FROM parcel_categories WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!cur) throw notFound('Parcel category not found.');
      const c = (await db.query(
        `UPDATE parcel_categories SET name = $2, description = $3, sort_order = $4, is_active = $5, updated_at = now() WHERE id = $1 RETURNING *`,
        [id, patch.name ?? cur.name, patch.description ?? cur.description, patch.sortOrder ?? cur.sort_order, patch.isActive ?? cur.is_active])).rows[0];
      await audit({ userId: actor.id, action: 'pricing.category_updated', entityType: 'parcel_category', entityId: id,
        metadata: { before: catShape(cur), after: catShape(c) }, ip: actor.ip }, db);
      return catShape(c);
    });
  } catch (e) { return uniqueViolation(e, 'A parcel category with that name already exists.', 'category_exists'); }
}

// ---------- Routes and prices ----------
const ROUTES_SQL = `
  SELECT r.id, r.is_active, r.created_at,
         o.id AS o_id, o.name AS o_name, o.service_area AS o_area, o.is_active AS o_active,
         d.id AS d_id, d.name AS d_name, d.service_area AS d_area, d.is_active AS d_active,
         COALESCE(json_agg(json_build_object('id', p.id, 'categoryId', p.parcel_category_id, 'priceKobo', p.price_kobo,
                  'isActive', p.is_active, 'updatedAt', p.updated_at) ORDER BY p.parcel_category_id) FILTER (WHERE p.id IS NOT NULL), '[]') AS prices
    FROM delivery_routes r
    JOIN locations o ON o.id = r.origin_location_id
    JOIN locations d ON d.id = r.destination_location_id
    LEFT JOIN pricing p ON p.route_id = r.id`;

const routeShape = (r) => {
  const kind = routeKind(r.o_area, r.d_area);
  return {
    id: r.id, isActive: r.is_active, kind, kindLabel: kind,
    origin: { id: r.o_id, name: r.o_name, serviceArea: r.o_area, isActive: r.o_active },
    destination: { id: r.d_id, name: r.d_name, serviceArea: r.d_area, isActive: r.d_active },
    prices: r.prices,
  };
};

export async function listRoutes({ page = 1, pageSize = 50, originId, destinationId } = {}) {
  const where = []; const params = [];
  if (originId) { params.push(originId); where.push(`r.origin_location_id = $${params.length}`); }
  if (destinationId) { params.push(destinationId); where.push(`r.destination_location_id = $${params.length}`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (await pool.query(`SELECT COUNT(*) AS n FROM delivery_routes r ${w}`, params)).rows[0].n;
  params.push(pageSize, (page - 1) * pageSize);
  const { rows } = await pool.query(
    `${ROUTES_SQL} ${w} GROUP BY r.id, o.id, d.id ORDER BY o.service_area, o.name, d.service_area, d.name
      LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return { total, page, pageSize, rows: rows.map(routeShape) };
}

async function getRoute(db, id) {
  const r = (await db.query(`${ROUTES_SQL} WHERE r.id = $1 GROUP BY r.id, o.id, d.id`, [id])).rows[0];
  if (!r) throw notFound('Route not found.');
  return routeShape(r);
}

export async function createRoute({ originLocationId, destinationLocationId, isActive = true }, actor) {
  try {
    return await withTransaction(async (db) => {
      const locs = (await db.query('SELECT id, name, service_area FROM locations WHERE id = ANY($1)', [[originLocationId, destinationLocationId]])).rows;
      const o = locs.find((l) => l.id === originLocationId); const d = locs.find((l) => l.id === destinationLocationId);
      if (!o || !d) throw badRequest('Choose existing pickup and destination locations.', 'unknown_location');
      const r = (await db.query(
        'INSERT INTO delivery_routes(origin_location_id, destination_location_id, is_active) VALUES($1,$2,$3) RETURNING id',
        [originLocationId, destinationLocationId, isActive])).rows[0];
      await audit({ userId: actor.id, action: 'pricing.route_created', entityType: 'route', entityId: r.id,
        metadata: { from: o.name, to: d.name, kind: routeKind(o.service_area, d.service_area), isActive }, ip: actor.ip }, db);
      return getRoute(db, r.id);
    });
  } catch (e) { return uniqueViolation(e, 'That route already exists. Routes are one-way, so the return trip is a separate route.', 'route_exists'); }
}

export async function updateRoute(id, { isActive }, actor) {
  return withTransaction(async (db) => {
    const cur = (await db.query('SELECT id, is_active FROM delivery_routes WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!cur) throw notFound('Route not found.');
    await db.query('UPDATE delivery_routes SET is_active = $2, updated_at = now() WHERE id = $1', [id, isActive]);
    await audit({ userId: actor.id, action: 'pricing.route_updated', entityType: 'route', entityId: id,
      metadata: { before: { isActive: cur.is_active }, after: { isActive } }, ip: actor.ip }, db);
    return getRoute(db, id);
  });
}

/** Create or change the price for one route + parcel category. Every change is audit-logged with before and after. */
export async function setPrice(routeId, categoryId, { priceKobo, isActive = true }, actor) {
  return withTransaction(async (db) => {
    if (!(await db.query('SELECT 1 FROM delivery_routes WHERE id = $1', [routeId])).rowCount) throw notFound('Route not found.');
    if (!(await db.query('SELECT 1 FROM parcel_categories WHERE id = $1', [categoryId])).rowCount) throw notFound('Parcel category not found.');
    const before = (await db.query('SELECT price_kobo, is_active FROM pricing WHERE route_id = $1 AND parcel_category_id = $2 FOR UPDATE', [routeId, categoryId])).rows[0] ?? null;
    await db.query(
      `INSERT INTO pricing(route_id, parcel_category_id, price_kobo, is_active, updated_by) VALUES($1,$2,$3,$4,$5)
       ON CONFLICT (route_id, parcel_category_id) DO UPDATE SET price_kobo = EXCLUDED.price_kobo, is_active = EXCLUDED.is_active,
         updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [routeId, categoryId, priceKobo, isActive, actor.id]);
    await audit({ userId: actor.id, action: 'pricing.price_changed', entityType: 'route', entityId: routeId,
      metadata: { categoryId, before: before && { priceKobo: before.price_kobo, isActive: before.is_active }, after: { priceKobo, isActive } }, ip: actor.ip }, db);
    return getRoute(db, routeId);
  });
}

// ---------- Public: booking options and quotes ----------

/** Active locations and categories, plus which (pickup, destination) pairs can actually be booked right now. */
export async function bookingOptions() {
  const [locations, categories] = await Promise.all([listLocations({ includeInactive: false }), listCategories({ includeInactive: false })]);
  const { rows } = await pool.query(`
    SELECT DISTINCT r.origin_location_id AS o, r.destination_location_id AS d, o.service_area AS oa, d.service_area AS da, p.parcel_category_id AS c
      FROM delivery_routes r
      JOIN locations o ON o.id = r.origin_location_id AND o.is_active
      JOIN locations d ON d.id = r.destination_location_id AND d.is_active
      JOIN pricing p ON p.route_id = r.id AND p.is_active
      JOIN parcel_categories pc ON pc.id = p.parcel_category_id AND pc.is_active
     WHERE r.is_active`);
  const pairs = new Map();
  for (const r of rows) {
    const k = `${r.o}:${r.d}`;
    if (!pairs.has(k)) pairs.set(k, { pickupLocationId: r.o, destinationLocationId: r.d, categoryIds: [] });
    pairs.get(k).categoryIds.push(r.c);
  }
  return {
    locations: locations.map(({ id, name, serviceArea, areaLabel }) => ({ id, name, serviceArea, areaLabel })),
    categories: categories.map(({ id, name, description }) => ({ id, name, description })),
    routes: [...pairs.values()],
  };
}

/**
 * The single source of truth for what a delivery costs. Reads the price from the database; the client never sends one.
 * Pass a transaction client as `db` so booking uses exactly the price it validated.
 */
export async function quote({ pickupLocationId, destinationLocationId, parcelCategoryId }, db = pool) {
  const q = (await db.query(`
    SELECT o.id AS o_id, o.name AS o_name, o.service_area AS o_area, o.is_active AS o_active,
           d.id AS d_id, d.name AS d_name, d.service_area AS d_area, d.is_active AS d_active,
           c.id AS c_id, c.name AS c_name, c.is_active AS c_active,
           r.id AS route_id, r.is_active AS route_active, p.price_kobo, p.is_active AS price_active
      FROM locations o
      CROSS JOIN locations d
      CROSS JOIN parcel_categories c
      LEFT JOIN delivery_routes r ON r.origin_location_id = o.id AND r.destination_location_id = d.id
      LEFT JOIN pricing p ON p.route_id = r.id AND p.parcel_category_id = c.id
     WHERE o.id = $1 AND d.id = $2 AND c.id = $3`, [pickupLocationId, destinationLocationId, parcelCategoryId])).rows[0];
  if (!q) throw unprocessable('Choose a pickup area, destination and parcel type from the list.', 'unknown_option');
  if (!q.o_active) throw unprocessable(`We are not currently picking up from ${q.o_name}.`, 'location_inactive');
  if (!q.d_active) throw unprocessable(`We are not currently delivering to ${q.d_name}.`, 'location_inactive');
  if (!q.c_active) throw unprocessable(`"${q.c_name}" parcels are not currently accepted.`, 'category_inactive');
  if (!q.route_id || !q.route_active) throw unprocessable(`We do not currently deliver from ${q.o_name} to ${q.d_name}.`, 'route_unavailable');
  if (q.price_kobo == null || !q.price_active) {
    throw unprocessable(`There is no price yet for "${q.c_name}" from ${q.o_name} to ${q.d_name}. Please contact us.`, 'price_unavailable');
  }
  const kind = routeKind(q.o_area, q.d_area);
  return {
    routeId: q.route_id, priceKobo: q.price_kobo, currency: 'NGN', kind, kindLabel: kind,
    pickup: { id: q.o_id, name: q.o_name, serviceArea: q.o_area, areaLabel: q.o_area },
    destination: { id: q.d_id, name: q.d_name, serviceArea: q.d_area, areaLabel: q.d_area },
    category: { id: q.c_id, name: q.c_name },
  };
}
