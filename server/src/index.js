import { config } from './config/index.js';
import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { bootstrapSuperAdmin } from './services/authService.js';
import { settleBackground } from './utils/background.js';
import { paystackMode } from './integrations/paystack.js';
import { getSmsProvider } from './integrations/sms.js';

await migrate();
await bootstrapSuperAdmin();
const server = createApp().listen(config.port, () => {
  console.log(`Bluecrest API listening on :${config.port} (${config.env})`);
  console.log(`Payments: ${paystackMode() ? `Paystack ${paystackMode()} mode` : 'NOT CONFIGURED (online payment disabled)'} · SMS: ${getSmsProvider().name}`);
  if (config.isProd && paystackMode() === 'test') console.warn('WARNING: production is using a Paystack TEST key. No real money will be collected.');
  if (config.isProd && !config.publicUrl.startsWith('https://')) console.warn('WARNING: PUBLIC_URL/CLIENT_ORIGIN is not https. Secure cookies and Paystack callbacks need HTTPS.');
});
server.keepAliveTimeout = 65_000; // longer than typical load-balancer idle timeouts

// Graceful shutdown: stop taking requests, let in-flight ones and pending SMS finish, close the pool, then exit.
let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, shutting down…`);
  const force = setTimeout(() => { console.error('Forced exit after timeout'); process.exit(1); }, config.shutdownTimeoutMs);
  force.unref();
  server.close(async () => {
    await settleBackground().catch(() => {});
    await pool.end().catch(() => {});
    process.exit(0);
  });
  server.closeIdleConnections?.();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
