-- 006_project_scores.sql
--
-- Adds the two score columns the data dictionary specifies for Project
-- (KB 24-chapter3-data-dictionary.md): Proj_SafetyScore ("overall compliance
-- percentage") and Proj_OptimizationScore ("layout optimization percentage").
--
-- Neither column existed, so the API never returned a score and the frontend
-- defaulted every project to 0 — the dashboard reported "0% · Violation" for
-- every real project regardless of its actual compliance.
--
-- Proj_SafetyScore is written by the compliance engine on each run
-- (summary.score in app/compliance/router.py). Proj_OptimizationScore has no
-- producer yet and stays NULL until a layout-quality metric is defined; the
-- UI must render NULL as "not yet checked" rather than as 0.

ALTER TABLE Project
    ADD COLUMN IF NOT EXISTS Proj_SafetyScore FLOAT,
    ADD COLUMN IF NOT EXISTS Proj_OptimizationScore FLOAT,
    ADD COLUMN IF NOT EXISTS Proj_LastCheckedAt TIMESTAMPTZ;

COMMENT ON COLUMN Project.Proj_SafetyScore IS
    'Overall RA 9514 compliance percentage (0-100) from the latest engine run. NULL = never checked.';
COMMENT ON COLUMN Project.Proj_OptimizationScore IS
    'Layout optimization percentage (0-100). NULL until a layout-quality metric is implemented.';
COMMENT ON COLUMN Project.Proj_LastCheckedAt IS
    'Timestamp of the compliance run that produced Proj_SafetyScore.';
