import { useSearchParams } from 'react-router-dom';
import { PageHead } from './shared.jsx';
import { useSettings } from '../../components/useSettings.js';
import EnquiryForm from '../../components/EnquiryForm.jsx';

export default function Contact() {
  const b = useSettings()?.business;
  const [qs] = useSearchParams();
  const kind = ['quote', 'shipment', 'question'].includes(qs.get('about')) ? qs.get('about') : 'quote';
  return (
    <>
      <PageHead pageKey="contact" title="Contact us">Fill in the form and our team will reply by email.</PageHead>
      <section className="wrap pad contact-grid">
        <EnquiryForm key={kind} initialKind={kind} />
        {(b?.address || b?.hours) && (
          <aside className="contact-side">
            {b.address && <><h2>Office</h2><p>{b.address}</p></>}
            {b.hours && <><h2>Opening hours</h2><p>{b.hours}</p></>}
          </aside>
        )}
      </section>
    </>
  );
}
