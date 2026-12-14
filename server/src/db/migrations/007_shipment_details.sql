-- Shipment details shown on the public tracking page: weight, an estimated delivery date,
-- where each tracking event happened, and parcel photos taken by staff.
-- Additive only: nothing from earlier migrations is dropped or renamed.

ALTER TABLE orders ADD COLUMN weight_kg NUMERIC(8,2) CHECK (weight_kg IS NULL OR (weight_kg > 0 AND weight_kg <= 100000));
ALTER TABLE orders ADD COLUMN estimated_delivery_at TIMESTAMPTZ;

-- Where the event happened ("Lagos hub", "Port Harcourt office"). Empty when not given.
ALTER TABLE tracking_events ADD COLUMN location TEXT NOT NULL DEFAULT '' CHECK (length(location) <= 120);

-- Photos of the parcel (at pickup, at the hub, on delivery). The image itself lives in media.
CREATE TABLE order_photos (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  media_id    BIGINT NOT NULL REFERENCES media(id),
  caption     TEXT NOT NULL DEFAULT '' CHECK (length(caption) <= 120),
  created_by  BIGINT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX order_photos_order_idx ON order_photos(order_id, id);
