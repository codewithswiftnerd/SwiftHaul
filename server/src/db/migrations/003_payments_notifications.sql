-- Phase 2/3: payment bookkeeping, manual payments, duplicate-payment refunds, and the SMS notification log.

-- 'paystack' (online) or a manual method recorded by a Super Admin.
ALTER TABLE payments ADD COLUMN method TEXT NOT NULL DEFAULT 'paystack' CHECK (method IN ('paystack', 'bank_transfer', 'cash'));
ALTER TABLE payments ADD COLUMN recorded_by BIGINT REFERENCES users(id);
ALTER TABLE payments ADD COLUMN note TEXT;
ALTER TABLE payments ADD COLUMN verified_at TIMESTAMPTZ;
-- Set when money arrived that must be returned (e.g. a second successful payment for an already-paid booking).
ALTER TABLE payments ADD COLUMN needs_refund BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE payments ADD COLUMN refunded_at TIMESTAMPTZ;
CREATE INDEX payments_status_created_idx ON payments(status, created_at DESC);
CREATE INDEX payments_created_idx ON payments(created_at DESC);

-- Which event an SMS was for (booking_received, payment_confirmed, ...). `template` keeps the same value for compatibility.
ALTER TABLE notifications ADD COLUMN event TEXT;
CREATE INDEX notifications_created_idx ON notifications(created_at DESC);
CREATE INDEX notifications_status_idx ON notifications(status, created_at DESC);

INSERT INTO permissions(key, description) VALUES ('notifications.view', 'View the SMS notification log');
INSERT INTO role_permissions(role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key = 'notifications.view' WHERE r.name IN ('super_admin', 'admin');
