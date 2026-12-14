// Import this FIRST in every test file: it points the app at the throw-away test database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://kanzy:kanzy_dev@localhost:5432/kanzy_test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
// Not a real credential: a test-format key so the webhook signature code has a secret to check against. Paystack is mocked.
process.env.PAYSTACK_SECRET_KEY = 'sk_test_harness0000000000000000000000000000';
process.env.SMS_PROVIDER = 'none';
delete process.env.ADMIN_EMAIL; delete process.env.ADMIN_PASSWORD;

const { pool } = await import('../src/db/pool.js');
const { migrate } = await import('../src/db/migrate.js');
const { hashPassword } = await import('../src/services/authService.js');
const { createApp } = await import('../src/app.js');
const { default: request } = await import('supertest');
const { setPaystackClient, PaystackError } = await import('../src/integrations/paystack.js');
const { settleBackground } = await import('../src/utils/background.js');
const { createHmac } = await import('node:crypto');
export { settleBackground };

export const PASSWORD = 'correct-horse-battery';
export { pool };
export const app = createApp();

export async function resetDb() {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ log: () => {} });
}

let n = 0;
export async function makeUser(role, overrides = {}) {
  const email = overrides.email ?? `${role}${++n}@kanzy.test`;
  const { rows } = await pool.query(
    `INSERT INTO users(email, password_hash, full_name, role_id, is_active)
     VALUES($1,$2,$3,(SELECT id FROM roles WHERE name=$4),$5) RETURNING id`,
    [email, await hashPassword(PASSWORD), overrides.fullName ?? `Test ${role}`, role, overrides.isActive ?? true]);
  return { id: rows[0].id, email };
}

/** A supertest agent that is already signed in as a fresh user with the given role. */
export async function agentAs(role, overrides) {
  const user = await makeUser(role, overrides);
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email: user.email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user };
}

export const anon = () => request(app);

/**
 * Test pricing data: two Port Harcourt areas, one Lagos area, one parcel category and priced routes.
 * Real deployments start with NO pricing data; staff enter it in the admin screens.
 */
export const fixtures = {};
export const PRICE_KOBO = 250000;
export async function seedPricing() {
  const loc = async (name, area) => (await pool.query(
    `INSERT INTO locations(name, city, state, service_area) VALUES($1,$2,$3,$4) RETURNING id`,
    [name, area, '', area])).rows[0].id;
  fixtures.choba = await loc('Test Area A', 'Port Harcourt');
  fixtures.rumuola = await loc('Test Area B', 'Port Harcourt');
  fixtures.ikeja = await loc('Test Lagos Area', 'Lagos');
  fixtures.box = (await pool.query("INSERT INTO parcel_categories(name) VALUES('Test category') RETURNING id")).rows[0].id;
  const route = async (o, d, price) => {
    const id = (await pool.query('INSERT INTO delivery_routes(origin_location_id, destination_location_id) VALUES($1,$2) RETURNING id', [o, d])).rows[0].id;
    if (price) await pool.query('INSERT INTO pricing(route_id, parcel_category_id, price_kobo) VALUES($1,$2,$3)', [id, fixtures.box, price]);
    return id;
  };
  fixtures.localRoute = await route(fixtures.choba, fixtures.rumuola, PRICE_KOBO);
  fixtures.toLagosRoute = await route(fixtures.choba, fixtures.ikeja, 900000);
  return fixtures;
}

export const booking = (over = {}) => ({
  fullName: 'Ada Obi', phone: '0803 123 4567',
  pickupLocationId: fixtures.choba, destinationLocationId: fixtures.rumuola, parcelCategoryId: fixtures.box,
  pickupAddress: '12 Test Street', destinationAddress: '34 Sample Road', parcelDescription: 'One medium box', ...over,
});

/** Place a booking as an anonymous customer; returns { trackingNumber, id }. */
export async function placeOrder(over = {}, key) {
  const r = request(app).post('/api/orders'); if (key) r.set('Idempotency-Key', key);
  const res = await r.send(booking(over));
  if (res.status !== 201 && res.status !== 200) throw new Error(`booking failed: ${res.status} ${JSON.stringify(res.body)}`);
  const id = (await pool.query('SELECT id FROM orders WHERE tracking_number = $1', [res.body.trackingNumber])).rows[0].id;
  return { ...res.body, id };
}

/** Register a rider through the database (user + riders row); returns { riderId, userId, email }. */
export async function makeRider(overrides = {}) {
  const u = await makeUser('rider', overrides);
  const riderId = (await pool.query('INSERT INTO riders(user_id) VALUES($1) RETURNING id', [u.id])).rows[0].id;
  return { riderId, userId: u.id, email: u.email };
}
export async function closeDb() { await pool.end(); }

// ---------------- Paystack test doubles ----------------
export const PAYSTACK_TEST_KEY = process.env.PAYSTACK_SECRET_KEY;

/**
 * In-memory stand-in for the Paystack API with the same method shapes as src/integrations/paystack.js.
 * `pay(reference)` simulates the customer completing checkout; `override(reference, fields)` lets a test tamper with
 * what Verify reports (amount mismatch, currency, failure).
 */
let txCounter = 100000; // Paystack transaction ids are unique across all transactions, so the mock's are too
export function installMockPaystack() {
  const txs = new Map();
  const calls = { initialize: [], verify: [] };
  const mock = {
    calls, txs,
    async initialize(args) {
      calls.initialize.push(args);
      txs.set(args.reference, { id: ++txCounter, status: 'abandoned', reference: args.reference, amount: Number(args.amountKobo), currency: args.currency, channel: null, paid_at: null, gateway_response: 'The transaction was not completed' });
      return { authorization_url: `https://checkout.paystack.test/${args.reference}`, access_code: `ac_${txCounter}`, reference: args.reference };
    },
    async verify(reference) {
      calls.verify.push(reference);
      const t = txs.get(reference);
      if (!t) throw new PaystackError('Transaction reference not found', 400);
      return { ...t };
    },
    pay(reference, over = {}) { Object.assign(txs.get(reference), { status: 'success', channel: 'card', paid_at: new Date().toISOString(), gateway_response: 'Successful' }, over); return txs.get(reference); },
    override(reference, over) { Object.assign(txs.get(reference), over); },
  };
  setPaystackClient(mock);
  return mock;
}
export const removePaystack = () => setPaystackClient(null);

export const sign = (raw, key = PAYSTACK_TEST_KEY) => createHmac('sha512', key).update(raw).digest('hex');
/** POST a webhook exactly as Paystack would: raw JSON body + x-paystack-signature over those bytes. */
export function sendWebhook(payload, { signature, raw } = {}) {
  const body = raw ?? JSON.stringify(payload);
  return request(app).post('/api/payments/paystack/webhook').set('Content-Type', 'application/json')
    .set('x-paystack-signature', signature ?? sign(body)).send(body);
}
export const chargeSuccess = (tx) => ({ event: 'charge.success', data: { id: tx.id, status: 'success', reference: tx.reference, amount: tx.amount, currency: tx.currency, channel: 'card' } });

/** Customer flow helper: start a payment for a booking and return { reference, authorizationUrl }. */
export async function startPayment(trackingNumber, email = 'customer@example.com') {
  const res = await request(app).post('/api/payments/init').send({ trackingNumber, email });
  if (res.status !== 200) throw new Error(`init failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}
