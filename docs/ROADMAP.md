# Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 Foundation | Schema, auth, roles/permissions, staff, settings, audit log, public site, tracking state machine, SQLite import | Done |
| 2 Core logistics | Pricing admin, quote engine, priced booking with snapshot, calculator, order actions, riders, customers, dispatch, payments list | Done |
| 3 Transactions, tracking, riders, SMS | Paystack (init, signed webhook, verify, exactly-once, retry, manual payment, refunds), rider app, SMS adapter (none/Termii) and log | Done (live calls unverified) |
| 4 Production readiness | Security review, E2E test, 360px pass, indexes/EXPLAIN, gzip/caching, Docker, health, graceful shutdown, docs | Done, with the open items below |

Tests: 77 automated (26 from Phase 1, 51 new).

## How this build was verified (read this)
The build environment could not download npm packages. To test anyway:
- **Server:** the real application code ran against a **real PostgreSQL 16**: real SQL, constraints, locks and transactions. Express, pg, bcryptjs, jsonwebtoken, helmet, cors, cookie-parser, express-rate-limit and supertest were replaced by small API-compatible stand-ins written for the test environment (not part of this project). All 77 tests passed that way.
- **Client:** compiled with esbuild (Vite unavailable) and React 19 instead of 18, with a stand-in for react-router-dom; then 33 screens and the booking, rider and staff flows were driven in headless Chrome at 360px width: no horizontal overflow, every form control labelled, no tap targets under 32px.
- The production entry point was booted (migrations, first admin, health check, gzip, cache headers, SIGTERM shutdown).

So the **library layer is not yet verified with the real packages.** Run `npm install`, `npm test` and `npm run build` once on a normal machine before deploying.

## Not verified / remaining
- Live Paystack API and webhooks (mocked in tests; request shapes follow the official docs).
- Live Termii SMS (mocked; request shape follows the official docs).
- `npm audit` (no registry access).
- Real phones and desktop browsers other than headless Chrome.
- Staff 2FA, shared rate-limit store for multiple instances, trigram search index (optional, see DEPLOYMENT.md).
