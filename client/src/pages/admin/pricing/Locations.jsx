import { useState } from 'react';
import { api } from '../../../api.js';
import { useApi, fieldErrors } from '../../../components/hooks.js';
import { useToast } from '../../../components/Toast.jsx';
import { Alert, Loading, Empty, Dialog, Field } from '../../../components/ui.jsx';
import { ActiveBadge, ActiveToggle } from '../../../components/admin.jsx';


export default function Locations({ canEdit }) {
  const toast = useToast();
  const { data, error, loading, reload } = useApi('/admin/pricing/locations');
  const [dlg, setDlg] = useState(null);
  const [f, setF] = useState({});
  const [fe, setFe] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const open = (loc) => { setFe({}); setErr(''); setF(loc ? { name: loc.name, serviceArea: loc.serviceArea } : { name: '', serviceArea: '' }); setDlg({ loc }); };
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr(''); setFe({});
    try {
      if (dlg.loc) await api(`/admin/pricing/locations/${dlg.loc.id}`, { method: 'PATCH', body: f });
      else await api('/admin/pricing/locations', { method: 'POST', body: f });
      toast(dlg.loc ? 'Location updated' : 'Location added'); setDlg(null); reload();
    } catch (x) { setFe(fieldErrors(x)); setErr(x.message); } finally { setBusy(false); }
  };
  const toggle = async (loc, isActive) => {
    try { await api(`/admin/pricing/locations/${loc.id}`, { method: 'PATCH', body: { isActive } }); toast(isActive ? 'Location activated' : 'Location deactivated'); reload(); }
    catch (x) { toast(x.message, 'err'); }
  };
  const rows = data?.locations ?? [];
  return (
    <section>
      {canEdit && <p><button className="btn" onClick={() => open(null)}>Add location</button></p>}
      <Alert>{error}</Alert>
      {loading && !data ? <Loading /> : rows.length === 0 ? <Empty title="No locations yet">Add the Port Harcourt and Lagos areas you pick up from and deliver to.</Empty> : (
        <div className="scroll"><table>
          <thead><tr><th>Area name</th><th>City</th><th>Status</th>{canEdit && <th />}</tr></thead>
          <tbody>{rows.map((l) => (
            <tr key={l.id} className={l.isActive ? '' : 'muted-row'}><td><b>{l.name}</b></td><td>{l.areaLabel}</td><td><ActiveBadge active={l.isActive} /></td>
              {canEdit && <td style={{ whiteSpace: 'nowrap' }}><button className="btn ghost sm" onClick={() => open(l)}>Edit</button> <ActiveToggle active={l.isActive} what={l.name} onChange={(v) => toggle(l, v)} /></td>}</tr>))}
          </tbody></table></div>
      )}
      <Dialog open={!!dlg} onClose={() => setDlg(null)} title={dlg?.loc ? `Edit ${dlg.loc.name}` : 'Add location'}>
        <form onSubmit={save}>
          <Alert>{err}</Alert>
          <Field label="Location name" error={fe.name} hint="A port, airport, warehouse or city, as customers know it. For example: Apapa Port."><input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={80} /></Field>
          <Field label="Country or region" error={fe.serviceArea} hint="Locations are grouped by this in the booking form. For example: Nigeria."><input value={f.serviceArea ?? ''} onChange={(e) => setF({ ...f, serviceArea: e.target.value })} required maxLength={60} /></Field>
          <div className="actions"><button type="button" className="btn ghost" onClick={() => setDlg(null)}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
        </form>
      </Dialog>
    </section>
  );
}
