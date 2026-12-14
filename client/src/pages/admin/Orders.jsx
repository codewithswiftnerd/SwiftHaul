import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, naira, fmtDate } from '../../api.js';
import { Alert, Loading, Empty, Pager, StatusBadge } from '../../components/ui.jsx';

const STATUSES = [['', 'Any status'], ['booking_received', 'Booking received'], ['payment_confirmed', 'Payment confirmed'], ['booking_approved', 'Booking approved'], ['awaiting_pickup', 'Awaiting pickup'], ['picked_up', 'Picked up'], ['in_transit', 'In transit'], ['arrived_at_destination', 'Arrived at destination'], ['out_for_delivery', 'Out for delivery'], ['delivered', 'Delivered'], ['delivery_failed', 'Delivery failed'], ['cancelled', 'Cancelled']];

export default function Orders() {
  const nav = useNavigate();
  const [draft, setDraft] = useState({ q: '', status: '', from: '', to: '' });
  const [applied, setApplied] = useState(draft);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setErr('');
    const p = new URLSearchParams({ page, pageSize: 25, ...Object.fromEntries(Object.entries(applied).filter(([, v]) => v)) });
    try { setData(await api(`/admin/orders?${p}`)); } catch (x) { setErr(x.message); }
  }, [applied, page]);
  useEffect(() => { load(); }, [load]);
  const set = (k) => (e) => setDraft({ ...draft, [k]: e.target.value });
  const apply = (e) => { e.preventDefault(); setPage(1); setApplied(draft); };
  return (
    <>
      <h1>Bookings</h1>
      <form className="filters" onSubmit={apply}>
        <label className="field"><span className="field-label">Search</span><input value={draft.q} onChange={set('q')} placeholder="Tracking number, name or phone" /></label>
        <label className="field"><span className="field-label">Status</span><select value={draft.status} onChange={set('status')}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="field"><span className="field-label">From</span><input type="date" value={draft.from} onChange={set('from')} /></label>
        <label className="field"><span className="field-label">To</span><input type="date" value={draft.to} onChange={set('to')} /></label>
        <button className="btn">Apply</button>
      </form>
      <Alert>{err}</Alert>
      {!data && !err ? <Loading /> : data && (data.rows.length === 0 ? <Empty title="No bookings found">Try a different search or filter.</Empty> : (
        <div className="scroll">
          <table>
            <thead><tr><th>Tracking</th><th>Customer</th><th>Route</th><th>Status</th><th>Payment</th><th>Price</th><th>Rider</th></tr></thead>
            <tbody>{data.rows.map((o) => (
              <tr key={o.id} className="click" onClick={() => nav(`/admin/orders/${o.id}`)}>
                <td><b>{o.trackingNumber}</b><br /><small className="muted">{fmtDate(o.createdAt)}</small></td>
                <td>{o.customerName}<br /><small className="muted">{o.customerPhone}</small></td>
                <td>{o.pickup} to {o.destination}</td>
                <td><StatusBadge status={o.status} label={o.statusLabel} /></td>
                <td>{o.paymentStatus.replace('_', ' ')}</td><td>{naira(o.priceKobo)}</td><td>{o.riderName || '—'}</td>
              </tr>))}</tbody>
          </table>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </div>
      ))}
    </>
  );
}
