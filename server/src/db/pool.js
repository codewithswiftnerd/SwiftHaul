import pg from 'pg';
import { config } from '../config/index.js';
import { runInBackground } from '../utils/background.js';

// Return bigint columns as numbers (safe: kobo amounts and ids stay far below 2^53) and COUNT(*) as numbers.
pg.types.setTypeParser(20, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10, idleTimeoutMillis: 30_000 });
pool.on('error', (e) => console.error('Unexpected Postgres error', e.message));

export const query = (text, params) => pool.query(text, params);

/**
 * Run fn(client) inside a transaction; commits on success, rolls back on any throw.
 * Code inside may push functions onto `client.afterCommit`; they run in the background only after a successful
 * COMMIT (used for SMS), so a slow or failing side effect can never break or undo the transaction.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  client.afterCommit = [];
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    for (const hook of client.afterCommit) runInBackground(hook, 'after-commit');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.afterCommit = null;
    client.release();
  }
}
