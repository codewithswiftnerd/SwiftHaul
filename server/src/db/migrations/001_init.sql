-- Bluecrest Logistics (based on the Kanzy Logistics platform): initial schema. Money is stored as integer kobo (NGN * 100).

CREATE TABLE roles (
  id          SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  label       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE permissions (
  id          SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE role_permissions (
  role_id       SMALLINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id SMALLINT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email              TEXT NOT NULL,
  password_hash      TEXT NOT NULL,
  full_name          TEXT NOT NULL,
  phone              TEXT,
  role_id            SMALLINT NOT NULL REFERENCES roles(id),
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  token_version      INTEGER NOT NULL DEFAULT 0,
  failed_logins      INTEGER NOT NULL DEFAULT 0,
  locked_until       TIMESTAMPTZ,
  last_login_at      TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_email_lower CHECK (email = lower(email))
);
CREATE UNIQUE INDEX users_email_key ON users(email);
CREATE INDEX users_role_idx ON users(role_id);

CREATE TABLE riders (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  vehicle_type  TEXT,
  plate_number  TEXT,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Customers do not need accounts; they are identified by normalised phone number.
CREATE TABLE customers (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name  TEXT NOT NULL,
  phone      TEXT NOT NULL UNIQUE,
  email      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE locations (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       TEXT NOT NULL,
  city       TEXT NOT NULL,
  state      TEXT NOT NULL,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name, city)
);

CREATE TABLE parcel_categories (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE delivery_routes (
  id                      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  origin_location_id      BIGINT NOT NULL REFERENCES locations(id),
  destination_location_id BIGINT NOT NULL REFERENCES locations(id),
  is_active               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (origin_location_id, destination_location_id)
);

CREATE TABLE pricing (
  id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  route_id           BIGINT NOT NULL REFERENCES delivery_routes(id) ON DELETE CASCADE,
  parcel_category_id BIGINT NOT NULL REFERENCES parcel_categories(id),
  price_kobo         BIGINT NOT NULL CHECK (price_kobo > 0),
  updated_by         BIGINT REFERENCES users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (route_id, parcel_category_id)
);

CREATE TABLE orders (
  id                      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tracking_number         TEXT NOT NULL UNIQUE,
  customer_id             BIGINT NOT NULL REFERENCES customers(id),
  route_id                BIGINT REFERENCES delivery_routes(id),
  pickup_location_id      BIGINT REFERENCES locations(id),
  destination_location_id BIGINT REFERENCES locations(id),
  pickup_address          TEXT NOT NULL,
  destination_address     TEXT NOT NULL,
  recipient_name          TEXT,
  recipient_phone         TEXT,
  parcel_category_id      BIGINT REFERENCES parcel_categories(id),
  parcel_description      TEXT NOT NULL DEFAULT '',
  instructions            TEXT NOT NULL DEFAULT '',
  price_kobo              BIGINT CHECK (price_kobo IS NULL OR price_kobo > 0),
  currency                TEXT NOT NULL DEFAULT 'NGN',
  status                  TEXT NOT NULL DEFAULT 'booking_received'
    CHECK (status IN ('booking_received','payment_confirmed','booking_approved','awaiting_pickup',
      'picked_up','in_transit','arrived_at_destination','out_for_delivery','delivered','delivery_failed','cancelled')),
  payment_status          TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid','paid','failed','abandoned','refund_required','refunded')),
  idempotency_key         TEXT UNIQUE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX orders_status_idx   ON orders(status, created_at DESC);
CREATE INDEX orders_customer_idx ON orders(customer_id);
CREATE INDEX orders_created_idx  ON orders(created_at DESC);

CREATE TABLE payments (
  id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id            BIGINT NOT NULL REFERENCES orders(id),
  provider            TEXT NOT NULL DEFAULT 'paystack',
  reference           TEXT NOT NULL UNIQUE,
  amount_kobo         BIGINT NOT NULL CHECK (amount_kobo > 0),
  currency            TEXT NOT NULL DEFAULT 'NGN',
  status              TEXT NOT NULL DEFAULT 'initialized'
    CHECK (status IN ('initialized','success','failed','abandoned')),
  provider_txn_id     TEXT,
  access_code         TEXT,
  channel             TEXT,
  paid_at             TIMESTAMPTZ,
  failure_reason      TEXT,
  raw_response        JSONB,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_order_idx ON payments(order_id);
-- At most one successful payment per order: blocks double-processing at the database level.
CREATE UNIQUE INDEX payments_one_success_per_order ON payments(order_id) WHERE status = 'success';

-- Webhook de-duplication: each provider event is processed once.
CREATE TABLE webhook_events (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider     TEXT NOT NULL,
  event_key    TEXT NOT NULL,
  event_type   TEXT NOT NULL,
  payload      JSONB NOT NULL,
  received_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  UNIQUE (provider, event_key)
);

CREATE TABLE tracking_events (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id        BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status      TEXT NOT NULL,
  note            TEXT NOT NULL DEFAULT '',   -- shown to customers on the public tracking page
  created_by      BIGINT REFERENCES users(id),   -- NULL = system event (e.g. verified payment)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX tracking_events_order_idx ON tracking_events(order_id, id);

CREATE TABLE delivery_assignments (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  rider_id    BIGINT NOT NULL REFERENCES riders(id),
  assigned_by BIGINT REFERENCES users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  released_at TIMESTAMPTZ,
  is_current  BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX assignments_one_current ON delivery_assignments(order_id) WHERE is_current;
CREATE INDEX assignments_rider_idx ON delivery_assignments(rider_id, is_current);

CREATE TABLE notifications (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     BIGINT REFERENCES orders(id) ON DELETE SET NULL,
  channel      TEXT NOT NULL DEFAULT 'sms',
  recipient    TEXT NOT NULL,
  template     TEXT NOT NULL,
  body         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','skipped')),
  provider     TEXT,
  provider_ref TEXT,
  error        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at      TIMESTAMPTZ
);
CREATE INDEX notifications_order_idx ON notifications(order_id);

CREATE TABLE audit_logs (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   TEXT,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip          TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs(created_at DESC);
CREATE INDEX audit_logs_entity_idx  ON audit_logs(entity_type, entity_id);

CREATE TABLE system_settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_by BIGINT REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---- RBAC seed ----
INSERT INTO roles(name,label,description) VALUES
 ('super_admin','Super Admin','Full system access'),
 ('admin','Administrator / Secretary','Receives and reviews bookings, coordinates operations'),
 ('dispatcher','Dispatcher','Assigns deliveries to riders and monitors progress'),
 ('rider','Rider','Delivers parcels and updates progress');

INSERT INTO permissions(key,description) VALUES
 ('users.manage','Create, edit and deactivate staff accounts'),
 ('roles.manage','Change which permissions each role has'),
 ('settings.manage','Edit business settings'),
 ('audit.view','View the audit log'),
 ('reports.view','View dashboard statistics and reports'),
 ('pricing.view','View locations, routes and prices'),
 ('pricing.manage','Edit locations, routes and prices'),
 ('orders.view','View all bookings'),
 ('orders.view_approved','View only bookings that have been paid and approved (dispatch view)'),
 ('orders.manage','Approve, reject and cancel bookings and update details'),
 ('orders.update_status','Change delivery status of any booking'),
 ('orders.assign','Assign and reassign riders'),
 ('payments.view','View payment records'),
 ('payments.manage','Record manual payments and handle refunds'),
 ('customers.view','View customer records'),
 ('riders.view','View riders and their assignments'),
 ('riders.manage','Register and edit riders'),
 ('deliveries.own','Rider: view and update own assigned deliveries');

INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.name = 'super_admin' AND p.key <> 'deliveries.own';

INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN
 ('reports.view','pricing.view','orders.view','orders.manage','orders.update_status','payments.view','customers.view','riders.view')
WHERE r.name = 'admin';

INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key IN
 ('reports.view','orders.view_approved','orders.update_status','orders.assign','riders.view','pricing.view')
WHERE r.name = 'dispatcher';

INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key = 'deliveries.own' WHERE r.name = 'rider';

-- ---- Settings seed: contact details carried over from the existing site; everything is editable in the admin ----
INSERT INTO system_settings(key,value) VALUES
 ('business', '{"name":"","tagline":"","phone":"","whatsapp":"","email":"","address":"","instagram":"","tiktok":"","hours":""}'),
 ('services', '[{"name": "Sea freight", "description": "Full containers or space in a shared one, for heavy or bulky cargo."}, {"name": "Air freight", "description": "For smaller or urgent cargo. Faster than sea, priced by weight."}, {"name": "Customs clearance", "description": "We prepare the paperwork and clear your cargo at the destination."}, {"name": "Door delivery", "description": "From the port or airport to the address you give us."}]'),
 ('delivery', '{"allowIntraLagos":false,"coverageNote":""}'),
 ('notifications', '{"smsEnabled":true,"events":{"booking_received":true,"payment_confirmed":true,"booking_approved":true,"picked_up":true,"in_transit":true,"out_for_delivery":true,"delivered":true,"delivery_failed":true}}');
