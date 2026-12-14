import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb, closeDb, agentAs, anon } from './helpers.js';

before(resetDb);
after(closeDb);

test('website form: a quote request reaches the staff inbox and can be marked replied', async () => {
  const sent = await anon().post('/api/enquiries').send({ kind: 'quote', fullName: 'Daniel Mensah', email: 'Daniel@Example.com',
    from: 'Tema, Ghana', to: 'Apapa, Lagos', cargo: '6 pallets of tiles', message: 'Please send a sea freight rate.' });
  assert.equal(sent.status, 201);

  const { agent: sa } = await agentAs('super_admin');
  const list = await sa.get('/api/admin/enquiries?status=new');
  assert.equal(list.status, 200);
  assert.equal(list.body.unread, 1);
  const m = list.body.rows[0];
  assert.equal(m.email, 'daniel@example.com');
  assert.equal(m.from, 'Tema, Ghana');

  const upd = await sa.patch(`/api/admin/enquiries/${m.id}`).send({ status: 'replied', staffNote: 'Sent rate by email' });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.enquiry.status, 'replied');
  assert.equal((await sa.get('/api/admin/enquiries?status=new')).body.total, 0);
});

test('website form rejects bad input and bots', async () => {
  assert.equal((await anon().post('/api/enquiries').send({ fullName: 'A', email: 'nope', message: 'hi' })).status, 400);
  assert.equal((await anon().post('/api/enquiries').send({ fullName: 'Real Name', email: 'a@b.co', message: 'Hello there', website: 'spam.example' })).status, 400);
});

test('only staff with the messages permission can read enquiries', async () => {
  assert.equal((await anon().get('/api/admin/enquiries')).status, 401);
  const { agent: rider } = await agentAs('rider');
  assert.equal((await rider.get('/api/admin/enquiries')).status, 403);
});
