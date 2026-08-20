-- 011_capture_ref_image_width.sql
--
-- Migration 009 stored the calibration as a length and the pixel span the
-- planner tapped across it. That pair is only meaningful together with the
-- photo it was tapped on: a pixel is a fixed length within one image, not
-- across images. The same door spans twice as many pixels in a 4000px shot as
-- in a 2000px one, so applying one photo's metres-per-pixel to the other
-- four corner photos silently halves or doubles the room.
--
-- Recording the reference photo's width lets app/capture/measure.py rescale
-- the calibration to each photo's own resolution before converting a wall's
-- pixel span into metres. NULL means a capture calibrated before this column
-- existed; those fall back to the raw ratio, which is correct whenever every
-- photo came off the same camera at the same setting.
--
-- A separate file rather than an edit to 009 because init_db.py records
-- applied migrations by filename: an edited 009 would never re-run on a
-- database that already has it.

ALTER TABLE VenueCapture
    ADD COLUMN IF NOT EXISTS Capture_RefImageWidth INT;

COMMENT ON COLUMN VenueCapture.Capture_RefImageWidth IS
    'Pixel width of the photo the calibration reference was tapped on. Used to rescale metres-per-pixel to each corner photo''s own resolution.';
