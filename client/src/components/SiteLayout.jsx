import { useEffect, useState } from 'react';
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import { useSettings } from './useSettings.js';
import CookieNotice from './CookieNotice.jsx';
import { BRAND } from '../brand.js';

const LINKS = [['/', 'Home', true], ['/services', 'Services'], ['/calculator', 'Get a quote'], ['/track', 'Track shipment'], ['/about', 'About'], ['/faq', 'FAQ'], ['/contact', 'Contact']];
const FOOT = [
  ['Ship with us', [['/book', 'Book a shipment'], ['/calculator', 'Get a quote'], ['/track', 'Track shipment'], ['/services', 'Services']]],
  ['Company', [['/about', 'About'], ['/contact', 'Contact'], ['/faq', 'FAQ']]],
  ['Legal', [['/privacy', 'Privacy policy'], ['/terms', 'Terms and conditions']]],
];


export default function SiteLayout() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();
  const s = useSettings();
  const b = s?.business;
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  // Close the mobile menu with Escape, and stop the page behind it from scrolling while it is open.
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', esc);
    document.body.classList.add('menu-open');
    return () => { document.removeEventListener('keydown', esc); document.body.classList.remove('menu-open'); };
  }, [open]);
  const name = b?.name || BRAND.name;
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className={`site-header${scrolled ? ' scrolled' : ''}${open ? ' is-open' : ''}`}>
        <div className="wrap bar">
          <Link className="logo brand-lock" to="/" aria-label={`${name}, home`}><img src={BRAND.logo} alt="" width="60" height="54" /><span className="brand-word"><b>{BRAND.short}</b><small>{BRAND.kind}</small></span></Link>
          <nav id="site-nav" className={`nav${open ? ' open' : ''}`} aria-label="Main">
            {LINKS.map(([to, label, end]) => <NavLink key={to} to={to} end={end}>{label}</NavLink>)}
            <Link to="/book" className="btn sm nav-cta">Book a shipment</Link>
          </nav>
          <div className="head-actions">
            <Link to="/book" className="btn sm head-book">Book a shipment</Link>
            <button type="button" className="burger menu-btn" aria-expanded={open} aria-controls="site-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
              <span /><span /><span />
            </button>
          </div>
        </div>
      </header>
      {open && <button type="button" className="nav-scrim" aria-label="Close menu" tabIndex={-1} onClick={() => setOpen(false)} />}
      <main id="main" key={pathname} className="page-in"><Outlet /></main>
      <footer className="site-footer">
        <div className="wrap foot">
          <div className="foot-brand">
            <Link to="/" className="foot-logo" aria-label={`${name}, home`}><img src={BRAND.logo} alt="" width="56" height="51" /><b>{name}</b></Link>
            <p>{BRAND.footer}</p>
          </div>
          {FOOT.map(([h, links]) => (
            <div key={h}><h3>{h}</h3><ul>{links.map(([to, l]) => <li key={to}><Link to={to}>{l}</Link></li>)}</ul></div>
          ))}
          <div><h3>Get in touch</h3>
            <ul>
              <li><Link to="/contact?about=quote">Custom quote</Link></li>
              <li><Link to="/contact?about=shipment">Help with a shipment</Link></li>
              {b?.address && <li className="foot-addr">{b.address}</li>}
            </ul>
          </div>
        </div>
        <div className="wrap copy"><span>© {new Date().getFullYear()} {name}</span></div>
      </footer>
      <CookieNotice />
    </>
  );
}
