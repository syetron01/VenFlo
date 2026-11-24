-- ============================================================================
-- VenFlo — Migration 033: Per-Project and Per-User Compliance Checklist Progress
--
-- Moves compliance guideline progress out of the shared global GuidelineItem
-- table into ProjectGuidelineItem (per project) and UserGuidelineItem
-- (account-level fallback), and clears legacy demo flags so new projects
-- start unchecked.
-- ============================================================================

CREATE TABLE IF NOT EXISTS projectguidelineitem (
    PrjGI_ID        SERIAL PRIMARY KEY,
    Proj_ID         INTEGER NOT NULL REFERENCES project(Proj_ID) ON DELETE CASCADE,
    CmpI_ID         INTEGER NOT NULL REFERENCES guidelineitem(CmpI_ID) ON DELETE CASCADE,
    PrjGI_Done      BOOLEAN NOT NULL DEFAULT FALSE,
    PrjGI_UpdatedAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (Proj_ID, CmpI_ID)
);

CREATE INDEX IF NOT EXISTS idx_prjgi_project ON projectguidelineitem (Proj_ID);

CREATE TABLE IF NOT EXISTS userguidelineitem (
    UsrGI_ID        SERIAL PRIMARY KEY,
    User_ID         INTEGER NOT NULL REFERENCES "User"(User_ID) ON DELETE CASCADE,
    CmpI_ID         INTEGER NOT NULL REFERENCES guidelineitem(CmpI_ID) ON DELETE CASCADE,
    UsrGI_Done      BOOLEAN NOT NULL DEFAULT FALSE,
    UsrGI_UpdatedAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (User_ID, CmpI_ID)
);

CREATE INDEX IF NOT EXISTS idx_usrgi_user ON userguidelineitem (User_ID);

-- Clear legacy global demo flags so new projects/users start clean.
UPDATE guidelineitem SET cmpi_done = FALSE WHERE cmpi_done IS TRUE;
UPDATE complianceguideline SET cmpg_status = 'todo' WHERE cmpg_status <> 'todo';
