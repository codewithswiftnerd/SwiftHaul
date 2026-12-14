# Security review (Phase 4)

This is what was checked, how, and what is still open. "Tested" means an automated test in `server/tests` covers it.

## Authentication and sessions
- Passwords hashed with bcrypt (12 rounds). Login errors are identical for unknown email and wrong password; the account locks for 15 minutes after 5 failures. **Tested.**
- Session is a signed JWT in an `httpOnly`, `SameSite=Strict` cookie (`Secure` when `NODE_ENV=production`). The token is never in a response body. **Tested.**
- Every request reloads the user's role and permissions from the database, so deactivation, role changes and password changes take effect on the next request. Deactivating a rider also ends their session. **Tested.**

## Authorization (every endpoint)
- All staff routes sit behind `authenticate` plus an explicit `requirePermission(...)`; all rider routes behind `deliveries.own`.
- `tests/security.test.js` reads **every** route from `server/src/routes/index.js` and asserts: anonymous gets 401 and a rider gets 403 on all 49 staff routes; anonymous gets 401 and every staff role gets 403 on all rider routes. A new route cannot silently skip the check.
- Dispatchers cannot reach pricing changes, customers, payments, approval, manual payments, rider registration, the SMS log, staff or settings. **Tested.**
- Only Super Admin holds `users.manage`, `roles.manage`, `payments.manage` and `pricing.manage` by default. Role editing cannot grant `users.manage`/`roles.manage` to other roles. **Tested.**

## IDOR
- **Riders:** every rider query is scoped to the signed-in rider's *current* assignment in SQL. Another rider's delivery, an unassigned order or a made-up id all return 404 for both reading and updating; a rider loses access the moment a delivery is reassigned. **Tested.**
- **Customers:** public tracking returns status, area names, timeline notes and the amount due only, never names, phones, emails or street addresses. **Tested.** Payment verify returns status, tracking number and amount only.
- **Payment start by tracking number:** anyone holding a tracking number can open a Paystack checkout for that booking (this is how retry works). It reveals no personal data and cannot change the amount or the stored customer details (an earlier draft updated the customer's email from this endpoint; that was removed during review).
- Dispatchers get 404 (not 403) for unpaid bookings, so they cannot probe which exist. **Tested.**

## Money
- Customers never send a price. Quotes, bookings and payments read the price from the database; extra `price`/`priceKobo`/`amount` fields are ignored. **Tested (price tampering).**
- Every order stores a price snapshot; later price edits never change it. **Tested.**
- Paystack: secret key only in env, never sent to the browser (**tested**). Webhook signature = HMAC-SHA512 of the **raw** body (route mounted before the JSON parser), compared in constant time. Bad, missing, wrong-key, tampered-body and re-serialised-body signatures are rejected before anything is stored. **Tested.**
- Every success is re-checked with the Verify API; status, amount, currency and reference must all match the stored payment and order. A mismatch is never accepted and is flagged for staff. **Tested.**
- Exactly-once: `webhook_events (provider, event_key)` unique key, row locks on payment and order, and the `payments_one_success_per_order` partial unique index. Duplicate webhooks, and a webhook racing the callback page, confirm the order once. A genuine second payment is flagged "refund needed". **Tested.**
- The customer's return page marks nothing paid; it asks the server, which asks Paystack. **Tested.**
- Manual payments and refunds need `payments.manage` and are audit-logged with the staff user. **Tested.**

## Input validation and errors
- Every body, query and path parameter goes through Zod; one error format `{ error, code, details? }`. **Tested.**
- JSON bodies are capped at 20 kB (webhook: 256 kB). Malformed JSON gives 400, oversize gives 413. **Tested.**
- The error handler never returns stack traces or SQL; unexpected errors are logged server-side and return a generic 500. **Tested.**
- All SQL is parameterised; `LIKE` searches escape `%`, `_` and `\`.

## Rate limits (per IP, `express-rate-limit`, disabled in tests)
| Endpoint | Limit |
|---|---|
| Login | 20 / 15 min (plus per-account lockout) |
| Change password | 10 / 15 min |
| Booking | 20 / hour |
| Quote | 30 / min; booking options 60 / min |
| Tracking | 30 / min |
| Payment init | 15 / 15 min; payment verify 30 / min |
| Rider status updates | 60 / min |
| Paystack webhook | 300 / min (signature is the real gate) |

`app.set('trust proxy', 1)` assumes exactly one proxy in front (Render/Railway). Behind more layers, raise it, or limits will key on the proxy's IP.

## Headers, CORS, CSRF
- Helmet with a strict CSP (`default-src 'self'`, no inline scripts, `frame-ancestors 'none'`); `upgrade-insecure-requests` in production; `X-Powered-By` removed. **Tested.**
- CORS allows only `CLIENT_ORIGIN`, with credentials. **Tested.**
- CSRF: SameSite=Strict cookies plus a same-origin check on all non-GET API requests. **Tested.**

## Secrets
- Only `server/.env.example` is committed; `.env` is git- and docker-ignored. No keys exist in the code. The test suite uses a dummy `sk_test_harness…` value that is not a credential.
- The server refuses to start with an invalid configuration (short `JWT_SECRET`, malformed Paystack key, `SMS_PROVIDER=termii` without its credentials). In production it warns when a Paystack **test** key is used or the public URL is not https.

## Dependencies
- **`npm audit` was NOT run**: the build environment had no registry access. Run `npm audit --prefix server` and `npm audit --prefix client` before go-live and review any high or critical findings.
- One dependency was added: `compression@1.8.1` (server). Its lockfile entries were added by hand from a published lockfile; run `npm install --prefix server` once to let npm confirm the lockfile.

## Known limits, accepted for now
- No Paystack IP allow-list (the signature check is the control Paystack documents; IPs can be added at the proxy if wanted).
- The rate-limit store is in memory, so limits are per server instance and reset on restart. Use a shared store (e.g. Redis) if you run more than one instance.
- Staff 2FA is not implemented.
