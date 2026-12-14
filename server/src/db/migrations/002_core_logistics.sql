-- Phase 2: pricing data model details, price snapshots on orders, and order closing reasons.
-- Additive only: nothing from 001 is dropped or renamed.

-- Every location belongs to one of the two areas Kanzy serves. City and state are derived from it in the service layer.
ALTER TABLE locations ADD COLUMN service_area TEXT;
UPDATE locations SET service_area = CASE WHEN city ILIKE 'lagos%' THEN 'lagos' ELSE 'port_harcourt' END;
ALTER TABLE locations ALTER COLUMN service_area SET NOT NULL;
ALTER TABLE locations ADD CONSTRAINT locations_service_area_chk CHECK (service_area IN ('port_harcourt', 'lagos'));
CREATE INDEX locations_active_idx ON locations(is_active, service_area, name);

ALTER TABLE parcel_categories ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- A price can be switched off without deleting it (keeps the audit trail readable).
ALTER TABLE pricing ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE pricing ADD CONSTRAINT pricing_sane_max CHECK (price_kobo <= 1000000000); -- NGN 10,000,000: guards against typos, not a business rule
CREATE INDEX pricing_category_idx ON pricing(parcel_category_id);
CREATE INDEX routes_destination_idx ON delivery_routes(destination_location_id);

-- What the customer was quoted, frozen at booking time. Later price edits never change existing orders.
ALTER TABLE orders ADD COLUMN price_snapshot JSONB;
-- Why a booking was rejected or cancelled (also written to the tracking timeline and the audit log).
ALTER TABLE orders ADD COLUMN closed_kind TEXT CHECK (closed_kind IN ('rejected', 'cancelled'));
ALTER TABLE orders ADD COLUMN closed_reason TEXT;
CREATE INDEX orders_route_idx ON orders(route_id);
