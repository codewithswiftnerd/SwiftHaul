import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fmtDate } from '../../api.js';
import { useApi } from '../../components/hooks.js';
import { Alert, Loading, Empty, Pager } from '../../components/ui.jsx';
import { SearchForm } from '../../components/admin.jsx';

export default function Customers() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading } = useApi(`/admin/customers?${new URLSearchParams({ page, pageSize: 25, ...(q ? { q } : {}) })}`);
  return (
    <>
      <h1>Customers</h1>
      <SearchForm placeholder="Name, phone or email" onSearch={(v) => { setPage(1); setQ(v); }} />
      <Alert>{error}</Alert>
      {loading && !data ? <Loading /> : !data || data.rows.length === 0 ? <Empty title={q ? 'No customers match' : 'No customers yet'}>{!q && 'Customers appear here after their first booking.'}</Empty> : (
        <div className="scroll"><table>
          <thead><tr><th>Customer</th><th>Phone</th><th>Bookings</th><th>Last booking</th></tr></thead>
          <tbody>{data.rows.map((c) => (
            <tr key={c.id} className="click" onClick={() => nav(`/admin/customers/${c.id}`)}><td><b>{c.fullName}</b><br /><small className="muted">{c.email || 'no email'}</small></td>
              <td>{c.phone}</td><td>{c.bookings}</td><td>{c.lastBookingAt ? fmtDate(c.lastBookingAt) : '—'}</td></tr>))}</tbody>
        </table><Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></div>
      )}
    </>
  );
}
