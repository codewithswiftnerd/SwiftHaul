import { useRef, useState } from 'react';
import { mediaUrl, uploadImage } from '../api.js';

/**
 * Choose a picture for a spot on the website. `value` is '' (use the built-in picture) or an uploaded /api/media/… path.
 * `fallback` is what visitors see when nothing is uploaded: an image path or a drawing.
 */
export default function ImagePicker({ label, hint, value, onChange, fallback, ratio = '16 / 10' }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setBusy(true); setErr('');
    try { onChange((await uploadImage(f)).url); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="img-pick">
      <span className="field-label">{label}</span>
      <div className="img-pick-row">
        <div className="img-pick-preview" style={{ aspectRatio: ratio }}>
          {value ? <img src={mediaUrl(value)} alt="" /> : typeof fallback === 'string' ? <img src={fallback} alt="" /> : fallback}
          <span className={`img-pick-tag${value ? ' up' : ''}`}>{value ? 'Your upload' : 'Default'}</span>
        </div>
        <div className="img-pick-actions">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
          <button type="button" className="btn sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : value ? 'Replace image' : 'Upload image'}</button>
          {value && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => onChange('')}>Use default</button>}
          {hint && <span className="hint">{hint}</span>}
          {err && <span className="err" role="alert">{err}</span>}
        </div>
      </div>
    </div>
  );
}
