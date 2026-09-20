-- 016_systemlog_subject.sql
--
-- Per-account audit trails need to know which account a log entry is about,
-- not just who performed it. An administrator blocking a planner wrote
-- Source=admin, so the entry could never appear in the planner's own trail.
--
-- SysLog_Subject is that "about" column: NULL for platform-wide events, the
-- account id for account-scoped ones. The per-user audit endpoint then reads
-- WHERE source = :id OR subject = :id.
--
-- Identifiers are lowercase because the ORM declares the columns with
-- quote=False, so PostgreSQL folded the mixed-case DDL names from 001 down.

ALTER TABLE systemlog
    ADD COLUMN IF NOT EXISTS syslog_subject INT
    REFERENCES "User"(user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_systemlog_subject ON systemlog (syslog_subject);
CREATE INDEX IF NOT EXISTS idx_systemlog_source ON systemlog (syslog_source);
