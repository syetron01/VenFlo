-- 012_capture_manual_walls.sql
--
-- Wall outlines the planner traced by hand, as a fallback for when the
-- segmentation model is unreachable — no API key, no quota, or offline.
--
-- The measurement pipeline never cared where an outline came from: it takes a
-- polygon, measures its pixel span, and converts at the calibration scale
-- (app/capture/measure.py). A planner tapping the four corners of a wall
-- produces the same polygon a model would have, so the same arithmetic, the
-- same cross-corner agreement check and the same audit trail all still apply.
--
-- Stored rather than posted with each generate so a half-finished trace
-- survives a page reload — there are four walls to outline — and so the
-- diagnostics can record that a dimension rests on a planner-drawn outline
-- rather than a model-drawn one. For a compliance record, who drew the line
-- is part of the provenance.
--
-- Shape: {"<Corner-Label>": {"label": "back", "polygon": [[y, x], ...],
--                            "traced_at": "<ISO 8601>"}}
-- Coordinates are [y, x] normalised 0-1000 against the photo's own dimensions,
-- the same convention the segmentation model is asked for, so both paths
-- denormalise through the identical code.

ALTER TABLE VenueCapture
    ADD COLUMN IF NOT EXISTS Capture_ManualWalls JSONB;

COMMENT ON COLUMN VenueCapture.Capture_ManualWalls IS
    'Wall outlines traced by the planner instead of the segmentation model, keyed by corner label. Polygons are [y, x] normalised 0-1000. NULL when every wall came from the model.';
