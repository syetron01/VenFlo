-- ============================================================================
-- VenFlo — Migration 045: Persistent Warning Acknowledgements
--
-- Allows planners to silence advisory warnings ("acknowledged, not erased")
-- across compliance re-checks using deterministic finding fingerprints while
-- automatically un-muting if a warning escalates to a critical violation.
-- ============================================================================

ALTER TABLE project
    ADD COLUMN IF NOT EXISTS Proj_AcknowledgedWarnings JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE complianceviolation
    ADD COLUMN IF NOT EXISTS Vltn_Fingerprint VARCHAR(160),
    ADD COLUMN IF NOT EXISTS Vltn_AcknowledgedFlag BOOLEAN NOT NULL DEFAULT FALSE;
