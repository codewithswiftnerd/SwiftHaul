import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, naira } from '../../api.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { Alert, Loading } from '../../components/ui.jsx';

export default function Dashboard() {
  const { user, can } = useAuth();
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { if (can('reports.view')) api('/admin/dashboard/stats').then(setS).catch((x) => setErr(x.message)); }, [can]);
  const cards = s && [
    ['Total bookings', s.totalBookings], ['Pending bookings', s.pendingBookings], ['Confirmed bookings', s.confirmedBookings],
    ['In transit', s.inTransit], ['Completed deliveries', s.completed], ['Failed deliveries', s.failed],
    ['Payments received', naira(s.paymentsReceivedKobo)], ['Registered riders', s.registeredRiders],
  ];
  return (
    <>
      <h1>Hello, {user.fullName.split(' ')[0]}</h1>
      <Alert>{err}</Alert>
      {!can('reports.view') ? <p className="muted">Use the menu to open the sections you have access to.</p> : !s && !err ? <Loading /> : cards && (
        <div className="stats">{cards.map(([k, v]) => <div className="stat" key={k}><small>{k}</small><b>{v}</b></div>)}</div>
      )}
      {can('orders.view', 'orders.view_approved') && <p><Link className="btn" to="/admin/orders">Open bookings</Link></p>}
    </>
  );
}
