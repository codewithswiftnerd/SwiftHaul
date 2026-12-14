import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useToast } from '../components/Toast.jsx';
import { Alert, Field } from '../components/ui.jsx';

/** Profile and password change, shared by staff and riders. */
export default function Account() {
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ currentPassword: '', newPassword: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api('/auth/change-password', { method: 'POST', body: f }); setF({ currentPassword: '', newPassword: '' }); toast('Password changed'); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <>
      <h1>My account</h1>
      <section className="panel" style={{ maxWidth: 520 }}><dl className="kv"><dt>Name</dt><dd>{user.fullName}</dd><dt>Email</dt><dd>{user.email}</dd><dt>Phone</dt><dd>{user.phone || '—'}</dd><dt>Role</dt><dd>{user.roleLabel}</dd></dl></section>
      <form className="panel" style={{ maxWidth: 520 }} onSubmit={submit}>
        <h2>Change password</h2><Alert>{err}</Alert>
        <Field label="Current password"><input type="password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} required autoComplete="current-password" /></Field>
        <Field label="New password" hint="At least 10 characters. Other devices will be signed out."><input type="password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} required autoComplete="new-password" /></Field>
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </>
  );
}
