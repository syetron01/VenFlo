-- ============================================================================
-- VenFlo — Migration 028: Occupancy Classification Confirmation & Draft Lifecycle
--
-- Statutory Legal Basis: Republic Act No. 9514 (Fire Code of the Philippines of 2008)
-- Implementing Regulation: 2019 Revised Implementing Rules and Regulations (RIRR §10.2.8.1)
--
-- 1. Alter Project table:
--    - Make Proj_OccupancyClass nullable (unassessed projects have NULL).
--    - Drop default 'A-1' (new projects do not silently inherit concentrated assembly).
-- 2. Add Proj_OccupancyClassConfirmed BOOLEAN NOT NULL DEFAULT FALSE:
--    - New projects start unconfirmed (FALSE).
--    - Existing projects with inherited 'A-1' defaults remain FALSE until verified by planner.
-- 3. Update Proj_Status check constraint to include 'draft':
--    - Statuses: ('draft', 'active', 'completed', 'archived').
-- ============================================================================

-- 1. Alter Project.Proj_OccupancyClass: drop NOT NULL and drop DEFAULT 'A-1'
ALTER TABLE Project ALTER COLUMN Proj_OccupancyClass DROP NOT NULL;
ALTER TABLE Project ALTER COLUMN Proj_OccupancyClass DROP DEFAULT;

-- 2. Add Proj_OccupancyClassConfirmed column
ALTER TABLE Project ADD COLUMN IF NOT EXISTS Proj_OccupancyClassConfirmed BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN Project.Proj_OccupancyClass IS
    'Occupancy classification under RA 9514 RIRR §10.2.8.1.A. NULL indicates unassessed draft.';

COMMENT ON COLUMN Project.Proj_OccupancyClassConfirmed IS
    'Indicates whether the occupancy classification has been explicitly verified/confirmed by a planner.';

-- 3. Update Proj_Status check constraint to include 'draft'
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'project'::regclass
          AND contype = 'c'
          AND lower(pg_get_constraintdef(oid)) LIKE '%proj_status%'
    ) LOOP
        EXECUTE 'ALTER TABLE Project DROP CONSTRAINT ' || quote_ident(r.conname);
    END LOOP;

    ALTER TABLE Project ADD CONSTRAINT project_proj_status_check
        CHECK (Proj_Status IN ('draft', 'active', 'completed', 'archived'));
END $$;
