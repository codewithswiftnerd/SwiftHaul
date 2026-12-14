import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useApi, fieldErrors } from '../../components/hooks.js';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading, Empty, Pager, Dialog, Field } from '../../components/ui.jsx';
import { ActiveBadge, SearchForm } from '../../components/admin.jsx';
import { normalizeNgPhone } from '../../components/validate.js';

const EMPTY = { fullName: '', email: '', phone: '', password: '', vehicleType: '', plateNumber: '', notes: '' };

export default function Riders() {
  const { can } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(`/admin/riders?${new URLSearchParams({ page, pageSize: 25, ...(q ? { q } : {}) })}`);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [fe, setFe] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const create = async (e) => {
    e.preventDefault(); setErr(''); setFe({});
    if (!normalizeNgPhone(f.phone)) { setFe({ phone: 'Enter a valid Nigerian phone number' }); return; }
    setBusy(true);
    try { await api('/admin/riders', { method: 'POST', body: f }); toast('Rider registered'); setOpen(false); setF(EMPTY); reload(); }
    catch (x) { setFe(fieldErrors(x)); setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="bar"><h1>Riders</h1>{can('riders.manage') && <button className="btn" onClick={() => { setErr(''); setFe({}); setOpen(true); }}>Register rider</button>}</div>
      <SearchForm placeholder="Name, email, phone or plate" onSearch={(v) => { setPage(1); setQ(v); }} />
      <Alert>{error}</Alert>
      {loading && !data ? <Loading /> : !data || data.rows.length === 0 ? <Empty title={q ? 'No riders match' : 'No riders yet'}>{!q && 'Register riders so dispatchers can assign deliveries to them.'}</Empty> : (
        <div className="scroll"><table>
          <thead><tr><th>Rider</th><th>Phone</th><th>Vehicle</th><th>Active deliveries</th><th>Delivered</th><th>Status</th></tr></thead>
          <tbody>{data.rows.map((r) => (
            <tr key={r.id} className="click" onClick={() => nav(`/admin/riders/${r.id}`)}>
              <td><b>{r.fullName}</b><br /><small className="muted">{r.email}</small></td><td>{r.phone || '—'}</td>
              <td>{[r.vehicleType, r.plateNumber].filter(Boolean).join(' · ') || '—'}</td><td>{r.activeDeliveries}</td><td>{r.deliveredCount}</td>
              <td><ActiveBadge active={r.isActive} off="Deactivated" /></td></tr>))}</tbody>
        </table><Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="Register rider">
        <form onSubmit={create} noValidate>
          <Alert>{err}</Alert>
          <Field label="Full name" error={fe.fullName}><input value={f.fullName} onChange={set('fullName')} required /></Field>
          <Field label="Email (used to sign in)" error={fe.email}><input type="email" value={f.email} onChange={set('email')} required autoComplete="off" /></Field>
          <Field label="Phone" error={fe.phone} hint="Customers and staff call the rider on this number."><input value={f.phone} onChange={set('phone')} inputMode="tel" required /></Field>
          <Field label="Temporary password" error={fe.password} hint="At least 10 characters. The rider can change it in the rider app."><input type="password" value={f.password} onChange={set('password')} required autoComplete="new-password" /></Field>
          <Field label="Vehicle type (optional)" error={fe.vehicleType}><input value={f.vehicleType} onChange={set('vehicleType')} maxLength={40} /></Field>
          <Field label="Plate number (optional)" error={fe.plateNumber}><input value={f.plateNumber} onChange={set('plateNumber')} maxLength={20} /></Field>
          <Field label="Notes (optional, staff only)" error={fe.notes}><input value={f.notes} onChange={set('notes')} maxLength={300} /></Field>
          <div className="actions"><button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Register'}</button></div>
        </form>
      </Dialog>
    </>
  );
}
