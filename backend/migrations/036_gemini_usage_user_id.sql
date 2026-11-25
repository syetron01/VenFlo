-- ============================================================================
-- VenFlo — Migration 036: Associate Gemini API usage logs with users
--
-- Adds nullable User_ID to geminiusagelog so the System Admin's per-user
-- Audit Trail can show how many Gemini API requests and tokens a user consumed.
-- Existing rows remain NULL.
-- ============================================================================

ALTER TABLE geminiusagelog
    ADD COLUMN IF NOT EXISTS User_ID INTEGER NULL REFERENCES "User" (User_ID) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_geminiusagelog_user_id
    ON geminiusagelog (User_ID);
