import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, naira } from '../../api.js';
import { PageHead } from './shared.jsx';
import { Field, Alert } from '../../components/ui.jsx';
import RoutePicker from '../../components/RoutePicker.jsx';
import { normalizeNgPhone, isEmail } from '../../components/validate.js';
import { fieldErrors } from '../../components/hooks.js';
import PayButton from '../../components/PayButton.jsx';

const STEPS = [['route', 'Route and cargo'], ['details', 'Your details'], ['review', 'Review'], ['done', 'Pay']];
const EMPTY = { fullName: '', phone: '', email: '', pickupAddress: '', destinationAddress: '', recipientName: '', recipientPhone: '', parcelDescription: '', instructions: '', website: '' };

function checkDetails(f) {
  const e = {};
  if (f.fullName.trim().length < 2) e.fullName = 'Enter your name';
  if (!normalizeNgPhone(f.phone)) e.phone = 'Enter a valid Nigerian phone number';
  if (f.email && !isEmail(f.email)) e.email = 'Enter a valid email address';
  if (f.pickupAddress.trim().length < 3) e.pickupAddress = 'Enter the pickup address or landmark';
  if (f.destinationAddress.trim().length < 3) e.destinationAddress = 'Enter the delivery address';
  if (f.recipientPhone && !normalizeNgPhone(f.recipientPhone)) e.recipientPhone = 'Enter a valid Nigerian phone number';
  if (f.parcelDescription.trim().length < 3) e.parcelDescription = 'Describe what you are shipping';
  return e;
}

export default function Book() {
  const [qs] = useSearchParams();
  const [step, setStep] = useState('route');
  const [route, setRoute] = useState({ pickupLocationId: qs.get('pickup') || '', destinationLocationId: qs.get('destination') || '', parcelCategoryId: qs.get('category') || '' });
  const [quote, setQuote] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [errs, setErrs] = useState({});
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  // One key per booking attempt: a double-click or a retry after a bad connection returns the same booking, never a second one.
  const key = useRef(crypto.randomUUID());
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const go = (s) => { setStep(s); setFormErr(''); window.scrollTo(0, 0); };

  const toReview = (e) => {
    e.preventDefault();
    const found = checkDetails(f); setErrs(found);
    if (Object.keys(found).length) { setFormErr('Please fix the highlighted fields.'); return; }
    go('review');
  };
  const submit = async () => {
    setBusy(true); setFormErr('');
    try {
      const body = { ...route, ...f, pickupLocationId: Number(route.pickupLocationId), destinationLocationId: Number(route.destinationLocationId), parcelCategoryId: Number(route.parcelCategoryId) };
      setDone(await api('/orders', { method: 'POST', body, headers: { 'Idempotency-Key': key.current } }));
      go('done');
    } catch (x) {
      if (x instanceof ApiError && x.details) { setErrs(fieldErrors(x)); setStep(x.details.some((d) => d.field.endsWith('LocationId') || d.field === 'parcelCategoryId') ? 'route' : 'details'); }
      // A route or price that became unavailable since the quote: send the customer back to choose again.
      if (x instanceof ApiError && x.status === 422) { setQuote(null); setStep('route'); key.current = crypto.randomUUID(); }
      setFormErr(x.message);
    } finally { setBusy(false); }
  };

  const idx = STEPS.findIndex(([k]) => k === step);
  return (
    <>
      <PageHead pageKey="book" title={step === 'done' ? 'Booking received' : 'Book a shipment'}>
        {step === 'done' ? 'Pay to confirm your booking. We start processing it once payment is confirmed.' : 'See the price before you book. You get a tracking number as soon as you submit.'}
      </PageHead>
      <section className="wrap pad"><div className="card narrow" style={{ maxWidth: 640 }}>
        <ol className="stepper" aria-label="Booking steps">
          {STEPS.map(([k, label], i) => <li key={k} aria-current={k === step ? 'step' : undefined} className={i < idx ? 'done' : ''}>{label}</li>)}
        </ol>
        <Alert>{formErr}</Alert>

        {step === 'route' && (
          <form onSubmit={(e) => { e.preventDefault(); if (quote) go('details'); }}>
            <RoutePicker value={route} onChange={setRoute} onQuote={setQuote} errors={errs} />
            <button className="btn" style={{ width: '100%' }} disabled={!quote}>Continue</button>
          </form>
        )}

        {step === 'details' && (
          <form onSubmit={toReview} noValidate>
            <Field label="Your full name" error={errs.fullName}><input value={f.fullName} onChange={set('fullName')} required autoComplete="name" aria-invalid={!!errs.fullName} /></Field>
            <Field label="Phone number" error={errs.phone} hint="We text shipment updates to this number."><input value={f.phone} onChange={set('phone')} required inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" aria-invalid={!!errs.phone} /></Field>
            <Field label="Email address" error={errs.email} hint="Optional, but needed to pay online with Paystack."><input type="email" value={f.email} onChange={set('email')} autoComplete="email" aria-invalid={!!errs.email} /></Field>
            <Field label={`Collection address near ${quote?.pickup.name ?? 'the origin'}`} error={errs.pickupAddress} hint="Where we collect the cargo, or leave blank and say you will drop it at our warehouse."><input value={f.pickupAddress} onChange={set('pickupAddress')} required aria-invalid={!!errs.pickupAddress} /></Field>
            <Field label={`Delivery address near ${quote?.destination.name ?? 'the destination'}`} error={errs.destinationAddress}><input value={f.destinationAddress} onChange={set('destinationAddress')} required aria-invalid={!!errs.destinationAddress} /></Field>
            <Field label="Recipient name (optional)" error={errs.recipientName} hint="Who receives the cargo, if not you."><input value={f.recipientName} onChange={set('recipientName')} autoComplete="off" /></Field>
            <Field label="Recipient phone (optional)" error={errs.recipientPhone}><input value={f.recipientPhone} onChange={set('recipientPhone')} inputMode="tel" autoComplete="off" aria-invalid={!!errs.recipientPhone} /></Field>
            <Field label="What are you shipping?" error={errs.parcelDescription} hint="For example: 12 cartons of clothing, about 300 kg."><textarea value={f.parcelDescription} onChange={set('parcelDescription')} required aria-invalid={!!errs.parcelDescription} /></Field>
            <Field label="Anything we should know? (optional)" error={errs.instructions}><textarea value={f.instructions} onChange={set('instructions')} /></Field>
            <input className="hp" tabIndex="-1" autoComplete="off" aria-hidden="true" value={f.website} onChange={set('website')} />
            <div className="actions"><button type="button" className="btn ghost" onClick={() => go('route')}>Back</button><button className="btn">Review booking</button></div>
          </form>
        )}

        {step === 'review' && quote && (
          <div>
            <h2 style={{ fontSize: 22 }}>Check your booking</h2>
            <dl className="summary">
              <dt>From</dt><dd>{quote.pickup.name} ({quote.pickup.areaLabel}) · {f.pickupAddress}</dd>
              <dt>To</dt><dd>{quote.destination.name} ({quote.destination.areaLabel}) · {f.destinationAddress}</dd>
              <dt>Cargo</dt><dd>{quote.category.name}: {f.parcelDescription}</dd>
              <dt>Your details</dt><dd>{f.fullName} · {f.phone}{f.email ? ` · ${f.email}` : ''}</dd>
              {(f.recipientName || f.recipientPhone) && <><dt>Recipient</dt><dd>{[f.recipientName, f.recipientPhone].filter(Boolean).join(' · ')}</dd></>}
              {f.instructions && <><dt>Instructions</dt><dd>{f.instructions}</dd></>}
            </dl>
            <p className="total"><span>Shipping rate</span><b>{naira(quote.priceKobo)}</b></p>
            <p className="muted" style={{ fontSize: 14 }}>The final price is confirmed by our server when you submit. Booking means you accept our <Link to="/terms">terms</Link>.</p>
            <div className="actions"><button className="btn ghost" onClick={() => go('details')} disabled={busy}>Edit details</button><button className="btn" onClick={submit} disabled={busy}>{busy ? 'Sending…' : 'Confirm booking'}</button></div>
          </div>
        )}

        {step === 'done' && done && (
          <div>
            <p>Your tracking number is</p><p className="code">{done.trackingNumber}</p>
            <p>Save it. Amount to pay: <b>{naira(done.priceKobo)}</b>.</p>
            <PayButton trackingNumber={done.trackingNumber} email={f.email} />
            <div className="actions" style={{ justifyContent: 'flex-start' }}><Link className="btn ghost" to={`/track?code=${done.trackingNumber}`}>Track this shipment</Link></div>
          </div>
        )}
      </div></section>
    </>
  );
}
