import { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { BRAND } from '../../brand.js';
import { STAFF_PATH } from '../../staffPath.js';

const NAV = [
  ['/admin', 'Dashboard', ['reports.view'], true],
  ['/admin/orders', 'Bookings', ['orders.view', 'orders.view_approved']],
  ['/admin/dispatch', 'Dispatch', ['orders.assign']],
  ['/admin/payments', 'Payments', ['payments.view']],
  ['/admin/messages', 'Messages', ['enquiries.manage']],
  ['/admin/customers', 'Customers', ['customers.view']],
  ['/admin/riders', 'Riders', ['riders.view']],
  ['/admin/pricing', 'Pricing', ['pricing.view']],
  ['/admin/notifications', 'SMS log', ['notifications.view']],
  ['/admin/staff', 'Staff', ['users.manage']],
  ['/admin/roles', 'Roles and permissions', ['roles.manage']],
  ['/admin/settings', 'Settings', ['settings.manage']],
  ['/admin/audit', 'Audit log', ['audit.view']],
  ['/admin/account', 'My account', null],
];

export default function AdminLayout() {
  const { user, logout, can } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const nav = useNavigate();
  useEffect(() => setOpen(false), [pathname]);
  const items = NAV.filter(([, , perms]) => !perms || can(...perms));
  const out = async () => { await logout(); nav(STAFF_PATH); };
  return (
    <div className="app">
      <div className="topbar"><span className="logo">{BRAND.short}</span><button className="btn ghost sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button></div>
      <aside className={`side${open ? ' open' : ''}`}>
        <span className="logo">{BRAND.short}<span> Staff</span></span>
        <nav aria-label="Staff" style={{ display: 'grid', gap: 4 }}>
          {items.map(([to, label, , end]) => <NavLink key={to} to={to} end={end} className="nav-item">{label}</NavLink>)}
        </nav>
        <div className="who"><b>{user.fullName}</b><span className="muted">{user.roleLabel}</span><br /><button className="btn ghost sm" style={{ marginTop: 8 }} onClick={out}>Sign out</button></div>
      </aside>
      <main className="main"><Outlet /></main>
    </div>
  );
}
