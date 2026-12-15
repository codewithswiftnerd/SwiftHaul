-- SwiftHaul's homepage numbers, as supplied by the client (Dec 2026). Only fills them in if none have been set yet;
-- the owner can change or remove them under Settings, Homepage numbers.
UPDATE system_settings
   SET value = '[{"value":10.2,"suffix":"M+","label":"Delivered goods"},{"value":130,"suffix":"+","label":"Countries served"},{"value":20,"suffix":"K+","label":"Employees globally"},{"value":24,"suffix":"/7","label":"Live support"}]'
 WHERE key = 'figures' AND value = '[]'::jsonb;
