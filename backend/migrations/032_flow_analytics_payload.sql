-- ============================================================================
-- VenFlo — Migration 032: Persist Flow Analytics Payload in PostgreSQL
--
-- Keeps simulation layout snapshots, heatmaps, per-minute timelines, and
-- metrics durable across container restarts / ephemeral disks instead of
-- relying solely on local disk JSON files.
-- ============================================================================

ALTER TABLE flowanalyticsreport
    ADD COLUMN IF NOT EXISTS Far_Payload JSONB NULL;
