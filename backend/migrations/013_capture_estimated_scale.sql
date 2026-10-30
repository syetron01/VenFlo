-- 013_capture_estimated_scale.sql
--
-- Whether the calibration reference's length was a published standard the
-- planner confirmed, or a model's estimate.
--
-- Some venues have nothing of known size in shot — a gymnasium, a warehouse,
-- a stripped hall. For those the planner can ask the model to estimate one
-- reference length instead, and the rest of the pipeline is unchanged: the
-- span is still measured in pixels and still converted arithmetically.
--
-- But the two are not equally trustworthy, and a compliance record has to say
-- which it rests on. The feasibility prototype is the reason this is a stored
-- column rather than a footnote: measuring a hall against an ASSUMED 3 m
-- ceiling returned 6.08 m for a wall that was plainly longer, while measuring
-- it against a door of confirmed height did not. An estimated scale multiplies
-- straight through into occupant load and every RA 9514 verdict downstream, so
-- a reviewer must be able to see that it was estimated without re-deriving it.
--
-- app/capture/measure.py also caps a capture's confidence when this is true:
-- no room measured off an estimated scale can be reported as high confidence.

ALTER TABLE VenueCapture
    ADD COLUMN IF NOT EXISTS Capture_RefEstimated BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN VenueCapture.Capture_RefEstimated IS
    'TRUE when the calibration reference length was estimated by the vision model rather than confirmed against a published standard. Caps derived confidence and is surfaced in the preliminary RA 9514 compliance report.';
