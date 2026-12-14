import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../../api.js';
import { useApi } from '../../components/hooks.js';
import { Alert, Loading, Empty, Pager } from '../../components/ui.jsx';
import { SearchForm } from '../../components/admin.jsx';

const TONE = { sent: 'green', failed: 'red', skipped: 'grey', queued: 'amber' };

export default function Notifications() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading } = useApi(`/admin/notifications?${new URLSearchParams({ page, pageSize: 30, ...(q ? { q } : {}), ...(status ? { status } : {}) })}`);
  return (
    <>
      <h1>SMS log</h1>
      {data?.provider === 'none' && <p className="banner">No SMS provider is configured (SMS_PROVIDER=none). Messages are logged as “skipped” and customers do not receive them.</p>}
      <SearchForm placeholder="Phone number or tracking number" onSearch={(v) => { setPage(1); setQ(v); }}>
        <select aria-label="Status" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} style={{ width: 'auto' }}>
          <option value="">All</option><option value="sent">Sent</option><option value="failed">Failed</option><option value="skipped">Skipped</option></select>
      </SearchForm>
      <Alert>{error}</Alert>
      {loading && !data ? <Loading /> : !data || data.rows.length === 0 ? <Empty title="No messages yet" /> : (
        <div className="scroll"><table>
          <thead><tr><th>When</th><th>Booking</th><th>To</th><th>Event</th><th>Status</th><th>Message</th></tr></thead>
          <tbody>{data.rows.map((n) => (
            <tr key={n.id} className={n.status === 'failed' ? 'problem' : ''}><td>{fmtDate(n.createdAt)}</td>
              <td>{n.orderId ? <Link to={`/admin/orders/${n.orderId}`}>{n.trackingNumber}</Link> : '—'}</td><td>{n.recipient}</td><td>{n.event?.replace(/_/g, ' ')}</td>
              <td><span className={`badge ${TONE[n.status]}`}>{n.status}</span>{n.error && <><br /><small className="muted">{n.error}</small></>}</td>
              <td style={{ minWidth: 240 }}><small>{n.body}</small></td></tr>))}</tbody>
        </table><Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></div>
      )}
    </>
  );
}
