import { Link } from 'react-router-dom';
import { PageHead } from './shared.jsx';
import { mediaUrl } from '../../api.js';
import { useSettings } from '../../components/useSettings.js';
import { Loading } from '../../components/ui.jsx';

export default function Services() {
  const s = useSettings();
  return (
    <>
      <PageHead pageKey="services" title="Services">Not sure which one you need? Tell us what you’re shipping and where, and we’ll advise.</PageHead>
      <section className="wrap pad">
        {!s ? <Loading /> : (
          <div className="plain-grid">{s.services.map((v) => (
            <article className="card plain-card" key={v.name}>
              {v.image && <img src={mediaUrl(v.image)} alt="" loading="lazy" />}
              <h3>{v.name}</h3><p className="muted">{v.description}</p>
            </article>
          ))}</div>
        )}
        <p style={{ marginTop: 28 }}><Link className="btn" to="/book">Book a shipment</Link></p>
      </section>
    </>
  );
}
