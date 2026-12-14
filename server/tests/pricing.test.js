import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, anon, pool, seedPricing, fixtures, booking, placeOrder, PRICE_KOBO } from './helpers.js';

before(resetDb);
after(closeDb);

const quote = (o) => anon().post('/api/pricing/quote').send(o);
const q = (over = {}) => ({ pickupLocationId: fixtures.choba, destinationLocationId: fixtures.rumuola, parcelCategoryId: fixtures.box, ...over });

test('a fresh install has no locations, categories, routes or prices', async () => {
  for (const t of ['locations', 'parcel_categories', 'delivery_routes', 'pricing']) {
    assert.equal((await pool.query(`SELECT COUNT(*) AS n FROM ${t}`)).rows[0].n, 0, t);
  }
  const opts = await anon().get('/api/pricing/options');
  assert.deepEqual([opts.body.locations, opts.body.categories, opts.body.routes], [[], [], []]);
});

test('Super Admin builds pricing through the admin API, and every change is audit-logged', async () => {
  const sa = await agentAs('super_admin');
  const a = await sa.agent.post('/api/admin/pricing/locations').send({ name: 'Admin Area One', serviceArea: 'Port Harcourt' });
  assert.equal(a.status, 201); assert.equal(a.body.location.city, 'Port Harcourt');
  const b = await sa.agent.post('/api/admin/pricing/locations').send({ name: 'Admin Area Two', serviceArea: 'Lagos' });
  assert.equal((await sa.agent.post('/api/admin/pricing/locations').send({ name: 'Admin Area One', serviceArea: 'Port Harcourt' })).status, 409);
  assert.equal((await sa.agent.post('/api/admin/pricing/locations').send({ name: 'Abuja place', serviceArea: 'abuja' })).status, 400);
  const c = await sa.agent.post('/api/admin/pricing/categories').send({ name: 'Admin Small', description: 'Fits in a bag' });
  assert.equal(c.status, 201);
  const r = await sa.agent.post('/api/admin/pricing/routes').send({ originLocationId: a.body.location.id, destinationLocationId: b.body.location.id });
  assert.equal(r.status, 201); assert.equal(r.body.route.kind, 'Port Harcourt to Lagos');
  assert.equal((await sa.agent.post('/api/admin/pricing/routes').send({ originLocationId: a.body.location.id, destinationLocationId: b.body.location.id })).status, 409);
  const back = await sa.agent.post('/api/admin/pricing/routes').send({ originLocationId: b.body.location.id, destinationLocationId: a.body.location.id });
  assert.equal(back.body.route.kind, 'Lagos to Port Harcourt', 'routes are directional; the return trip is its own route');

  const url = `/api/admin/pricing/routes/${r.body.route.id}/prices/${c.body.category.id}`;
  assert.equal((await sa.agent.put(url).send({ priceKobo: 0 })).status, 400);
  assert.equal((await sa.agent.put(url).send({ priceKobo: 12.5 })).status, 400, 'kobo must be an integer');
  assert.equal((await sa.agent.put(url).send({ priceKobo: 500000 })).status, 200);
  const upd = await sa.agent.put(url).send({ priceKobo: 650000 });
  assert.equal(upd.body.route.prices[0].priceKobo, 650000);

  const log = (await pool.query("SELECT metadata FROM audit_logs WHERE action = 'pricing.price_changed' ORDER BY id")).rows;
  assert.equal(log.length, 2);
  assert.deepEqual([log[1].metadata.before.priceKobo, log[1].metadata.after.priceKobo], [500000, 650000]);
  for (const action of ['pricing.location_created', 'pricing.category_created', 'pricing.route_created']) {
    assert.ok((await pool.query('SELECT 1 FROM audit_logs WHERE action = $1', [action])).rowCount, action);
  }
  // deactivate and reactivate are audited too
  await sa.agent.patch(`/api/admin/pricing/routes/${r.body.route.id}`).send({ isActive: false });
  await sa.agent.patch(`/api/admin/pricing/locations/${a.body.location.id}`).send({ isActive: false });
  assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE action = 'pricing.route_updated'")).rowCount);
  assert.ok((await pool.query("SELECT 1 FROM audit_logs WHERE action = 'pricing.location_updated'")).rowCount);
  const moved = await sa.agent.patch(`/api/admin/pricing/locations/${a.body.location.id}`).send({ serviceArea: 'Lagos' });
  assert.equal(moved.body.code, 'location_in_use', 'a location with routes cannot silently change area');
});

test('pricing.view can read but only pricing.manage can change prices', async () => {
  const disp = await agentAs('dispatcher');
  const admin = await agentAs('admin');
  const rider = await agentAs('rider');
  assert.equal((await disp.agent.get('/api/admin/pricing/routes')).status, 200);
  assert.equal((await admin.agent.get('/api/admin/pricing/locations')).status, 200);
  for (const who of [disp, admin]) {
    assert.equal((await who.agent.post('/api/admin/pricing/locations').send({ name: 'Nope', serviceArea: 'Lagos' })).status, 403);
    assert.equal((await who.agent.put('/api/admin/pricing/routes/1/prices/1').send({ priceKobo: 100 })).status, 403);
  }
  assert.equal((await rider.agent.get('/api/admin/pricing/routes')).status, 403);
  assert.equal((await anon().get('/api/admin/pricing/routes')).status, 401);
});

test('quotes come from the database and reject missing or inactive routes with a clear message', async () => {
  await seedPricing();
  const ok = await quote({ ...q(), priceKobo: 1, price: 1 });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.quote.priceKobo, PRICE_KOBO, 'a client-sent price is ignored');
  assert.equal(ok.body.quote.kind, 'Within Port Harcourt');

  const reverse = await quote(q({ pickupLocationId: fixtures.rumuola, destinationLocationId: fixtures.choba }));
  assert.equal(reverse.status, 422); assert.equal(reverse.body.code, 'route_unavailable');
  assert.match(reverse.body.error, /do not currently deliver from Test Area B to Test Area A/);

  assert.equal((await quote(q({ parcelCategoryId: 999999 }))).body.code, 'unknown_option');
  assert.equal((await quote({ pickupLocationId: 'x' })).status, 400);

  await pool.query('UPDATE delivery_routes SET is_active = false WHERE id = $1', [fixtures.localRoute]);
  assert.equal((await quote(q())).body.code, 'route_unavailable');
  await pool.query('UPDATE delivery_routes SET is_active = true WHERE id = $1', [fixtures.localRoute]);
  await pool.query('UPDATE locations SET is_active = false WHERE id = $1', [fixtures.rumuola]);
  assert.equal((await quote(q())).body.code, 'location_inactive');
  await pool.query('UPDATE locations SET is_active = true WHERE id = $1', [fixtures.rumuola]);
  await pool.query('UPDATE pricing SET is_active = false WHERE route_id = $1', [fixtures.localRoute]);
  assert.equal((await quote(q())).body.code, 'price_unavailable');
  await pool.query('UPDATE pricing SET is_active = true WHERE route_id = $1', [fixtures.localRoute]);
  assert.equal((await quote(q())).status, 200);
});

test('locations accept any country or region, and routes are labelled from them', async () => {
  const { agent: sa } = await agentAs('super_admin');
  const a = await sa.post('/api/admin/pricing/locations').send({ name: 'Apapa Port', serviceArea: 'Nigeria' });
  const b = await sa.post('/api/admin/pricing/locations').send({ name: 'Port of Houston', serviceArea: 'United States' });
  assert.equal(a.status, 201); assert.equal(b.status, 201);
  const r = await sa.post('/api/admin/pricing/routes').send({ originLocationId: a.body.location.id, destinationLocationId: b.body.location.id });
  assert.equal(r.status, 201); assert.equal(r.body.route.kind, 'Nigeria to United States');
  assert.equal((await sa.post('/api/admin/pricing/locations').send({ name: 'No region', serviceArea: 'x' })).status, 400);
});

test('booking stores route, locations and a price snapshot that later price changes never alter', async () => {
  const o = await placeOrder({ recipientName: 'Bola Recipient', recipientPhone: '0809 000 1111', priceKobo: 1 });
  assert.equal(o.priceKobo, PRICE_KOBO);
  const row = (await pool.query('SELECT * FROM orders WHERE id = $1', [o.id])).rows[0];
  assert.equal(row.route_id, fixtures.localRoute);
  assert.deepEqual([row.pickup_location_id, row.destination_location_id, row.parcel_category_id], [fixtures.choba, fixtures.rumuola, fixtures.box]);
  assert.equal(row.price_kobo, PRICE_KOBO);
  assert.equal(row.price_snapshot.priceKobo, PRICE_KOBO);
  assert.equal(row.price_snapshot.category.name, 'Test category');
  assert.equal(row.recipient_phone, '+2348090001111');

  const sa = await agentAs('super_admin');
  await sa.agent.put(`/api/admin/pricing/routes/${fixtures.localRoute}/prices/${fixtures.box}`).send({ priceKobo: 999900 });
  const after = (await pool.query('SELECT price_kobo, price_snapshot FROM orders WHERE id = $1', [o.id])).rows[0];
  assert.equal(after.price_kobo, PRICE_KOBO, 'existing order keeps its price');
  assert.equal(after.price_snapshot.priceKobo, PRICE_KOBO);
  assert.equal((await placeOrder()).priceKobo, 999900, 'new bookings use the new price');
  await sa.agent.put(`/api/admin/pricing/routes/${fixtures.localRoute}/prices/${fixtures.box}`).send({ priceKobo: PRICE_KOBO });
});

test('booking an unavailable route creates nothing', async () => {
  const before = (await pool.query('SELECT COUNT(*) AS n FROM orders')).rows[0].n;
  const res = await anon().post('/api/orders').send(booking({ pickupLocationId: fixtures.rumuola, destinationLocationId: fixtures.choba }));
  assert.equal(res.status, 422);
  assert.equal((await pool.query('SELECT COUNT(*) AS n FROM orders')).rows[0].n, before);
  assert.equal((await anon().post('/api/orders').send(booking({ recipientPhone: '123' }))).status, 400, 'recipient phone is validated');
});

test('booking options list only what can actually be booked', async () => {
  const opts = (await anon().get('/api/pricing/options')).body;
  const pair = opts.routes.find((r) => r.pickupLocationId === fixtures.choba && r.destinationLocationId === fixtures.rumuola);
  assert.deepEqual(pair.categoryIds, [fixtures.box]);
  assert.ok(!opts.routes.some((r) => r.pickupLocationId === fixtures.rumuola && r.destinationLocationId === fixtures.choba));
  assert.ok(!JSON.stringify(opts).includes('priceKobo'), 'options do not dump the price list');
});
