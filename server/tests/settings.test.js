import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, anon } from './helpers.js';

before(resetDb);
after(closeDb);

test('public settings expose business info but not internal notification config', async () => {
  const res = await anon().get('/api/settings/public');
  assert.equal(res.status, 200);
  assert.equal(res.body.business.name, 'Bluecrest Logistics');
  assert.equal(res.body.notifications, undefined);
});

test('only Super Admin can edit settings, and values are validated', async () => {
  const sa = await agentAs('super_admin');
  const admin = await agentAs('admin');
  const current = (await sa.agent.get('/api/admin/settings')).body.business;
  const ok = await sa.agent.put('/api/admin/settings/business').send({ ...current, phone: '+234 800 000 0000' });
  assert.equal(ok.status, 200);
  assert.equal((await anon().get('/api/settings/public')).body.business.phone, '+234 800 000 0000');
  assert.equal((await sa.agent.put('/api/admin/settings/business').send({ ...current, email: 'nope' })).status, 400);
  assert.equal((await sa.agent.put('/api/admin/settings/unknown').send({})).status, 404);
  assert.equal((await admin.agent.put('/api/admin/settings/business').send(current)).status, 403);
});

test('homepage counters add live totals to the starting numbers, and reviews are validated', async () => {
  const sa = await agentAs('super_admin');
  const before = (await anon().get('/api/settings/public')).body.stats;
  assert.equal(typeof before.staff, 'number');
  assert.equal(typeof before.deliveries, 'number');
  const set = await sa.agent.put('/api/admin/settings/showcase').send({ showCounters: true, staffBase: 10, deliveriesBase: 500 });
  assert.equal(set.status, 200);
  const after = (await anon().get('/api/settings/public')).body.stats;
  assert.equal(after.staff, before.staff + 10);
  assert.equal(after.deliveries, before.deliveries + 500);
  await sa.agent.put('/api/admin/settings/showcase').send({ showCounters: false, staffBase: 10, deliveriesBase: 500 });
  assert.equal((await anon().get('/api/settings/public')).body.stats, null);
  assert.equal((await sa.agent.put('/api/admin/settings/showcase').send({ showCounters: true, staffBase: -1, deliveriesBase: 0 })).status, 400);

  const review = { name: 'Ada', text: 'Quick and careful.', rating: 5, source: 'WhatsApp' };
  assert.equal((await sa.agent.put('/api/admin/settings/reviews').send([review])).status, 200);
  assert.deepEqual((await anon().get('/api/settings/public')).body.reviews, [review]);
  assert.equal((await sa.agent.put('/api/admin/settings/reviews').send([{ ...review, rating: 6 }])).status, 400);
  assert.equal((await sa.agent.put('/api/admin/settings/reviews').send([{ ...review, text: '' }])).status, 400);
});

// Smallest valid PNG (1x1 pixel).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('staff with settings.manage can upload images, which are served publicly and used in settings', async () => {
  const sa = await agentAs('super_admin');
  const admin = await agentAs('admin');
  assert.equal((await anon().post('/api/admin/media').set('Content-Type', 'image/png').send(PNG)).status, 401);
  assert.equal((await admin.agent.post('/api/admin/media').set('Content-Type', 'image/png').send(PNG)).status, 403);

  const up = await sa.agent.post('/api/admin/media').set('Content-Type', 'image/png').send(PNG);
  assert.equal(up.status, 201);
  assert.match(up.body.url, /^\/api\/media\/\d+$/);
  const got = await anon().get(up.body.url).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  assert.equal(got.status, 200);
  assert.equal(got.headers['content-type'], 'image/png');
  assert.ok(Buffer.compare(got.body, PNG) === 0);

  // The type comes from the bytes: a script or HTML file labelled as an image is refused.
  const fake = await sa.agent.post('/api/admin/media').set('Content-Type', 'image/png').send(Buffer.from('<script>alert(1)</script>    '));
  assert.deepEqual([fake.status, fake.body.code], [400, 'bad_image']);
  const big = await sa.agent.post('/api/admin/media').set('Content-Type', 'image/jpeg').send(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3.2 * 1024 * 1024)]));
  assert.equal(big.status, 413);
  assert.equal((await anon().get('/api/media/999999')).status, 404);

  const images = { hero: up.body.url, cta: '', pages: { about: up.body.url } };
  assert.equal((await sa.agent.put('/api/admin/settings/images').send(images)).status, 200);
  const pub = (await anon().get('/api/settings/public')).body.images;
  assert.equal(pub.hero, up.body.url);
  assert.equal(pub.pages.about, up.body.url);
  // Only images uploaded here are accepted, never outside links.
  assert.equal((await sa.agent.put('/api/admin/settings/images').send({ ...images, hero: 'https://evil.example/x.jpg' })).status, 400);

  const svc = (await sa.agent.get('/api/admin/settings')).body.services;
  const withImg = svc.map((x, i) => (i === 0 ? { ...x, image: up.body.url } : x));
  assert.equal((await sa.agent.put('/api/admin/settings/services').send(withImg)).status, 200);
  assert.equal((await anon().get('/api/settings/public')).body.services[0].image, up.body.url);
});
