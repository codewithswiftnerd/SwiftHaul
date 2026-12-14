import { PageHead } from './shared.jsx';
import { Alert } from '../../components/ui.jsx';

export default function Terms() {
  return (
    <>
      <PageHead title="Terms and conditions" />
      <section className="wrap pad prose">
        <Alert kind="ok">Draft for the company to review before launch. Transit times, liability, prohibited and restricted cargo, customs duties and refund rules still need to be confirmed.</Alert>
        <h2>Bookings</h2>
        <p>The price shown before you book is the price of the booking. A booking is confirmed once payment is received and we approve it; until then it may be rejected, in which case any payment is refunded.</p>
        <h2>Information you give us</h2>
        <p>Please give accurate names, phone numbers, addresses and cargo descriptions. We may be unable to ship or deliver if they are wrong or incomplete.</p>
        <h2>Tracking</h2>
        <p>Your tracking number lets anyone who has it see the shipment status. Share it only with people you trust.</p>
        <h2>Changes to these terms</h2>
        <p>We may update these terms. The version on this page is the current one.</p>
      </section>
    </>
  );
}
