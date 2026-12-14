import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { naira, fmtDate } from '../../api.js';
import { useApi } from '../../components/hooks.js';
import { Alert, Loading, Empty, Pager, StatusBadge } from '../../components/ui.jsx';

export default function CustomerDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [page, setPage] = useState(1);
  const { data, error } = useApi(`/admin/customers/${id}?page=${page}&pageSize=20`);
  if (!data) return <>{error ? <Alert>{error}</Alert> : <Loading />}<Link to="/admin/customers">Back to customers</Link></>;
  const { customer: c, bookings: b } = data;
  return (
    <>
      <p><Link to="/admin/customers">Back to customers</Link></p>
      <h1>{c.fullName}</h1>
      <section className="panel"><dl className="kv"><dt>Phone</dt><dd><a href={`tel:${c.phone}`}>{c.phone}</a></dd><dt>Email</dt><dd>{c.email || '—'}</dd><dt>First booking</dt><dd>{fmtDate(c.createdAt)}</dd></dl></section>
      <section className="panel"><h2>Bookings ({b.total})</h2>
        {b.rows.length === 0 ? <Empty title="No bookings" /> : <div className="scroll"><table>
          <thead><tr><th>Tracking</th><th>Route</th><th>Status</th><th>Payment</th><th>Price</th></tr></thead>
          <tbody>{b.rows.map((o) => (
            <tr key={o.id} className="click" onClick={() => nav(`/admin/orders/${o.id}`)}><td><b>{o.trackingNumber}</b><br /><small className="muted">{fmtDate(o.createdAt)}</small></td>
              <td>{o.pickup} to {o.destination}</td><td><StatusBadge status={o.status} label={o.statusLabel} /></td><td>{o.paymentStatus.replace('_', ' ')}</td><td>{naira(o.priceKobo)}</td></tr>))}</tbody>
        </table><Pager page={b.page} pageSize={b.pageSize} total={b.total} onPage={setPage} /></div>}
      </section>
    </>
  );
}
