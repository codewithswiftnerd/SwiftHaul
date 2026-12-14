import { useState } from 'react';
import { useApi } from '../../components/hooks.js';
import { Alert, Loading, Empty, Pager } from '../../components/ui.jsx';
import DeliveryCard from './DeliveryCard.jsx';

/** Dashboard + active deliveries (scope="active"), or delivery history (scope="history"). */
export default function Deliveries({ scope = 'active' }) {
  const [page, setPage] = useState(1);
  const stats = useApi(scope === 'active' ? '/rider/dashboard' : null);
  const { data, error, loading, reload } = useApi(`/rider/deliveries?scope=${scope}&page=${page}&pageSize=20`);
  return (
    <>
      <div className="bar"><h1 style={{ fontSize: 26, margin: 0 }}>{scope === 'active' ? 'My deliveries' : 'History'}</h1><button className="btn ghost sm" onClick={() => { reload(); stats.reload(); }}>Refresh</button></div>
      {stats.data && <div className="stats" style={{ marginTop: 12 }}>
        <div className="stat"><small>Active</small><b>{stats.data.active}</b></div><div className="stat"><small>Delivered today</small><b>{stats.data.deliveredToday}</b></div></div>}
      <Alert>{error || stats.error}</Alert>
      {loading && !data ? <Loading /> : !data || data.rows.length === 0
        ? <Empty title={scope === 'active' ? 'No deliveries assigned' : 'No finished deliveries yet'}>{scope === 'active' && 'New assignments appear here. Pull Refresh to check.'}</Empty>
        : <><ul className="list" style={{ listStyle: 'none', padding: 0, marginTop: 12 }}>{data.rows.map((d) => <DeliveryCard key={d.id} d={d} />)}</ul>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></>}
    </>
  );
}
