-- 022_asset_simulation_roles.sql
-- Asset-driven simulation: the shipped catalog declares explicit activity roles
-- consumed by the crowd model (KB Table 10 Asset_BehaviorRules).
-- Guarded on the exact legacy seed values so admin edits are never overwritten.

UPDATE Asset SET Asset_BehaviorRules = '{"type": "queue", "zone": "registration", "service_s": 10}'
WHERE Asset_Name = 'Registration Desk'
  AND Asset_BehaviorRules IN ('{"type": "barrier"}', '{"type": "barrier", "zone": null}');

UPDATE Asset SET Asset_BehaviorRules = '{"type": "queue", "zone": "food", "service_s": 12}'
WHERE Asset_Name = 'Buffet Station'
  AND Asset_BehaviorRules IN ('{"type": "barrier"}', '{"type": "barrier", "zone": null}');

UPDATE Asset SET Asset_BehaviorRules = '{"type": "attract", "zone": "stage"}'
WHERE Asset_Name IN ('Stage Platform (Small)', 'Stage Platform (Large)')
  AND Asset_BehaviorRules IN ('{"type": "barrier"}', '{"type": "barrier", "zone": null}');

UPDATE Asset SET Asset_BehaviorRules = '{"type": "dwell", "zone": "booth", "dwell_s": 120}'
WHERE Asset_Name = 'Exhibition Booth (3x3m)'
  AND Asset_BehaviorRules IN ('{"type": "booth", "dwell_s": 120}', '{"type": "barrier"}');
