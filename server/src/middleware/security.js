import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';
import { forbidden } from '../utils/errors.js';

export const limit = (windowMs, max) => rateLimit({
  windowMs, max, standardHeaders: true, legacyHeaders: false,
  skip: () => config.isTest,
  message: { error: 'Too many requests. Please wait and try again.', code: 'rate_limited' },
});

/**
 * CSRF defence in depth (cookies are already SameSite=Strict): state-changing requests that carry an
 * Origin header must come from our own origin.
 */
export function sameOriginForWrites(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  const allowed = new Set([config.clientOrigin, `${req.protocol}://${req.get('host')}`]);
  if (allowed.has(origin)) return next();
  next(forbidden('Cross-origin request blocked.'));
}
