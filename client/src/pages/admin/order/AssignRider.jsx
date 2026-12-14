import { useEffect, useState } from 'react';
import { api } from '../../../api.js';
import { Dialog, Alert, Loading, Empty } from '../../../components/ui.jsx';

let cache = null;
/** Rider picker: one tap on a rider assigns them (the second of the "two taps" from the dispatch list). */
export default function AssignRider({ order, open, onClose, onAssigned }) {
  const [riders, setRiders] = useState(cache);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(null);
  useEffect(() => {
    if (!open) return;
    setErr('');
    api('/admin/riders/assignable').then((d) => { cache = d.riders; setRiders(d.riders); }).catch((x) => setErr(x.message));
  }, [open]);
  const pick = async (r) => {
    setBusy(r.id); setErr('');
    try { const d = await api(`/admin/orders/${order.id}/assign`, { method: 'POST', body: { riderId: r.id } }); onAssigned(d.order, r); }
    catch (x) { setErr(x.message); } finally { setBusy(null); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={`${order?.riderName || order?.assignment ? 'Reassign' : 'Assign'} ${order?.trackingNumber ?? ''}`}>
      <Alert>{err}</Alert>
      {!riders ? <Loading label="Loading riders…" /> : riders.length === 0 ? <Empty title="No active riders">Register riders under Riders first.</Empty> : (
        <ul className="list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {riders.map((r) => {
            const current = order?.riderId === r.id || order?.assignment?.rider_id === r.id;
            return (
              <li key={r.id}><button className="btn ghost" style={{ width: '100%', justifyContent: 'space-between' }} disabled={busy !== null || current} onClick={() => pick(r)}>
                <span>{r.fullName}{current ? ' (current)' : ''}</span><small>{busy === r.id ? 'Assigning…' : `${r.activeDeliveries} active`}</small>
              </button></li>
            );
          })}
        </ul>
      )}
      <div className="actions"><button className="btn ghost" onClick={onClose}>Close</button></div>
    </Dialog>
  );
}
