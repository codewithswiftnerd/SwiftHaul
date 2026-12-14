// One-off migration of the original demo database (SQLite) into PostgreSQL.
//   npm run import:sqlite -- /path/to/kanzy.db [--dry-run]
// Safe to re-run: orders whose tracking number already exists are skipped. The old SQLite file is only read, never changed.
import { pathToFileURL } from 'node:url';
import { withTransaction, pool } from '../src/db/pool.js';
import { normalizeNgPhone } from '../src/utils/phone.js';

const STATUS_MAP = {
  received: 'booking_received', confirmed: 'booking_approved', picked_up: 'picked_up',
  in_transit: 'in_transit', out_for_delivery: 'out_for_delivery', delivered: 'delivered', cancelled: 'cancelled',
};
const toIso = (s) => new Date(String(s).replace(' ', 'T') + 'Z').toISOString();

export async function importFromSqlite(file, { dryRun = false, log = console.log } = {}) {
  let Database;
  try { ({ default: Database } = await import('better-sqlite3')); }
  catch { throw new Error('better-sqlite3 is not installed. Run "npm i better-sqlite3" in server/ to use this script.'); }
  const sqlite = new Database(file, { readonly: true, fileMustExist: true });
  const orders = sqlite.prepare('SELECT * FROM orders ORDER BY id').all();
  const evStmt = sqlite.prepare('SELECT status, note, at FROM events WHERE order_id = ? ORDER BY id');
  const result = { imported: 0, skipped: 0, badPhone: 0 };

  await withTransaction(async (db) => {
    for (const o of orders) {
      if ((await db.query('SELECT 1 FROM orders WHERE tracking_number = $1', [o.code])).rowCount) { result.skipped++; continue; }
      let phone = normalizeNgPhone(o.phone);
      if (!phone) { result.badPhone++; phone = `legacy:${o.phone}`.slice(0, 40); } // keep the record; flag it for staff
      const status = STATUS_MAP[o.status] ?? 'booking_received';
      const c = (await db.query(
        `INSERT INTO customers(full_name, phone) VALUES($1,$2) ON CONFLICT (phone) DO UPDATE SET updated_at = now() RETURNING id`,
        [o.name, phone])).rows[0];
      const instructions = o.service ? `Service requested: ${o.service}` : '';
      const ins = (await db.query(
        `INSERT INTO orders(tracking_number, customer_id, pickup_address, destination_address, parcel_description, instructions, status, created_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [o.code, c.id, o.pickup, o.dropoff, o.item || '', instructions, status, toIso(o.created_at)])).rows[0];
      let prev = null;
      for (const e of evStmt.all(o.id)) {
        const s = STATUS_MAP[e.status] ?? 'booking_received';
        await db.query('INSERT INTO tracking_events(order_id, previous_status, new_status, note, created_at) VALUES($1,$2,$3,$4,$5)',
          [ins.id, prev, s, e.note || '', toIso(e.at)]);
        prev = s;
      }
      if (prev === null) await db.query("INSERT INTO tracking_events(order_id, previous_status, new_status, note) VALUES($1,NULL,$2,'Imported from original system')", [ins.id, status]);
      result.imported++;
    }
    if (dryRun) throw Object.assign(new Error('dry-run'), { dryRun: true });
  }).catch((e) => { if (!e.dryRun) throw e; });

  sqlite.close();
  log(`${dryRun ? '[dry run] ' : ''}Imported ${result.imported}, skipped ${result.skipped} already present, ${result.badPhone} with unrecognised phone numbers.`);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) { console.error('Usage: npm run import:sqlite -- /path/to/kanzy.db [--dry-run]'); process.exit(1); }
  importFromSqlite(file, { dryRun: process.argv.includes('--dry-run') })
    .then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
}
