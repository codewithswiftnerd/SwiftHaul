import { useState } from 'react';
import { api } from '../api.js';
import { Alert, Field } from './ui.jsx';
import { isEmail } from './validate.js';

/**
 * Starts a Paystack payment for an existing booking. The server works out the amount from the stored price and returns
 * Paystack's checkout URL; nothing about the price comes from this page. Retrying reuses the same booking.
 */
export default function PayButton({ trackingNumber, email: initialEmail = '', label = 'Pay now with Paystack' }) {
  const [email, setEmail] = useState(initialEmail);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pay = async (e) => {
    e.preventDefault(); setErr('');
    if (!isEmail(email)) { setErr('Enter your email address. Paystack sends your receipt to it.'); return; }
    setBusy(true);
    try {
      const r = await api('/payments/init', { method: 'POST', body: { trackingNumber, email: email.trim() } });
      window.location.assign(r.authorizationUrl);
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <form onSubmit={pay} noValidate>
      <Alert>{err}</Alert>
      {!initialEmail && <Field label="Email for your payment receipt"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></Field>}
      <button className="btn" style={{ width: '100%' }} disabled={busy}>{busy ? 'Opening Paystack…' : label}</button>
    </form>
  );
}
