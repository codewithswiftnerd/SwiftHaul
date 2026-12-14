import { ah } from '../utils/errors.js';
import { getPublicSettings } from '../services/settingsService.js';
import { getPublicTracking } from '../services/trackingService.js';
import { createBooking } from '../services/orderService.js';
import { bookingOptions, quote } from '../services/pricingService.js';

export const settings = ah(async (_req, res) => res.json(await getPublicSettings()));

export const track = ah(async (req, res) => {
  res.json(await getPublicTracking(String(req.params.code).toUpperCase().trim()));
});

export const book = ah(async (req, res) => {
  const key = String(req.get('Idempotency-Key') || '').slice(0, 80) || null;
  const { website: _hp, ...input } = req.body;
  const r = await createBooking(input, key);
  res.status(r.duplicate ? 200 : 201).json({ trackingNumber: r.trackingNumber, priceKobo: r.priceKobo, currency: r.currency });
});

export const options = ah(async (_req, res) => { res.set('Cache-Control', 'no-store'); res.json(await bookingOptions()); });
export const getQuote = ah(async (req, res) => res.json({ quote: await quote(req.body) }));
