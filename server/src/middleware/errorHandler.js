import { AppError } from '../utils/errors.js';
import { config } from '../config/index.js';

export const notFoundHandler = (_req, res) => res.status(404).json({ error: 'Not found.', code: 'not_found' });

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, code: err.code, ...(err.details ? { details: err.details } : {}) });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.', code: 'bad_json' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.', code: 'too_large' });
  if (!config.isTest) console.error(`[${req.method} ${req.originalUrl}]`, err);
  // Never leak internals to clients.
  res.status(500).json({ error: 'Server error. Please try again.', code: 'server_error' });
}
