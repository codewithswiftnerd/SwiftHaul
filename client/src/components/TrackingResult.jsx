import { useState } from 'react';
import { naira, mediaUrl } from '../api.js';
import PayButton from './PayButton.jsx';

// The five milestones customers care about. Each internal status maps to how far along the parcel is.
const STEPS = [
  { key: 'booked', label: 'Booked' },
  { key: 'picked', label: 'Collected' },
  { key: 'transit', label: 'In transit' },
  { key: 'out', label: 'Arrived and out for delivery' },
  { key: 'delivered', label: 'Delivered' },
];
const STEP_OF = {
  booking_received: 0, payment_confirmed: 0, booking_approved: 0, awaiting_pickup: 0,
  picked_up: 1, in_transit: 2, arrived_at_destination: 2, out_for_delivery: 3, delivered: 4,
};
const TONE = {
  delivered: 'ok', delivery_failed: 'bad', cancelled: 'bad',
  out_for_delivery: 'go', in_transit: 'go', arrived_at_destination: 'go', picked_up: 'go',
};

const fmtLong = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', {
  weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
}) : '');
const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : '');

/** The full tracking view: status card, progress, payment (if due), history, shipment details and photos. */
export default function TrackingResult({ res }) {
  const [photo, setPhoto] = useState(null);
  const tone = TONE[res.status] || 'wait';
  const stopped = ['delivery_failed', 'cancelled'].includes(res.status);
  // When stopped, show progress up to the last real milestone before the stop.
  const lastReal = [...res.events].reverse().find((e) => STEP_OF[e.status] != null);
  const step = STEP_OF[res.status] ?? (lastReal ? STEP_OF[lastReal.status] : 0);
  const history = [...res.events].reverse();
  const latest = res.latest;

  const details = [
    ['Tracking number', res.trackingNumber],
    ['Status', res.statusLabel],
    ['Cargo type', res.category],
    ['Origin', res.pickup],
    ['Destination', res.destination],
    ['Weight', res.weightKg != null ? `${res.weightKg} kg` : null],
    ['Booked on', fmtLong(res.bookedAt)],
    ['Estimated delivery', res.status === 'delivered' ? null : fmtDay(res.estimatedDeliveryAt)],
  ].filter(([, v]) => v);

  return (
    <div className="tr">
      {/* Status card */}
      <section className={`tr-card tr-status tone-${tone}`} aria-live="polite">
        <div className="tr-id">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5zM12 5.3l6.4 3.9L12 13 5.6 9.2zM5 10.9l6 3.6v4.3l-6-3.7zm8 7.9v-4.3l6-3.6v4.2z" /></svg>
          <div><small>Tracking number</small><b>{res.trackingNumber}</b></div>
        </div>
        <p className="tr-route"><span>{res.pickup}</span><i>to</i><span>{res.destination}</span></p>
        <p className="tr-pill">{res.statusLabel}</p>
        {latest && <p className="tr-when">Last update {fmtLong(latest.at)}{latest.location ? `, ${latest.location}` : ''}</p>}
        {res.estimatedDeliveryAt && !stopped && res.status !== 'delivered' && (
          <p className="tr-eta"><span>Estimated delivery</span><b>{fmtDay(res.estimatedDeliveryAt)}</b></p>
        )}
      </section>

      {/* Progress */}
      <section className="tr-card">
        <ol className={`tr-steps${stopped ? ' stopped' : ''}`} aria-label="Shipment progress">
          {STEPS.map((s, i) => {
            const state = i < step || (i === step && res.status === 'delivered') ? 'done' : i === step ? 'now' : 'todo';
            return (
              <li key={s.key} className={state} aria-current={state === 'now' ? 'step' : undefined}>
                <span className="dot" aria-hidden="true">{state === 'done' ? '✓' : i + 1}</span>
                <span className="lbl">{s.label}</span>
              </li>
            );
          })}
        </ol>
        {stopped && <p className="tr-stop">{res.statusLabel}{latest?.at ? ` on ${fmtLong(latest.at)}` : ''}. {res.status === 'delivery_failed' ? 'We will contact you to arrange the next attempt.' : 'Contact us if you have questions about this booking.'}</p>}
      </section>

      {/* Payment for the booking itself, through Paystack, with a receipt. */}
      {res.payment?.canPay && (
        <section className="tr-card tr-pay">
          <h3>Payment for this booking</h3>
          <p><b>{naira(res.payment.amountKobo)}</b> is due for this shipment{res.payment.status !== 'unpaid' && ` (last attempt ${res.payment.status})`}. The booking is processed once payment is confirmed, and Paystack emails you a receipt.</p>
          <PayButton trackingNumber={res.trackingNumber} />
        </section>
      )}

      {/* History */}
      <section className="tr-card">
        <h3>Shipment history</h3>
        <ol className="tr-tl">
          {history.map((e, i) => (
            <li key={i} className={i === 0 ? 'now' : ''}>
              <b>{e.label}</b>
              <span className="meta">{fmtLong(e.at)}{e.location ? `, ${e.location}` : ''}</span>
              {e.note && e.note !== e.label && <span className="note">{e.note}</span>}
            </li>
          ))}
        </ol>
      </section>

      {/* Details */}
      <section className="tr-card tr-details-card">
        <h3 className="tr-band">Shipment details</h3>
        <table className="tr-details"><tbody>
          {details.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}
        </tbody></table>
      </section>

      {/* Photos */}
      {res.photos?.length > 0 && (
        <section className="tr-card">
          <h3>Cargo photos</h3>
          <div className="tr-photos">
            {res.photos.map((p, i) => (
              <button type="button" key={i} onClick={() => setPhoto(p)} aria-label={`View photo${p.caption ? `: ${p.caption}` : ''}`}>
                <img src={mediaUrl(p.url)} alt={p.caption || 'Cargo photo'} loading="lazy" />
                {p.caption && <span>{p.caption}</span>}
              </button>
            ))}
          </div>
        </section>
      )}
      {photo && (
        <div className="tr-lightbox" role="dialog" aria-modal="true" aria-label="Cargo photo" onClick={() => setPhoto(null)}>
          <img src={mediaUrl(photo.url)} alt={photo.caption || 'Cargo photo'} />
          {photo.caption && <p>{photo.caption}</p>}
          <button type="button" className="btn light sm" onClick={() => setPhoto(null)}>Close</button>
        </div>
      )}
    </div>
  );
}
