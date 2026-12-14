import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { STAFF_PATH } from '../staffPath.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const { pathname } = useLocation();
  // Only staff and rider pages need the session, so public visitors never trigger a (401) session check.
  const needsSession = /^\/(admin|rider)(\/|$)/.test(pathname) || pathname === STAFF_PATH;

  useEffect(() => {
    if (!needsSession || ready) return;
    api('/auth/me').then((d) => setUser(d.user)).catch(() => setUser(null)).finally(() => setReady(true));
  }, [needsSession, ready]);

  useEffect(() => {
    const out = () => setUser(null);
    window.addEventListener('kz:signed-out', out);
    return () => window.removeEventListener('kz:signed-out', out);
  }, []);

  const login = useCallback(async (email, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { email, password } });
    setUser(d.user); return d.user;
  }, []);
  const logout = useCallback(async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null); }, []);
  const can = useCallback((...keys) => !!user && keys.some((k) => user.permissions.includes(k)), [user]);

  return <Ctx.Provider value={{ user, ready, login, logout, can }}>{children}</Ctx.Provider>;
}
