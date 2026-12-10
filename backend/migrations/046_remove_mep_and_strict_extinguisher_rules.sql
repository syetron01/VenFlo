-- Migration 046: Remove fixed-building MEP threshold rules (FDAS, Sprinklers,
-- Wet Standpipe) and the un-evaluated Extinguisher Strict Limit rule.
-- Event planners arrange layouts inside existing venues and cannot configure
-- building-wide MEP systems or extinguisher hazard ratings.

UPDATE FireCodeArticle
SET Frcode_ID = NULL
WHERE Frcode_ID IN (
    SELECT Frcode_ID FROM FireCodeRule
    WHERE Frcode_Metric IN (
        'FDAS_Auto_Occupancy_Max',
        'Sprinkler_Assembly_Occupancy_Max',
        'Sprinkler_Exhibit_Area_Max',
        'Standpipe_Assembly_Occupancy_Max',
        'Extinguisher_Travel_Strict_Max'
    )
);

DELETE FROM ComplianceViolation
WHERE Frcode_ID IN (
    SELECT Frcode_ID FROM FireCodeRule
    WHERE Frcode_Metric IN (
        'FDAS_Auto_Occupancy_Max',
        'Sprinkler_Assembly_Occupancy_Max',
        'Sprinkler_Exhibit_Area_Max',
        'Standpipe_Assembly_Occupancy_Max',
        'Extinguisher_Travel_Strict_Max'
    )
);

DELETE FROM FireCodeRuleVersion
WHERE Frcode_ID IN (
    SELECT Frcode_ID FROM FireCodeRule
    WHERE Frcode_Metric IN (
        'FDAS_Auto_Occupancy_Max',
        'Sprinkler_Assembly_Occupancy_Max',
        'Sprinkler_Exhibit_Area_Max',
        'Standpipe_Assembly_Occupancy_Max',
        'Extinguisher_Travel_Strict_Max'
    )
);

DELETE FROM FireCodeRule
WHERE Frcode_Metric IN (
    'FDAS_Auto_Occupancy_Max',
    'Sprinkler_Assembly_Occupancy_Max',
    'Sprinkler_Exhibit_Area_Max',
    'Standpipe_Assembly_Occupancy_Max',
    'Extinguisher_Travel_Strict_Max'
);
