import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, naira } from '../../api.js';
import { PageHead } from './shared.jsx';
import { Alert, Loading } from '../../components/ui.jsx';
import PayButton from '../../components/PayButton.jsx';

/**
 * Where Paystack sends the customer back. This page marks NOTHING as paid: it asks our server, which checks with
 * Paystack's Verify API, and only shows the answer.
 */
export default function PaymentCallback() {
  const [qs] = useSearchParams();
  const reference = qs.get('reference') || qs.get('trxref') || '';
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!reference) { setErr('No payment reference was returned. If you paid, check your booking on the tracking page.'); return undefined; }
    let live = true;
    api(`/payments/verify/${encodeURIComponent(reference)}`).then((d) => { if (live) setR(d); }).catch((x) => { if (live) setErr(x.message); });
    return () => { live = false; };
  }, [reference, tries]);
  // Paystack can take a few seconds to settle; re-check a few times while it is pending.
  useEffect(() => {
    if (r?.status !== 'pending' || tries >= 5) return undefined;
    const t = setTimeout(() => setTries((n) => n + 1), 3000);
    return () => clearTimeout(t);
  }, [r, tries]);

  const ok = r?.status === 'success';
  return (
    <>
      <PageHead title={ok ? 'Payment confirmed' : 'Payment status'} />
      <section className="wrap pad"><div className="card narrow" style={{ maxWidth: 560 }} aria-live="polite">
        <Alert>{err}</Alert>
        {!r && !err && <Loading label="Checking your payment with Paystack…" />}
        {ok && <>
          <Alert kind="ok">We received {naira(r.amountKobo)} for booking {r.trackingNumber}.</Alert>
          {r.duplicatePayment && <p>This booking had already been paid, so this second payment will be refunded. Our team will contact you.</p>}
          <p>Our team will review and approve your booking and arrange collection. You will get SMS updates.</p>
          <Link className="btn" to={`/track?code=${r.trackingNumber}`}>Track this shipment</Link>
        </>}
        {r?.status === 'pending' && <>
          <p>Paystack has not confirmed this payment yet. {tries < 5 ? 'Checking again…' : 'Please check your booking on the tracking page in a few minutes.'}</p>
          <Link className="btn ghost" to={`/track?code=${r.trackingNumber}`}>Go to tracking</Link>
        </>}
        {r && ['failed', 'abandoned'].includes(r.status) && <>
          <Alert>{r.status === 'abandoned' ? 'The payment was not completed.' : 'The payment did not go through.'} You have not been charged for this attempt.</Alert>
          <p>You can try again. It will use the same booking ({r.trackingNumber}).</p>
          <PayButton trackingNumber={r.trackingNumber} label="Try payment again" />
        </>}
      </div></section>
    </>
  );
}
