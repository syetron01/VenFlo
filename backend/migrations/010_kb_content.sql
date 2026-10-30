-- ============================================================================
-- VenFlo — Migration 010: Knowledge Base content
--
-- The two Regulations screens (Fire Code References, Compliance Guidelines)
-- were reading tables seeded once, in 002, and never revisited. Three problems
-- had accumulated:
--
--   1. Content drift. Migration 004 corrected the *rules* the engine reads
--      (aisle minimum 1.2m -> 1.12m, dual door-width citation, the three
--      occupant load factors) but left the *articles* planners actually read
--      quoting the superseded numbers. The reference library disagreed with the
--      engine enforcing it.
--   2. No link between an article and the check it drives. An article said what
--      the code requires; nothing said whether the planner's own layout met it,
--      even though the engine had just computed exactly that.
--   3. Nothing recorded how well a figure is verified. backend/reference/
--      bfp_ra9514_rules.json carries a verification_status block — CONFIRMED,
--      PARTIAL, VENFLO DESIGN RULE, NEEDS VERIFICATION — that never reached the
--      UI, so a conservative in-house design rule read as statute.
--
-- This migration adds the columns those three fixes need, rewrites all ten
-- seeded articles against the verified reference, and adds seven more covering
-- the checks the engine performs but the library never documented (exit
-- separation, seating row spacing, the A-2 load factor) plus the Philippine
-- filing path (FSEC, FSIC, posted evacuation diagram).
--
-- Guideline items get the same treatment: a "why" for each step, the owner who
-- has to do it, and a link to the article that governs it. The item set is
-- rebuilt rather than patched — its done-flags are seeded demo state, not user
-- work — and stage status is recomputed from the items instead of being stored
-- independently, which is what let a stage read "Complete" with items open.
-- ============================================================================

-- ---------------------------------------------------------------- 1. columns
ALTER TABLE FireCodeArticle
    ADD COLUMN IF NOT EXISTS FrcA_Metric       VARCHAR(80),
    ADD COLUMN IF NOT EXISTS FrcA_Why          TEXT,
    ADD COLUMN IF NOT EXISTS FrcA_HowChecked   TEXT,
    ADD COLUMN IF NOT EXISTS FrcA_Verification VARCHAR(20) NOT NULL DEFAULT 'reference',
    ADD COLUMN IF NOT EXISTS FrcA_SourceUrl    TEXT,
    ADD COLUMN IF NOT EXISTS FrcA_Order        INT NOT NULL DEFAULT 100;

COMMENT ON COLUMN FireCodeArticle.FrcA_Metric IS
    'Engine metric this article governs (Exit_Width_Min, Exit_Separation, ...). Matches the metric field of a compliance-check result, so the UI can show the planner''s own verdict beside the rule. NULL = narrative article with no automated check.';
COMMENT ON COLUMN FireCodeArticle.FrcA_Why IS
    'Why the requirement exists — the failure it prevents. Planners follow rules they understand.';
COMMENT ON COLUMN FireCodeArticle.FrcA_HowChecked IS
    'How VenFlo evaluates it, or a plain statement that it is not automated. Never let a manual step read as covered.';
COMMENT ON COLUMN FireCodeArticle.FrcA_Verification IS
    'How well the figure is verified against RA 9514 RIRR 2019: confirmed | partial | design-rule | unverified | reference. Mirrors backend/reference/bfp_ra9514_rules.json.';

CREATE INDEX IF NOT EXISTS idx_frca_metric ON FireCodeArticle (FrcA_Metric);
CREATE INDEX IF NOT EXISTS idx_frca_order  ON FireCodeArticle (FrcA_Order);

ALTER TABLE GuidelineItem
    ADD COLUMN IF NOT EXISTS CmpI_Detail TEXT,
    ADD COLUMN IF NOT EXISTS CmpI_Owner  VARCHAR(60),
    ADD COLUMN IF NOT EXISTS FrcA_ID     INT REFERENCES FireCodeArticle (FrcA_ID) ON DELETE SET NULL;

COMMENT ON COLUMN GuidelineItem.CmpI_Detail IS
    'What the step actually involves and why it matters — the checklist line alone is not instruction.';
COMMENT ON COLUMN GuidelineItem.CmpI_Owner IS
    'Who performs the step: Planner, Venue engineer, BFP, or Fire marshal. Half of a filing checklist is not the planner''s own work.';
COMMENT ON COLUMN GuidelineItem.FrcA_ID IS
    'Fire code article that governs this step, so the checklist can hand the planner the rule instead of describing it twice.';

CREATE INDEX IF NOT EXISTS idx_cmpi_article ON GuidelineItem (FrcA_ID);

-- ------------------------------------------------------- 2. article rewrites
-- Matched on the seeded title. Where a title changes it is matched on the old
-- one, so re-running against a 002-seeded database lands on the right row.

UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Egress',
    FrcA_Order       = 10,
    FrcA_Metric      = 'Number_Of_Exits',
    FrcA_Verification= 'confirmed',
    FrcA_RuleTag     = '2 / 3 / 4 Exits',
    FrcA_PlainText   = 'Every assembly occupancy needs at least two exits, placed remote from each other. The count scales with occupant load: 1-499 occupants require 2 exits, 500-1,000 require 3, and more than 1,000 require 4. A single doorway is never sufficient for an assembly crowd, however small the room.',
    FrcA_Why         = 'One exit is one point of failure. If the only door is where the fire starts, or where the crowd jams, there is no second route — the pattern behind almost every mass-casualty event fire on record.',
    FrcA_HowChecked  = 'VenFlo counts the entrance and exit doors on your plan and compares them against the occupant load set for the project. A shortfall is raised as a critical violation at the centre of the room.'
WHERE FrcA_Title = 'Number of Exits';

UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Egress',
    FrcA_Order       = 12,
    FrcA_Metric      = 'Travel_Dist_Max',
    FrcA_Verification= 'confirmed',
    FrcA_RuleTag     = '30 m Maximum',
    FrcA_Section     = 'RA 9514 RIRR 2019, sec. 10.2.5',
    FrcA_PlainText   = 'Travel distance from any occupiable point to the nearest exit shall not exceed 30 metres in an assembly occupancy without sprinkler protection. Travel distance is measured along the route a person actually walks — around tables, booths and stages — not as a straight line through them.',
    FrcA_Why         = 'Thirty metres is about as far as an adult can move before smoke in an unsprinklered room drops below head height. Past that limit, the people furthest from a door are still walking when they can no longer see one.',
    FrcA_HowChecked  = 'VenFlo builds a walkable distance field across the floor, treating placed furniture and structures as obstacles, then reports the worst-served floor point and any area that cannot reach an exit at all. Straight-line measurement is deliberately not used: it passes layouts where a stage blocks the only route.'
WHERE FrcA_Title = 'Maximum Travel Distance';

UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Egress',
    FrcA_Order       = 13,
    FrcA_Metric      = 'Exit_Clearance_Min',
    FrcA_Verification= 'design-rule',
    FrcA_RuleTag     = '1.5 m Clear Zone',
    FrcA_Section     = 'RA 9514 RIRR 2019, Rule 10 sec. 10.2.5.2',
    FrcA_PlainText   = 'Exit access shall remain unobstructed at all times. RA 9514 states the requirement without fixing a radius, so VenFlo applies a 1.5-metre clearance zone around every exit door as an in-house design rule: no table, booth, stage, registration desk or storage inside that zone while the venue is occupied.',
    FrcA_Why         = 'An exit that cannot be reached is not an exit. Obstruction is the most common finding at event inspections because the offending item — a sponsor booth, a coat rail, a stack of chairs — arrives after the plan is approved.',
    FrcA_HowChecked  = 'VenFlo measures the distance from each door to every placed furniture and structure item and flags anything inside the zone. Signage and safety assets are excluded: exit signs sit above doors by design.'
WHERE FrcA_Title = 'Exit Clearance Zone';

UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Egress',
    FrcA_Order       = 14,
    FrcA_Metric      = NULL,
    FrcA_Verification= 'confirmed',
    FrcA_RuleTag     = 'Swings With Egress',
    FrcA_PlainText   = 'Exit doors in assembly occupancies shall swing in the direction of egress travel. A door leaf shall not reduce the required width of the exit access by more than 178 mm when fully open, and shall not project into the required width by more than half its own width when in motion.',
    FrcA_Why         = 'A crowd pushing toward a door that opens inward cannot open it. The bodies at the front hold it shut, and the pressure behind them makes it worse — the mechanism behind the Iroquois Theatre and Station nightclub death tolls.',
    FrcA_HowChecked  = 'Not automated in v1 — door swing direction is not modelled on the canvas. Verify it on site and record it in Stage 2 of the Compliance Guidelines.'
WHERE FrcA_Title = 'Exit Door Swing Direction';

UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Building Design',
    FrcA_Order       = 15,
    FrcA_Metric      = 'DeadEnd_Corridor_Max',
    FrcA_Verification= 'confirmed',
    FrcA_RuleTag     = '6 m Maximum Depth',
    FrcA_Section     = 'RA 9514 RIRR 2019, Rule 10',
    FrcA_PlainText   = 'A dead-end corridor — a corridor offering only one direction of egress travel — shall not exceed 6.0 metres in depth. Beyond that depth an occupant who turns the wrong way has walked into a trap with no alternative route out.',
    FrcA_Why         = 'Under smoke, people follow a wall. A long dead end rewards that instinct with a corner and no door, and the time lost turning back is time the primary route may no longer have.',
    FrcA_HowChecked  = 'The rule is loaded but dormant for the single-room venues VenFlo supports, which have no corridors to measure. It is reported as "rule dormant" rather than as a pass the layout did not earn.'
WHERE FrcA_Title = 'Dead-End Corridor Limit';

UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Building Design',
    FrcA_Order       = 20,
    FrcA_Metric      = 'Exit_Width_Min',
    FrcA_Verification= 'partial',
    FrcA_RuleTag     = '915 mm Standard',
    FrcA_Section     = 'RA 9514 RIRR 2019, Rule 10 Div. 5',
    FrcA_PlainText   = 'The legal minimum clear door opening is 0.71 m (710 mm); the standard egress door width is 0.915 m (915 mm), and a single leaf may not exceed 1.22 m. Clear width is measured with the door open 90 degrees, between the face of the door and the stop on the frame — hardware, closers and door leaves all eat into it.',
    FrcA_Why         = 'Door width sets the rate at which a room can empty. Every 55 cm of clear width carries roughly one lane of moving people; a door 100 mm narrower than assumed removes a lane and stretches evacuation time for everyone behind it.',
    FrcA_HowChecked  = 'VenFlo compares each door width on the plan against the configured threshold. The seeded value enforces the 915 mm standard rather than the 710 mm legal floor — a deliberately conservative choice you can change in Admin > Fire Code Rules if your jurisdiction accepts the lower figure.'
WHERE FrcA_Title = 'Minimum Exit Width';

-- The seeded article still quoted the pre-004 figure (1.2 m, "increase by 38 mm
-- per 50 persons") while the engine had been enforcing 1.12 m since 004.
UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Building Design',
    FrcA_Order       = 21,
    FrcA_Metric      = 'Aisle_Width_Min',
    FrcA_Verification= 'confirmed',
    FrcA_RuleTag     = '1.12 m Minimum',
    FrcA_Section     = 'RA 9514 RIRR 2019, Rule 10',
    FrcA_PlainText   = 'A corridor or aisle serving 50 or more persons shall be not less than 1.12 metres (1120 mm) wide. The width is a clear width: measured with chairs pushed back, cabling dressed away and nothing standing in it.',
    FrcA_Why         = 'An aisle narrower than about a metre stops being two-directional. Under load it converts to single file, flow rate roughly halves, and the queue backs up into the seating it was meant to drain.',
    FrcA_HowChecked  = 'VenFlo measures the gap between every pair of placed furniture and structure items and flags any pair closer than the threshold, marking the midpoint of the pinch on the plan. Wall-mounted signage and safety assets are excluded — they do not form aisles.'
WHERE FrcA_Title = 'Minimum Aisle Width';

UPDATE FireCodeArticle SET
    FrcA_Title       = 'Occupant Load Factor — Assembly, Concentrated (A-1)',
    FrcA_Chapter     = 'Occupancy',
    FrcA_Order       = 30,
    FrcA_Metric      = 'Occupant_Load_Factor',
    FrcA_Verification= 'confirmed',
    FrcA_RuleTag     = '0.65 sqm/person',
    FrcA_PlainText   = 'Assembly occupancy in concentrated use — standing room, or seating without tables, as on a trade exhibition floor or at a standing reception — is allotted 0.65 sq m of net floor area per person. Standing and waiting space alone is allotted 0.28 sq m per person.',
    FrcA_Why         = 'Occupant load is the premise every other check rests on: how many exits are required, how wide they must be, and how long the room takes to clear. Understate it and the whole compliance run passes on a number that was never true.',
    FrcA_HowChecked  = 'VenFlo divides the room''s net floor area by the factor matching the project''s occupancy classification and compares the result against your declared headcount. The exported preliminary RA 9514 report states which classification the figure came from so an evaluator can check the arithmetic.'
WHERE FrcA_Title = 'Occupant Load Factor — Assembly';

UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Fire Systems',
    FrcA_Order       = 40,
    FrcA_Metric      = 'Extinguisher_Spacing_Max',
    FrcA_Verification= 'unverified',
    FrcA_RuleTag     = '23 m Travel Distance',
    FrcA_PlainText   = 'Portable extinguishers shall be sited so that travel distance from any point on the floor to the nearest unit does not exceed the limit for the hazard class. VenFlo currently applies 23 m (75 ft) for Class A, the NFPA 10 convention. Note: RA 9514 RIRR 2019 excerpts give 10 m for Class B and 15 m for Class D; the Class A figure is pending verification against the full portable-extinguisher division.',
    FrcA_Why         = 'An extinguisher only matters in the first minute, while a fire is still the size of a bin. Travel distance is what decides whether someone reaches one inside that minute or watches the window close.',
    FrcA_HowChecked  = 'VenFlo seeds a walkable distance field at each placed extinguisher and reports the worst-served floor point plus any uncovered area. A layout with no extinguishers placed is flagged as a warning, never silently passed.'
WHERE FrcA_Title = 'Fire Extinguisher Placement';

UPDATE FireCodeArticle SET
    FrcA_Chapter     = 'Fire Systems',
    FrcA_Order       = 41,
    FrcA_Metric      = NULL,
    FrcA_Verification= 'confirmed',
    FrcA_RuleTag     = '10.8 lux at Floor',
    FrcA_PlainText   = 'Emergency lighting shall cover every exit access, exit and exit discharge path, delivering not less than 10.8 lux measured at floor level, and shall run for at least 90 minutes on the emergency circuit after normal power fails.',
    FrcA_Why         = 'Event lighting is theatrical: houselights down, floor dark, and an audience that has never walked the room. When mains power drops the crowd is in a space it cannot navigate, and only the emergency circuit says which way is out.',
    FrcA_HowChecked  = 'Not automated in v1 — illuminance is a site measurement, not a property of the plan. Confirm it with the venue engineer and record it in Stage 3 of the Compliance Guidelines.'
WHERE FrcA_Title = 'Emergency Lighting';

-- --------------------------------------------------------- 3. new articles
-- Guarded on title so the migration stays idempotent under a manual re-run.

INSERT INTO FireCodeArticle (Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText, FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric, FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_Order)
SELECT NULL, 'Egress', 'RA 9514 RIRR 2019, Rule 10', 'Exit Separation',
    'Where two or more exits are required, they shall be placed at least one half of the room''s longest overall diagonal apart — one third if the venue is fully sprinklered. Exits grouped on the same wall satisfy the count on paper but not the intent.',
    'mandatory', '½ Diagonal Rule', false, 'Exit_Separation',
    'Remoteness is what makes a second exit a second chance. Two doors side by side are blocked by the same fire, the same smoke layer and the same crowd surge, so a layout with both on one wall effectively has one exit.',
    'VenFlo measures the straight-line distance between the two most widely separated egress doors and compares it against half the room diagonal, reporting both the required and the actual separation in metres.',
    'confirmed', 11
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Exit Separation');

INSERT INTO FireCodeArticle (Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText, FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric, FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_Order)
SELECT NULL, 'Building Design', 'RA 9514 RIRR 2019 — seating arrangements', 'Seating Row Spacing',
    'Back-to-back seating rows shall be not less than 830 mm apart, with at least 300 mm of clearance between the front edge of a seat and the back of the seat ahead. No more than 14 seats may sit between two aisles, and no more than 7 between a wall and an aisle.',
    'mandatory', '830 mm Back-to-Back', false, 'Seating_Row_Spacing',
    'Row spacing decides whether a full row can stand and leave together or has to shuffle out one person at a time. It is also what lets someone pass a seated row while it is still standing up.',
    'VenFlo groups seating placements into rows by their position on the plan and checks the back-to-back gap between consecutive rows, raising a warning below 830 mm. Seat count between aisles is not automated in v1 — count it on the plan.',
    'confirmed', 22
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Seating Row Spacing');

INSERT INTO FireCodeArticle (Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText, FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric, FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_Order)
SELECT
    (SELECT Frcode_ID FROM FireCodeRule WHERE Frcode_Metric = 'Occupant_Load_Factor' AND Frcode_OccupancyClass = 'A-2' LIMIT 1),
    'Occupancy', 'RA 9514 § 8.1.1', 'Occupant Load Factor — Assembly, Less Concentrated (A-2)',
    'Assembly occupancy in less-concentrated use — tables and chairs, as in conference sessions and banquet rounds — is allotted 1.40 sq m of net floor area per person, more than double the concentrated figure.',
    'mandatory', '1.40 sqm/person', false, 'Occupant_Load_Factor',
    'The same 300 sq m room holds 461 people standing and 214 seated at rounds. Checking a banquet layout against the standing-room factor passes occupancies a real inspection would reject, which is why the classification is a project setting and not an assumption.',
    'Set the classification on the project before checking. The engine loads the rule row scoped to it, and the exported preliminary RA 9514 report states which classification produced the number.',
    'confirmed', 31
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Occupant Load Factor — Assembly, Less Concentrated (A-2)');

INSERT INTO FireCodeArticle (Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText, FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric, FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_Order)
SELECT NULL, 'Fire Systems', 'RA 9514 RIRR 2019, Rule 10', 'Illuminated Exit Signage',
    'Every required exit door shall carry an illuminated exit sign legible from the exit access it serves. Where the route to an exit is not immediately visible from an occupied point, directional signage shall mark the path. Signs shall stay lit on the emergency circuit when normal power fails.',
    'mandatory', 'Every Egress Door', false, NULL,
    'A door with no sign is not read as an exit by a crowd that has never been in the room. In smoke, signage is often the only navigation left — attendees will walk past an unmarked door to reach the entrance they came in through.',
    'Not automated in v1. VenFlo carries exit-sign assets so intended positions can be recorded on the plan; illumination, legibility and mounting height are site verifications.',
    'confirmed', 42
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Illuminated Exit Signage');

INSERT INTO FireCodeArticle (Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText, FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric, FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_Order)
SELECT NULL, 'Fire Systems', 'BFP Form BFP-QSF-FSED-061', 'Posted Evacuation Diagram',
    'A posted evacuation diagram is required in occupied spaces, at sizes the BFP form fixes: 330 x 216 mm for rooms under 50 sq m; 610 x 457 mm posted at 15 m intervals for rooms of 50-150 sq m; 610 x 914 mm at 25 m intervals for rooms above 151 sq m.',
    'mandatory', '15 m / 25 m Intervals', false, NULL,
    'The diagram is what an attendee who has never been in the building reads in the first ten seconds of an alarm. Interval spacing exists so there is always one within sight of wherever a person happens to be standing.',
    'VenFlo''s Emergency Response Brief generates the venue diagram and a QR link for on-site posting. Printed size and posting interval remain a site responsibility.',
    'reference', 43
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Posted Evacuation Diagram');

INSERT INTO FireCodeArticle (Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText, FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric, FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_Order)
SELECT NULL, 'Permits & Filing', 'RA 9514 — BFP fire safety enforcement', 'Fire Safety Evaluation Clearance (FSEC)',
    'The FSEC is the Bureau of Fire Protection''s written clearance of your plans, applied for before build-out with the city or municipal fire station holding jurisdiction over the venue. The application carries the floor plan, the egress scheme, the occupant load computation and the fire safety systems layout.',
    'mandatory', 'Before Build-Out', false, NULL,
    'Clearance is granted against the plan you submitted, not the room you end up with. A layout changed on the day — one extra sponsor booth narrowing an aisle — voids the basis of the clearance, and it is the first thing an inspector compares.',
    'Export the BFP compliance audit from Constraint Analysis. It states the occupancy classification, the occupant load computation and every rule the engine evaluated, in the order an evaluator reads them.',
    'reference', 50
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Fire Safety Evaluation Clearance (FSEC)');

INSERT INTO FireCodeArticle (Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText, FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned, FrcA_Metric, FrcA_Why, FrcA_HowChecked, FrcA_Verification, FrcA_Order)
SELECT NULL, 'Permits & Filing', 'RA 9514 — BFP fire safety enforcement', 'Fire Safety Inspection Certificate (FSIC)',
    'The FSIC is issued after an on-site inspection confirms the built layout matches the cleared plan and that fire safety systems are installed and working. It is secured before occupancy and displayed at the venue. The building itself also holds its own FSIC — confirm the venue''s is current before contracting the space.',
    'mandatory', 'Before Occupancy', false, NULL,
    'Occupying without an FSIC exposes the organiser to closure on the day, with the crowd already arriving. It is also the point at which an inspector reconciles the room against the plan, so every deviation made during build-out surfaces here.',
    'Not automated. Track the application, the inspection date and the issued certificate in Stage 5 of the Compliance Guidelines.',
    'reference', 51
WHERE NOT EXISTS (SELECT 1 FROM FireCodeArticle WHERE FrcA_Title = 'Fire Safety Inspection Certificate (FSIC)');

-- Official sources, applied by chapter so later articles inherit them.
UPDATE FireCodeArticle
    SET FrcA_SourceUrl = 'https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf'
    WHERE FrcA_SourceUrl IS NULL AND FrcA_Section NOT LIKE 'NFPA%';
-- NFPA is not an independent Philippine legal basis; all articles cite official BFP RA 9514 RIRR
UPDATE FireCodeArticle
    SET FrcA_SourceUrl = 'https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf'
    WHERE FrcA_SourceUrl IS NULL OR FrcA_SourceUrl LIKE '%nfpa%';

-- Pin the two articles that decide whether a layout is legal at all, so a new
-- account opens the library on something useful rather than an alphabetical list.
UPDATE FireCodeArticle SET FrcA_IsPinned = TRUE
    WHERE FrcA_Metric IN ('Number_Of_Exits', 'Exit_Clearance_Min');
UPDATE FireCodeArticle SET FrcA_IsPinned = FALSE
    WHERE FrcA_Metric NOT IN ('Number_Of_Exits', 'Exit_Clearance_Min') OR FrcA_Metric IS NULL;

-- ---------------------------------------------------- 4. guideline rewrite
UPDATE ComplianceGuideline SET
    CmpG_Stage       = 'Pre-Event Planning',
    CmpG_Description = 'Classify the occupancy, size the crowd, and confirm what the fire station will ask for. Every later stage inherits the numbers set here.'
WHERE CmpG_Order = 1;

UPDATE ComplianceGuideline SET
    CmpG_Stage       = 'Floor Plan & Egress Design',
    CmpG_Description = 'Lay out the room so the crowd can leave it: exit count, separation, aisle widths, clearance zones and travel distance.'
WHERE CmpG_Order = 2;

UPDATE ComplianceGuideline SET
    CmpG_Stage       = 'Fire Safety Systems Review',
    CmpG_Description = 'Extinguisher coverage, signage, emergency lighting and alarm zoning — the parts of the plan a site visit verifies.'
WHERE CmpG_Order = 3;

UPDATE ComplianceGuideline SET
    CmpG_Stage       = 'Emergency Evacuation Plan',
    CmpG_Description = 'Prove the room clears in time, then put the people and the paperwork in place to make it happen on the day.'
WHERE CmpG_Order = 4;

UPDATE ComplianceGuideline SET
    CmpG_Stage       = 'BFP Filing & Sign-Off',
    CmpG_Description = 'Fire Safety Evaluation Clearance, the on-site inspection, and the certificate you must hold before occupancy.'
WHERE CmpG_Order = 5;

-- The item set is rebuilt, not patched: 002 seeded eleven checklist lines with
-- no detail, no owner and no reference, and the replacements do not map onto
-- them one for one. The done-flags are demo state — the table is global, not
-- per-user, so nothing a planner owns is lost.
DELETE FROM GuidelineItem;

INSERT INTO GuidelineItem (CmpG_ID, CmpI_Text, CmpI_Done, CmpI_Order, CmpI_Owner, CmpI_Detail, FrcA_ID)
SELECT g.CmpG_ID, v.item_text, v.done, v.ord, v.owner, v.detail,
       (SELECT FrcA_ID FROM FireCodeArticle WHERE FrcA_Title = v.article)
FROM (VALUES
-- ---- Stage 1: Pre-Event Planning
 (1, 1, 'Confirm the venue''s occupancy classification', TRUE, 'Planner',
  'Assembly A-1 (standing, or seating without tables) is allotted 0.65 sq m per person; A-2 (tables and chairs) is allotted 1.40. Picking the wrong one changes permitted capacity by more than double, and every check downstream inherits the error.',
  'Occupant Load Factor — Assembly, Concentrated (A-1)'),
 (1, 2, 'Set the classification and expected headcount on the project', TRUE, 'Planner',
  'Review & Confirm carries both. The compliance engine reads the classification to pick the occupant load factor and the headcount to decide how many exits the layout owes.',
  'Occupant Load Factor — Assembly, Less Concentrated (A-2)'),
 (1, 3, 'Verify the venue''s own Fire Safety Inspection Certificate is current', TRUE, 'Planner',
  'The building holds an FSIC independently of your event. If it has lapsed, no amount of layout work will get the event cleared — check it before the space is contracted.',
  'Fire Safety Inspection Certificate (FSIC)'),
 (1, 4, 'Obtain the as-built floor plan and exit schedule from the venue', TRUE, 'Venue engineer',
  'You need true room dimensions, the position and clear width of every door, and which doors are designated egress. Capture them in VenFlo or measure them on site — a marketing floor plan is not dimensioned to scale.',
  'Minimum Exit Width'),
-- ---- Stage 2: Floor Plan & Egress Design
 (2, 1, 'Place every exit door on the plan at its true clear width', TRUE, 'Planner',
  'Measure with the door open 90 degrees, between the door face and the stop. Hardware and closers reduce the opening — the catalogue width of the door leaf is not the clear width.',
  'Minimum Exit Width'),
 (2, 2, 'Confirm the exit count against occupant load', TRUE, 'Planner',
  '2 exits up to 499 occupants, 3 from 500 to 1,000, 4 above that. If the layout is short, the fix is another egress door, not a smaller headcount.',
  'Number of Exits'),
 (2, 3, 'Check exit separation against half the room diagonal', TRUE, 'Planner',
  'Two doors on the same wall count as two on paper and one in a fire. VenFlo reports the required and the actual separation after every check.',
  'Exit Separation'),
 (2, 4, 'Bring every aisle to 1.12 m or wider', TRUE, 'Planner',
  'Measured clear: chairs pushed back, cabling dressed away. Below roughly a metre an aisle goes single-file under load and its flow rate halves.',
  'Minimum Aisle Width'),
 (2, 5, 'Clear the 1.5 m zone at every exit door', TRUE, 'Planner',
  'Registration desks, sponsor booths and buffet stations are the usual offenders, and they usually arrive after the plan is approved. Keep the zone empty on the plan and on the day.',
  'Exit Clearance Zone'),
 (2, 6, 'Confirm travel distance to the nearest exit stays under 30 m', FALSE, 'Planner',
  'Measured along the walkable route, not straight through the stage. Run the compliance check after the final furniture pass — moving one structure can add ten metres to the worst-served corner.',
  'Maximum Travel Distance'),
 (2, 7, 'Verify exit doors swing in the direction of egress', FALSE, 'Venue engineer',
  'Not modelled on the canvas, so this is a site check. An inward-swinging exit door is held shut by the crowd pressing against it.',
  'Exit Door Swing Direction'),
 (2, 8, 'Run the compliance check and clear every critical finding', FALSE, 'Planner',
  'Critical findings are mandatory-rule breaches and will not pass an evaluation. Warnings are worth resolving but can be carried with a written justification.',
  NULL),
-- ---- Stage 3: Fire Safety Systems Review
 (3, 1, 'Place extinguishers so no floor point is beyond 23 m of walking distance', TRUE, 'Planner',
  'VenFlo reports the worst-served point and any floor area no extinguisher covers. Verify the units on site are charged, tagged and unobstructed.',
  'Fire Extinguisher Placement'),
 (3, 2, 'Confirm illuminated exit signage at every egress door', FALSE, 'Venue engineer',
  'Plus directional signage anywhere the route to an exit is not visible from where people are standing. Signs must stay lit on the emergency circuit.',
  'Illuminated Exit Signage'),
 (3, 3, 'Confirm emergency lighting along every exit access path', FALSE, 'Venue engineer',
  'Not less than 10.8 lux at floor level, holding for at least 90 minutes after mains power fails. This matters most at events, where the house lights are down by design.',
  'Emergency Lighting'),
 (3, 4, 'Coordinate fire alarm and detection zoning with the venue engineer', FALSE, 'Venue engineer',
  'Confirm which zone covers your space, that the panel is monitored during the event, and who is authorised to silence or reset it.',
  NULL),
 (3, 5, 'Post evacuation diagrams at the required sizes and intervals', FALSE, 'Planner',
  '610 x 457 mm every 15 m for rooms of 50-150 sq m; 610 x 914 mm every 25 m above 151 sq m. Generate the diagram from the Emergency Response Brief.',
  'Posted Evacuation Diagram'),
-- ---- Stage 4: Emergency Evacuation Plan
 (4, 1, 'Run the evacuation simulation at peak occupancy', FALSE, 'Planner',
  'Peak, not average — the worst case is a full room at the moment the programme ends. The run reports RSET, the time required to evacuate.',
  NULL),
 (4, 2, 'Compare RSET against ASET and record the margin', FALSE, 'Planner',
  'ASET is how long the space stays survivable; RSET is how long the crowd needs to leave. A margin near zero is a failing layout even when every individual rule passes.',
  NULL),
 (4, 3, 'Designate and mark outdoor assembly points', FALSE, 'Planner',
  'Far enough from the building to be clear of falling glass and fire service access routes, and reachable from every exit without crossing a vehicle route.',
  NULL),
 (4, 4, 'Brief floor marshals — one per zone, each with an assigned exit', FALSE, 'Planner',
  'Marshals are what turn a plan into a working evacuation. Each needs their zone, their exit, their assembly point, and the authority to start moving people.',
  NULL),
 (4, 5, 'Publish the Emergency Response Brief and post the QR code on site', FALSE, 'Planner',
  'The brief gives responders arriving at the venue the layout, the exits and the assembly points without needing an account or a phone call.',
  'Posted Evacuation Diagram'),
-- ---- Stage 5: BFP Filing & Sign-Off
 (5, 1, 'Export the BFP compliance audit PDF', FALSE, 'Planner',
  'Generated from the last compliance run: occupancy classification, occupant load computation, and every rule the engine evaluated with its verdict.',
  NULL),
 (5, 2, 'File the FSEC application with the local fire station', FALSE, 'Planner',
  'Before build-out, with the fire station holding jurisdiction over the venue. Submit the floor plan, egress scheme, occupant load computation and fire safety systems layout.',
  'Fire Safety Evaluation Clearance (FSEC)'),
 (5, 3, 'Schedule the on-site fire safety inspection', FALSE, 'Planner',
  'Book it with enough slack before doors open to fix what the inspection finds. Inspecting a half-built room wastes the visit.',
  NULL),
 (5, 4, 'Secure the FSIC and display it at the venue', FALSE, 'BFP',
  'Issued once the built layout is confirmed against the cleared plan. It has to be held before occupancy and displayed for the duration of the event.',
  'Fire Safety Inspection Certificate (FSIC)')
) AS v(stage_order, ord, item_text, done, owner, detail, article)
JOIN ComplianceGuideline g ON g.CmpG_Order = v.stage_order;

-- Stage status is a rollup of its items, not an independent fact. Storing it
-- separately is what let a stage show "Complete" with three items still open.
UPDATE ComplianceGuideline g SET CmpG_Status = CASE
    WHEN NOT EXISTS (SELECT 1 FROM GuidelineItem i WHERE i.CmpG_ID = g.CmpG_ID)                        THEN 'todo'
    WHEN NOT EXISTS (SELECT 1 FROM GuidelineItem i WHERE i.CmpG_ID = g.CmpG_ID AND i.CmpI_Done = FALSE) THEN 'complete'
    WHEN EXISTS     (SELECT 1 FROM GuidelineItem i WHERE i.CmpG_ID = g.CmpG_ID AND i.CmpI_Done = TRUE)  THEN 'progress'
    ELSE 'todo'
END;
