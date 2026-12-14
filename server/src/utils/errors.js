export class AppError extends Error {
  constructor(status, message, code = 'error', details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const badRequest = (m, code = 'bad_request', d) => new AppError(400, m, code, d);
export const unauthorized = (m = 'Please sign in again.') => new AppError(401, m, 'unauthorized');
export const forbidden = (m = 'You do not have permission to do that.') => new AppError(403, m, 'forbidden');
export const notFound = (m = 'Not found.') => new AppError(404, m, 'not_found');
export const conflict = (m, code = 'conflict') => new AppError(409, m, code);

/** Wrap async route handlers so rejections reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
/** The request is valid but cannot be fulfilled with the current data (e.g. no active route or price). */
export const unprocessable = (m, code = 'unprocessable') => new AppError(422, m, code);
export const unavailable = (m, code = 'unavailable') => new AppError(503, m, code);
