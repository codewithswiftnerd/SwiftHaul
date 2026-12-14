import { badRequest } from '../utils/errors.js';

/** validate(schema, 'body'|'query'|'params') replaces req[source] with the parsed value. */
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const r = schema.safeParse(req[source]);
  if (!r.success) {
    const details = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(badRequest(details[0]?.message || 'Invalid request.', 'validation_error', details));
  }
  req[source] = r.data;
  next();
};
