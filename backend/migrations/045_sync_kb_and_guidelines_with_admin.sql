-- ============================================================================
-- VenFlo — Migration 045: Sync Fire Code References (FireCodeArticle) and
--                         Compliance Guidelines (GuidelineItem) with Admin Rules
--
-- Ensures every built-in RA 9514 RIRR 2019 FireCodeRule in Admin has a
-- linked FireCodeArticle (for live thresholds & verdicts) and up-to-date
-- Compliance Guidelines checklist steps.
-- ============================================================================

-- ---------------------------------------------------------------- 1. Link & update existing FireCodeArticle rows
UPDATE FireCodeArticle
SET Frcode_ID = (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'Exit_Width_Min' AND Frcode_IsActive = TRUE LIMIT 1),
    FrcA_HowChecked = 'VenFlo compares each door clear opening against 0.71 m (710 mm) statutory door minimum (§10.2.5.3 para E.1), 1.22 m max single leaf (§10.2.5.3 para E.2), and the configured 0.915 m general means of egress width (§10.2.5.2 para F). Net clear width at 90 degrees open should be verified on site.'
WHERE FrcA_Title = 'Minimum Exit Width';

UPDATE FireCodeArticle
SET Frcode_ID = (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'Seating_Row_Clearance_Min' AND Frcode_IsActive = TRUE LIMIT 1),
    FrcA_Metric = 'Seating_Row_Spacing'
WHERE FrcA_Title = 'Seating Row Spacing';

UPDATE FireCodeArticle
SET Frcode_ID = (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'Exit_Door_Swing_Min_Occ' AND Frcode_IsActive = TRUE LIMIT 1),
    FrcA_Metric = 'Exit_Door_Swing',
    FrcA_RuleTag = 'Outward (>= 50 pax)',
    FrcA_HowChecked = 'VenFlo checks the configured swing direction of every exit/entrance door when occupant load is 50 or more persons (d5), flagging inward-swinging doors as critical breaches and missing swing metadata for site verification. Door projection (<= 178 mm) and panic hardware are verified on site.'
WHERE FrcA_Title = 'Exit Door Swing Direction';

-- ---------------------------------------------------------------- 2. Insert missing FireCodeArticle rows for new Admin rules
INSERT INTO FireCodeArticle (
    Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText,
    FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric,
    FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_SourceUrl, FrcA_Order
)
SELECT
    (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'Egress_Capacity_Per_Person' AND Frcode_IsActive = TRUE LIMIT 1),
    'Egress',
    'RA 9514 RIRR 2019 § 10.2.5.2 para C (Table 1) & § 10.2.8.2 para C',
    'Egress Capacity & Exit Distribution',
    'The combined clear width of level exit doors and passageways must provide at least 5.0 mm per person (§10.2.5.2 para C, Table 1; 5.6 mm/seat for theater seating under §10.2.8.2 para A Table 9). In places of assembly, the main exit must accommodate at least 1/2 of the total occupant load (§10.2.8.2 para C.1), and other exits combined must accommodate at least 2/3 of the occupant load (§10.2.8.2 para C.2).',
    'mandatory',
    '5.0 mm/pax · ½ & ⅔',
    false,
    'Egress_Capacity_Min',
    'Having two or three doors is not enough if their combined width cannot drain the room in time, or if one locked secondary door leaves most of the crowd funneling through a single undersized exit.',
    'VenFlo sums all designated exit door widths against occupant load × 5.0 mm/person, and verifies that the widest/main exit accommodates at least 1/2 and remaining exits combined accommodate at least 2/3 of the occupant load.',
    'confirmed',
    'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
    16
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Egress Capacity & Exit Distribution');

INSERT INTO FireCodeArticle (
    Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText,
    FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric,
    FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_SourceUrl, FrcA_Order
)
SELECT
    (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'FDAS_Auto_Occupancy_Max' AND Frcode_IsActive = TRUE LIMIT 1),
    'Fire Systems',
    'RA 9514 RIRR 2019 § 10.2.8.8 para D.1',
    'Automatic FDAS Requirement',
    'Every place of assembly requires manual fire alarm boxes (pull stations), and where occupant load exceeds 300 persons, an automatic fire detection and alarm system (FDAS) is mandatory (§10.2.8.8 para D.1; installed per §10.2.6.6).',
    'mandatory',
    '> 300 Occupants',
    false,
    'Fire_Protection_Triggers',
    'In large assembly crowds, occupants in distant or partitioned areas may not see a localized fire until smoke blocks an egress path. Early automatic detection buys critical evacuation lead time.',
    'VenFlo automatically checks project occupant load against the 300-person threshold (d6) and flags automatic FDAS verification in the layout summary and Preliminary RA 9514 Audit PDF.',
    'confirmed',
    'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
    44
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Automatic FDAS Requirement');

INSERT INTO FireCodeArticle (
    Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText,
    FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric,
    FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_SourceUrl, FrcA_Order
)
SELECT
    (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'Sprinkler_Assembly_Occupancy_Max' AND Frcode_IsActive = TRUE LIMIT 1),
    'Fire Systems',
    'RA 9514 RIRR 2019 § 10.2.8.8 para E',
    'Automatic Sprinkler System (Assembly)',
    'Assembly buildings or structures exceeding 300 occupants shall be protected throughout by an approved, supervised automatic sprinkler system (§10.2.8.8 para E.2). Bars with live entertainment, dance halls, discotheques, and festival seating trigger this requirement at 150 or more occupants (§10.2.8.8 para E.1).',
    'mandatory',
    '> 300 / ≥ 150 Occupants',
    false,
    'Fire_Protection_Triggers',
    'Automatic sprinklers suppress fire growth before flashover and extend allowable assembly travel distance from 46 m to 61 m (§10.2.8.2 para E) and exit separation from 1/2 to 1/3 diagonal (§10.2.5.2 para H.4.c).',
    'VenFlo flags automatic sprinkler triggers whenever occupant load reaches >= 150 or exceeds 300 persons (d6) and records the requirement for BFP field verification.',
    'confirmed',
    'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
    45
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Automatic Sprinkler System (Assembly)');

INSERT INTO FireCodeArticle (
    Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText,
    FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric,
    FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_SourceUrl, FrcA_Order
)
SELECT
    (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'Sprinkler_Exhibit_Area_Max' AND Frcode_IsActive = TRUE LIMIT 1),
    'Fire Systems',
    'RA 9514 RIRR 2019 § 10.2.8.15 para C',
    'Exhibition Space Sprinkler Threshold',
    'Exhibition and display areas exceeding 1,394 sq m shall be protected throughout by an approved, supervised automatic sprinkler system (§10.2.8.15 para C).',
    'mandatory',
    '> 1,394 m²',
    false,
    'Fire_Protection_Triggers',
    'Trade shows and exhibitions pack high-fuel-load booth structures, banners, and cartons across large undivided floor plates where manual firefighting cannot reach the seat of a fire quickly.',
    'VenFlo evaluates usable floor area against the 1,394 m² threshold (d6) and surfaces the statutory sprinkler requirement in the compliance summary and Audit PDF.',
    'confirmed',
    'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
    46
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Exhibition Space Sprinkler Threshold');

INSERT INTO FireCodeArticle (
    Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText,
    FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric,
    FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_SourceUrl, FrcA_Order
)
SELECT
    (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'Standpipe_Assembly_Occupancy_Max' AND Frcode_IsActive = TRUE LIMIT 1),
    'Fire Systems',
    'RA 9514 RIRR 2019 § 10.2.6.8 para B.1',
    'Wet Standpipe System',
    'Assembly occupancies with an occupant load exceeding 1,000 persons shall be provided with a wet standpipe system (§10.2.6.8 para B.1).',
    'mandatory',
    '> 1,000 Occupants',
    false,
    'Fire_Protection_Triggers',
    'Large-capacity assembly halls require immediate pressurized water connections inside the building so responding fire crews do not lose minutes laying hose lines from exterior hydrants.',
    'VenFlo flags the wet standpipe requirement whenever project occupant load exceeds 1,000 persons (d6) for verification during BFP inspection.',
    'confirmed',
    'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
    47
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Wet Standpipe System');

UPDATE FireCodeArticle
SET FrcA_Verification = 'confirmed'
WHERE FrcA_Title = 'Fire Extinguisher Placement';

-- Point all FireCodeArticle source URLs to the official BFP RA 9514 RIRR page
UPDATE FireCodeArticle
SET FrcA_SourceUrl = 'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/'
WHERE FrcA_SourceUrl IS NULL
   OR FrcA_SourceUrl = ''
   OR FrcA_SourceUrl = '/kb/source-documents/ra-9514'
   OR FrcA_SourceUrl LIKE '%bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf%';

-- ---------------------------------------------------------------- 3. Sync GuidelineItem (Compliance Guidelines)
UPDATE GuidelineItem
SET CmpI_Detail = 'Measure straight-line distance between the nearest edges of exit door openings: at least 1/2 of the room''s maximum overall diagonal (1/3 if protected by an approved, supervised automatic sprinkler system) per RA 9514 RIRR 2019 §10.2.5.2 para H.4.'
WHERE CmpI_Text = 'Check exit separation against half the room diagonal';

UPDATE GuidelineItem
SET CmpI_Detail = 'Exit access corridors serving 50 or more persons require at least 1.12 m clear width (§10.2.8.2 para D; 0.915 m general minimum under §10.2.5.2 para F). Assembly seating aisles follow §10.2.8.2 para H.2.'
WHERE CmpI_Text = 'Bring every aisle to 1.12 m or wider';

UPDATE GuidelineItem
SET CmpI_Detail = 'Doors serving 50 or more persons must swing in the direction of egress travel (§10.2.5.3 para B.1). VenFlo checks configured door swing directions on the plan (d5); verify physical door swing, 178 mm max open projection, and panic hardware on site.'
WHERE CmpI_Text = 'Verify exit doors swing in the direction of egress';

UPDATE GuidelineItem
SET CmpI_Detail = 'Confirm manual pull stations in all assembly spaces, and verify automatic FDAS coverage if occupant load exceeds 300 persons (RA 9514 RIRR 2019 §10.2.8.8 para D.1 & §10.2.6.6).',
    FrcA_ID = (SELECT FrcA_ID FROM FireCodeArticle WHERE FrcA_Title = 'Automatic FDAS Requirement' LIMIT 1)
WHERE CmpI_Text = 'Coordinate fire alarm and detection zoning with the venue engineer';

-- Add missing checklist steps for new Admin rules
INSERT INTO GuidelineItem (CmpG_ID, CmpI_Text, CmpI_Done, CmpI_Order, CmpI_Owner, CmpI_Detail, FrcA_ID)
SELECT
    g.CmpG_ID,
    'Confirm combined egress capacity and main/secondary exit distribution',
    FALSE,
    9,
    'Planner',
    'Verify combined clear exit width provides at least 5.0 mm/person (§10.2.5.2 para C Table 1), with the main exit sized for 1/2 and remaining exits for 2/3 of the occupant load (§10.2.8.2 para C).',
    (SELECT FrcA_ID FROM FireCodeArticle WHERE FrcA_Title = 'Egress Capacity & Exit Distribution' LIMIT 1)
FROM ComplianceGuideline g
WHERE g.CmpG_Order = 2
  AND NOT EXISTS (SELECT 1 FROM GuidelineItem WHERE CmpI_Text = 'Confirm combined egress capacity and main/secondary exit distribution');

INSERT INTO GuidelineItem (CmpG_ID, CmpI_Text, CmpI_Done, CmpI_Order, CmpI_Owner, CmpI_Detail, FrcA_ID)
SELECT
    g.CmpG_ID,
    'Maintain at least 305 mm clear aisle accessway between seating rows',
    FALSE,
    10,
    'Planner',
    'Clear front-to-back space between seating rows must be >= 305 mm, increased by 7.6 mm per seat over 14 up to 560 mm max (RA 9514 RIRR 2019 §10.2.8.2 para H.1.a).',
    (SELECT FrcA_ID FROM FireCodeArticle WHERE FrcA_Title = 'Seating Row Spacing' LIMIT 1)
FROM ComplianceGuideline g
WHERE g.CmpG_Order = 2
  AND NOT EXISTS (SELECT 1 FROM GuidelineItem WHERE CmpI_Text = 'Maintain at least 305 mm clear aisle accessway between seating rows');

INSERT INTO GuidelineItem (CmpG_ID, CmpI_Text, CmpI_Done, CmpI_Order, CmpI_Owner, CmpI_Detail, FrcA_ID)
SELECT
    g.CmpG_ID,
    'Verify automatic sprinkler and wet standpipe requirements if thresholds apply',
    FALSE,
    6,
    'Venue engineer',
    'Approved, supervised automatic sprinklers are required for > 300 occupants (§10.2.8.8 para E.2), >= 150 in live-entertainment bars/dance halls/festival seating (para E.1), and > 1,394 m² exhibition areas (§10.2.8.15 para C); wet standpipes are required for > 1,000 occupants (§10.2.6.8 para B.1).',
    (SELECT FrcA_ID FROM FireCodeArticle WHERE FrcA_Title = 'Automatic Sprinkler System (Assembly)' LIMIT 1)
FROM ComplianceGuideline g
WHERE g.CmpG_Order = 3
  AND NOT EXISTS (SELECT 1 FROM GuidelineItem WHERE CmpI_Text = 'Verify automatic sprinkler and wet standpipe requirements if thresholds apply');

-- Recompute stage status rollups
UPDATE ComplianceGuideline g SET CmpG_Status = CASE
    WHEN NOT EXISTS (SELECT 1 FROM GuidelineItem i WHERE i.CmpG_ID = g.CmpG_ID)                        THEN 'todo'
    WHEN NOT EXISTS (SELECT 1 FROM GuidelineItem i WHERE i.CmpG_ID = g.CmpG_ID AND i.CmpI_Done = FALSE) THEN 'complete'
    WHEN EXISTS     (SELECT 1 FROM GuidelineItem i WHERE i.CmpG_ID = g.CmpG_ID AND i.CmpI_Done = TRUE)  THEN 'progress'
    ELSE 'todo'
END;
