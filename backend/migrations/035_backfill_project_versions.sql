-- Backfill an initial v1 ProjectVersion row for any existing project that
-- does not yet have version history (e.g. seeded or legacy projects).
INSERT INTO projectversion (Proj_ID, ProjV_Version, ProjV_SafetyCompliance, ProjV_Changes, ProjV_Snapshot)
SELECT
    p.Proj_ID,
    1,
    p.Proj_SafetyScore,
    CASE
        WHEN p.Proj_SafetyScore IS NOT NULL THEN 'Project created · Initial compliance (' || ROUND(p.Proj_SafetyScore)::text || '%)'
        ELSE 'Project created'
    END,
    jsonb_build_object(
        'geometry', COALESCE(p.Proj_CustomDimensions::jsonb, jsonb_build_object('venue_type_id', p.Vntyp_ID)),
        'occupancy', COALESCE(p.Proj_Occupancy, 0),
        'occupancy_class', p.Proj_OccupancyClass,
        'placements', '[]'::jsonb,
        'score', p.Proj_SafetyScore
    )
FROM project p
WHERE p.Proj_DeletedAt IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM projectversion pv WHERE pv.Proj_ID = p.Proj_ID
  );
