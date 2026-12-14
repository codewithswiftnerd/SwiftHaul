import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSettings } from '../../../components/useSettings.js';
import { useCoverage } from '../../../components/useCoverage.js';
import { BRAND } from '../../../brand.js';
import { SERVICES, STEPS } from './content.js';

const DRAFT = ['14M', '12M', '10M', '8M', '6M'];

/** Corran: the hero is a ship's hull with draft marks, and tracking sits on the load line. */
export default function HomeB() {
  const s = useSettings();
  const cov = useCoverage();
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const track = (e) => { e.preventDefault(); nav('/track?code=' + encodeURIComponent(code.trim().toUpperCase())); };
  const b = s?.business;

  return (
    <>
      <section className="b-hero" aria-labelledby="b-title">
        <div className="wrap b-sky">
          <h1 id="b-title">{b?.tagline || BRAND.tagline}</h1>
          <div className="b-sky-side">
            <p>We ship by sea and air, clear customs at the other end and deliver to the door. You can check where your cargo is at any point.</p>
            <div className="b-actions">
              <Link className="btn lg" to="/book">Book a shipment</Link>
              <Link className="btn lg b-plain" to="/calculator">Get a quote</Link>
            </div>
          </div>
        </div>
        <div className="b-hull">
          <div className="b-marks" aria-hidden="true">{DRAFT.map((m) => <span key={m}>{m}</span>)}</div>
          <div className="wrap">
            <form className="b-track" onSubmit={track}>
              <label htmlFor="b-input">Where is my cargo?</label>
              <input id="b-input" placeholder="Tracking number, e.g. BC-4F9K2M" value={code} onChange={(e) => setCode(e.target.value)} required autoCapitalize="characters" autoComplete="off" />
              <button className="btn">Track</button>
            </form>
          </div>
        </div>
      </section>

      <section className="wrap b-sec b-split" aria-labelledby="b-what">
        <div className="b-split-head">
          <h2 id="b-what">What we handle</h2>
          <p>One company from pickup to delivery, so there’s one number to call and one tracking page to check.</p>
        </div>
        <div className="b-list">
          {SERVICES.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}
        </div>
      </section>

      <section className="b-band" aria-labelledby="b-how">
        <div className="wrap b-sec">
          <h2 id="b-how">How a shipment moves</h2>
          <div className="b-table-wrap">
            <table className="b-steps">
              <thead><tr><th scope="col">Stage</th><th scope="col">What happens</th><th scope="col">What tracking shows</th></tr></thead>
              <tbody>
                {STEPS.map(([t, d, shown], i) => (
                  <tr key={t}><th scope="row"><span>{i + 1}</span>{t}</th><td>{d}</td><td>{shown}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="wrap b-sec" aria-labelledby="b-ports">
        <h2 id="b-ports">Where we ship</h2>
        {!cov ? <p className="muted">Loading routes…</p> : cov.regions.length === 0 ? (
          <p className="muted">Our routes are being set up. <Link to="/contact?about=quote">Ask us about yours</Link>.</p>
        ) : (
          <>
            <div className="b-regions">
              {cov.regions.map(([region, places]) => (
                <div key={region}><h3>{region}</h3><ul>{places.map((p) => <li key={p}>{p}</li>)}</ul></div>
              ))}
            </div>
            {cov.lanes.length > 0 && <p className="b-lanes">Regular routes: {cov.lanes.map(([a, z]) => `${a} to ${z}`).join('; ')}.</p>}
          </>
        )}
      </section>

      <section className="b-signal" aria-labelledby="b-talk">
        <div className="wrap b-signal-in">
          <h2 id="b-talk">Talk to someone who handles shipments</h2>
          <div className="b-actions">
            <Link className="btn b-dark" to="/contact?about=quote">Request a quote</Link>
            <Link className="btn b-dark-ghost" to="/contact?about=question">Ask a question</Link>
          </div>
        </div>
      </section>
    </>
  );
}
