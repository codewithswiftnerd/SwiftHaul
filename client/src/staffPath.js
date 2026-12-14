/**
 * The staff and rider sign-in page lives at a private address that is not linked anywhere on the website.
 * Set VITE_STAFF_PATH when building (for example VITE_STAFF_PATH=/office-7k2q9) and share it only with staff and riders.
 * This keeps the sign-in page away from casual visitors; passwords and the server's permission checks are what protect the data.
 */
const raw = (import.meta.env?.VITE_STAFF_PATH || '/office-sign-in').trim();
export const STAFF_PATH = '/' + raw.replace(/^\/+|\/+$/g, '');
