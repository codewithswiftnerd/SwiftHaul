import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Alert } from './ui.jsx';
import TrackingResult from './TrackingResult.jsx';

/**
 * Tracking search. `compact` (the homepage box) sends the visitor to /track?code=… for the full view;
 * otherwise the full tracking details render underneath. With `initial`, it looks the code up straight away.
 */
export default function TrackForm({ initial = '', compact }) {
  const nav = useNavigate();
  const [code, setCode] = useState(initial);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const look = async (c) => {
    setErr(''); setRes(null); setBusy(true);
    try { setRes(await api('/track/' + encodeURIComponent(c.trim()))); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  useEffect(() => { if (initial && !compact) look(initial); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (e) => {
    e.preventDefault();
    if (compact) { nav('/track?code=' + encodeURIComponent(code.trim().toUpperCase())); return; }
    look(code);
  };
  if (compact) {
    // Homepage version, drawn as a courier waybill. The barcode is decoration; the input is the real tracking field.
    return (
      <form className="waybill" onSubmit={go} aria-labelledby="wb-title">
        <div className="wb-top">
          <img src="/images/logo.png" alt="" width="34" height="31" />
          <b id="wb-title">Track a shipment</b>
          <span className="wb-copy">Customer copy</span>
        </div>
        <div className="wb-route" aria-hidden="true"><span>PHC</span><i /><span>LOS</span></div>
        <label className="wb-field">
          <span>Tracking number</span>
          <input placeholder="BC-4F9K2M" value={code} onChange={(e) => setCode(e.target.value)} required autoCapitalize="characters" autoComplete="off" />
        </label>
        <button className="btn wb-btn" disabled={busy}>Track shipment</button>
        <div className="wb-bars" aria-hidden="true" />
        <p className="wb-foot">The number is on your booking confirmation and SMS.</p>
      </form>
    );
  }
  return (
    <>
      <div className="card track">
        <h3>Track your shipment</h3>
        <form onSubmit={go} className="row">
          <input aria-label="Tracking number" placeholder="e.g. BC-4F9K2M" value={code} onChange={(e) => setCode(e.target.value)} required autoCapitalize="characters" autoComplete="off" />
          <button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Track'}</button>
        </form>
        <Alert>{err}</Alert>
      </div>
      {res && !compact && <TrackingResult res={res} />}
    </>
  );
}
