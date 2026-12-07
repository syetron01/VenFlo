-- ============================================================================
-- VenFlo — Migration 040: Terms & Conditions consent tracking
--
-- Records which canonical Terms & Conditions version a user accepted and when,
-- providing an auditable basis for account management and automated policies.
-- ============================================================================

ALTER TABLE "User"
    ADD COLUMN IF NOT EXISTS User_TermsVersion    VARCHAR(32) NULL,
    ADD COLUMN IF NOT EXISTS User_TermsAcceptedAt TIMESTAMPTZ NULL;
