import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { loadAuthUser, COOKIE_NAME } from '../services/authService.js';
import { ah, unauthorized, forbidden } from '../utils/errors.js';

/** Verifies the session cookie and loads the user's CURRENT role and permissions from the database. */
export const authenticate = ah(async (req, _res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw unauthorized();
  let payload;
  try { payload = jwt.verify(token, config.jwtSecret); } catch { throw unauthorized(); }
  const user = await loadAuthUser(payload.sub);
  // Deactivated users, and tokens issued before a password change / forced sign-out, are rejected immediately.
  if (!user || !user.is_active || user.token_version !== payload.tv) throw unauthorized();
  req.user = user;
  next();
});

/** Require ALL listed permissions. Always mount after authenticate. */
export const requirePermission = (...keys) => (req, _res, next) =>
  keys.every((k) => req.user?.permissions.includes(k)) ? next() : next(forbidden());

/** Require ANY of the listed permissions. */
export const requireAnyPermission = (...keys) => (req, _res, next) =>
  keys.some((k) => req.user?.permissions.includes(k)) ? next() : next(forbidden());
