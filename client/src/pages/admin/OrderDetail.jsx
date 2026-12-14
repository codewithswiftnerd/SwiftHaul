import { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, naira, fmtDate } from '../../api.js';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading, StatusBadge, ConfirmDialog, Field } from '../../components/ui.jsx';
import OrderActions from './order/OrderActions.jsx';
import ShipmentPanel from './order/ShipmentPanel.jsx';

const PAY_TONE = { success: 'green', failed: 'red', abandoned: 'red', initialized: 'grey' };

const LABEL = { payment_confirmed: 'Payment confirmed', booking_approved: 'Booking approved', awaiting_pickup: 'Awaiting pickup', picked_up: 'Picked up', in_transit: 'In transit', arrived_at_destination: 'Arrived at destination', out_for_delivery: 'Out for delivery', delivered: 'Delivered', delivery_failed: 'Delivery failed', cancelled: 'Cancelled' };

export default function OrderDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [o, setO] = useState(null);
  const [err, setErr] = useState('');
  const [next, setNext] = useState('');
  const [note, setNote] = useState('');
  const [where, setWhere] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/admin/orders/${id}`).then((d) => { setO(d.order); setNext(''); setNote(''); setWhere(''); }).catch((x) => setErr(x.message)), [id]);
  useEffect(() => { load(); }, [load]);

  const apply = async () => {
    setBusy(true); setErr('');
    try {
      const d = await api(`/admin/orders/${id}/status`, { method: 'POST', body: { status: next, note, location: where } });
      setO(d.order); setNext(''); setNote(''); setWhere(''); setConfirm(false); toast('Status updated');
    } catch (x) { setErr(x.message); setConfirm(false); } finally { setBusy(false); }
  };
  const submit = (e) => { e.preventDefault(); if (['cancelled', 'delivery_failed'].includes(next)) setConfirm(true); else apply(); };

  if (!o) return <>{err ? <Alert>{err}</Alert> : <Loading />}<Link to="/admin/orders">Back to bookings</Link></>;
  return (
    <>
      <p><Link to="/admin/orders">Back to bookings</Link></p>
      <h1>{o.trackingNumber} <StatusBadge status={o.status} label={o.statusLabel} /></h1>
      <Alert>{err}</Alert>
      <div className="two">
        <div>
          <section className="panel"><h2>Delivery</h2><dl className="kv">
            <dt>From</dt><dd>{o.pickup ? `${o.pickup} · ` : ''}{o.pickupAddress}</dd>
            <dt>To</dt><dd>{o.destination ? `${o.destination} · ` : ''}{o.destinationAddress}</dd>
            <dt>Parcel</dt><dd>{o.category ? `${o.category} · ` : ''}{o.parcelDescription}</dd>
            <dt>Instructions</dt><dd>{o.instructions || '—'}</dd>
            {(o.recipientName || o.recipientPhone) && <><dt>Recipient</dt><dd>{o.recipientName} {o.recipientPhone && <a href={`tel:${o.recipientPhone}`}>{o.recipientPhone}</a>}</dd></>}
            {o.closedReason && <><dt>{o.closedKind === 'rejected' ? 'Rejected because' : 'Cancelled because'}</dt><dd>{o.closedReason}</dd></>}
            <dt>Rider</dt><dd>{o.assignment ? `${o.assignment.rider_name} (${o.assignment.rider_phone || 'no phone'})` : 'Not assigned'}</dd>
            <dt>Booked</dt><dd>{fmtDate(o.createdAt)}</dd></dl></section>
          <section className="panel"><h2>Customer</h2><dl className="kv">
            <dt>Name</dt><dd>{o.customer.name}</dd><dt>Phone</dt><dd><a href={`tel:${o.customer.phone}`}>{o.customer.phone}</a></dd><dt>Email</dt><dd>{o.customer.email || '—'}</dd></dl></section>
          <section className="panel"><h2>Payment</h2>
            <dl className="kv"><dt>Price</dt><dd>{naira(o.priceKobo)}{o.priceSnapshot && <small className="muted"> (price at booking: {o.priceSnapshot.kindLabel}, {o.priceSnapshot.category?.name})</small>}</dd>
              <dt>Status</dt><dd>{o.paymentStatus.replace('_', ' ')}</dd></dl>
            {o.payments.length > 0 && <div className="scroll" style={{ marginTop: 10 }}><table><thead><tr><th>Reference</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead><tbody>
              {o.payments.map((p) => <tr key={p.id}><td>{p.reference}</td><td>{p.method.replace('_', ' ')}</td><td>{naira(p.amount_kobo)}</td>
                <td><span className={`badge ${PAY_TONE[p.status] || 'grey'}`}>{p.status}</span>{p.needs_refund && <span className="badge red"> refund</span>}{p.failure_reason && <><br /><small className="muted">{p.failure_reason}</small></>}</td></tr>)}</tbody></table></div>}
          </section>
        </div>
        <div>
          <OrderActions order={o} onChange={setO} />
          {o.allowedNext.filter((s) => !['booking_approved', 'cancelled'].includes(s)).length > 0 && (
            <form className="panel" onSubmit={submit}><h2>Update status</h2>
              <Field label="New status"><select value={next} onChange={(e) => setNext(e.target.value)} required><option value="">Choose…</option>{o.allowedNext.filter((s) => !['booking_approved', 'cancelled'].includes(s)).map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}</select></Field>
              <Field label={next === 'cancelled' ? 'Reason (required)' : 'Note for the customer (optional)'} hint="Shown on the public tracking page."><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} required={next === 'cancelled'} /></Field>
              <Field label="Location (optional)" hint="Where this happened, e.g. Lagos hub. Shown on the tracking page."><input value={where} onChange={(e) => setWhere(e.target.value)} maxLength={120} /></Field>
              <button className="btn" disabled={!next || busy}>Save status</button>
            </form>
          )}
          <ShipmentPanel key={o.id} order={o} onChange={setO} />
          <section className="panel"><h2>Tracking history</h2>
            <ol className="tl">{o.events.map((e, i) => (
              <li key={e.id} className={i === o.events.length - 1 ? 'now' : 'done'}><b>{e.label}</b>
                <span>{fmtDate(e.at)}{e.location ? ` · ${e.location}` : ''} · {e.by}{e.previous ? ` · from ${LABEL[e.previous] || 'Booking received'}` : ''}{e.note ? ` · “${e.note}”` : ''}</span></li>))}</ol>
          </section>
        </div>
      </div>
      <ConfirmDialog open={confirm} danger busy={busy} title={next === 'cancelled' ? 'Cancel this booking?' : 'Mark delivery as failed?'}
        message={next === 'cancelled' ? 'The customer will see it as cancelled. If it was paid, it will be flagged for a refund.' : 'The customer will see that delivery failed.'}
        confirmLabel={next === 'cancelled' ? 'Cancel booking' : 'Mark as failed'} onConfirm={apply} onClose={() => setConfirm(false)} />
    </>
  );
}
