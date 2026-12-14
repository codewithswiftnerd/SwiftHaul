import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useApi, fieldErrors } from '../../components/hooks.js';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading, Empty, Pager, Dialog, Field, ConfirmDialog, StatusBadge } from '../../components/ui.jsx';
import { ActiveBadge } from '../../components/admin.jsx';

function Deliveries({ rows }) {
  return (
    <div className="scroll"><table>
      <thead><tr><th>Tracking</th><th>Route</th><th>Status</th><th>Assigned</th></tr></thead>
      <tbody>{rows.map((d) => (
        <tr key={`${d.orderId}-${d.assignedAt}`}><td><Link to={`/admin/orders/${d.orderId}`}>{d.trackingNumber}</Link>{!d.isCurrent && <><br /><small className="muted">reassigned away</small></>}</td>
          <td>{d.pickup} to {d.destination}</td><td><StatusBadge status={d.status} label={d.statusLabel} /></td><td>{fmtDate(d.assignedAt)}</td></tr>))}</tbody>
    </table></div>
  );
}

export default function RiderDetail() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(`/admin/riders/${id}?page=${page}&pageSize=20`);
  const [dlg, setDlg] = useState(null);
  const [f, setF] = useState({});
  const [fe, setFe] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const r = data?.rider;
  const open = (k) => { setErr(''); setFe({}); setF(k === 'edit' ? { fullName: r.fullName, phone: r.phone || '', vehicleType: r.vehicleType || '', plateNumber: r.plateNumber || '', notes: r.notes || '' } : { newPassword: '' }); setDlg(k); };
  const call = async (path, method, body, msg) => {
    setBusy(true); setErr(''); setFe({});
    try { await api(path, { method, body }); toast(msg); setDlg(null); reload(); }
    catch (x) { setFe(fieldErrors(x)); setErr(x.message); } finally { setBusy(false); }
  };
  if (!data) return <>{error ? <Alert>{error}</Alert> : <Loading />}<Link to="/admin/riders">Back to riders</Link></>;
  const manage = can('riders.manage');
  return (
    <>
      <p><Link to="/admin/riders">Back to riders</Link></p>
      <h1>{r.fullName} <ActiveBadge active={r.isActive} off="Deactivated" /></h1>
      <Alert>{dlg ? '' : err}</Alert>
      <div className="two">
        <section className="panel"><h2>Profile</h2><dl className="kv">
          <dt>Email</dt><dd>{r.email}</dd><dt>Phone</dt><dd>{r.phone ? <a href={`tel:${r.phone}`}>{r.phone}</a> : '—'}</dd>
          <dt>Vehicle</dt><dd>{[r.vehicleType, r.plateNumber].filter(Boolean).join(' · ') || '—'}</dd><dt>Notes</dt><dd>{r.notes || '—'}</dd>
          <dt>Last sign in</dt><dd>{r.lastLoginAt ? fmtDate(r.lastLoginAt) : 'Never'}</dd><dt>Delivered</dt><dd>{r.deliveredCount}</dd></dl>
          {manage && <div className="actions" style={{ justifyContent: 'flex-start' }}>
            <button className="btn ghost sm" onClick={() => open('edit')}>Edit</button>
            <button className="btn ghost sm" onClick={() => open('password')}>Reset password</button>
            {r.isActive ? <button className="btn ghost sm" onClick={() => { setErr(''); setDlg('deactivate'); }}>Deactivate</button>
              : <button className="btn sm" onClick={() => call(`/admin/riders/${id}`, 'PATCH', { isActive: true }, 'Rider activated')}>Activate</button>}
          </div>}
        </section>
        <section className="panel"><h2>Current deliveries ({data.current.length})</h2>
          {data.current.length === 0 ? <p className="muted">None right now.</p> : <Deliveries rows={data.current} />}</section>
      </div>
      <section className="panel"><h2>Delivery history</h2>
        {data.history.rows.length === 0 ? <Empty title="No history yet" /> : <><Deliveries rows={data.history.rows} /><Pager page={data.history.page} pageSize={data.history.pageSize} total={data.history.total} onPage={setPage} /></>}
      </section>
      <Dialog open={dlg === 'edit' || dlg === 'password'} onClose={() => setDlg(null)} title={dlg === 'edit' ? 'Edit rider' : 'Reset password'}>
        <form onSubmit={(e) => { e.preventDefault(); if (dlg === 'edit') call(`/admin/riders/${id}`, 'PATCH', f, 'Changes saved'); else call(`/admin/riders/${id}/reset-password`, 'POST', f, 'Password reset'); }}>
          <Alert>{err}</Alert>
          {dlg === 'edit' ? <>
            <Field label="Full name" error={fe.fullName}><input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required /></Field>
            <Field label="Phone" error={fe.phone}><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" required /></Field>
            <Field label="Vehicle type" error={fe.vehicleType}><input value={f.vehicleType} onChange={(e) => setF({ ...f, vehicleType: e.target.value })} /></Field>
            <Field label="Plate number" error={fe.plateNumber}><input value={f.plateNumber} onChange={(e) => setF({ ...f, plateNumber: e.target.value })} /></Field>
            <Field label="Notes" error={fe.notes}><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          </> : <Field label="New password" error={fe.newPassword} hint="At least 10 characters. The rider is signed out everywhere."><input type="password" value={f.newPassword} onChange={(e) => setF({ newPassword: e.target.value })} required autoComplete="new-password" /></Field>}
          <div className="actions"><button type="button" className="btn ghost" onClick={() => setDlg(null)}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
        </form>
      </Dialog>
      <ConfirmDialog open={dlg === 'deactivate'} danger busy={busy} title={`Deactivate ${r.fullName}?`}
        message={err || 'They are signed out immediately and cannot be assigned deliveries. Reassign any active deliveries first.'}
        confirmLabel="Deactivate" onConfirm={() => call(`/admin/riders/${id}`, 'PATCH', { isActive: false }, 'Rider deactivated')} onClose={() => setDlg(null)} />
    </>
  );
}
