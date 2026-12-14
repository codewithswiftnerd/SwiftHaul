import { PageHead } from './shared.jsx';
import { Alert } from '../../components/ui.jsx';
import { useSettings } from '../../components/useSettings.js';

export default function Privacy() {
  const b = useSettings()?.business;
  return (
    <>
      <PageHead title="Privacy policy" />
      <section className="wrap pad prose">
        <Alert kind="ok">Draft for the company to review before launch.</Alert>
        <h2>What we collect</h2>
        <p>When you book, we collect your name, phone number, optional email address, the pickup and delivery addresses you enter, optional recipient name and phone number, and a description of your parcel. We also record payment confirmations from Paystack (we never see or store your card details) and each delivery update. We send delivery updates to your phone by SMS through an SMS provider.</p>
        <h2>How we use it</h2>
        <ul>
          <li>To confirm, collect, ship and deliver your cargo, and to contact you about it.</li>
          <li>To show you shipment progress through your tracking number.</li>
          <li>To keep records of bookings, and to prevent abuse of the site.</li>
        </ul>
        <h2>Who sees it</h2>
        <p>Our staff and drivers see only the details they need to handle your shipment. The public tracking page shows only the tracking number, status, general pickup and destination, and the time of each update.</p>
        <h2>Security</h2>
        <p>Staff accounts are protected by passwords and role-based access, and changes to important records are logged.</p>
        <h2>Cookies and storage</h2>
        <p>We do not use advertising or analytics cookies. The site sets one cookie, only when staff or drivers sign in, to keep them signed in. Your browser’s local storage remembers small choices, such as having seen the welcome message and this notice. Our fonts load from Google Fonts, and online payment takes place on Paystack’s own pages, which have their own privacy policies.</p>
        <h2>Contact</h2>
        <p>To ask about or correct your information, contact us{b?.email ? ` at ${b.email}` : ''}{b?.phone ? ` or ${b.phone}` : ''}.</p>
      </section>
    </>
  );
}
