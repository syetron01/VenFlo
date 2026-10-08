-- 007_asset_behavior_rules.sql
--
-- Populates Asset_BehaviorRules (KB Table 10, "Interaction/proximity rules for
-- the solver") for the seeded asset catalog.
--
-- The column existed from 001 but was never written, so the simulation engine
-- had no way to tell a 10-seat banquet table from a wall: every placement was
-- a bare collision obstacle and every occupant was simulated as a walker for
-- the whole run. Module 5's heatmaps and peak-density figures were inflated
-- accordingly. With seats declared here, occupants sit, and only the ones
-- actually walking accumulate density.
--
-- Shapes the engine understands (app/simulation/engine.py parse_behavior_rules):
--     {"seats": N, "seat_radius": m}                  seating: N seat points
--     {"type": "queue", "zone": ..., "service_s": s}  service point
--     {"type": "dwell", "zone": ..., "dwell_s": s}    browsing booth
--     {"type": "attract", "zone": ...}                gathering point
--     {"type": "barrier"}                             obstacle only
--
-- Only rows that have no rules yet are touched, so an admin's own edits in
-- Display Management survive a re-run.

UPDATE Asset SET Asset_BehaviorRules = '{"seats": 6, "seat_radius": 0.55}'
    WHERE Asset_ID = 1  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"seats": 8, "seat_radius": 0.55}'
    WHERE Asset_ID = 2  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"seats": 1, "seat_radius": 0.2}'
    WHERE Asset_ID = 3  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"seats": 3, "seat_radius": 0.5}'
    WHERE Asset_ID = 4  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"seats": 4, "seat_radius": 0.5}'
    WHERE Asset_ID = 5  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"type": "attract", "zone": "stage"}'
    WHERE Asset_ID = 6  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"type": "attract", "zone": "stage"}'
    WHERE Asset_ID = 7  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"type": "dwell", "zone": "booth", "dwell_s": 120}'
    WHERE Asset_ID = 8  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"type": "queue", "zone": "registration", "service_s": 10}'
    WHERE Asset_ID = 9  AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"type": "queue", "zone": "food", "service_s": 12}'
    WHERE Asset_ID = 10 AND Asset_BehaviorRules IS NULL;
UPDATE Asset SET Asset_BehaviorRules = '{"type": "barrier"}'
    WHERE Asset_ID IN (11, 12, 13) AND Asset_BehaviorRules IS NULL;

COMMENT ON COLUMN Asset.Asset_BehaviorRules IS
    'JSON interaction/proximity rules for the solver and the crowd engine: {"seats": N, "seat_radius": m} for seating, {"type": "booth"|"barrier"} otherwise. NULL falls back to an "N-seater" declaration in Asset_Name, then to obstacle-only.';
