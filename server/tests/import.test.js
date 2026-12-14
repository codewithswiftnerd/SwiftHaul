import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { resetDb, closeDb, pool, anon } from './helpers.js';
import { importFromSqlite } from '../scripts/import-sqlite.js';

let file;
before(async () => {
  await resetDb();
  const { default: Database } = await import('better-sqlite3');
  file = path.join(mkdtempSync(path.join(tmpdir(), 'kz-')), 'old.db');
  const d = new Database(file);
  d.exec(`CREATE TABLE orders(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, phone TEXT, service TEXT, pickup TEXT, dropoff TEXT, item TEXT, status TEXT, created_at TEXT);
          CREATE TABLE events(id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, status TEXT, note TEXT, at TEXT);`);
  d.prepare("INSERT INTO orders(code,name,phone,service,pickup,dropoff,item,status,created_at) VALUES('KZ-OLD111','Old Customer','08031112222','Errand','Choba','Rumuola','Box','in_transit','2026-05-01 10:00:00')").run();
  d.prepare("INSERT INTO orders(code,name,phone,service,pickup,dropoff,item,status,created_at) VALUES('KZ-OLD222','Odd Phone','12345','Errand','A','B','','received','2026-05-02 09:00:00')").run();
  for (const [s, n, at] of [['received', 'Request received', '2026-05-01 10:00:00'], ['confirmed', '', '2026-05-01 11:00:00'], ['in_transit', 'On the way', '2026-05-01 14:00:00']]) {
    d.prepare('INSERT INTO events(order_id,status,note,at) VALUES(1,?,?,?)').run(s, n, at);
  }
  d.close();
});
after(closeDb);

test('legacy orders import with tracking numbers, mapped statuses and history; re-running is safe', async () => {
  const dry = await importFromSqlite(file, { dryRun: true, log: () => {} });
  assert.equal(dry.imported, 2);
  assert.equal((await pool.query('SELECT COUNT(*) AS n FROM orders')).rows[0].n, 0, 'dry run writes nothing');
  const r = await importFromSqlite(file, { log: () => {} });
  assert.deepEqual(r, { imported: 2, skipped: 0, badPhone: 1 });
  const again = await importFromSqlite(file, { log: () => {} });
  assert.deepEqual(again, { imported: 0, skipped: 2, badPhone: 0 });
  const t = await anon().get('/api/track/KZ-OLD111');
  assert.equal(t.status, 200);
  assert.deepEqual(t.body.events.map((e) => e.status), ['booking_received', 'booking_approved', 'in_transit']);
  assert.equal(t.body.events[2].at, '2026-05-01T14:00:00.000Z');
});
