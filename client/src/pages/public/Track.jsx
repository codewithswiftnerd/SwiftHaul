import { useSearchParams } from 'react-router-dom';
import TrackForm from '../../components/TrackForm.jsx';

export default function Track() {
  const [qs] = useSearchParams();
  const initial = qs.get('code') || '';
  return (
    <>
      <section className="tr-hero">
        <div className="wrap"><h1>Tracking details</h1><p>Enter the tracking number from your booking to see where your shipment is. No account needed.</p></div>
      </section>
      <section className="wrap tr-wrap"><TrackForm key={initial} initial={initial} /></section>
    </>
  );
}
