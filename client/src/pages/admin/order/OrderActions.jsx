import { useState } from 'react';
import { api, naira } from '../../../api.js';
import { useToast } from '../../../components/Toast.jsx';
import { Dialog, ConfirmDialog, Field, Alert } from '../../../components/ui.jsx';
import AssignRider from './AssignRider.jsx';

/** Approve / reject / cancel / assign / record manual payment / mark refunded. The server decides what is allowed (order.actions). */
export default function OrderActions({ order: o, onChange }) {
  const toast = useToast();
  const [dlg, setDlg] = useState(null);
  const [reason, setReason] = useState('');
  const [pay, setPay] = useState({ method: 'bank_transfer', reference: '', note: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const a = o.actions;
  if (!Object.values(a).some(Boolean)) return null;

  const open = (k) => { setErr(''); setReason(''); setPay({ method: 'bank_transfer', reference: '', note: '' }); setDlg(k); };
  const run = async (path, body, msg) => {
    setBusy(true); setErr('');
    try { const d = await api(`/admin/orders/${o.id}/${path}`, { method: 'POST', body }); onChange(d.order); setDlg(null); toast(msg); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const reasonDialog = (kind) => (
    <Dialog open={dlg === kind} onClose={() => setDlg(null)} title={kind === 'reject' ? 'Reject this booking?' : 'Cancel this booking?'}>
      <form onSubmit={(e) => { e.preventDefault(); run(kind, { reason }, kind === 'reject' ? 'Booking rejected' : 'Booking cancelled'); }}>
        <Alert>{err}</Alert>
        <p>{o.paymentStatus === 'paid' ? 'This booking is paid. It will be flagged “refund required” so the money can be returned.' : 'The customer will see that the booking was closed.'}</p>
        <Field label="Reason (required)" hint="Shown to the customer on the tracking page."><input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={300} autoFocus /></Field>
        <div className="actions"><button type="button" className="btn ghost" onClick={() => setDlg(null)}>Keep booking</button><button className="btn danger" disabled={busy}>{busy ? 'Working…' : kind === 'reject' ? 'Reject booking' : 'Cancel booking'}</button></div>
      </form>
    </Dialog>
  );
  return (
    <section className="panel"><h2>Actions</h2>
      <div className="inline">
        {a.approve && <button className="btn" onClick={() => open('approve')}>Approve</button>}
        {a.assign && <button className="btn" onClick={() => open('assign')}>{o.assignment ? 'Reassign rider' : 'Assign rider'}</button>}
        {a.recordPayment && <button className="btn ghost" onClick={() => open('pay')}>Record manual payment</button>}
        {a.markRefunded && <button className="btn ghost" onClick={() => open('refunded')}>Mark as refunded</button>}
        {a.reject && <button className="btn ghost" onClick={() => open('reject')}>Reject</button>}
        {a.cancel && !a.reject && <button className="btn ghost" onClick={() => open('cancel')}>Cancel booking</button>}
      </div>
      {!a.approve && o.status === 'booking_received' && <p className="muted" style={{ marginTop: 10 }}>Approval becomes available once payment is confirmed.</p>}
      <ConfirmDialog open={dlg === 'approve'} busy={busy} title="Approve this booking?" message={`Payment of ${naira(o.priceKobo)} is confirmed. Approving sends it to dispatch.`}
        confirmLabel="Approve" onConfirm={() => run('approve', {}, 'Booking approved')} onClose={() => setDlg(null)} />
      <ConfirmDialog open={dlg === 'refunded'} busy={busy} title="Mark refund as done?" message="Only do this after you have refunded the customer in Paystack or by transfer. This is recorded in the audit log."
        confirmLabel="Mark refunded" onConfirm={() => run('mark-refunded', {}, 'Marked as refunded')} onClose={() => setDlg(null)} />
      {reasonDialog('reject')}{reasonDialog('cancel')}
      <Dialog open={dlg === 'pay'} onClose={() => setDlg(null)} title="Record manual payment">
        <form onSubmit={(e) => { e.preventDefault(); run('manual-payment', { ...pay, reference: pay.reference || undefined, note: pay.note || undefined }, 'Payment recorded'); }}>
          <Alert>{err}</Alert>
          <p>Use this only when the customer paid outside Paystack. Amount: <b>{naira(o.priceKobo)}</b> (the booked price).</p>
          <Field label="How did they pay?"><select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option></select></Field>
          <Field label="Bank or receipt reference (optional)"><input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} maxLength={80} /></Field>
          <Field label="Note (required)" hint="Who received it and when. Recorded in the audit log."><input value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} required minLength={3} maxLength={300} /></Field>
          <div className="actions"><button type="button" className="btn ghost" onClick={() => setDlg(null)}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Record payment'}</button></div>
        </form>
      </Dialog>
      <AssignRider order={o} open={dlg === 'assign'} onClose={() => setDlg(null)} onAssigned={(order, r) => { onChange(order); setDlg(null); toast(`Assigned to ${r.fullName}`); }} />
    </section>
  );
}
