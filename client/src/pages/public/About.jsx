import { PageHead } from './shared.jsx';
import { Link } from 'react-router-dom';
import { useSettings } from '../../components/useSettings.js';
import { BRAND } from '../../brand.js';

export default function About() {
  const name = useSettings()?.business?.name || BRAND.name;
  return (
    <>
      <PageHead pageKey="about" title={`About ${name}`}>A shipping company that tells you where your cargo is, and doesn’t make you chase us for it.</PageHead>
      <section className="wrap pad prose">
        <p>{name} moves cargo by sea and air, clears it through customs and delivers it to the door. Our office details are on the <Link to="/contact">Contact page</Link>.</p>
        <h2>How we work</h2>
        <ul>
          <li>Every shipment gets a tracking number. You can check it without creating an account.</li>
          <li>Each update is recorded with the time and place it happened. We don’t show progress that hasn’t happened yet.</li>
          <li>If customs duty or any other charge applies, we tell you the amount before it is due and give you a receipt when it’s paid.</li>
        </ul>
        <p><Link className="btn" to="/book">Book a shipment</Link></p>
      </section>
    </>
  );
}
