-- 008_occupancy_classification.sql
--
-- Occupant load factor depends on how a room is used, not just how big it is.
-- RA 9514 RIRR 2019 Rule 10, Division 8, Section 10.2.8.1 gives assembly occupancy
-- two very different factors:
--
--   Assembly, concentrated       (standing / no tables)  0.65 sqm per person
--   Assembly, less concentrated  (tables and chairs)     1.40 sqm per person
--
-- That is a 2.15x swing in permitted occupancy for the same floor area. The
-- engine previously had exactly one Occupant_Load_Factor row (0.65) and applied
-- it to every project, which silently assumed the *permissive* case: a
-- conference laid out with banquet rounds was checked against the standing-room
-- limit and passed occupancies a real inspection would reject.
--
-- Two changes make the assumption explicit and reviewable:
--   1. FireCodeRule rows can be scoped to an occupancy classification, so the
--      admin rule manager can hold one factor per classification.
--   2. A project records which classification it was checked under, so the
--      exported preliminary RA 9514 report can state it and an inspector can verify the number.
--
-- Mercantile and Business classifications are deliberately NOT seeded: VenFlo's
-- scope is MICE events (conferences, trade exhibitions), which are assembly
-- occupancy. Offering a classification with no rule behind it is what made the
-- original UI dropdown inert.

-- ---------------------------------------------------------------- rule scope
ALTER TABLE FireCodeRule
    ADD COLUMN IF NOT EXISTS Frcode_OccupancyClass VARCHAR(50);

COMMENT ON COLUMN FireCodeRule.Frcode_OccupancyClass IS
    'Occupancy classification this rule applies to (A-1, A-2, ...). NULL = applies to every classification.';

-- Existing rules apply regardless of classification, except the load factor,
-- which is specifically the assembly-concentrated figure.
UPDATE FireCodeRule
    SET Frcode_OccupancyClass = 'A-1'
    WHERE Frcode_Metric = 'Occupant_Load_Factor'
      AND Frcode_OccupancyClass IS NULL;

-- One rule per (metric, classification). A NULL classification is the
-- catch-all, and Postgres treats NULLs as distinct in a unique index, so the
-- constraint only binds the classification-scoped rows — which is what we want.
CREATE UNIQUE INDEX IF NOT EXISTS firecoderule_metric_class_uniq
    ON FireCodeRule (Frcode_Metric, Frcode_OccupancyClass)
    WHERE Frcode_IsActive = TRUE;

-- ------------------------------------------------------- less-concentrated
-- Seeded against the same admin user that owns the original rule set so the
-- versioning/audit trail stays coherent.
INSERT INTO FireCodeRule (
    Frcode_Category, Frcode_Section, Frcode_Title, Frcode_Metric,
    Frcode_Value, Frcode_Unit, Frcode_Operator, Frcode_Description,
    Frcode_ComplianceLevel, Frcode_Version, Frcode_UpdatedBy,
    Frcode_OccupancyClass
)
SELECT
    'Occupancy', 'RA 9514 § 8.1.1',
    'Occupant Load Factor — Assembly (Less Concentrated)', 'Occupant_Load_Factor',
    1.40, 'sqm/person', '>=',
    'Assembly occupancy with tables and chairs: 1.40 sq m net per person. Applies to seated conference and banquet layouts.',
    'mandatory', 1,
    (SELECT Frcode_UpdatedBy FROM FireCodeRule WHERE Frcode_Metric = 'Occupant_Load_Factor' AND Frcode_OccupancyClass = 'A-1' LIMIT 1),
    'A-2'
WHERE NOT EXISTS (
    SELECT 1 FROM FireCodeRule
    WHERE Frcode_Metric = 'Occupant_Load_Factor' AND Frcode_OccupancyClass = 'A-2'
);

-- ------------------------------------------------------------ project scope
ALTER TABLE Project
    ADD COLUMN IF NOT EXISTS Proj_OccupancyClass VARCHAR(50) NOT NULL DEFAULT 'A-1';

COMMENT ON COLUMN Project.Proj_OccupancyClass IS
    'Occupancy classification the layout is checked against (A-1 assembly concentrated, A-2 assembly less concentrated). Drives which Occupant_Load_Factor rule the engine reads.';
