import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import { useApi } from '../../components/hooks.js';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading, StatusBadge, Dialog, Field } from '../../components/ui.jsx';

const BUTTON = { picked_up: 'Confirm pickup', in_transit: 'In transit', arrived_at_destination: 'Arrived at destination', out_for_delivery: 'Out for delivery', delivered: 'Delivered', delivery_failed: 'Report failed delivery' };
const Call = ({ who, phone }) => (phone ? <a className="btn ghost sm" href={`tel:${phone}`}>Call {who}</a> : null);

export default function DeliveryDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, setData } = useApi(`/rider/deliveries/${id}`);
  const [dlg, setDlg] = useState(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const d = data?.delivery;
  const send = async (status, extra = {}) => {
    setBusy(true); setErr('');
    try { const r = await api(`/rider/deliveries/${id}/status`, { method: 'POST', body: { status, note, ...extra } }); setData(r); setDlg(null); setNote(''); toast(`Updated: ${BUTTON[status]}`); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  if (!d) return <>{error ? <Alert>{error}</Alert> : <Loading />}<p><Link to="/rider">Back to deliveries</Link></p></>;
  return (
    <>
      <p><Link to="/rider">Back to deliveries</Link></p>
      <div className="bar"><h1 style={{ fontSize: 26, margin: 0 }}>{d.trackingNumber}</h1><StatusBadge status={d.status} label={d.statusLabel} /></div>
      <Alert>{dlg ? '' : err}</Alert>
      {d.nextSteps.length > 0 && <section className="panel rider-actions"><h2>Update status</h2>
        {d.nextSteps.map((s) => (
          <button key={s.status} className={`btn${s.status === 'delivery_failed' ? ' ghost' : ''}`} disabled={busy}
            onClick={() => { setErr(''); setNote(''); if (s.status === 'delivered' || s.status === 'delivery_failed') setDlg(s.status); else send(s.status); }}>{BUTTON[s.status]}</button>))}
      </section>}
      <section className="panel"><h2>Pick up</h2><p><b>{d.pickup}</b><br />{d.pickupAddress}</p>
        <div className="inline"><Call who="customer" phone={d.customer.phone} /></div><p className="muted" style={{ marginTop: 8 }}>Customer: {d.customer.name}</p></section>
      <section className="panel"><h2>Deliver to</h2><p><b>{d.destination}</b><br />{d.destinationAddress}</p>
        {d.recipient ? <><p className="muted">Recipient: {d.recipient.name || 'not named'}</p><div className="inline"><Call who="recipient" phone={d.recipient.phone} /><Call who="customer" phone={d.customer.phone} /></div></>
          : <div className="inline"><Call who="customer" phone={d.customer.phone} /></div>}</section>
      <section className="panel"><h2>Parcel</h2><p>{d.category ? <><b>{d.category}</b> · </> : ''}{d.parcelDescription}</p>{d.instructions && <p className="muted">Instructions: {d.instructions}</p>}</section>
      <section className="panel"><h2>Timeline</h2><ol className="tl">{d.events.map((e, i) => (
        <li key={i} className={i === d.events.length - 1 ? 'now' : 'done'}><b>{e.label}</b><span>{fmtDate(e.at)}{e.note && e.note !== e.label ? ` · ${e.note}` : ''}</span></li>))}</ol></section>

      <Dialog open={dlg === 'delivered'} onClose={() => setDlg(null)} title="Confirm delivery">
        <Alert>{err}</Alert>
        <p>Only confirm when the parcel is in the receiver’s hands. The customer is told it was delivered and this cannot be undone.</p>
        <Field label="Note (optional)" hint="Shown on the public tracking page, e.g. who received it."><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        <div className="actions"><button className="btn ghost" onClick={() => setDlg(null)} disabled={busy}>Not yet</button><button className="btn" disabled={busy} onClick={() => send('delivered', { confirmDelivered: true })}>{busy ? 'Saving…' : 'Yes, delivered'}</button></div>
      </Dialog>
      <Dialog open={dlg === 'delivery_failed'} onClose={() => setDlg(null)} title="Report failed delivery">
        <form onSubmit={(e) => { e.preventDefault(); send('delivery_failed'); }}>
          <Alert>{err}</Alert>
          <Field label="What happened? (required)" hint="Shown to the customer on the tracking page. The office will decide the next step."><textarea value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} maxLength={300} /></Field>
          <div className="actions"><button type="button" className="btn ghost" onClick={() => setDlg(null)} disabled={busy}>Cancel</button><button className="btn danger" disabled={busy || note.trim().length < 3}>{busy ? 'Saving…' : 'Report failure'}</button></div>
        </form>
      </Dialog>
    </>
  );
}
