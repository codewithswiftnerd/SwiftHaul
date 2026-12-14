import { useState } from 'react';
import { api } from '../../../api.js';
import { useApi, fieldErrors } from '../../../components/hooks.js';
import { useToast } from '../../../components/Toast.jsx';
import { Alert, Loading, Empty, Dialog, Field } from '../../../components/ui.jsx';
import { ActiveBadge, ActiveToggle } from '../../../components/admin.jsx';

export default function Categories({ canEdit }) {
  const toast = useToast();
  const { data, error, loading, reload } = useApi('/admin/pricing/categories');
  const [dlg, setDlg] = useState(null);
  const [f, setF] = useState({});
  const [fe, setFe] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const open = (c) => { setFe({}); setErr(''); setF(c ? { name: c.name, description: c.description, sortOrder: c.sortOrder } : { name: '', description: '', sortOrder: 0 }); setDlg({ c }); };
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr(''); setFe({});
    try {
      const body = { ...f, sortOrder: Number(f.sortOrder) || 0 };
      if (dlg.c) await api(`/admin/pricing/categories/${dlg.c.id}`, { method: 'PATCH', body });
      else await api('/admin/pricing/categories', { method: 'POST', body });
      toast(dlg.c ? 'Parcel type updated' : 'Parcel type added'); setDlg(null); reload();
    } catch (x) { setFe(fieldErrors(x)); setErr(x.message); } finally { setBusy(false); }
  };
  const toggle = async (c, isActive) => {
    try { await api(`/admin/pricing/categories/${c.id}`, { method: 'PATCH', body: { isActive } }); reload(); } catch (x) { toast(x.message, 'err'); }
  };
  const rows = data?.categories ?? [];
  return (
    <section>
      {canEdit && <p><button className="btn" onClick={() => open(null)}>Add parcel type</button></p>}
      <Alert>{error}</Alert>
      {loading && !data ? <Loading /> : rows.length === 0 ? <Empty title="No parcel types yet">Add the parcel sizes or kinds you price differently.</Empty> : (
        <div className="scroll"><table>
          <thead><tr><th>Name</th><th>Description</th><th>Order</th><th>Status</th>{canEdit && <th />}</tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id} className={c.isActive ? '' : 'muted-row'}><td><b>{c.name}</b></td><td>{c.description || '—'}</td><td>{c.sortOrder}</td><td><ActiveBadge active={c.isActive} /></td>
              {canEdit && <td style={{ whiteSpace: 'nowrap' }}><button className="btn ghost sm" onClick={() => open(c)}>Edit</button> <ActiveToggle active={c.isActive} what={c.name} onChange={(v) => toggle(c, v)} /></td>}</tr>))}
          </tbody></table></div>
      )}
      <Dialog open={!!dlg} onClose={() => setDlg(null)} title={dlg?.c ? `Edit ${dlg.c.name}` : 'Add parcel type'}>
        <form onSubmit={save}>
          <Alert>{err}</Alert>
          <Field label="Name" error={fe.name}><input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={60} /></Field>
          <Field label="Description (shown to customers)" error={fe.description}><input value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={300} /></Field>
          <Field label="Display order" error={fe.sortOrder} hint="Lower numbers appear first."><input type="number" min="0" max="1000" value={f.sortOrder ?? 0} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} /></Field>
          <div className="actions"><button type="button" className="btn ghost" onClick={() => setDlg(null)}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
        </form>
      </Dialog>
    </section>
  );
}
