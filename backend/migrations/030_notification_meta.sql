-- ============================================================================
-- VenFlo — Migration 030: Structured notification detail
--
-- Critical-layout alerts and finished-simulation alerts carry data the planner
-- acts on (which findings, which run, what the run measured). Folding that into
-- Notif_Message would make the copy unreadable and the data unqueryable, so it
-- lives beside it in a JSONB column. Existing rows keep NULL and read exactly
-- as before.
-- ============================================================================

ALTER TABLE notification
    ADD COLUMN IF NOT EXISTS notif_meta JSONB;
