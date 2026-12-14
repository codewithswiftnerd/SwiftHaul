# Final report: Phases 2, 3 and 4

## Verdict
All features in the brief are built, and 77 automated tests pass (the 26 Phase 1 tests plus 51 new). **I am not calling it production-ready yet.** These steps remain before it is:
1. Run `npm install`, `npm test` and `npm run build` on a machine with internet access (see "How it was tested").
2. Run `npm audit`.
3. Test the live Paystack and Termii accounts.
4. Answer the business questions and enter real pricing.
5. Do a check on real phones.

## What was built
**Phase 2: core logistics**
- Pricing admin (`pricing.view` / `pricing.manage`): locations in Port Harcourt or Lagos, parcel types, one-way routes, prices per route and parcel type. Each one can be activated and deactivated. Every change is audit-logged with before and after values. The system starts empty.
- Pricing engine: public, rate-limited `/api/pricing/quote` and `/api/pricing/options`. Prices are read only from the database. Missing routes, inactive routes or locations, inactive or missing prices, and intra-Lagos deliveries while switched off all get a 422 with a clear message.
- New booking flow:
  - dropdowns from active data, a live quote, a review step, and optional recipient name and phone
  - the order stores the route and location ids plus a price snapshot (migration 002)
  - Idempotency-Key duplicate protection is kept, and the Delivery Cost Calculator page is added
  - validation runs on both the frontend and the backend
- Order actions: approve (only after payment is confirmed), reject (reason required, before approval only), cancel (reason required; releases the rider and flags a refund if paid), assign and reassign. Each runs in one transaction with a tracking event and an audit entry.
- Riders: registration creates the user and the riders row in one transaction. Staff can edit, activate or deactivate (blocked while the rider has active deliveries; ends their session), reset passwords, and see current deliveries and history.
- Customers page with bookings, a phone-first Dispatch queue (unassigned first, two taps to assign), and a Payments list that highlights failed, abandoned and refund-needed payments.

**Phase 3: Paystack, rider app, SMS**
- Paystack follows the official docs for Initialize, Verify and Webhooks:
  - The server calculates the amount, creates a unique reference, stores the payment row and returns the checkout URL.
  - The webhook HMAC-SHA512 is checked on the raw body.
  - Every success is re-verified with the Verify API: status, amount, currency and reference must all match.
  - Exactly-once processing uses `webhook_events`, row locks and the one-success index; the order goes to Payment confirmed through `changeStatus(system=true)`, and the SMS is queued after commit.
  - The callback page only displays what the server verified.
- Failed and abandoned payments are handled. A retry reuses the same booking, and checks first whether the last attempt actually succeeded. A double payment is flagged for refund.
- Super Admin can record a manual payment and mark refunds as done; both are audit-logged. A test-mode banner shows on the Payments page.
- Rider app at `/rider`: deliveries, detail with tap-to-call for the customer and recipient, only the valid next steps, a confirmation dialog for Delivered, a reason for failures, history and profile. Riders can only reach their own current assignments; this is enforced in SQL on the server.
- SMS: `SMS_PROVIDER` chooses `none` (the default, logged as skipped) or `termii`.
  - It covers all 8 events from the brief and respects the settings.
  - Every attempt is logged as sent, failed or skipped, after commit, and errors are caught.
  - There is an admin SMS log page and a `notifications.view` permission (migration 003).

**Phase 4: production readiness**
- Security review: see docs/SECURITY.md. One fix came out of it: payment start no longer touches customer details.
- E2E test of the whole journey, plus tests for duplicate webhooks, amount and currency mismatch, bad signatures, a rider opening another rider's delivery, and price tampering. A route sweep test checks every endpoint for 401 and 403.
- Mobile and UX: 33 screens checked in headless Chrome at 360px. Loading, empty, error and success states are on all new screens, and destructive actions have confirmation dialogs.
- Performance:
  - EXPLAIN ANALYZE on 60,000 orders (results in DEPLOYMENT.md)
  - new partial index (migration 004)
  - exact-match path for tracking-number search
  - pagination on lists
  - gzip, and immutable caching for hashed assets
- Deployment: multi-stage non-root Dockerfile, docker-compose, Railway health check, DB-backed `/api/health`, graceful shutdown, environment checklist, backup and restore guide, and Railway/Render steps including HTTPS and the Paystack webhook URL.
- Docs: README, DEPLOYMENT, SECURITY, ADMIN_GUIDE, OPEN_QUESTIONS, ROADMAP and this report.

## How it was tested
- **77 server tests** ran against a real **PostgreSQL 16**. Because no npm packages could be downloaded, the library layer (Express, pg, bcryptjs, jsonwebtoken, helmet, cors, cookie-parser, express-rate-limit, supertest) was replaced by small stand-ins I wrote. They are not part of the project. The application code, SQL, constraints, transactions and locks were all real.
- **Client:** compiled with esbuild and React 19 (not Vite and React 18), with a router stand-in. Then the booking, payment-error, tracking, rider and staff flows were driven in headless Chrome at 360px.
- **Production boot:** migrations, first-admin creation, health check, gzip and cache headers, and SIGTERM shutdown were checked.

## Changes to existing tests
- The orders tests now book against a seeded price list, because free-text booking was replaced.
- One assertion changed meaning: "a client-sent price is ignored" now checks that the stored price equals the database price, instead of `null`.

All other Phase 1 assertions are unchanged.

## What could NOT be verified
- Live Paystack calls and webhooks: mocked, with request shapes taken from the docs.
- Live Termii SMS: mocked. The base URL is account-specific, so it is a required environment variable.
- The real npm packages, `npm audit`, and a Vite build.
- Real phones and desktop browsers other than headless Chrome.
- `server/package-lock.json` entries for the new `compression` dependency were copied from a published lockfile. Run `npm install --prefix server` once to let npm confirm them.

## Open questions
See docs/OPEN_QUESTIONS.md, in particular: prices and areas, parcel types, refund rules, whether the recipient also gets SMS, whether riders may retry after a failure, and review of the legal pages.

## Go-live checklist
See docs/DEPLOYMENT.md, section 8.
