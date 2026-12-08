-- ============================================================================
-- VenFlo — Migration 044: Store Seating, Egress Capacity, Door Swing, and
--                         Fire Protection Threshold Rules in FireCodeRule
--
-- Promotes the RA 9514 RIRR 2019 derived statutory thresholds into editable,
-- versioned FireCodeRule rows so Administrators can view, edit, archive, and
-- roll them back alongside the original 9 rules.
-- ============================================================================

INSERT INTO FireCodeRule (
    Frcode_Category, Frcode_Section, Frcode_Title, Frcode_Metric,
    Frcode_Value, Frcode_Unit, Frcode_Operator, Frcode_Description,
    Frcode_ComplianceLevel, Frcode_Version, Frcode_UpdatedBy
)
SELECT
    v.cat, v.sec, v.title, v.metric,
    v.val, v.unit, v.op, v.descr,
    'mandatory', 1,
    COALESCE(
        (SELECT Frcode_UpdatedBy FROM FireCodeRule ORDER BY Frcode_ID LIMIT 1),
        (SELECT User_ID FROM "User" WHERE User_Type = 'admin' ORDER BY User_ID LIMIT 1),
        1
    )
FROM (VALUES
    ('Building Design', 'RA 9514 RIRR 2019 § 10.2.8.2 para H.1.a',
     'Seating Row Clear Accessway', 'Seating_Row_Clearance_Min',
     0.305, 'meters', '>=',
     'The aisle accessway between rows of seating shall have a clear width of not less than 305 mm (0.305 m), increased by 7.6 mm for every seat over 14 up to 560 mm max (RA 9514 RIRR 2019 §10.2.8.2 para H.1.a).'),
    ('Egress', 'RA 9514 RIRR 2019 § 10.2.5.2 para C (Table 1)',
     'Egress Capacity Factor (Level Doors)', 'Egress_Capacity_Per_Person',
     5.0, 'mm/person', '>=',
     'Combined clear width of level exit doors and passageways shall provide at least 5.0 mm per person (RA 9514 RIRR 2019 §10.2.5.2 para C, Table 1), with the main exit sized for 1/2 and other exits for 2/3 of the occupant load (§10.2.8.2 para C).'),
    ('Egress', 'RA 9514 RIRR 2019 § 10.2.5.3 para B.1',
     'Outward Exit Door Swing Threshold', 'Exit_Door_Swing_Min_Occ',
     50, 'persons', '>=',
     'Exit and entrance doors serving a room or area with an occupant load of 50 or more persons shall swing in the direction of egress travel (RA 9514 RIRR 2019 §10.2.5.3 para B.1).'),
    ('Fire Systems', 'RA 9514 RIRR 2019 § 10.2.8.8 para D.1',
     'Automatic FDAS Occupancy Threshold', 'FDAS_Auto_Occupancy_Max',
     300, 'persons', '<=',
     'Places of assembly exceeding 300 occupants require automatic fire detection and alarm systems (FDAS) in addition to manual pull stations (RA 9514 RIRR 2019 §10.2.8.8 para D.1).'),
    ('Fire Systems', 'RA 9514 RIRR 2019 § 10.2.8.8 para E.2',
     'Automatic Sprinkler Occupancy Threshold', 'Sprinkler_Assembly_Occupancy_Max',
     300, 'persons', '<=',
     'Assembly buildings or structures exceeding 300 occupants shall be protected throughout by an approved, supervised automatic sprinkler system (RA 9514 RIRR 2019 §10.2.8.8 para E.2; 150+ for live-entertainment bars, dance halls, or festival seating under para E.1).'),
    ('Fire Systems', 'RA 9514 RIRR 2019 § 10.2.8.15 para C',
     'Exhibition Space Sprinkler Area Threshold', 'Sprinkler_Exhibit_Area_Max',
     1394, 'sqm', '<=',
     'Exhibition and display areas exceeding 1,394 sq m require an approved, supervised automatic sprinkler system (RA 9514 RIRR 2019 §10.2.8.15 para C).'),
    ('Fire Systems', 'RA 9514 RIRR 2019 § 10.2.6.8 para B.1',
     'Wet Standpipe Occupancy Threshold', 'Standpipe_Assembly_Occupancy_Max',
     1000, 'persons', '<=',
     'Assembly occupancies exceeding 1,000 occupants require a wet standpipe system (RA 9514 RIRR 2019 §10.2.6.8 para B.1).')
) AS v(cat, sec, title, metric, val, unit, op, descr)
WHERE NOT EXISTS (
    SELECT 1 FROM FireCodeRule r WHERE r.Frcode_Metric = v.metric
);

SELECT setval(
    pg_get_serial_sequence('firecoderule', 'frcode_id'),
    COALESCE((SELECT MAX(Frcode_ID) FROM FireCodeRule), 1)
);

-- Replace VenFlo-only 1.5 m clearance buffer and 30 m travel benchmark with
-- pure RA 9514 RIRR 2019 statutory rules.
UPDATE FireCodeRule
SET Frcode_Value = 0.71,
    Frcode_ComplianceLevel = 'mandatory',
    Frcode_Title = 'Exit Doorway & Landing Clearance',
    Frcode_Section = 'RA 9514 RIRR 2019 Div. 2 para 4 & § 10.2.5.3 para E.1, E.3',
    Frcode_Description = 'Every exit shall provide free and unobstructed egress at all times (Div. 2 para 4 & §10.2.5.2 para H.1). Door openings require at least 0.71 m (710 mm) clear width (§10.2.5.3 para E.1), and level landing clearance on both sides must extend at least the width of the widest door leaf (§10.2.5.3 para E.3).',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Exit_Clearance_Min';

UPDATE FireCodeRule
SET Frcode_Value = 46.0,
    Frcode_ComplianceLevel = 'mandatory',
    Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.8.2 para E',
    Frcode_Description = 'Total length of travel from any point to reach an exit in any place of assembly shall not exceed 46 meters without an approved, supervised sprinkler system, or 61 meters in areas so protected (RA 9514 RIRR 2019 §10.2.8.2 para E), measured along the natural path of travel (§10.2.5.2 para J).',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Travel_Dist_Max';

UPDATE FireCodeArticle
SET FrcA_Title = 'Exit Doorway & Landing Clearance',
    FrcA_Compliance = 'mandatory',
    FrcA_Verification = 'confirmed',
    FrcA_RuleTag = '710 mm / Leaf Width',
    FrcA_Section = 'RA 9514 RIRR 2019 Div. 2 para 4 & § 10.2.5.3 para E.1, E.3',
    FrcA_PlainText = 'Every exit shall be arranged and maintained to provide free and unobstructed egress at all times (Rule 10, Div. 2, para 4 & §10.2.5.2 para H.1). Door openings require at least 710 mm (0.71 m) clear width (§10.2.5.3 para E.1), and level doorway landings must extend on both sides at least equal to the width of the widest door leaf (§10.2.5.3 para E.3).',
    FrcA_HowChecked = 'VenFlo measures the minimum distance from each door opening to every placed furniture and structure item, flagging physical obstructions below 0.71 m as critical and intrusions inside the door leaf landing width as warnings.'
WHERE FrcA_Metric = 'Exit_Clearance_Min';

UPDATE FireCodeArticle
SET FrcA_PlainText = 'Total length of travel from any point to reach an exit in a place of assembly shall not exceed 46 meters in spaces not protected by an approved, supervised automatic sprinkler system, and 61 meters in areas so protected (§10.2.8.2 para E). Travel distance is measured along the centerline of the natural path of travel around obstructions (§10.2.5.2 para J.1.a).'
WHERE FrcA_Metric = 'Travel_Dist_Max';

UPDATE GuidelineItem
SET CmpI_Text = 'Keep every exit doorway and landing approach unobstructed',
    CmpI_Detail = 'Maintain at least 0.71 m clear opening and unobstructed doorway landing equal to the door leaf width (RA 9514 RIRR 2019 Div. 2 para 4 & §10.2.5.3 para E.1, E.3). Keep registration desks, sponsor booths, and buffet stations clear of exits.'
WHERE CmpI_Text = 'Clear the 1.5 m zone at every exit door';

UPDATE GuidelineItem
SET CmpI_Detail = 'Measured along the walkable path around furniture and structures (RA 9514 RIRR 2019 §10.2.8.2 para E & §10.2.5.2 para J): max 46 m unsprinklered or 61 m with an approved, supervised automatic sprinkler system.'
WHERE CmpI_Text = 'Confirm travel distance stays within 46 m (unsprinklered) or 61 m (sprinklered)';
