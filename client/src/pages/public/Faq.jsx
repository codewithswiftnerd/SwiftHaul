import { Link } from 'react-router-dom';
import { PageHead } from './shared.jsx';

const FAQ = [
  ['Where do you ship to?', 'The routes you can book online are listed on the Get a quote page. If yours isn’t there, contact us and we’ll tell you whether we can handle it.'],
  ['How do I track my shipment?', 'Enter the tracking number from your booking on the Track page. You don’t need an account. Each update shows when and where it was recorded.'],
  ['How long does shipping take?', 'It depends on the route and whether it goes by sea or air. Once your shipment is booked, the tracking page shows an estimated delivery date.'],
  ['Do I have to pay customs duty?', 'Some cargo attracts duty at the destination. We tell you the amount before it is due, and you pay it through our normal payment page with a receipt. We never ask for payment by gift card or to a personal account.'],
  ['I lost my tracking number. What do I do?', 'Contact us with the name and phone number you booked with and we’ll find it.'],
  ['Who can see my details?', 'Only our staff who need them to handle your shipment. The public tracking page never shows names, phone numbers or addresses.'],
];

export default function Faq() {
  return (
    <>
      <PageHead title="Questions people ask" />
      <section className="wrap pad prose">
        {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        <p style={{ marginTop: 24 }}>Something else? <Link to="/contact">Contact us</Link>.</p>
      </section>
    </>
  );
}
