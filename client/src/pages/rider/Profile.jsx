import { useApi } from '../../components/hooks.js';
import { Alert } from '../../components/ui.jsx';
import Account from '../Account.jsx';

export default function Profile() {
  const { data, error } = useApi('/rider/profile');
  return (
    <>
      <Alert>{error}</Alert>
      {data && <section className="panel"><h2>Vehicle</h2><dl className="kv"><dt>Type</dt><dd>{data.profile.vehicleType || '—'}</dd><dt>Plate</dt><dd>{data.profile.plateNumber || '—'}</dd></dl>
        <p className="muted" style={{ margin: '8px 0 0' }}>Ask the office to change these details.</p></section>}
      <Account />
    </>
  );
}
