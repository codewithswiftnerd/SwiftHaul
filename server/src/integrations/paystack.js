// Paystack API client. Follows https://paystack.com/docs/api/transaction/ (Initialize, Verify) and
// https://paystack.com/docs/payments/webhooks/ (x-paystack-signature = HMAC-SHA512 of the request body with the secret key).
// The secret key never leaves the server. Tests replace the client with setPaystackClient().
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config/index.js';

export class PaystackError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export function createPaystackClient({ secretKey, baseUrl, fetchImpl = globalThis.fetch, timeoutMs = 15000 }) {
  async function call(method, path, body) {
    let res;
    try {
      res = await fetchImpl(baseUrl + path, {
        method,
        headers: { Authorization: `Bearer ${secretKey}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) { throw new PaystackError(`Could not reach Paystack (${e.name === 'TimeoutError' ? 'timed out' : e.message})`, 0); }
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.status) throw new PaystackError(json?.message || `Paystack returned HTTP ${res.status}`, res.status);
    return json.data;
  }
  return {
    /** amountKobo is sent as Paystack's "amount" (subunit of the currency). Returns { authorization_url, access_code, reference }. */
    initialize: ({ email, amountKobo, reference, callbackUrl, metadata, currency = 'NGN' }) => call('POST', '/transaction/initialize', {
      email, amount: String(amountKobo), reference, currency, callback_url: callbackUrl, metadata: JSON.stringify(metadata ?? {}),
    }),
    /** Returns the transaction: { id, status, reference, amount, currency, paid_at, channel, gateway_response, ... }. */
    verify: (reference) => call('GET', `/transaction/verify/${encodeURIComponent(reference)}`),
  };
}

let client = config.paystack.secretKey ? createPaystackClient(config.paystack) : null;
export const getPaystack = () => client;
/** Tests only: swap in a mock client (or null to simulate "not configured"). */
export const setPaystackClient = (c) => { client = c; };
export const paystackMode = () => (!config.paystack.secretKey ? null : config.paystack.secretKey.startsWith('sk_live_') ? 'live' : 'test');

/** Check x-paystack-signature against the RAW request body (a Buffer), in constant time. */
export function isValidSignature(rawBody, signature, secretKey = config.paystack.secretKey) {
  if (!secretKey || !Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac('sha512', secretKey).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
