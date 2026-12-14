-- Phase 4: indexes confirmed with EXPLAIN ANALYZE on 60,000 synthetic orders (see docs/DEPLOYMENT.md, "Performance").
-- Rider app and rider list: current assignments of one rider, oldest first. Cut "my deliveries" from ~4.8 ms to ~0.3 ms.
CREATE INDEX assignments_rider_current_idx ON delivery_assignments(rider_id, assigned_at) WHERE is_current;
