import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { Alert, Field } from './ui.jsx';

const KINDS = [
  ['quote', 'I need a shipping rate'],
  ['shipment', 'It’s about a shipment I booked'],
  ['question', 'Something else'],
];
const EMPTY = { kind: 'quote', fullName: '', email: '', phone: '', from: '', to: '', cargo: '', trackingRef: '', message: '', website: '' };

/** The website's contact form. Messages land in the staff area under Messages. */
export default function EnquiryForm({ initialKind = 'quote' }) {
  const [f, setF] = useState({ ...EMPTY, kind: initialKind });
  const [errs, setErrs] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const send = async (e) => {
    e.preventDefault(); setErr(''); setErrs({}); setBusy(true);
    try {
      await api('/enquiries', { method: 'POST', body: f });
      setSent(true);
    } catch (x) {
      if (x instanceof ApiError && x.details) setErrs(Object.fromEntries(x.details.map((d) => [d.field, d.message])));
      setErr(x.message);
    } finally { setBusy(false); }
  };

  if (sent) {
    return (
      <div className="enq enq-sent" role="status">
        <h2>Message sent</h2>
        <p>Thanks, {f.fullName.split(' ')[0]}. We’ll reply to <b>{f.email}</b>, usually within one working day.</p>
        <button type="button" className="btn ghost" onClick={() => { setF({ ...EMPTY }); setSent(false); }}>Send another message</button>
      </div>
    );
  }

  return (
    <form className="enq" onSubmit={send} noValidate>
      <fieldset className="enq-kind">
        <legend>What do you need?</legend>
        {KINDS.map(([v, l]) => (
          <label key={v} className={f.kind === v ? 'on' : ''}><input type="radio" name="kind" value={v} checked={f.kind === v} onChange={set('kind')} />{l}</label>
        ))}
      </fieldset>
      <Alert>{err}</Alert>
      <div className="enq-two">
        <Field label="Your name" error={errs.fullName}><input value={f.fullName} onChange={set('fullName')} autoComplete="name" required /></Field>
        <Field label="Email" error={errs.email}><input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></Field>
      </div>
      <Field label="Phone (optional)" error={errs.phone} hint="Include the country code if you’re outside Nigeria."><input type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" /></Field>
      {f.kind === 'quote' && (
        <>
          <div className="enq-two">
            <Field label="Shipping from" error={errs.from}><input value={f.from} onChange={set('from')} placeholder="City or port" /></Field>
            <Field label="Shipping to" error={errs.to}><input value={f.to} onChange={set('to')} placeholder="City or port" /></Field>
          </div>
          <Field label="What’s the cargo?" error={errs.cargo}><input value={f.cargo} onChange={set('cargo')} placeholder="For example: 20 cartons of clothing, about 400 kg" /></Field>
        </>
      )}
      {f.kind === 'shipment' && (
        <Field label="Tracking number" error={errs.trackingRef}><input value={f.trackingRef} onChange={set('trackingRef')} placeholder="BC-4F9K2M" autoCapitalize="characters" /></Field>
      )}
      <Field label="Message" error={errs.message}><textarea rows={5} value={f.message} onChange={set('message')} required /></Field>
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.website} onChange={set('website')} name="website" />
      <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button>
    </form>
  );
}
