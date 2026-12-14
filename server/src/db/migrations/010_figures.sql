-- Up to four headline numbers for the homepage ("500+ shipments delivered"), entered by the owner under Settings.
-- Starts empty: the strip is hidden until real figures are added.
INSERT INTO system_settings(key, value) VALUES ('figures', '[]') ON CONFLICT (key) DO NOTHING;
