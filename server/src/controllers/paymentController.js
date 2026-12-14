import { ah, AppError } from '../utils/errors.js';
import { isValidSignature, getPaystack } from '../integrations/paystack.js';
import * as payments from '../services/paymentService.js';
import { getOrder } from '../services/orderService.js';

export const init = ah(async (req, res) => res.json(await payments.initPayment(req.body, req.ip)));
export const verify = ah(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await payments.verifyForCustomer(req.params.reference)); });

/**
 * Paystack webhook. Mounted with express.raw(), so req.body is the exact bytes Paystack signed.
 * 1) reject without a valid HMAC-SHA512 signature, 2) parse, 3) de-duplicate and re-verify via the service.
 * Non-2xx answers make Paystack retry, which is what we want if our database or their Verify API is briefly unavailable.
 */
export const webhook = async (req, res) => {
  if (!getPaystack()) return res.status(503).json({ error: 'Payments are not configured.', code: 'payments_not_configured' });
  if (!isValidSignature(req.body, req.get('x-paystack-signature'))) {
    console.warn(`[paystack] rejected webhook with bad or missing signature from ${req.ip}`);
    return res.status(401).json({ error: 'Invalid signature.', code: 'bad_signature' });
  }
  let event;
  try { event = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Invalid JSON.', code: 'bad_json' }); }
  try {
    const result = await payments.handleWebhookEvent(event);
    res.json({ ok: true, ...(result?.duplicate ? { duplicate: true } : {}) });
  } catch (e) {
    if (e instanceof AppError && e.status < 500) return res.status(e.status).json({ error: e.message, code: e.code });
    console.error('[paystack] webhook processing failed; Paystack will retry:', e.message);
    res.status(500).json({ error: 'Processing failed.', code: 'server_error' });
  }
};

export const config = ah(async (_req, res) => res.json(payments.paymentConfig()));
export const manual = ah(async (req, res) => {
  await payments.recordManualPayment(req.user, req.params.id, req.body, req.ip);
  res.json({ order: await getOrder(req.user, req.params.id) });
});
export const orderRefunded = ah(async (req, res) => {
  await payments.markOrderRefunded(req.user, req.params.id, req.ip);
  res.json({ order: await getOrder(req.user, req.params.id) });
});
export const paymentRefunded = ah(async (req, res) => { await payments.markPaymentRefunded(req.user, req.params.id, req.ip); res.json({ ok: true }); });
