-- Migration 019: Report traceability.
--
-- Frozen generated reports record where they came from: the saved project
-- version or simulation run they were generated from, plus the measured
-- values shown in the Generated Reports history. Old streamed exports wrote
-- no Report rows, so these columns stay nullable.

ALTER TABLE report
    ADD COLUMN IF NOT EXISTS Rprt_SourceVersion INT,
    ADD COLUMN IF NOT EXISTS Rprt_SourceRun     INT REFERENCES simulationrun (Sim_ID) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS Rprt_Meta          JSONB;
