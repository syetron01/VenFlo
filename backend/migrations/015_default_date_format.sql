-- 015_default_date_format.sql
--
-- Move the untouched date-format default to the written form the app has
-- always rendered.
--
-- Date Format was a stored-but-unread preference until the date/time formatter
-- started honouring it: every account was seeded with 'MM/DD/YYYY' at
-- registration, and nothing ever displayed it, so a stored 'MM/DD/YYYY' is the
-- seed value rather than a deliberate choice. The project register and the
-- compliance-guidelines panel have always shown dates as "Jul 2, 2026", and
-- the new written option preserves exactly that look.
--
-- Rows that chose any other value are left alone. This runs once (tracked in
-- schema_migrations), so re-running init_db.py will not touch anyone who picks
-- MM/DD/YYYY afterwards.
--
-- The column is lowercase: the ORM declares it with quote=False, so PostgreSQL
-- folded the mixed-case DDL name down when 001 created it.

UPDATE "User"
SET user_preferences = jsonb_set(user_preferences, '{dateFormat}', '"Mon D, YYYY"')
WHERE user_preferences ->> 'dateFormat' = 'MM/DD/YYYY';
