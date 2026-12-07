-- ============================================================================
-- VenFlo — Migration 041: Automated user moderation strikes
--
-- Tracks policy violation strikes per user to power the 5-step escalation
-- ladder (Warning -> Flagged -> 24h Block -> 7d Block -> Permanent Block)
-- with 30-day automatic decay and admin reset on approval/reinstatement.
-- ============================================================================

CREATE TABLE IF NOT EXISTS userstrike (
    Strike_ID        SERIAL PRIMARY KEY,
    User_ID          INTEGER NOT NULL REFERENCES "User" (User_ID) ON DELETE CASCADE,
    Strike_Trigger   VARCHAR(64) NOT NULL,
    Strike_Reason    TEXT NOT NULL,
    Strike_Action    VARCHAR(32) NOT NULL,
    Strike_Detail    TEXT NULL,
    Strike_CreatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    Strike_ExpiresAt TIMESTAMPTZ NOT NULL,
    Strike_ClearedAt TIMESTAMPTZ NULL,
    Strike_ClearedBy INTEGER NULL REFERENCES "User" (User_ID) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_userstrike_user_active
    ON userstrike (User_ID, Strike_ExpiresAt)
    WHERE Strike_ClearedAt IS NULL;
