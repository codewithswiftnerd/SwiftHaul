-- Messages and quote requests sent through the website's contact form.
CREATE TABLE enquiries (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind         TEXT NOT NULL DEFAULT 'quote' CHECK (kind IN ('quote', 'question', 'shipment')),
  full_name    TEXT NOT NULL CHECK (length(full_name) BETWEEN 2 AND 100),
  email        TEXT NOT NULL CHECK (length(email) BETWEEN 5 AND 160),
  phone        TEXT NOT NULL DEFAULT '' CHECK (length(phone) <= 30),
  ship_from    TEXT NOT NULL DEFAULT '' CHECK (length(ship_from) <= 120),
  ship_to      TEXT NOT NULL DEFAULT '' CHECK (length(ship_to) <= 120),
  cargo        TEXT NOT NULL DEFAULT '' CHECK (length(cargo) <= 200),
  tracking_ref TEXT NOT NULL DEFAULT '' CHECK (length(tracking_ref) <= 40),
  message      TEXT NOT NULL CHECK (length(message) BETWEEN 5 AND 3000),
  status       TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'replied', 'closed')),
  staff_note   TEXT NOT NULL DEFAULT '' CHECK (length(staff_note) <= 1000),
  handled_by   BIGINT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX enquiries_status_idx ON enquiries(status, id DESC);

-- Staff who can see customers can read and answer enquiries.
INSERT INTO permissions(key, description) VALUES ('enquiries.manage', 'Read and answer messages sent through the website')
  ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions(role_id, permission_id)
  SELECT rp.role_id, p.id FROM role_permissions rp JOIN permissions op ON op.id = rp.permission_id AND op.key = 'customers.view'
  CROSS JOIN permissions p WHERE p.key = 'enquiries.manage'
  ON CONFLICT DO NOTHING;
