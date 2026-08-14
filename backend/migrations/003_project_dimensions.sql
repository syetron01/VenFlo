-- ============================================================================
-- VenFlo — Migration 003: Custom project dimensions
-- Lets planners adjust a project's venue width/height independently of the
-- venue-type template (blueprint canvas sizing).
-- ============================================================================

ALTER TABLE project ADD COLUMN IF NOT EXISTS proj_customdimensions JSONB;
