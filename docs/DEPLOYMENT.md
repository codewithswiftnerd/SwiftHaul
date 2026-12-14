# Deployment

The app is one Node service (Express serves the API and the built React site from the same origin) plus PostgreSQL 14+.
Migrations run automatically on start.

## 1. Production environment variables

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | yes | `production` (turns on Secure cookies and HTTPS upgrades) |
| `DATABASE_URL` | yes | From your managed Postgres. Add `?sslmode=require` if you use an external (public) connection string. |
| `JWT_SECRET` | yes | 48+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Changing it signs everyone out. |
| `VITE_STAFF_PATH` | yes | Private address of the staff and rider sign-in page, e.g. `/office-7k2q9`. Used at build time and not linked anywhere on the site. Default `/office-sign-in`: change it. |
| `CLIENT_ORIGIN` | yes | Your public https address, e.g. `https://kanzy.example` (no trailing slash) |
| `PUBLIC_URL` | no | Defaults to `CLIENT_ORIGIN`. Used in SMS links and as the Paystack return address. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first deploy | Creates the first Super Admin only if none exists. Remove them after first sign-in. |
| `PAYSTACK_SECRET_KEY` | for online payment | `sk_test_…` while testing, `sk_live_…` for real money. Empty = online payment off (customers are told clearly). |
| `SMS_PROVIDER` | no | `none` (default, messages logged as skipped) or `termii` |
| `TERMII_API_KEY`, `TERMII_SENDER_ID`, `TERMII_BASE_URL` | if termii | Base URL is account-specific; copy it from the Termii dashboard. |
| `TERMII_CHANNEL` | no | `dnd` (default; recommended by Termii for transactional SMS, must be activated) or `generic` |
| `PORT` | no | Hosts usually set this for you |
| `SHUTDOWN_TIMEOUT_MS` | no | Default 10000 |

The server exits with a clear list of problems if a required value is missing or malformed.

## 2. Deploy on Railway (Postgres included)
1. Push the project to a GitHub repository (never commit `.env`).
2. In Railway: **New Project → Deploy from GitHub repo**. `railway.json` already sets the build command (`npm run build:railway`), the start command (`npm start`) and the health check (`/api/health`).
3. Add a **PostgreSQL** database to the project. In the web service's variables set `DATABASE_URL` to reference it (Railway offers the database's `DATABASE_URL` as a reference variable).
4. Add the variables from section 1.
5. **Settings → Networking → Generate Domain**, or add your own domain and create the DNS record Railway shows. Railway issues the HTTPS certificate. Put that https address in `CLIENT_ORIGIN`.
6. Deploy, open `/api/health` (expect `{"ok":true,"db":"up"}`), then sign in at your private staff address (`VITE_STAFF_PATH`).

## 2b. Deploy on Render
1. **New → PostgreSQL**; copy its **Internal Database URL**.
2. **New → Web Service** from the repo. Either runtime **Docker** (uses the `Dockerfile`), or runtime **Node** with build command `npm run install:ci && npm run build` and start command `npm start`.
3. Health check path: `/api/health`. Add the variables from section 1 (`DATABASE_URL` = the internal URL).
4. Add your custom domain under the service's settings; Render issues the HTTPS certificate. Update `CLIENT_ORIGIN`.

Both hosts terminate HTTPS at their proxy, which is why the app sets `trust proxy` to 1.

## 3. Paystack setup
1. Start in **test mode** with the `sk_test_` key. The admin Payments page shows a "TEST mode" banner.
2. Paystack Dashboard → **Settings → API Keys & Webhooks** → set the **Webhook URL** (test and live separately) to:
   `https://YOUR-DOMAIN/api/payments/paystack/webhook`
3. No callback URL needs setting in the dashboard: each payment tells Paystack to return the customer to `https://YOUR-DOMAIN/payment/callback`.
4. Do a test booking and pay with Paystack's test card. Check that the booking turns "Payment confirmed" and that the webhook shows a 200 in Paystack's webhook logs.
5. To go live, replace the key with `sk_live_…`, set the **live** webhook URL, and redeploy.

The webhook only acts on `charge.success`, and always re-verifies with Paystack's Verify API before marking anything paid.

## 4. Docker
- Local database only: `docker compose up -d db` (also creates the empty `kanzy_test` database used by `npm test`).
- Whole app: create `server/.env`, then `docker compose --profile app up --build`, and open http://localhost:4000.
- The image is multi-stage, runs as the non-root `node` user under `tini` (so SIGTERM reaches the app), and has a `HEALTHCHECK`.

## 5. Health and shutdown
- `GET /api/health` returns 200 `{ok:true, db:"up"}` or 503 when the database is unreachable. It reveals no configuration.
- On SIGTERM/SIGINT the server stops accepting connections, finishes in-flight requests and pending SMS sends, closes the database pool and exits; it force-exits after `SHUTDOWN_TIMEOUT_MS`.

## 6. Backups and restore
Use your host's automatic daily backups (check the retention on your plan). Also take your own copy before every deploy that adds a migration, and weekly:

```bash
# backup (custom format, compressed)
pg_dump --format=custom --no-owner --file="kanzy-$(date +%Y%m%d-%H%M).dump" "$DATABASE_URL"

# restore into an EMPTY database (e.g. a new one created for the purpose)
pg_restore --no-owner --clean --if-exists --dbname="$TARGET_DATABASE_URL" kanzy-YYYYMMDD-HHMM.dump
```
Test a restore into a scratch database once before go-live, and keep dumps off the hosting account (they contain customer phone numbers: store them encrypted).

## 7. Performance notes
EXPLAIN ANALYZE on 60,000 synthetic orders, 20,000 customers, 113,000 tracking events (local PostgreSQL 16):

| Query | Plan | Time |
|---|---|---|
| Bookings list, page 1 / status filter | backward scan on primary key, nested index lookups | 0.8 ms / 0.1 ms |
| Public tracking lookup | unique index on tracking number | 0.06 ms |
| Tracking timeline | `tracking_events_order_idx` | 0.03 ms |
| Payments list ("needs attention") | primary key backward scan | 0.1 ms |
| Customer detail / customer list with counts | `orders_customer_idx` | 0.03 / 0.1 ms |
| SMS log | primary key backward scan | 0.02 ms |
| Rider "my deliveries" | new `assignments_rider_current_idx` (migration 004) | 4.8 → 0.27 ms |
| Dispatch queue | sequential scan (a third of the synthetic rows matched) | 17 ms |
| Free-text search by name/phone | sequential scan | 73 ms |

Exact tracking-number searches now use the unique index. If free-text search becomes slow at much larger volumes, add a `pg_trgm` GIN index (needs the extension, which most managed hosts allow).
All list endpoints are paginated except small reference lists (locations, parcel types, staff, roles, active riders in the assignment picker).
Responses are gzip-compressed; hashed `/assets/*` files are cached for a year (`immutable`), `index.html` is always revalidated.

## 8. Go-live checklist
- [ ] `npm install` once in `server/` and `client/` on a machine with internet, then commit the lockfiles if npm changed them
- [ ] `npm test` passes against a real `kanzy_test` database; `npm run build` succeeds
- [ ] `npm audit` reviewed for server and client
- [ ] Production variables set (section 1); `JWT_SECRET` is new and random; `ADMIN_*` removed after first sign-in
- [ ] Custom domain on HTTPS; `CLIENT_ORIGIN` matches it exactly
- [ ] `/api/health` returns ok; the start-up log shows the expected payment mode and SMS provider
- [ ] Locations, parcel types, routes and prices entered and checked in the calculator
- [ ] Business details, services, FAQ, privacy policy and terms reviewed in Settings and on the public pages (see OPEN_QUESTIONS.md)
- [ ] Riders and staff accounts created; each signed in and changed their password
- [ ] Paystack **test** payment done end to end (booking → pay → "Payment confirmed" → approve → assign → rider delivers)
- [ ] Paystack live key and live webhook URL set; one small real payment made and refunded
- [ ] Termii sender ID approved, `dnd` channel active, one real SMS received; SMS log shows "sent"
- [ ] Backup taken and a test restore done
- [ ] Staff have read docs/ADMIN_GUIDE.md
