# Bluecrest Logistics

## Two shipping websites from one codebase
This project builds **two separate shipping websites**. Deploy it twice, each with its own database:

| Site | `VITE_BRAND` | Look |
|---|---|---|
| Bluecrest Shipping | `a` | Navy, teal and amber. The homepage tracker is drawn as the side of a shipping container. |
| Corran Freight | `b` | Hull red, sea grey and signal yellow. The homepage is a ship's hull with draft marks, with tracking on the load line. |

On Railway: two services from this repo, each with its own Postgres. Set `VITE_BRAND`, a different `VITE_STAFF_PATH`,
and the usual server variables on each. Both names are placeholders: set `VITE_BRAND_NAME` / `VITE_BRAND_SHORT`, and
fill in Settings, Business details after the first sign-in. Neither site has animations.

Locations are now grouped by **country or region** (typed in by staff, e.g. "Nigeria", "United States"), not only
Port Harcourt and Lagos (migration `008_regions.sql`). Prices are still charged in naira through Paystack.

Customers contact the company through the **form on the Contact page** (quote request, a question about a booked shipment, or something else),
not WhatsApp. Messages are saved (migration `009_enquiries.sql`) and appear in the staff area under **Messages**, where staff reply
by email and mark them replied or closed. Super admins and admins can see Messages (`enquiries.manage`).


> Built on the Kanzy Logistics platform. This copy has its own brand (navy `#0B2545`, teal `#13A89E`, amber `#F4A261`),
> `BC-` tracking numbers and a fuller tracking page.

## What changed from Kanzy
- **Brand:** new name, logo (`client/public/images/logo*.png`, `logo-mark.svg`, `favicon.png`) and colours throughout `styles.css` / `site.css`.
  Error and warning colours stay red and amber. The business details seeded in `001_init.sql` are now blank: fill them in under Settings.
  The homepage photo (`hero.jpg`) is still the old one with a red uniform: upload a new one under Settings, Images.
- **Tracking page (`/track`):** status card, five-step progress bar, Paystack payment box when a booking is unpaid,
  shipment history with locations, a shipment details table and parcel photos. Still shows no names, phone numbers or emails.
- **Staff order page:** new "Shipment details" panel (weight, estimated delivery, up to 8 parcel photos) and an optional
  location on every status update.
- **Server:** migration `007_shipment_details.sql`, `shipmentService.js`, three new staff routes
  (`PATCH /admin/orders/:id/shipment`, `POST` and `DELETE /admin/orders/:id/photos`), and `tests/shipment.test.js`.


Logistics website and delivery management platform for deliveries within Port Harcourt and between Port Harcourt and Lagos.
React (Vite) front end, Express API, PostgreSQL.

**Status: Phases 1–4 are built and covered by 77 automated tests. It is not yet production-ready:** see
"Before go-live" below and the checklist in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#8-go-live-checklist).

## What it does
- **Customers (no account):** see prices in the delivery cost calculator, book with dropdowns and a live server-side quote, review, pay with Paystack, retry a failed payment on the same booking, track every step, and get SMS updates.
- **Staff (private sign-in address → /admin):** dashboard; bookings with approve / reject / cancel / assign; phone-friendly dispatch; pricing (locations, parcel types, one-way routes, prices per route and parcel type); riders; customers; payments (failed, abandoned and refund-needed highlighted; manual payments; refunds tracking); SMS log; staff, roles and permissions; settings; audit log.
- **Riders (/rider):** mobile app with assigned deliveries, pickup and drop-off details, tap-to-call customer and recipient, step-by-step status updates (Delivered needs confirmation; a failure needs a reason), history and profile.

Nothing business-specific is hard-coded: locations, prices, parcel types and company details are entered in the admin; keys and providers come from environment variables.

## Run locally
1. `npm run install:all`
2. `npm run db:up` (Docker Postgres; also creates `bluecrest_test`), or point `DATABASE_URL` at any Postgres 14+.
3. `cp server/.env.example server/.env` and set `JWT_SECRET` (32+ chars), `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ chars).
   Optional: `PAYSTACK_SECRET_KEY=sk_test_…` to try payments; `SMS_PROVIDER=termii` + `TERMII_*` to send SMS.
4. `npm run dev`, open http://localhost:5173. Staff sign in at `/office-sign-in` locally (set `VITE_STAFF_PATH` to change it). Then enter pricing under **Pricing**: the site cannot take bookings until you do.

Migrations run on server start (`npm run migrate` runs them alone). The first Super Admin comes from `ADMIN_EMAIL`/`ADMIN_PASSWORD` **only if no Super Admin exists**.
To try Paystack webhooks locally you need a public URL (for example a tunnel) registered as the test webhook URL.

## Tests
`npm test`: needs the empty `bluecrest_test` database (`TEST_DATABASE_URL` overrides it). **It is wiped on every run, so never point it at real data.**
Paystack is replaced by an in-memory mock with signed sample webhooks; SMS by a mock provider. No real credentials are needed or used.

| File | Covers |
|---|---|
| auth, rbac, settings, import, orders | Phase 1 (unchanged assertions, booking fixture now priced) |
| pricing | admin pricing + audit, quote engine, inactive/missing routes, intra-Lagos switch, price snapshot, price tampering |
| operations | approve/reject/cancel/assign/reassign, rider registration, customers, dispatch queue, payments list |
| payments | init, callback verify, signed webhook, duplicate webhooks, concurrent webhook+callback, bad signatures, amount/currency mismatch, failed/abandoned + retry, duplicate payment, manual payment, refunds |
| notifications | none/mock/failing providers, settings respected, SMS log access, Termii request shape |
| rider | own deliveries only (IDOR), step-by-step to Delivered, failure reason, reassignment revokes access |
| security | every route's 401/403, error format, headers, CORS, health, no personal data in tracking |
| e2e | the whole journey from pricing setup to delivered, with tracking and SMS checks |

## Production
`npm run install:ci && npm run build && npm start` (or the `Dockerfile`). Full steps for Railway/Render, HTTPS, the Paystack webhook URL, environment variables, backups and the go-live checklist: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Before go-live (not done in this build)
- Run `npm install`, `npm test` and `npm run build` on a machine with internet access (see "How this build was verified" in docs/ROADMAP.md).
- `npm audit` for server and client.
- Live Paystack and Termii calls have never been made: test with real test keys, then live keys.
- Answer the business questions in [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md) and enter real pricing.
- Real-device check on a few Android phones.

## Docs
- [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md): plain-language guide for the owner and staff
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): hosting, Paystack, backups, performance, go-live checklist
- [docs/SECURITY.md](docs/SECURITY.md): what was reviewed and tested
- [docs/OPEN_QUESTIONS.md](docs/OPEN_QUESTIONS.md): decisions only the business can make
- [docs/ROADMAP.md](docs/ROADMAP.md): phases and verification notes

## Layout
```
server/src/  config/ db/(migrations 001-004) middleware/ routes/ controllers/ services/ integrations/(paystack, sms) utils/
server/tests/  server/scripts/(import-sqlite.js)
client/src/  pages/(public, admin, admin/pricing, admin/order, rider) components/ auth/
Dockerfile  docker-compose.yml  railway.json  docs/
```

## Moving existing demo data from SQLite
`npm run import:sqlite --prefix server -- /path/to/kanzy.db --dry-run`, then again without `--dry-run`. Imported orders keep their tracking numbers, have no price, and are marked unpaid. Needs the optional `better-sqlite3` package (not included in the Docker image).
