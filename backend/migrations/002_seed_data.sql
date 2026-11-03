-- ============================================================================
-- VenFlo — Seed Data
-- Mirrors mockData.js so the frontend has familiar data after migration
-- ============================================================================

-- Users (passwords removed — auth handled by Firebase)
INSERT INTO "User" (User_ID, User_FirebaseUID, User_FirstName, User_LastName, User_Email, User_Type, User_Tier, User_Company, User_Preferences, User_EngineConfig)
VALUES
(1, 'firebase-uid-maria',   'Maria',  'Santos',    'planner@venflo.com', 'planner', 'premium', 'Elite Events PH',
    '{"language":"en","timezone":"Asia/Manila","dateFormat":"MM/DD/YYYY","units":"metric","realTimeAuditor":true,"notifications":{"push":true,"email":true,"sms":false},"digestFrequency":"daily"}',
    '{"ruleSensitivity":"standard","occupancyBuffer":10,"simulationSpeed":1.0,"defaultZoneDistribution":"uniform"}'),
(2, 'firebase-uid-juan',    'Juan',   'Dela Cruz', 'free@venflo.com',    'planner', 'free',    'Barangay Events Co.',
    '{"language":"en","timezone":"Asia/Manila","dateFormat":"MM/DD/YYYY","units":"metric","realTimeAuditor":true,"notifications":{"push":true,"email":false,"sms":false},"digestFrequency":"weekly"}',
    '{"ruleSensitivity":"standard","occupancyBuffer":10,"simulationSpeed":1.0,"defaultZoneDistribution":"uniform"}'),
(3, 'firebase-uid-carlos',  'Carlos', 'Reyes',     'admin@venflo.com',   'admin',   'premium', 'VenFlo Systems',
    '{"language":"en","timezone":"Asia/Manila","dateFormat":"MM/DD/YYYY","units":"metric"}',
    '{}');

-- Reset sequence (pg_get_serial_sequence resolves the real name regardless of case folding)
SELECT setval(pg_get_serial_sequence('"User"', 'user_id'), 3);

-- Venue Types
INSERT INTO VenueType (Vntyp_ID, Vntyp_Name, Vntyp_Dimensions, Vntyp_Shape, Vntyp_MaxCapacity, Vntyp_CreatedBy)
VALUES
(1, 'Conference Hall A',  '{"width":20,"height":15}', 'rectangular', 300, 3),
(2, 'Exhibition Hall B',  '{"width":30,"height":20}', 'rectangular', 600, 3),
(3, 'Seminar Room C',     '{"width":12,"height":10}', 'rectangular', 120, 3),
(4, 'Ballroom D',         '{"width":25,"height":18}', 'rectangular', 450, 3);

SELECT setval(pg_get_serial_sequence('venuetype', 'vntyp_id'), 4);

-- Projects
INSERT INTO Project (Proj_ID, Owner_ID, Vntyp_ID, Proj_Name, Proj_VenueName, Proj_EventDate, Proj_Status, Proj_Occupancy, Proj_Version)
VALUES
(1, 1, 1, 'Tech Summit 2026',         'SMX Convention Center — Function Room 1', '2026-09-15', 'active',    250, 3),
(2, 1, 2, 'Medical Convention Expo',  'PICC — Exhibit Hall A',                   '2026-10-20', 'active',    500, 5),
(3, 1, 3, 'Startup Pitch Night',     'AIM Conference Center — Rm 3B',           '2026-08-25', 'completed', 80,  8),
(4, 2, 3, 'Barangay Fiesta Planning', 'Barangay Hall Multipurpose',              '2026-09-30', 'active',    120, 2),
(5, 2, 3, 'Community Youth Forum',    'Covered Court — Brgy. San Roque',         '2026-08-20', 'active',    100, 1);

SELECT setval(pg_get_serial_sequence('project', 'proj_id'), 5);

-- Assets
-- Asset_BehaviorRules (KB Table 10) is what the crowd engine reads to build the
-- seating plan: {"seats": N, "seat_radius": m} seats occupants around the
-- asset; {"type": "queue"|"dwell"|"attract", "zone": ..., ...} gives it an
-- activity role (check-in counter, food service, browsing booth, stage
-- gathering); {"type": "barrier"} makes it an obstacle only.
-- Without it every placement is a wall and every occupant is a walker, which is
-- what used to inflate Module 5's density figures.
INSERT INTO Asset (Asset_ID, Asset_Name, Asset_Category, Asset_Width, Asset_Length, Asset_Color, Asset_IsPro, Asset_BehaviorRules, Asset_CreatedBy)
VALUES
(1,  'Round Table (6-seater)',    'Furniture & Seating', 1.5,  1.5,  '#8B4513', false, '{"seats": 6, "seat_radius": 0.55}', 3),
(2,  'Rectangular Table (8-seater)', 'Furniture & Seating', 2.4, 0.9, '#A0522D', false, '{"seats": 8, "seat_radius": 0.55}', 3),
(3,  'Folding Chair',             'Furniture & Seating', 0.45, 0.45, '#555555', false, '{"seats": 1, "seat_radius": 0.2}',  3),
(4,  'VIP Lounge Sofa',           'Furniture & Seating', 2.0,  0.8,  '#8B0000', true,  '{"seats": 3, "seat_radius": 0.5}',  3),
(5,  'Cocktail High Table',       'Furniture & Seating', 0.8,  0.8,  '#DAA520', true,  '{"seats": 4, "seat_radius": 0.5}',  3),
(6,  'Stage Platform (Small)',    'Structures',          4.0,  3.0,  '#696969', false, '{"type": "attract", "zone": "stage"}', 3),
(7,  'Stage Platform (Large)',    'Structures',          8.0,  4.0,  '#808080', true,  '{"type": "attract", "zone": "stage"}', 3),
(8,  'Exhibition Booth (3x3m)',   'Structures',          3.0,  3.0,  '#4169E1', false, '{"type": "dwell", "zone": "booth", "dwell_s": 120}', 3),
(9,  'Registration Desk',         'Structures',          2.0,  0.6,  '#2E8B57', false, '{"type": "queue", "zone": "registration", "service_s": 10}', 3),
(10, 'Buffet Station',            'Structures',          3.0,  0.8,  '#CD853F', false, '{"type": "queue", "zone": "food", "service_s": 12}', 3),
(11, 'Emergency Exit Sign',       'Signage & Safety',    0.3,  0.2,  '#00FF00', false, '{"type": "barrier"}', 3),
(12, 'Fire Extinguisher Station', 'Signage & Safety',    0.4,  0.3,  '#FF0000', false, '{"type": "barrier"}', 3),
(13, 'Directional Signage',       'Signage & Safety',    0.3,  0.1,  '#0000FF', false, '{"type": "barrier"}', 3);

SELECT setval(pg_get_serial_sequence('asset', 'asset_id'), 13);

-- Fire Code Rules
INSERT INTO FireCodeRule (Frcode_ID, Frcode_Category, Frcode_Section, Frcode_Title, Frcode_Metric, Frcode_Value, Frcode_Unit, Frcode_Operator, Frcode_Description, Frcode_ComplianceLevel, Frcode_Version, Frcode_UpdatedBy)
VALUES
(1, 'Building Design', 'RA 9514 § 10.2.1', 'Minimum Exit Width',           'Exit_Width_Min',       0.91, 'meters',     '>=', 'Exit doors shall have a minimum clear width of not less than 0.91 meters.', 'mandatory',   2, 3),
(2, 'Building Design', 'RIRR 2019 Rule 10', 'Minimum Aisle Width',          'Aisle_Width_Min',      1.12, 'meters',     '>=', 'Minimum corridor width serving 50 or more persons shall be not less than 1.12 meters (1120 mm). Source: RA 9514 RIRR 2019, Rule 10.',  'mandatory',   3, 3),
(3, 'Egress',          'RA 9514 RIRR § 10.2.5.2.B', 'Exit Clearance Zone (VenFlo Design Recommendation)', 'Exit_Clearance_Min',   1.50, 'meters',     '>=', 'Exit access shall remain unobstructed at all times (RA 9514 RIRR 2019 §10.2.5.2.B). VenFlo Design Recommendation: 1.5-meter clearance zone around exit doors.', 'recommended',   2, 3),
(4, 'Occupancy',       'RA 9514 § 8.1.1',  'Occupant Load Factor — Assembly', 'Occupant_Load_Factor', 0.65, 'sqm/person', '>=', 'Assembly occupancy without fixed seats: 0.65 sq m net per person.',        'mandatory',   2, 3),
(5, 'Egress',          'RA 9514 § 10.2.6', 'Maximum Travel Distance to Exit', 'Travel_Dist_Max',     30,   'meters',     '<=', 'Maximum travel distance to nearest exit shall not exceed 30 meters.',       'mandatory',   1, 3),
(6, 'Fire Systems',    'RA 9514 § 10.3.1', 'Fire Extinguisher Placement',  'Extinguisher_Spacing_Max', 23, 'meters',  '<=', 'Fire extinguishers shall be located so max travel distance does not exceed 23 meters.', 'mandatory', 1, 3),
(7, 'Building Design', 'RA 9514 RIRR § 10.2.5.2.E', 'Dead-End Corridor Limit',      'DeadEnd_Corridor_Max', 6.0, 'meters',     '<=', 'Dead-end corridors shall not exceed 6.0 meters in length. Source: RA 9514 RIRR 2019 § 10.2.5.2.E / § 10.2.8.2.D.', 'recommended', 1, 3);

SELECT setval(pg_get_serial_sequence('firecoderule', 'frcode_id'), 7);

-- Fire Code Articles (KB)
INSERT INTO FireCodeArticle (Frcode_ID, FrcA_Chapter, FrcA_Section, FrcA_Title, FrcA_PlainText, FrcA_Compliance, FrcA_RuleTag, FrcA_IsPinned)
VALUES
(1, 'Building Design', 'RA 9514 § 10.2.1', 'Minimum Exit Width', 'Exit doors shall have a minimum clear width of not less than 0.91 meters (36 inches) measured between the face of the door and the stop on the door frame with the door open 90 degrees.', 'mandatory', '0.91m Minimum', false),
(2, 'Building Design', 'RA 9514 § 10.2.3', 'Minimum Aisle Width', 'Aisles in assembly occupancies shall be not less than 1.2 meters (48 inches) in width. Aisles serving more than 200 persons shall be increased in width by 38 mm for each additional 50 persons.', 'mandatory', '200+ Capacity Rule', true),
(3, 'Building Design', 'RA 9514 RIRR § 10.2.5.2.B', 'Exit Clearance Zone', 'No obstruction (furniture, equipment, or displays) shall be placed within 1.5 meters of any exit door or exit access. VenFlo design recommendation based on RA 9514 RIRR unobstructed access principle.', 'recommended', '1.5m Zone', false),
(4, 'Occupancy',       'RA 9514 § 8.1.1',  'Occupant Load Factor — Assembly', 'For assembly occupancy without fixed seats (concentrated use): net area per person shall be 0.65 sq m (7 sq ft). For standing space: 0.28 sq m (3 sq ft) per person.', 'mandatory', '0.65 sqm/person', false),
(5, 'Egress',          'RA 9514 § 10.2.6', 'Maximum Travel Distance', 'Maximum travel distance from any point in the room to the nearest exit shall not exceed 30 meters (98 feet) in assembly occupancies without sprinkler systems.', 'mandatory', '30m Max', false),
(6, 'Fire Systems',    'RA 9514 § 10.3.1', 'Fire Extinguisher Placement', 'Portable fire extinguishers shall be located so the maximum travel distance to an extinguisher does not exceed 23 meters (75 feet) for Class A hazards.', 'mandatory', '23m Travel Rule', true),
(7, 'Building Design', 'RA 9514 RIRR § 10.2.5.2.E', 'Dead-End Corridor Limit', 'Dead-end corridors shall not exceed 6.0 meters (20 feet) in length in assembly occupancies (RA 9514 RIRR 2019 §10.2.5.2.E / §10.2.8.2.D). A dead-end corridor is a corridor with only one direction of egress travel.', 'recommended', '6m Max Limit', false),
(NULL, 'Egress',          'RA 9514 § 10.2.8', 'Number of Exits', 'Assembly occupancies with occupant load of 50-500 shall have at least 2 exits. Occupant load of 500-1000: at least 3 exits. Over 1000: at least 4 exits.', 'mandatory', '2-4 Exits', false),
(NULL, 'Fire Systems',    'RA 9514 § 10.3.4', 'Emergency Lighting', 'Emergency lighting shall be provided in all exit access, exits, and exit discharge paths. Illumination shall be not less than 10.8 lux measured at the floor level.', 'mandatory', '10.8 lux Min', false),
(NULL, 'Building Design', 'RA 9514 § 10.2.9', 'Exit Door Swing Direction', 'Exit doors in assembly occupancies shall swing in the direction of egress travel. Doors shall not reduce the required width of the exit access by more than 178 mm when fully open.', 'mandatory', 'Egress Direction', false);

-- Compliance Guidelines
INSERT INTO ComplianceGuideline (CmpG_ID, CmpG_Stage, CmpG_Description, CmpG_Status, CmpG_Order) VALUES
(1, 'Pre-Event Planning',           'Venue selection, capacity assessment, permit scoping',                              'complete', 1),
(2, 'Floor Plan Submission',        'Layout drafting, egress mapping, seating arrangement',                             'complete', 2),
(3, 'Fire Safety Systems Review',   'Extinguisher placement, alarm coverage, signage',                                  'progress', 3),
(4, 'Emergency Evacuation Plan',    'Staff briefing, assembly points, crowd flow simulation',                           'todo',     4),
(5, 'Final Sign-Off & Filing',      'Fire marshal inspection and permit issuance',                                      'todo',     5);

SELECT setval(pg_get_serial_sequence('complianceguideline', 'cmpg_id'), 5);

INSERT INTO GuidelineItem (CmpG_ID, CmpI_Text, CmpI_Done, CmpI_Order) VALUES
(1, 'Confirm venue occupancy classification with local fire marshal', true, 1),
(1, 'Calculate maximum occupant load for each zone',                 true, 2),
(2, 'Map all egress paths and confirm dead-end limits',              true, 1),
(2, 'Submit layout with dimensioned seating chart',                  true, 2),
(3, 'Verify extinguisher travel distance less than or equal to 23m', true,  1),
(3, 'Confirm illuminated exit signage at all doorways',              false, 2),
(3, 'Coordinate fire alarm zoning with venue engineer',              false, 3),
(4, 'Run crowd flow simulation for peak occupancy',                  false, 1),
(4, 'Designate and mark outdoor assembly points',                    false, 2),
(5, 'Schedule on-site inspection with local fire marshal',           false, 1),
(5, 'File signed compliance certificate with permit office',         false, 2);

-- Notifications
INSERT INTO Notification (Notif_ID, User_ID, Notif_Title, Notif_Type, Notif_Severity, Notif_Message, Notif_Action, Notif_ActionLink, Notif_ReadFlag) VALUES
(1, 1, 'Blocked Emergency Exit',    'critical', 'critical', 'Tech Summit 2026: Registration desk is blocking exit clearance zone.', 'View on Map', '/planner/projects/1/compliance', false),
(2, 1, 'Aisle Width Violation',     'warning',  'warning',  'Tech Summit 2026: Aisle width below 1.2m minimum between Tables 3 and 4.', 'Apply Auto Fix', '/planner/projects/1/compliance', false),
(3, 1, 'Fire Code Rule Updated',    'info',     'info',     'RA 9514 § 10.2.1 (Minimum Exit Width) has been updated to v2.', 'See Regulation', '/planner/regulations/fire-codes?article=1', true),
(4, 1, 'Simulation Completed',      'info',     'info',     'Medical Convention Expo: Flow simulation complete. View heatmap and analytics.', 'View Report', '/planner/projects/2/flow-analytics', true);

SELECT setval(pg_get_serial_sequence('notification', 'notif_id'), 4);
