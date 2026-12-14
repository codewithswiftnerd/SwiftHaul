import { useRef, useState } from 'react';
import { api, mediaUrl, ApiError } from '../../../api.js';
import { useToast } from '../../../components/Toast.jsx';
import { Alert, Field } from '../../../components/ui.jsx';

const BASE = import.meta.env.VITE_API_URL || '/api';

// <input type="datetime-local"> works in local time without a zone; convert both ways.
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);

/** Resize a phone photo in the browser, then upload it as this order's parcel photo. */
async function uploadParcelPhoto(orderId, file, caption) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new ApiError('That file could not be opened. Use a JPEG, PNG or WebP image.', 400, 'bad_image'); }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
  let r;
  try {
    r = await fetch(`${BASE}/admin/orders/${orderId}/photos?caption=${encodeURIComponent(caption)}`,
      { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
  } catch { throw new ApiError('Cannot reach the server. Check your connection and try again.', 0, 'network'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(d.error || 'Upload failed. Try again.', r.status, d.code);
  return d.photos;
}

/** Weight, estimated delivery and parcel photos: all shown to the customer on the tracking page. */
export default function ShipmentPanel({ order, onChange }) {
  const toast = useToast();
  const file = useRef(null);
  const [weight, setWeight] = useState(order.weightKg ?? '');
  const [eta, setEta] = useState(toLocalInput(order.estimatedDeliveryAt));
  const [caption, setCaption] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState(order.photos || []);
  const edit = order.canEditShipment;

  const save = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const d = await api(`/admin/orders/${order.id}/shipment`, { method: 'PATCH', body: {
        weightKg: weight === '' ? null : Number(weight), estimatedDeliveryAt: fromLocalInput(eta) } });
      onChange(d.order); toast('Shipment details saved');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setErr(''); setBusy(true);
    try { setPhotos(await uploadParcelPhoto(order.id, f, caption.trim())); setCaption(''); toast('Photo added'); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const remove = async (p) => {
    setErr(''); setBusy(true);
    try { setPhotos((await api(`/admin/orders/${order.id}/photos/${p.id}`, { method: 'DELETE' })).photos); toast('Photo removed'); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <section className="panel"><h2>Shipment details</h2>
      <p className="hint" style={{ marginTop: 0 }}>Shown to the customer on the tracking page.</p>
      <Alert>{err}</Alert>
      {edit ? (
        <form onSubmit={save}>
          <div className="two-s">
            <Field label="Weight (kg)"><input type="number" min="0.01" step="0.01" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
            <Field label="Estimated delivery"><input type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)} /></Field>
          </div>
          <button className="btn sm" disabled={busy}>Save details</button>
        </form>
      ) : (
        <dl className="kv"><dt>Weight</dt><dd>{order.weightKg != null ? `${order.weightKg} kg` : '—'}</dd>
          <dt>Estimated delivery</dt><dd>{order.estimatedDeliveryAt ? new Date(order.estimatedDeliveryAt).toLocaleString() : '—'}</dd></dl>
      )}
      <h3 style={{ marginTop: 20 }}>Parcel photos</h3>
      {photos.length === 0 && <p className="muted">No photos yet.</p>}
      <div className="ship-photos">
        {photos.map((p) => (
          <figure key={p.id}>
            <img src={mediaUrl(p.url)} alt={p.caption || 'Parcel photo'} />
            <figcaption>{p.caption || <span className="muted">No caption</span>}</figcaption>
            {edit && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => remove(p)}>Remove</button>}
          </figure>
        ))}
      </div>
      {edit && photos.length < 8 && (
        <div style={{ marginTop: 12 }}>
          <Field label="Caption (optional)" hint="For example: Packed and sealed at the office. Avoid photos that show names, phone numbers or addresses on labels."><input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={120} /></Field>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={pick} />
          <button type="button" className="btn sm" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Working…' : 'Add photo'}</button>
        </div>
      )}
    </section>
  );
}
