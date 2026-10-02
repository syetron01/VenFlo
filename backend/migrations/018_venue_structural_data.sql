-- VenFlo — Migration 018: Venue Type structural layout.
--
-- The knowledge base's VenueType table carries `Vntyp_StructuralData`
-- ("Encoded wall/column/door layout data"): the reusable structural template an
-- administrator enters once from architectural plans and planners reuse across
-- projects. This adds the column and removes the two fabricated asset-count
-- views: nothing ever wrote the template-asset associations they implied, and
-- Display Management showed made-up zeros next to them.
--
-- Payload format (JSONB):
--   {
--     "format": 1,
--     "boundary": {"kind": "rectangular"}
--               | {"kind": "polygon", "points": [[x, y], ...]},
--     "doors":   [{"id", "wall"|"edge", "position", "width", "type",
--                  "hinge"?, "swing"?}],
--     "windows": [{"id", "wall"|"edge", "position", "width"}],
--     "columns": [{"id", "x", "y", "width", "height"}]
--   }
--
-- Existing templates keep `{}`: their dimensions still apply and the engine's
-- generic opening default is unchanged, so no existing project shifts.

ALTER TABLE venuetype
    ADD COLUMN IF NOT EXISTS vntyp_structuraldata JSONB NOT NULL DEFAULT '{}';

DROP VIEW IF EXISTS vw_venuetype_asset_count;
DROP VIEW IF EXISTS vw_asset_venue_count;
