import { useState } from 'react';
import { ConfirmDialog } from './ui.jsx';

export const ActiveBadge = ({ active, on = 'Active', off = 'Inactive' }) => <span className={`badge ${active ? 'green' : 'grey'}`}>{active ? on : off}</span>;

/** Activate immediately; deactivating asks for confirmation first (it can stop customers booking). */
export function ActiveToggle({ active, what, onChange, disabled }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (next) => { setBusy(true); try { await onChange(next); } finally { setBusy(false); setAsk(false); } };
  return (
    <>
      <button className="btn ghost sm" disabled={disabled || busy} onClick={() => (active ? setAsk(true) : run(true))}>{active ? 'Deactivate' : 'Activate'}</button>
      <ConfirmDialog open={ask} danger busy={busy} title={`Deactivate ${what}?`} message="Customers will no longer be able to book it. Existing bookings are not affected. You can activate it again later."
        confirmLabel="Deactivate" onConfirm={() => run(false)} onClose={() => setAsk(false)} />
    </>
  );
}

export function SearchForm({ initial = '', placeholder, onSearch, children }) {
  const [q, setQ] = useState(initial);
  return (
    <form className="inline" style={{ marginBottom: 14 }} onSubmit={(e) => { e.preventDefault(); onSearch(q.trim()); }} role="search">
      <input aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {children}
      <button className="btn sm">Search</button>
    </form>
  );
}
