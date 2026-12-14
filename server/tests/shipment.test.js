import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, anon, seedPricing, placeOrder } from './helpers.js';

before(async () => { await resetDb(); await seedPricing(); });
after(closeDb);

// The smallest thing the image check accepts: a PNG signature followed by a few bytes.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 1)]);

test('staff set weight and estimated delivery; tracking shows them without personal data', async () => {
  const o = await placeOrder({ fullName: 'Private Person', email: 'private@example.com' });
  const { agent: sa } = await agentAs('super_admin');
  const eta = '2030-01-15T09:00:00.000Z';
  const res = await sa.patch(`/api/admin/orders/${o.id}/shipment`).send({ weightKg: 10.5, estimatedDeliveryAt: eta });
  assert.equal(res.status, 200);
  assert.equal(res.body.order.weightKg, 10.5);

  const t = await anon().get(`/api/track/${o.trackingNumber}`);
  assert.equal(t.status, 200);
  assert.equal(t.body.weightKg, 10.5);
  assert.equal(new Date(t.body.estimatedDeliveryAt).toISOString(), eta);
  assert.ok(t.body.category, 'parcel type is shown');
  for (const s of ['Private Person', 'private@example.com']) assert.ok(!t.text.includes(s), `tracking leaked ${s}`);

  assert.equal((await sa.patch(`/api/admin/orders/${o.id}/shipment`).send({ weightKg: null })).body.order.weightKg, null);
  assert.equal((await sa.patch(`/api/admin/orders/${o.id}/shipment`).send({ weightKg: -1 })).status, 400);
  assert.equal((await sa.patch(`/api/admin/orders/${o.id}/shipment`).send({ estimatedDeliveryAt: 'soon' })).status, 400);
});

test('parcel photos: add, show on tracking, remove; bad files rejected', async () => {
  const o = await placeOrder();
  const { agent: sa } = await agentAs('super_admin');
  const add = await sa.post(`/api/admin/orders/${o.id}/photos?caption=Sealed%20at%20the%20office`).set('Content-Type', 'image/png').send(PNG);
  assert.equal(add.status, 201);
  assert.equal(add.body.photos.length, 1);
  assert.equal(add.body.photos[0].caption, 'Sealed at the office');

  const t = await anon().get(`/api/track/${o.trackingNumber}`);
  assert.equal(t.body.photos.length, 1);
  assert.match(t.body.photos[0].url, /^\/api\/media\/\d+$/);

  const bad = await sa.post(`/api/admin/orders/${o.id}/photos`).set('Content-Type', 'image/png').send(Buffer.from('not an image at all'));
  assert.equal(bad.status, 400);

  const del = await sa.delete(`/api/admin/orders/${o.id}/photos/${add.body.photos[0].id}`);
  assert.equal(del.status, 200);
  assert.equal(del.body.photos.length, 0);
  assert.equal((await sa.delete(`/api/admin/orders/${o.id}/photos/999999`)).status, 404);
});

test('status updates can carry a location that shows on tracking', async () => {
  const o = await placeOrder();
  const { agent: sa } = await agentAs('super_admin');
  // Move through the allowed steps to in_transit, recording where it happened.
  await sa.post(`/api/admin/orders/${o.id}/manual-payment`).send({ method: 'cash', note: 'Paid at the office' });
  await sa.post(`/api/admin/orders/${o.id}/approve`).send({});
  for (const [status, location] of [['awaiting_pickup', ''], ['picked_up', 'Rumuola office'], ['in_transit', 'Benin checkpoint']]) {
    const r = await sa.post(`/api/admin/orders/${o.id}/status`).send({ status, location });
    assert.equal(r.status, 200, JSON.stringify(r.body));
  }
  const t = await anon().get(`/api/track/${o.trackingNumber}`);
  assert.equal(t.body.latest.location, 'Benin checkpoint');
  assert.ok(t.body.events.some((e) => e.status === 'picked_up' && e.location === 'Rumuola office'));
});

test('only staff who can update orders can change shipment details', async () => {
  const o = await placeOrder();
  assert.equal((await anon().patch(`/api/admin/orders/${o.id}/shipment`).send({ weightKg: 2 })).status, 401);
  const { agent: rider } = await agentAs('rider');
  assert.equal((await rider.patch(`/api/admin/orders/${o.id}/shipment`).send({ weightKg: 2 })).status, 403);
  assert.equal((await rider.post(`/api/admin/orders/${o.id}/photos`).set('Content-Type', 'image/png').send(PNG)).status, 403);
});
