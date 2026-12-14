const BASE = import.meta.env.VITE_API_URL || '/api';

export class ApiError extends Error {
  constructor(message, status, code, details) { super(message); this.status = status; this.code = code; this.details = details; }
}

/** Thin fetch wrapper. The session lives in an httpOnly cookie, so no token handling happens in JavaScript. */
export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  let r;
  try {
    r = await fetch(BASE + path, {
      method, credentials: 'include',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0, 'network');
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('kz:signed-out'));
    throw new ApiError(d.error || 'Something went wrong. Try again.', r.status, d.code, d.details);
  }
  return d;
}

export const naira = (kobo) => (kobo == null ? 'Not priced' : new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 2 }).format(kobo / 100));
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** Turn a stored image path (/api/media/12) into a URL that works when the API lives elsewhere (VITE_API_URL). */
export const mediaUrl = (u) => (u && u.startsWith('/api/') ? BASE + u.slice(4) : u);

/**
 * Upload a picture chosen by staff. It is resized in the browser first (longest side 1920px, WebP or JPEG),
 * so phone photos of 5-10 MB become a few hundred KB. Returns { id, url }.
 */
export async function uploadImage(file, { maxSide = 1920 } = {}) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new ApiError('That file could not be opened. Use a JPEG, PNG or WebP image.', 400, 'bad_image'); }
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k); canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext('2d');
  const toBlob = (type, q) => new Promise((res) => canvas.toBlob(res, type, q));
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  let blob = await toBlob('image/webp', 0.85);
  if (!blob || blob.type !== 'image/webp') { // older browsers cannot write WebP: use JPEG on a white background
    ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    blob = await toBlob('image/jpeg', 0.85);
  }
  bmp.close?.();
  let r;
  try { r = await fetch(BASE + '/admin/media', { method: 'POST', credentials: 'include', headers: { 'Content-Type': blob.type }, body: blob }); }
  catch { throw new ApiError('Cannot reach the server. Check your connection and try again.', 0, 'network'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(d.error || 'Upload failed. Try again.', r.status, d.code);
  return d;
}
