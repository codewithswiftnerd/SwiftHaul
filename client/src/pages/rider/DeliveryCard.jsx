import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/ui.jsx';

export default function DeliveryCard({ d }) {
  return (
    <li className="item"><Link to={`/rider/deliveries/${d.id}`} className="card-link">
      <div className="bar"><h3>{d.trackingNumber}</h3><StatusBadge status={d.status} label={d.statusLabel} /></div>
      <p><b>Pick up:</b> {d.pickup} · {d.pickupAddress}</p>
      <p><b>Deliver:</b> {d.destination} · {d.destinationAddress}</p>
      {d.category && <p className="muted">{d.category}</p>}
    </Link></li>
  );
}
