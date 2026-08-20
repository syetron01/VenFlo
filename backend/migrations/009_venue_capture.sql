-- 009_venue_capture.sql
--
-- Columns the four-corner capture flow needs that the original schema did not
-- carry. VenueCapture / CapturedPhoto already existed (migration 001) but had
-- nowhere to record the calibration step, which KB 20-chapter3-user-interface-
-- design-web.md makes mandatory:
--
--   "the planner ... provides a one-time calibration reference by tapping the
--    top and bottom of a visible, known-length object (e.g., a standard door)
--    in their camera view — either confirming a suggested default length or
--    entering the object's actual measurement."
--
-- Without a scale reference, photographs give shape but not size: a 4 m wall
-- and a 40 m wall are the same picture from far enough away. Storing the
-- reference length AND the pixel span it was measured across is what makes a
-- derived dimension auditable rather than a guess.

ALTER TABLE VenueCapture
    ADD COLUMN IF NOT EXISTS Capture_RefLengthM      FLOAT,
    ADD COLUMN IF NOT EXISTS Capture_RefPixels       FLOAT,
    ADD COLUMN IF NOT EXISTS Capture_RefLabel        VARCHAR(100),
    ADD COLUMN IF NOT EXISTS Capture_DerivedWidth    FLOAT,
    ADD COLUMN IF NOT EXISTS Capture_DerivedHeight   FLOAT,
    ADD COLUMN IF NOT EXISTS Capture_Diagnostics     JSONB;

COMMENT ON COLUMN VenueCapture.Capture_RefLengthM IS
    'Real-world length in metres of the calibration reference object (e.g. 2.03 for a standard door leaf).';
COMMENT ON COLUMN VenueCapture.Capture_RefPixels IS
    'Pixel span the planner tapped across for that object. Length / pixels gives the scale at the reference plane.';
COMMENT ON COLUMN VenueCapture.Capture_RefLabel IS
    'What the reference object was, so a reviewer can judge whether the assumed length was reasonable.';
COMMENT ON COLUMN VenueCapture.Capture_DerivedWidth IS
    'Room width in metres derived from the capture. NULL until generation succeeds.';
COMMENT ON COLUMN VenueCapture.Capture_DerivedHeight IS
    'Room depth in metres derived from the capture. NULL until generation succeeds.';
COMMENT ON COLUMN VenueCapture.Capture_Diagnostics IS
    'Per-photo vision diagnostics (blur, exposure, detected floor-wall boundary, corner angle) plus the estimator that produced the dimensions. Kept so a questionable result can be explained rather than merely distrusted.';

-- Per-photo quality signals. A blurred or badly exposed corner is the usual
-- cause of a bad estimate, and the planner can only reshoot it if told which.
ALTER TABLE CapturedPhoto
    ADD COLUMN IF NOT EXISTS Photo_Quality           JSONB,
    ADD COLUMN IF NOT EXISTS Photo_Width             INT,
    ADD COLUMN IF NOT EXISTS Photo_Height            INT;

COMMENT ON COLUMN CapturedPhoto.Photo_Quality IS
    'Vision quality report for this corner: blur variance, mean brightness, whether a floor-wall boundary was found, and any warnings shown to the planner.';
