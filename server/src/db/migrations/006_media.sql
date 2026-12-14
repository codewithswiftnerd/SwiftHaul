-- Images uploaded by staff (homepage photo, service pictures, page headers).
-- Stored in the database, not on disk, because hosts like Railway wipe the disk on every deploy.
-- Rows are never edited: a replaced image is a new row, so each /api/media/:id URL can be cached forever.
CREATE TABLE media (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mime        TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  bytes       BYTEA NOT NULL,
  size_bytes  INT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 3145728),
  uploaded_by BIGINT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO system_settings(key, value) VALUES
 ('images', '{"hero":"","cta":"","pages":{}}')
ON CONFLICT (key) DO NOTHING;
