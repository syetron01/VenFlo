-- ============================================================================
-- VenFlo — Migration 037: Track BFP RA 9514 source verification status
--
-- Records when the active Fire Code Rules were last verified against the
-- official BFP RIRR page, whether an admin has flagged them as outdated, and
-- the review interval in days.
-- ============================================================================

CREATE TABLE IF NOT EXISTS firecodesourceverification (
    FrcSrc_ID                 INTEGER PRIMARY KEY,
    FrcSrc_Edition            VARCHAR(120) NOT NULL DEFAULT 'RA 9514 — 2019 RIRR',
    FrcSrc_Url                VARCHAR(500) NOT NULL DEFAULT 'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
    FrcSrc_LastVerifiedAt     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FrcSrc_VerifiedBy         INTEGER NULL REFERENCES "User" (User_ID) ON DELETE SET NULL,
    FrcSrc_ReviewIntervalDays INTEGER NOT NULL DEFAULT 90,
    FrcSrc_Status             VARCHAR(20) NOT NULL DEFAULT 'verified'
                              CHECK (FrcSrc_Status IN ('verified', 'outdated')),
    FrcSrc_Note               TEXT NULL
);

INSERT INTO firecodesourceverification (
    FrcSrc_ID,
    FrcSrc_Edition,
    FrcSrc_Url,
    FrcSrc_LastVerifiedAt,
    FrcSrc_ReviewIntervalDays,
    FrcSrc_Status
)
VALUES (
    1,
    'RA 9514 — 2019 RIRR',
    'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
    NOW(),
    90,
    'verified'
)
ON CONFLICT (FrcSrc_ID) DO NOTHING;
