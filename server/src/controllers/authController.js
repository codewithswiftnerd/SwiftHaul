import * as auth from '../services/authService.js';
import { ah } from '../utils/errors.js';

export const login = ah(async (req, res) => {
  const { user, token } = await auth.login({ ...req.body, ip: req.ip });
  res.cookie(auth.COOKIE_NAME, token, auth.cookieOptions());
  res.json({ user: auth.publicUser(user) });
});

export const logout = (_req, res) => { res.clearCookie(auth.COOKIE_NAME, { ...auth.cookieOptions(), maxAge: undefined }); res.json({ ok: true }); };

export const me = (req, res) => res.json({ user: auth.publicUser(req.user) });

export const changePassword = ah(async (req, res) => {
  const token = await auth.changePassword({ userId: req.user.id, ...req.body, ip: req.ip });
  res.cookie(auth.COOKIE_NAME, token, auth.cookieOptions()); // keep this device signed in
  res.json({ ok: true });
});
