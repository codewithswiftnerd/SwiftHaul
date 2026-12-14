import { useEffect, useState } from 'react';
import { api, fmtDate } from '../../api.js';
import { Alert, Loading, Empty, Pager } from '../../components/ui.jsx';

export default function Audit() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api(`/admin/audit-logs?page=${page}&pageSize=30`).then(setData).catch((x) => setErr(x.message)); }, [page]);
  return (
    <>
      <h1>Audit log</h1>
      <Alert>{err}</Alert>
      {!data && !err ? <Loading /> : data && (data.rows.length === 0 ? <Empty title="Nothing recorded yet" /> : (
        <div className="scroll"><table>
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
          <tbody>{data.rows.map((r) => (
            <tr key={r.id}><td>{fmtDate(r.created_at)}</td><td>{r.user_name || 'System'}</td><td>{r.action}</td><td>{r.entity_type ? `${r.entity_type} ${r.entity_id ?? ''}` : '—'}</td>
              <td><small className="muted">{Object.keys(r.metadata).length ? JSON.stringify(r.metadata) : ''}</small></td></tr>))}</tbody>
        </table><Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></div>
      ))}
    </>
  );
}
