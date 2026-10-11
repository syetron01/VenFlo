-- 024_capture_ref_corner.sql
--
-- Which corner photo the calibration's pixel span was measured on.
--
-- The span (Capture_RefPixels) only means something against one specific
-- photograph. Until now nothing recorded WHICH one, so retaking that corner —
-- or resetting the session — left a scale whose pixels no longer pointed at a
-- stored image, and every dimension derived from it would have been fiction.
--
-- app/capture/session_state.py clears the calibration when this corner's photo
-- is replaced. Legacy rows keep NULL: no correspondence is claimed where none
-- was recorded.

ALTER TABLE VenueCapture
    ADD COLUMN IF NOT EXISTS Capture_RefCorner VARCHAR(20);

COMMENT ON COLUMN VenueCapture.Capture_RefCorner IS
    'Corner label of the photo the calibration reference was measured on; retaking that photo clears the calibration. NULL for captures recorded before this column existed.';
