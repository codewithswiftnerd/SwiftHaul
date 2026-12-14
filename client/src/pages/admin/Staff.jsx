import { useEffect, useState, useCallback } from 'react';
import { api, fmtDate, ApiError } from '../../api.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading, Empty, Dialog, Field } from '../../components/ui.jsx';

const ROLES = [['super_admin', 'Super Admin'], ['admin', 'Administrator / Secretary'], ['dispatcher', 'Dispatcher']];

export default function Staff() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [dlg, setDlg] = useState(null); // {type:'create'|'edit'|'password', user?}
  const [f, setF] = useState({});
  const [fe, setFe] = useState({});
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/admin/users').then((d) => setRows(d.users)).catch((x) => setErr(x.message)), []);
  useEffect(() => { load(); }, [load]);

  const open = (type, user) => {
    setFe({}); setFormErr('');
    setF(type === 'create' ? { fullName: '', email: '', phone: '', role: 'admin', password: '' }
      : type === 'edit' ? { fullName: user.fullName, phone: user.phone || '', role: user.role, isActive: user.isActive } : { newPassword: '' });
    setDlg({ type, user });
  };
  const close = () => setDlg(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setFe({}); setFormErr('');
    try {
      if (dlg.type === 'create') await api('/admin/users', { method: 'POST', body: { ...f, phone: f.phone || undefined } });
      if (dlg.type === 'edit') await api(`/admin/users/${dlg.user.id}`, { method: 'PATCH', body: { ...f, phone: f.phone || null } });
      if (dlg.type === 'password') await api(`/admin/users/${dlg.user.id}/reset-password`, { method: 'POST', body: f });
      toast(dlg.type === 'create' ? 'Staff account created' : dlg.type === 'edit' ? 'Changes saved' : 'Password reset');
      close(); load();
    } catch (x) {
      if (x instanceof ApiError && x.details) setFe(Object.fromEntries(x.details.map((d) => [d.field, d.message])));
      setFormErr(x.message);
    } finally { setBusy(false); }
  };

  return (
    <>
      <div className="bar"><h1>Staff</h1><button className="btn" onClick={() => open('create')}>Add staff member</button></div>
      <p className="muted">Riders are registered from Rider Management.</p>
      <Alert>{err}</Alert>
      {!rows && !err ? <Loading /> : rows && (rows.length === 0 ? <Empty title="No staff yet" /> : (
        <div className="scroll"><table>
          <thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Last sign in</th><th></th></tr></thead>
          <tbody>{rows.map((u) => (
            <tr key={u.id}><td><b>{u.fullName}</b><br /><small className="muted">{u.email}</small></td><td>{u.roleLabel}</td>
              <td><span className={`badge ${u.isActive ? 'green' : 'grey'}`}>{u.isActive ? 'Active' : 'Deactivated'}</span></td>
              <td>{u.lastLoginAt ? fmtDate(u.lastLoginAt) : 'Never'}</td>
              <td style={{ whiteSpace: 'nowrap' }}><button className="btn ghost sm" onClick={() => open('edit', u)}>Edit</button>{' '}<button className="btn ghost sm" onClick={() => open('password', u)}>Reset password</button></td></tr>))}</tbody>
        </table></div>
      ))}
      <Dialog open={!!dlg} onClose={close} title={dlg?.type === 'create' ? 'Add staff member' : dlg?.type === 'edit' ? `Edit ${dlg?.user.fullName}` : `Reset password for ${dlg?.user.fullName}`}>
        <form onSubmit={submit}>
          <Alert>{formErr}</Alert>
          {dlg?.type === 'create' && <Field label="Email" error={fe.email}><input type="email" value={f.email} onChange={set('email')} required /></Field>}
          {dlg?.type !== 'password' && <>
            <Field label="Full name" error={fe.fullName}><input value={f.fullName} onChange={set('fullName')} required /></Field>
            <Field label="Phone (optional)" error={fe.phone}><input value={f.phone} onChange={set('phone')} inputMode="tel" /></Field>
            <Field label="Role" error={fe.role}><select value={f.role} onChange={set('role')} disabled={dlg?.user?.id === me.id}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          </>}
          {dlg?.type === 'edit' && <label className="perm"><input type="checkbox" checked={f.isActive} onChange={set('isActive')} disabled={dlg.user.id === me.id} /><span>Account is active<small>Deactivated staff are signed out immediately.</small></span></label>}
          {dlg?.type === 'create' && <Field label="Temporary password" error={fe.password} hint="At least 10 characters. They can change it under My account."><input type="password" value={f.password} onChange={set('password')} required autoComplete="new-password" /></Field>}
          {dlg?.type === 'password' && <Field label="New password" error={fe.newPassword} hint="They will be signed out everywhere."><input type="password" value={f.newPassword} onChange={set('newPassword')} required autoComplete="new-password" /></Field>}
          <div className="actions"><button type="button" className="btn ghost" onClick={close}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
        </form>
      </Dialog>
    </>
  );
}
