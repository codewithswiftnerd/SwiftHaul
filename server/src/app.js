import express from 'express';
import compression from 'compression';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config/index.js';
import routes from './routes/index.js';
import { sameOriginForWrites, limit } from './middleware/security.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { webhook as paystackWebhook } from './controllers/paymentController.js';
import { registerNotificationListeners } from './services/notificationService.js';
import { pool } from './db/pool.js';

/** Liveness + database check for the host's health probe. Says nothing about configuration secrets. */
async function health(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'up' });
  } catch {
    res.status(503).json({ ok: false, db: 'down' });
  }
}

export function createApp() {
  registerNotificationListeners();
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        upgradeInsecureRequests: config.isProd ? [] : null,
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
      },
    },
  }));
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(compression());
  app.get('/api/health', health);
  // Raw body for the Paystack webhook: the HMAC signature must be checked against the exact bytes received.
  app.post('/api/payments/paystack/webhook', limit(60 * 1000, 300), express.raw({ type: 'application/json', limit: '256kb' }), paystackWebhook);
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());
  app.use('/api', sameOriginForWrites, routes);
  app.use('/api', notFoundHandler);

  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (existsSync(dist)) {
    // Vite puts content-hashed files in /assets, so they can be cached for a year. index.html must always be revalidated
    // so a new deploy is picked up immediately.
    app.use(express.static(dist, {
      index: false,
      setHeaders: (res, file) => res.setHeader('Cache-Control', file.includes(`${path.sep}assets${path.sep}`)
        ? 'public, max-age=31536000, immutable' : file.endsWith('.html') ? 'no-cache' : 'public, max-age=86400'),
    }));
    app.get('*', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(dist, 'index.html')); });
  }
  app.use(errorHandler);
  return app;
}
