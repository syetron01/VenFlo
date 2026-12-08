-- ============================================================================
-- VenFlo — Migration 043: Revise Fire Code Rules, KB Articles & Guidelines
--                         Against Official BFP RA 9514 RIRR 2019 (448-page PDF)
--
-- Statutory Legal Basis: Republic Act No. 9514 (Fire Code of the Philippines of 2008)
-- Implementing Regulation: Revised Implementing Rules and Regulations (RIRR 2019)
-- Official Source: https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/
-- ============================================================================

-- ---------------------------------------------------------------- 1. FireCodeRule
-- fr1: Exit Width — §10.2.5.3 para E (710 mm clear min, 1.22 m max leaf) & §10.2.5.2 para F (915 mm general)
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.5.3 para E',
    Frcode_Description = 'Door openings in means of egress shall not be less than 710 mm (0.71 m) in clear width measured at 90 degrees open, and no single door leaf shall exceed 1.22 m (RA 9514 RIRR 2019 §10.2.5.3 para E.1–E.2). General minimum width of any means of egress is 915 mm (§10.2.5.2 para F), which VenFlo applies as its recommended egress door threshold.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Exit_Width_Min';

-- fr2: Aisle / Corridor Width — §10.2.8.2 para D (1.12 m for >=50 persons) & §10.2.5.2 para F (915 mm general)
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.8.2 para D',
    Frcode_Description = 'The width of any exit access corridor serving 50 or more persons in a place of assembly shall not be less than 1.12 meters (1,120 mm) (RA 9514 RIRR 2019 §10.2.8.2 para D). General minimum width of any means of egress is 915 mm (§10.2.5.2 para F). Assembly seating aisles are governed by §10.2.8.2 para H.2 (760 mm for <=60 seats; 915 mm one side / 1,220 mm both sides for >60 seats).',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Aisle_Width_Min';

-- fr3: Exit Clearance Zone — Rule 10, Ch. 2, Div. 2, para 4 & §10.2.5.2 para H.1 (unobstructed); 1.5 m VenFlo design rec
UPDATE FireCodeRule
SET Frcode_ComplianceLevel = 'recommended',
    Frcode_Section = 'RA 9514 RIRR 2019 Div. 2 para 4 / § 10.2.5.2 para H.1',
    Frcode_Title = 'Exit Clearance Zone (VenFlo Design Recommendation)',
    Frcode_Description = 'Every exit shall be arranged and maintained to provide free and unobstructed egress at all times (RA 9514 RIRR 2019 Rule 10, Ch. 2, Div. 2, para 4) and exits shall be readily accessible at all times (§10.2.5.2 para H.1). Direct physical obstruction (< 0.71 m, §10.2.5.3 para E.1) is a critical breach; VenFlo recommends a 1.5-meter clearance buffer around exit doors.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Exit_Clearance_Min';

-- fr4: Occupant Load Factor — §10.2.8.1 (fix stale RA 9514 § 8.1.1 citation)
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.8.1 para 1',
    Frcode_Title = 'Occupant Load Factor — Assembly, Concentrated',
    Frcode_Description = 'Assembly area of concentrated use without fixed seats (auditorium, place of worship, dance floor, lodge room): 0.65 sq m of net floor area per person (RA 9514 RIRR 2019 Rule 10, Division 8, Section 10.2.8.1 para 1). Standing room or waiting space is 0.28 sq m per person (para 3).',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Occupant_Load_Factor' AND Frcode_OccupancyClass = 'A-1';

UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.8.1 para 2',
    Frcode_Title = 'Occupant Load Factor — Assembly, Less Concentrated',
    Frcode_Description = 'Assembly area of less concentrated use (conference room, dining room, drinking establishment, exhibit room, gymnasium, lounge): 1.40 sq m of net floor area per person (RA 9514 RIRR 2019 Rule 10, Division 8, Section 10.2.8.1 para 2).',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Occupant_Load_Factor' AND Frcode_OccupancyClass = 'A-2';

-- fr5: Travel Distance — §10.2.8.2 para E (46 m unsprinklered / 61 m sprinklered) & §10.2.5.2 para J
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.8.2 para E',
    Frcode_Description = 'Total length of travel from any point to reach an exit in any place of assembly shall not exceed 46 meters without an approved, supervised sprinkler system, or 61 meters in areas so protected (RA 9514 RIRR 2019 §10.2.8.2 para E), measured along the natural path of travel (§10.2.5.2 para J). VenFlo flags distances above 30 meters as a conservative advisory warning requiring sprinkler verification.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Travel_Dist_Max';

-- fr6: Portable Fire Extinguishers — §10.2.6.9 para G.2 (Tables 7-8)
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.6.9 para G.2 (Tables 7-8)',
    Frcode_Description = 'Portable fire extinguishers shall be distributed per RIRR 2019 §10.2.6.9 para G.2 Tables 7-8 (Class A: 15/12/10 m at 2-A/3-A/4-A and 200/100/75 m² per unit; Class B: 10 m at 5-B/10-B/40-B and 200/100/75 m² per unit; higher-rated units permitted up to 15 m; Class D: 15 m from hazard). Because hazard class and UL ratings are not recorded in 2D layout data, coverage within 15 m requires physical BFP verification.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Extinguisher_Spacing_Max';

UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.6.9 para G.2 (Tables 7-8)',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Extinguisher_Travel_Strict_Max';

-- fr7: Dead-End Corridor Limit — §10.2.5.2 para I (6.0 m) & §10.2.8.2 para H.2.d (6.1 m aisles); mandatory statutory limit
UPDATE FireCodeRule
SET Frcode_ComplianceLevel = 'mandatory',
    Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.5.2 para I',
    Frcode_Description = 'Means of egress shall be arranged so that no dead-end pocket, hallway, corridor, passageway, or court exceeds 6.0 meters in depth (RA 9514 RIRR 2019 §10.2.5.2 para I). Dead-end aisles in places of assembly shall not exceed 6.1 meters (§10.2.8.2 para H.2.d).',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'DeadEnd_Corridor_Max';

-- ---------------------------------------------------------------- 2. FireCodeArticle
UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.8.2 para B & § 10.2.5.2 para G',
    FrcA_PlainText = 'Every assembly occupancy (gathering 50 or more persons under Rule 10, Div. 3) requires at least two (2) remote means of egress. Under §10.2.8.2 para B and §10.2.5.2 para G, occupant loads up to 500 require at least 2 exits; more than 500 but not more than 1,000 require at least 3 exits; and in excess of 1,000 require at least 4 exits. Under §10.2.8.2 para C, the main exit must accommodate 1/2 of total occupant load and other exits must accommodate 2/3 of the occupant load served.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Number of Exits';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.2 para H.4',
    FrcA_PlainText = 'Where two (2) exits or exit access doors are required, they shall be located at a distance from one another not less than one-half (1/2) of the maximum overall diagonal dimension of the building or area served, measured in a straight line between the nearest edges of the exit doors (§10.2.5.2 para H.4.b). In buildings protected throughout by an approved, supervised automatic sprinkler system, the minimum separation is one-third (1/3) of the maximum overall diagonal (para H.4.c). Where more than two exits are required, at least two required exits shall comply (para H.4.e).',
    FrcA_HowChecked = 'VenFlo measures the straight-line distance between the nearest edges of the two most widely separated exit door openings and compares it against 1/2 and 1/3 of the floor polygon''s maximum overall diagonal.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Exit Separation';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.8.2 para E & § 10.2.5.2 para J',
    FrcA_RuleTag = '46 m / 61 m Max',
    FrcA_PlainText = 'Total length of travel from any point to reach an exit in a place of assembly shall not exceed 46 meters in spaces not protected by an approved, supervised automatic sprinkler system, and 61 meters in areas so protected (§10.2.8.2 para E). Travel distance is measured along the centerline of the natural path of travel around obstructions (§10.2.5.2 para J.1.a). VenFlo also flags distances over 30 meters as a conservative advisory warning requiring sprinkler verification.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Maximum Travel Distance';

UPDATE FireCodeArticle
SET FrcA_Compliance = 'recommended',
    FrcA_Verification = 'design-rule',
    FrcA_Section = 'RA 9514 RIRR 2019 Div. 2 para 4 & § 10.2.5.2 para H.1',
    FrcA_PlainText = 'Every exit shall be arranged and maintained to provide free and unobstructed egress from all parts of the building at all times (Rule 10, Ch. 2, Div. 2, para 4) and exits shall be readily accessible at all times (§10.2.5.2 para H.1). Direct physical obstruction within 0.71 m of a doorway (§10.2.5.3 para E.1) is a critical statutory violation; VenFlo also applies a 1.5-meter clearance buffer as an advisory design recommendation.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Exit Clearance Zone';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.3 para B',
    FrcA_PlainText = 'Side-hinged or pivoted-swinging doors shall swing in the direction of egress travel where serving a room or area with an occupant load of 50 or more persons (§10.2.5.3 para B.1). During its swing, a door shall leave at least one-half (1/2) of the required width of an aisle, corridor, passageway, or landing unobstructed, and when fully open shall not project more than 178 mm into that required width (§10.2.5.3 para B.2). Exit doors in assembly occupancies with a latch or lock require panic hardware (§10.2.8.2 para G; §10.2.5.3 para F).',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Exit Door Swing Direction';

UPDATE FireCodeArticle
SET FrcA_Compliance = 'mandatory',
    FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.2 para I & § 10.2.8.2 para H.2.d',
    FrcA_PlainText = 'Means of egress shall be arranged so that no dead-end pocket, hallway, corridor, passageway, or court exceeds 6.0 meters in depth (§10.2.5.2 para I). In places of assembly, no dead-end aisle shall exceed 6.1 meters in length (§10.2.8.2 para H.2.d). In single-room layout models without interior corridors, corridor dead-ends require on-site verification if partitions are installed.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Dead-End Corridor Limit';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.3 para E & § 10.2.5.2 para F',
    FrcA_Verification = 'confirmed',
    FrcA_RuleTag = '710 mm Min / 915 mm Std',
    FrcA_PlainText = 'Door openings in means of egress shall not be less than 710 mm (0.71 m) in clear width measured at 90 degrees open between the face of the door and the stop, and no single door leaf shall exceed 1.22 m in width (§10.2.5.3 para E.1–E.2). General minimum width of any means of egress is 915 mm (§10.2.5.2 para F). Total egress width must also satisfy capacity factors in §10.2.5.2 para C Table 1 (5.0 mm/person for level components) or §10.2.8.2 para A Table 9 (5.6 mm/seat for theater seating).',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Minimum Exit Width';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.8.2 para D & para H.2',
    FrcA_PlainText = 'The width of any exit access corridor serving 50 or more persons in a place of assembly shall not be less than 1.12 meters (1,120 mm) (§10.2.8.2 para D), while general means of egress require at least 915 mm (§10.2.5.2 para F). Assembly seating aisles (§10.2.8.2 para H.2) require at least 760 mm (<= 60 seats), 915 mm (> 60 seats on one side), or 1,220 mm (> 60 seats on both sides), increasing by 25 mm per meter toward the exit.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Minimum Aisle Width';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.8.2 para H.1',
    FrcA_RuleTag = '305 mm Clear Row Space',
    FrcA_PlainText = 'The aisle accessway between rows of seating shall have a clear width of not less than 305 mm, increased by 7.6 mm for every seat over a total of 14 up to a maximum required clear width of 560 mm (§10.2.8.2 para H.1.a). Rows served by aisles or doorways at both ends shall not exceed 100 seats per row (para H.1.b); rows served at one end only shall not exceed 9 meters travel from the farthest seat to an aisle (para H.1.c).',
    FrcA_HowChecked = 'VenFlo groups axis-aligned seating placements into horizontal rows and checks the clear front-to-back gap between consecutive rows against the 305 mm (0.305 m) statutory minimum, raising a warning where rows are closer. Seat count increments above 14 seats and 9 m single-ended travel should also be verified on site.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Seating Row Spacing';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.8.1 para 1',
    FrcA_PlainText = 'Assembly areas of concentrated use without fixed seats (auditoriums, places of worship, dance floors, lodge rooms) are allotted 0.65 sq m of net floor area per person (§10.2.8.1 para 1). Standing room or waiting space is allotted 0.28 sq m per person (para 3). Maximum occupant load is capped at 1 person per 0.46 sq m for areas <= 930 sq m and 1 person per 0.65 sq m for areas > 930 sq m (para 7). VenFlo uses internal code A-1 for concentrated assembly.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Occupant Load Factor — Assembly, Concentrated (A-1)';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.8.1 para 2',
    FrcA_PlainText = 'Assembly areas of less concentrated use (conference rooms, dining rooms, drinking establishments, exhibit rooms, gymnasiums, lounges) are allotted 1.40 sq m of net floor area per person (§10.2.8.1 para 2). VenFlo uses internal code A-2 for less-concentrated assembly.',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Occupant Load Factor — Assembly, Less Concentrated (A-2)';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.6.9 para G.2 (Tables 7-8) & para E',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Fire Extinguisher Placement';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.11',
    FrcA_RuleTag = '10.7 lux · 1.5 hrs',
    FrcA_PlainText = 'Floors of means of egress shall be illuminated at all points—including angles and intersections of corridors, stair landings, and exit doors—to values of not less than 10.7 lux (§10.2.5.11 para A.3). Emergency lighting facilities shall maintain required illumination for at least 1.5 hours upon failure of normal power (§10.2.5.11 para C.2), with at most a 10-second delay for generator-backed systems (para C.1).',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Emergency Lighting';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.12',
    FrcA_PlainText = 'Every required exit and path of travel shall be conspicuously marked with illuminated EXIT signs in plainly legible letters not less than 150 mm in height with principal strokes not less than 19 mm wide (§10.2.5.12 para C), illuminated to at least 0.005 lumens/cm² (para B.1), with photo-luminescent directional signs where routes are not immediately visible (para A.6).',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Illuminated Exit Signage';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.13 para C',
    FrcA_Verification = 'confirmed',
    FrcA_PlainText = 'An emergency evacuation plan with photo-luminescent background shall be posted in strategic and conspicuous locations (§10.2.5.13). Minimum poster dimensions under §10.2.5.13 para C are: 215.9 × 330.2 mm for rooms <= 50 sq m; 457.2 × 609.6 mm for rooms 51–150 sq m (and hallways at every bend or 15 m interval); and 609.6 × 914.4 mm for rooms >= 151 sq m (mounted at multiple locations or every 25 m interval in auditoriums and gymnasiums).',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Posted Evacuation Diagram';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 Rule 9, Div. 1 para 3 & § 9.0.2.1',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Fire Safety Evaluation Clearance (FSEC)';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 Rule 3 & Rule 9 (§ 9.0.2.3–9.0.2.4, § 9.0.4.1)',
    FrcA_SourceUrl = '/kb/source-documents/ra-9514'
WHERE FrcA_Title = 'Fire Safety Inspection Certificate (FSIC)';

-- ---------------------------------------------------------------- 3. GuidelineItem (fix stale 23 m / 30 m / 10.8 lux / 500 boundary)
UPDATE GuidelineItem
SET CmpI_Detail = 'At least 2 exits up to 500 occupants, 3 exits for 501–1,000, and 4 exits above 1,000 (RA 9514 RIRR 2019 §10.2.8.2 para B & §10.2.5.2 para G). If the layout is short, add another remote egress door rather than understating headcount.'
WHERE CmpI_Text = 'Confirm the exit count against occupant load';

UPDATE GuidelineItem
SET CmpI_Text = 'Confirm travel distance stays within 46 m (unsprinklered) or 61 m (sprinklered)',
    CmpI_Detail = 'Measured along the walkable path around furniture and structures (RA 9514 RIRR 2019 §10.2.8.2 para E & §10.2.5.2 para J). VenFlo also flags distances over 30 m as an advisory warning requiring on-site verification of sprinkler protection.'
WHERE CmpI_Text = 'Confirm travel distance to the nearest exit stays under 30 m';

UPDATE GuidelineItem
SET CmpI_Text = 'Place extinguishers within 10–15 m walking distance per RIRR Tables 7–8',
    CmpI_Detail = 'RA 9514 RIRR 2019 §10.2.6.9 para G.2 Tables 7–8 set 15/12/10 m for Class A (low/moderate/high) and 10 m for Class B (up to 15 m for higher-rated units). VenFlo checks the 15 m outer ceiling; verify physical UL ratings, hazard class, mounting height, and tags on site.'
WHERE CmpI_Text = 'Place extinguishers so no floor point is beyond 23 m of walking distance';

UPDATE GuidelineItem
SET CmpI_Detail = 'Not less than 10.7 lux at floor level, holding for at least 1.5 hours after normal power fails (RA 9514 RIRR 2019 §10.2.5.11 para A.3 & C.2). This matters most at events where house lights are dimmed.'
WHERE CmpI_Text = 'Confirm emergency lighting along every exit access path';

-- ---------------------------------------------------------------- 4. Source Verification Record
UPDATE FireCodeSourceVerification
SET FrcSrc_Edition = 'RA 9514 — 2019 RIRR (Official BFP 448-page PDF)',
    FrcSrc_Url = 'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
    FrcSrc_LastVerifiedAt = NOW(),
    FrcSrc_Status = 'verified',
    FrcSrc_Note = 'Verified verbatim against official BFP RA9514-RIRR-rev-2019.pdf (Rule 9 & Rule 10, Divisions 2, 3, 5, 6, 8, and 21).'
WHERE FrcSrc_ID = 1;
