import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHead } from './shared.jsx';
import RoutePicker, { EMPTY_ROUTE } from '../../components/RoutePicker.jsx';

export default function Calculator() {
  const [route, setRoute] = useState(EMPTY_ROUTE);
  const [quote, setQuote] = useState(null);
  const qs = new URLSearchParams({ pickup: route.pickupLocationId, destination: route.destinationLocationId, category: route.parcelCategoryId });
  return (
    <>
      <PageHead pageKey="calculator" title="Get a quote">Choose where your cargo is shipping from and to, and what kind of cargo it is. You’ll see the price straight away.</PageHead>
      <section className="wrap pad"><div className="card narrow" style={{ maxWidth: 560 }}>
        <RoutePicker value={route} onChange={setRoute} onQuote={setQuote} />
        {quote ? <Link className="btn" style={{ width: '100%' }} to={`/book?${qs}`}>Book this shipment</Link>
          : <p className="muted" style={{ margin: 0 }}>Can’t find your route, or shipping something unusual? <Link to="/contact?about=quote">Ask us for a custom quote</Link>.</p>}
      </div></section>
    </>
  );
}
