import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSettings } from '../../../components/useSettings.js';
import { useCoverage } from '../../../components/useCoverage.js';
import { BRAND } from '../../../brand.js';
import { SERVICES, STEPS } from './content.js';
import CountUp from '../../../components/CountUp.jsx';
import { mediaUrl } from '../../../api.js';

/** Bluecrest: the tracking box is drawn as the side of a shipping container. */
export default function HomeA() {
  const s = useSettings();
  const cov = useCoverage();
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const track = (e) => { e.preventDefault(); nav('/track?code=' + encodeURIComponent(code.trim().toUpperCase())); };
  const b = s?.business;

  return (
    <>
      {/* Background: the photo uploaded under Settings, Images, or the built-in trucks photo. */}
      <section className="a-hero has-photo" aria-labelledby="a-title"
        style={{ '--hero-photo': `url("${s?.images?.hero ? mediaUrl(s.images.hero) : '/images/hero-trucks.jpg'}")` }}>
        <div className="wrap a-hero-in">
          <div className="a-copy">
            <h1 id="a-title">{b?.tagline || BRAND.tagline}</h1>
            <p>Sea and air freight, customs clearance and delivery to the door. Every shipment gets a tracking number, and every stop is logged against it.</p>
            <div className="a-actions">
              <Link className="btn lg" to="/book">Book a shipment</Link>
              <Link className="btn lg a-ghost" to="/calculator">Get a quote</Link>
            </div>
          </div>

          <form className="box" onSubmit={track} aria-labelledby="box-title">
            <div className="box-ribs" aria-hidden="true" />
            <div className="box-code" aria-hidden="true">{BRAND.containerCode}</div>
            <div className="box-panel">
              <h2 id="box-title">Track a shipment</h2>
              <label htmlFor="box-input">Tracking number</label>
              <div className="box-row">
                <input id="box-input" placeholder="BC-4F9K2M" value={code} onChange={(e) => setCode(e.target.value)} required autoCapitalize="characters" autoComplete="off" />
                <button className="btn">Track</button>
              </div>
              <p>It’s on your booking confirmation and in the SMS we send.</p>
            </div>
          </form>
        </div>
        {s?.figures?.length > 0 && (
          <div className="wrap">
            <dl className={`a-figures n${s.figures.length}`}>
              {s.figures.map((f, i) => (
                <div key={i}><dt><CountUp to={f.value} />{f.suffix}</dt><dd>{f.label}</dd></div>
              ))}
            </dl>
          </div>
        )}
      </section>

      <section className="wrap a-sec" aria-labelledby="a-what">
        <h2 id="a-what">What we move</h2>
        <div className="a-services">
          {SERVICES.map(([t, d]) => (
            <article key={t}><h3>{t}</h3><p>{d}</p><Link to="/contact?about=quote">Get a quote</Link></article>
          ))}
        </div>
      </section>

      <section className="wrap a-sec" aria-labelledby="a-how">
        <h2 id="a-how">From booking to delivery</h2>
        <ol className="journey">
          {STEPS.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}
        </ol>
      </section>

      <section className="a-lanes" aria-labelledby="a-routes">
        <div className="wrap">
          <h2 id="a-routes">Routes we run</h2>
          {!cov ? <p className="a-dim">Loading routes…</p> : cov.lanes.length === 0 && cov.regions.length === 0 ? (
            <p className="a-dim">We’re setting up our routes. <Link to="/contact?about=quote">Tell us where your cargo is going</Link> and we’ll give you a rate.</p>
          ) : (
            <>
              {cov.lanes.map(([from, to]) => (
                <div className="a-lane" key={from + to}>
                  <b>{from}</b><span className="a-line" aria-hidden="true" /><b>{to}</b>
                </div>
              ))}
              <div className="a-ports">
                {cov.regions.map(([region, places]) => <p key={region}><b>{region}:</b> {places.join(', ')}</p>)}
              </div>
            </>
          )}
        </div>
      </section>

      {s?.reviews?.length > 0 && (
        <section className="wrap a-sec" aria-labelledby="a-said">
          <h2 id="a-said">What our customers say</h2>
          <div className="a-reviews">
            {s.reviews.slice(0, 6).map((r, i) => (
              <figure key={i} className="a-review">
                <div className="a-stars" role="img" aria-label={`${r.rating} out of 5`}>{'★'.repeat(r.rating)}<span>{'★'.repeat(5 - r.rating)}</span></div>
                <blockquote>{r.text}</blockquote>
                <figcaption><b>{r.name}</b>{r.source ? `, via ${r.source}` : ''}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="wrap a-sec a-last" aria-labelledby="a-talk">
        <div className="a-talk">
          <div>
            <h2 id="a-talk">Shipping something unusual?</h2>
            <p>Vehicles, machinery, a full house move. Tell us what it is and where it’s going, and we’ll quote it.</p>
          </div>
          <div className="a-actions">
            <Link className="btn" to="/contact?about=quote">Get a custom quote</Link>
          </div>
        </div>
      </section>
    </>
  );
}
