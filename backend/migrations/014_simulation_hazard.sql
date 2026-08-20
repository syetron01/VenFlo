-- 007_simulation_hazard.sql
--
-- Stores the hazard scenario a simulation was run under, so a stored run can
-- always be interpreted correctly: an RSET of 81 s means nothing without
-- knowing that the main entrance was blocked and a 60 s pre-movement delay
-- was applied.
--
-- A hazard is configuration over the existing Social Force Model, not a
-- separate engine (see backend/app/simulation/hazard.py), which is why this is
-- one JSONB column rather than a new table.
--
--   {"scenario": "fire" | "earthquake" | "none",
--    "blocked_exits": ["d1"],
--    "speed_modifier": 0.7,
--    "pre_movement_seconds": 60.0,
--    "shelter_seconds": 45.0}

ALTER TABLE SimulationRun
    ADD COLUMN IF NOT EXISTS Sim_Hazard JSONB;

COMMENT ON COLUMN SimulationRun.Sim_Hazard IS
    'Hazard scenario applied to this run (fire / earthquake / none): blocked exits, speed modifier, pre-movement and shelter delays. NULL = normal egress.';
