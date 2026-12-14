// Client-side checks mirror the server's Zod rules so people see problems early. The server still re-validates everything.
export function normalizeNgPhone(input) {
  let s = String(input ?? '').replace(/[\s\-()]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('234')) s = '0' + s.slice(3);
  return /^0[789][01]\d{8}$/.test(s) ? '+234' + s.slice(1) : null;
}
export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s).trim());

/** Naira text typed by staff ("2,500" or "2500.50") to integer kobo, or null if it is not a valid positive amount. */
export function nairaToKobo(text) {
  const clean = String(text).replace(/[,\s₦]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const kobo = Math.round(Number(clean) * 100);
  return kobo > 0 ? kobo : null;
}
export const koboToNairaText = (kobo) => (kobo == null ? '' : (kobo / 100).toFixed(2).replace(/\.00$/, ''));
