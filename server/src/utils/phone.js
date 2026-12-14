/** Normalise a Nigerian mobile number to +234XXXXXXXXXX, or return null if it is not valid. */
export function normalizeNgPhone(input) {
  let s = String(input ?? '').replace(/[\s\-()]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('234')) s = '0' + s.slice(3);
  return /^0[789][01]\d{8}$/.test(s) ? '+234' + s.slice(1) : null;
}
