-- Shipping version: a location's service area is now any country or region the company serves
-- (for example "Nigeria" or "United States"), not only Port Harcourt or Lagos.
ALTER TABLE locations DROP CONSTRAINT locations_service_area_chk;
UPDATE locations SET service_area = CASE service_area WHEN 'port_harcourt' THEN 'Port Harcourt' WHEN 'lagos' THEN 'Lagos' ELSE service_area END;
ALTER TABLE locations ADD CONSTRAINT locations_service_area_chk CHECK (length(btrim(service_area)) BETWEEN 2 AND 60);
