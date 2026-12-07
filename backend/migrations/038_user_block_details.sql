-- ============================================================================
-- VenFlo — Migration 038: Account block reason, duration, and notes
--
-- Stores structured suspension metadata on "User" so blocked accounts see why
-- they were blocked, how long the block lasts (NULL = permanent), and any
-- admin notes both on login and via live popup if currently signed in.
-- ============================================================================

ALTER TABLE "User"
    ADD COLUMN IF NOT EXISTS User_BlockReason  TEXT NULL,
    ADD COLUMN IF NOT EXISTS User_BlockNotes   TEXT NULL,
    ADD COLUMN IF NOT EXISTS User_BlockedAt    TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS User_BlockedUntil TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS User_BlockedBy    INTEGER NULL REFERENCES "User" (User_ID) ON DELETE SET NULL;
