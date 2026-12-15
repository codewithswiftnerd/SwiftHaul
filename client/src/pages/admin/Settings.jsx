import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api.js';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading, Field } from '../../components/ui.jsx';
import ImagePicker from '../../components/ImagePicker.jsx';

const PAGE_IMAGES = [['about', 'About page'], ['services', 'Services page'], ['calculator', 'Prices page'], ['contact', 'Contact page'], ['book', 'Book delivery page']];
const NONE = <span className="muted" style={{ display: 'grid', placeItems: 'center', height: '100%' }}>No picture</span>;

const EVENTS = [['booking_received', 'Booking received'], ['payment_confirmed', 'Payment confirmed'], ['booking_approved', 'Booking approved'], ['picked_up', 'Parcel picked up'], ['in_transit', 'Parcel in transit'], ['out_for_delivery', 'Out for delivery'], ['delivered', 'Delivered'], ['delivery_failed', 'Delivery failed']];
const BIZ = [['name', 'Business name'], ['tagline', 'Homepage headline'], ['phone', 'Phone number'], ['whatsapp', 'WhatsApp number (digits only, e.g. 2347085157181)'], ['email', 'Email'], ['address', 'Office address'], ['hours', 'Opening hours'], ['instagram', 'Instagram handle'], ['tiktok', 'TikTok handle']];

export default function Settings() {
  const toast = useToast();
  const [all, setAll] = useState(null);
  const [tab, setTab] = useState('business');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/admin/settings').then(setAll).catch((x) => setErr(x.message)); }, []);
  const edit = (key, fn) => setAll((a) => ({ ...a, [key]: fn(structuredClone(a[key])) }));
  const save = async (key) => {
    setBusy(true); setErr('');
    try { const d = await api(`/admin/settings/${key}`, { method: 'PUT', body: all[key] }); setAll((a) => ({ ...a, [key]: d.value })); toast('Settings saved'); }
    catch (x) { setErr(x instanceof ApiError && x.details?.[0] ? `${x.details[0].field}: ${x.details[0].message}` : x.message); } finally { setBusy(false); }
  };
  if (!all) return err ? <Alert>{err}</Alert> : <Loading />;
  const TABS = [['business', 'Business details'], ['services', 'Services'], ['delivery', 'Delivery'], ['images', 'Images'], ['figures', 'Homepage numbers'], ['reviews', 'Customer reviews'], ['notifications', 'Notifications']];
  return (
    <>
      <h1>Settings</h1>
      <div className="tabs" role="group" aria-label="Settings sections">{TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => { setTab(k); setErr(''); }}>{l}</button>)}</div>
      <Alert>{err}</Alert>
      <form className="panel" onSubmit={(e) => { e.preventDefault(); save(tab); }} style={{ maxWidth: 680 }}>
        {tab === 'business' && BIZ.map(([k, l]) => <Field key={k} label={l}><input value={all.business[k] ?? ''} onChange={(e) => edit('business', (b) => ({ ...b, [k]: e.target.value }))} /></Field>)}
        {tab === 'services' && <>
          <p className="muted">Shown on the Home and Services pages. Final wording is yours to confirm.</p>
          {all.services.map((s, i) => (
            <div key={i} className="panel">
              <Field label="Name"><input value={s.name} onChange={(e) => edit('services', (a) => { a[i].name = e.target.value; return a; })} /></Field>
              <Field label="Description"><textarea value={s.description} onChange={(e) => edit('services', (a) => { a[i].description = e.target.value; return a; })} /></Field>
              <ImagePicker label="Picture" hint="Optional. Shown on the service card." ratio="3 / 2" value={s.image || ''} fallback={NONE} onChange={(url) => edit('services', (a) => { a[i].image = url; return a; })} />
              <button type="button" className="btn ghost sm" onClick={() => edit('services', (a) => a.filter((_, j) => j !== i))}>Remove service</button>
            </div>))}
          <button type="button" className="btn ghost sm" onClick={() => edit('services', (a) => [...a, { name: '', description: '' }])}>Add service</button>
        </>}
        {tab === 'delivery' && <>
          <Field label="Coverage note (shown on the homepage)"><textarea value={all.delivery.coverageNote} onChange={(e) => edit('delivery', (d) => ({ ...d, coverageNote: e.target.value }))} /></Field>
        </>}
        {tab === 'images' && all.images && <>
          <p className="muted">Replace the website’s pictures with your own photos. Upload, check the preview, then press <b>Save changes</b>. “Use default” brings back the original picture. Photos are resized automatically; use JPEG, PNG or WebP. Service pictures are under the Services tab.</p>
          <ImagePicker label="Homepage background photo" hint="Shown behind the headline and tracking box, darkened so the text stays readable. Leave on default to use the built-in trucks photo." ratio="16 / 9" value={all.images.hero || ''} fallback={NONE} onChange={(url) => edit('images', (m) => ({ ...m, hero: url }))} />
          {PAGE_IMAGES.map(([k, l]) => (
            <ImagePicker key={k} label={`${l} header`} ratio="16 / 10" value={all.images.pages?.[k] || ''} fallback={NONE} onChange={(url) => edit('images', (m) => ({ ...m, pages: { ...m.pages, [k]: url } }))} />
          ))}
        </>}
        {tab === 'showcase' && all.showcase && <>
          <p className="muted">The homepage shows live totals: active staff and rider accounts, and delivered orders. Add a starting number for anything that happened before this website, such as earlier deliveries.</p>
          <label className="perm"><input type="checkbox" checked={all.showcase.showCounters} onChange={(e) => edit('showcase', (c) => ({ ...c, showCounters: e.target.checked }))} /><span>Show the counters on the homepage</span></label>
          <Field label="Starting number: deliveries handled" hint="Added to the number of orders marked Delivered."><input type="number" min="0" step="1" inputMode="numeric" value={all.showcase.deliveriesBase} onChange={(e) => edit('showcase', (c) => ({ ...c, deliveriesBase: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} /></Field>
          <Field label="Starting number: team members and riders" hint="Added to the number of active staff and rider accounts."><input type="number" min="0" step="1" inputMode="numeric" value={all.showcase.staffBase} onChange={(e) => edit('showcase', (c) => ({ ...c, staffBase: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} /></Field>
        </>}
        {tab === 'figures' && <>
          <p className="muted">Up to four numbers shown under the homepage headline, counting up when the page opens. Use figures you can stand behind, for example shipments delivered or countries you ship to. The strip is hidden when there are none.</p>
          {(all.figures ?? []).map((f, i) => (
            <div key={i} className="panel">
              <div className="two">
                <Field label="Number" hint="One decimal place is fine, e.g. 10.2"><input type="number" min="0" step="0.1" inputMode="decimal" value={f.value} onChange={(e) => edit('figures', (a) => { a[i].value = Math.max(0, Math.round((Number(e.target.value) || 0) * 10) / 10); return a; })} /></Field>
                <Field label="After the number (optional)" hint="For example +, %, M+ or K+"><input value={f.suffix} maxLength={4} onChange={(e) => edit('figures', (a) => { a[i].suffix = e.target.value; return a; })} /></Field>
              </div>
              <Field label="What it counts" hint="For example: Shipments delivered"><input value={f.label} maxLength={40} onChange={(e) => edit('figures', (a) => { a[i].label = e.target.value; return a; })} /></Field>
              <button type="button" className="btn ghost sm" onClick={() => edit('figures', (a) => a.filter((_, j) => j !== i))}>Remove number</button>
            </div>))}
          {(all.figures ?? []).length < 4 && <button type="button" className="btn ghost sm" onClick={() => edit('figures', (a) => [...(a ?? []), { value: 0, suffix: '+', label: '' }])}>Add a number</button>}
        </>}
        {tab === 'reviews' && all.reviews && <>
          <p className="muted">Shown on the homepage. Only add real reviews from real customers, with their permission (for example from WhatsApp or Instagram). Up to 12. The section is hidden when there are none.</p>
          {all.reviews.map((r, i) => (
            <div key={i} className="panel">
              <Field label="Customer name (as they agreed to be shown, e.g. “Ada O.”)"><input value={r.name} onChange={(e) => edit('reviews', (a) => { a[i].name = e.target.value; return a; })} /></Field>
              <Field label="Review"><textarea value={r.text} onChange={(e) => edit('reviews', (a) => { a[i].text = e.target.value; return a; })} /></Field>
              <div className="two">
                <Field label="Stars"><select value={r.rating} onChange={(e) => edit('reviews', (a) => { a[i].rating = Number(e.target.value); return a; })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}</select></Field>
                <Field label="Where it came from (optional)"><input value={r.source} placeholder="WhatsApp, Instagram…" onChange={(e) => edit('reviews', (a) => { a[i].source = e.target.value; return a; })} /></Field>
              </div>
              <button type="button" className="btn ghost sm" onClick={() => edit('reviews', (a) => a.filter((_, j) => j !== i))}>Remove review</button>
            </div>))}
          {all.reviews.length < 12 && <button type="button" className="btn ghost sm" onClick={() => edit('reviews', (a) => [...a, { name: '', text: '', rating: 5, source: '' }])}>Add review</button>}
        </>}
        {tab === 'notifications' && <>
          <Alert kind="ok">Which provider sends SMS is set on the server (SMS_PROVIDER). With no provider, messages are logged as “skipped” in the SMS log. These switches control which messages are sent.</Alert>
          <label className="perm"><input type="checkbox" checked={all.notifications.smsEnabled} onChange={(e) => edit('notifications', (n) => ({ ...n, smsEnabled: e.target.checked }))} /><span>Send SMS notifications</span></label>
          {EVENTS.map(([k, l]) => <label className="perm" key={k}><input type="checkbox" checked={!!all.notifications.events[k]} onChange={(e) => edit('notifications', (n) => ({ ...n, events: { ...n.events, [k]: e.target.checked } }))} /><span>{l}</span></label>)}
        </>}
        <div className="actions" style={{ justifyContent: 'flex-start' }}><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div>
      </form>
    </>
  );
}
