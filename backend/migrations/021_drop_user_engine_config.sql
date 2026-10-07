-- Retire the Simulation & Compliance Engine Configuration column.
--
-- The per-user settings it held (rule sensitivity, occupancy buffer,
-- simulation speed, zone-distribution default) were never read by any engine,
-- so the screen, its endpoints and its schema fields were removed in v1.
-- 001 created the column; dropping it here keeps the schema honest.

ALTER TABLE "User" DROP COLUMN IF EXISTS "User_EngineConfig";
