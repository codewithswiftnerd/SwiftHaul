import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { BRAND } from '../../brand.js';
import { STAFF_PATH } from '../../staffPath.js';

/** Mobile-first shell: compact header, content, and a bottom tab bar within thumb reach. */
export default function RiderLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  return (
    <div className="rider-app">
      <header className="rider-top"><span className="logo">{BRAND.short}<span> Driver</span></span>
        <button className="btn ghost sm" onClick={async () => { await logout(); nav(STAFF_PATH); }}>Sign out</button></header>
      <main className="rider" id="main"><p className="muted" style={{ margin: '0 0 8px' }}>Signed in as {user.fullName}</p><Outlet /></main>
      <nav className="rider-tabs" aria-label="Rider">
        <NavLink to="/rider" end>Deliveries</NavLink><NavLink to="/rider/history">History</NavLink><NavLink to="/rider/profile">Profile</NavLink>
      </nav>
    </div>
  );
}
