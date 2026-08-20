-- 014_simulation_hazard.sql
--
-- RETAINED, NOT USED.
--
-- This column was added for the hazard-scenario feature (fire / earthquake)
-- built during the hackathon. That feature has since been removed: the KB's
-- simulation screen (venflo_knowledge_base/20-chapter3-user-interface-design-
-- web.md, Figure 19) configures an event phase, a crowd distribution across
-- zones, a speed multiplier and spawn points, and nothing else. Nothing in the
-- application reads or writes Sim_Hazard any more, and it is not mapped on the
-- SimulationRun ORM model.
--
-- The migration stays rather than being deleted, and the column stays rather
-- than being dropped, because init_db.py records applied migrations by
-- filename: databases that already ran this file have it in schema_migrations,
-- so removing it would leave a fresh database with a different schema from an
-- existing one for no benefit. The column is nullable and unwritten, which
-- costs nothing.
--
-- If hazard scenarios are ever revived, the implementation is preserved on the
-- `hackathon/resilient-systems` branch.

ALTER TABLE SimulationRun
    ADD COLUMN IF NOT EXISTS Sim_Hazard JSONB;

COMMENT ON COLUMN SimulationRun.Sim_Hazard IS
    'Unused. Added for the removed hazard-scenario feature; retained so databases that already applied migration 014 stay consistent with the migration chain.';
