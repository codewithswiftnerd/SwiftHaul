-- Homepage counters and customer reviews, both edited by staff under Settings.
-- Counters show live totals (active staff accounts, delivered orders) added to a starting number the
-- business enters, e.g. deliveries made before this website existed.
INSERT INTO system_settings(key, value) VALUES
 ('showcase', '{"showCounters":true,"staffBase":0,"deliveriesBase":0}'),
 ('reviews', '[]')
ON CONFLICT (key) DO NOTHING;
