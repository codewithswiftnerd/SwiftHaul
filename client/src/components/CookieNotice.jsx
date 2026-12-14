import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const KEY = 'bluecrest_cookie_notice_v1';

/**
 * Short notice about what the site stores. Bluecrest uses no advertising or analytics cookies: only a sign-in
 * cookie for staff and riders, and the browser's local storage to remember small choices like this one.
 */
export default function CookieNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked: show it */ }
    if (seen) return undefined;
    let t; let live = true;
    t = setTimeout(() => { if (live) setShow(true); }, 1200);
    return () => { live = false; clearTimeout(t); };
  }, []);
  if (!show) return null;
  const ok = () => { try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ } setShow(false); };
  return (
    <div className="cookie" role="region" aria-label="Cookie notice">
      <p>We only use the cookies and storage the site needs to work, like keeping staff signed in. No advertising or tracking cookies. <Link to="/privacy">Privacy policy</Link></p>
      <button type="button" className="btn sm" onClick={ok}>Okay</button>
    </div>
  );
}
