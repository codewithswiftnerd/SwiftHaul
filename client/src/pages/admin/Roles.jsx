import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading } from '../../components/ui.jsx';

export default function Roles() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(null);
  const sync = (d) => { setData(d); setDraft(Object.fromEntries(d.roles.map((r) => [r.id, r.permissions]))); };
  useEffect(() => { api('/admin/roles').then(sync).catch((x) => setErr(x.message)); }, []);
  const toggle = (rid, key) => setDraft((d) => ({ ...d, [rid]: d[rid].includes(key) ? d[rid].filter((k) => k !== key) : [...d[rid], key] }));
  const save = async (r) => {
    setBusy(r.id); setErr('');
    try { const d = await api(`/admin/roles/${r.id}/permissions`, { method: 'PUT', body: { permissions: draft[r.id] } }); setData((x) => ({ ...x, roles: d.roles })); toast(`${r.label} permissions saved`); }
    catch (x) { setErr(x.message); } finally { setBusy(null); }
  };
  if (!data) return err ? <Alert>{err}</Alert> : <Loading />;
  return (
    <>
      <h1>Roles and permissions</h1>
      <p className="muted">Changes apply to everyone in the role on their next action. Staff and role management stay with Super Admin only.</p>
      <Alert>{err}</Alert>
      {data.roles.map((r) => {
        const dirty = JSON.stringify([...draft[r.id]].sort()) !== JSON.stringify([...r.permissions].sort());
        const options = r.name === 'rider' ? data.permissions.filter((p) => p.key === 'deliveries.own') : data.permissions.filter((p) => p.key !== 'deliveries.own');
        return (
          <section className="panel" key={r.id}>
            <div className="bar"><h2>{r.label}</h2>{r.locked ? <span className="badge grey">Locked: full access</span> : <button className="btn sm" disabled={!dirty || busy === r.id} onClick={() => save(r)}>{busy === r.id ? 'Saving…' : 'Save'}</button>}</div>
            <p className="muted">{r.description}</p>
            <div className="perm-grid">{options.map((p) => (
              <label className="perm" key={p.key}>
                <input type="checkbox" checked={draft[r.id].includes(p.key)} disabled={r.locked || p.restricted} onChange={() => toggle(r.id, p.key)} />
                <span>{p.key}<small>{p.description}{p.restricted && !r.locked ? ' (Super Admin only)' : ''}</small></span>
              </label>))}</div>
          </section>
        );
      })}
    </>
  );
}
