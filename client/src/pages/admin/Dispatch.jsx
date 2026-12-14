import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../../api.js';
import { useApi } from '../../components/hooks.js';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading, Empty, Pager, StatusBadge } from '../../components/ui.jsx';
import AssignRider from './order/AssignRider.jsx';

/** Phone-first dispatch list: tap "Assign" on a card, then tap a rider. */
export default function Dispatch() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const { data, error, loading, reload } = useApi(`/admin/dispatch?page=${page}&pageSize=30&unassignedOnly=${onlyOpen}`);
  const [target, setTarget] = useState(null);
  const unassigned = data?.rows.filter((r) => !r.riderId).length ?? 0;
  return (
    <>
      <h1>Dispatch</h1>
      <div className="bar" style={{ marginBottom: 12 }}>
        <p className="muted" style={{ margin: 0 }}>{data ? `${unassigned} waiting for a rider on this page` : ' '}</p>
        <label className="inline" style={{ fontSize: 15 }}><input type="checkbox" checked={onlyOpen} onChange={(e) => { setPage(1); setOnlyOpen(e.target.checked); }} /> Unassigned only</label>
      </div>
      <Alert>{error}</Alert>
      {loading && !data ? <Loading /> : !data || data.rows.length === 0 ? <Empty title="Nothing to dispatch">Approved bookings appear here.</Empty> : (
        <>
          <ul className="list" style={{ listStyle: 'none', padding: 0 }}>
            {data.rows.map((o) => (
              <li key={o.id} className={`item${o.riderId ? '' : ' unassigned'}`}>
                <div className="bar">
                  <div><h3><Link to={`/admin/orders/${o.id}`}>{o.trackingNumber}</Link></h3><StatusBadge status={o.status} label={o.statusLabel} /></div>
                  <button className={`btn sm${o.riderId ? ' ghost' : ''}`} onClick={() => setTarget(o)}>{o.riderId ? 'Reassign' : 'Assign'}</button>
                </div>
                <p><b>From</b> {o.pickup} · {o.pickupAddress}</p>
                <p><b>To</b> {o.destination} · {o.destinationAddress}</p>
                <p className="muted">{o.category ? `${o.category} · ` : ''}{o.riderName ? `Rider: ${o.riderName}` : 'No rider yet'} · booked {fmtDate(o.createdAt)}</p>
              </li>))}
          </ul>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </>
      )}
      <AssignRider order={target} open={!!target} onClose={() => setTarget(null)} onAssigned={(_o, r) => { setTarget(null); toast(`Assigned to ${r.fullName}`); reload(); }} />
    </>
  );
}
