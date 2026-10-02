-- Correct the fire-extinguisher travel-distance rule to RA 9514 RIRR 2019.
--
-- Audit result: the seeded 23 m figure is the NFPA 10 (US) Class A convention
-- and appears in the RIRR only for consumer-fireworks retail (CFRS) facilities
-- (Sec. 10.2.6.9-adjacent fireworks provisions). The portable-extinguisher
-- division is Sec. 10.2.6.9, whose Tables 7-8 scale the requirement by hazard
-- class and rating:
--
--   Class A  low / moderate / high : 15 / 12 / 10 m at 2-A / 3-A / 4-A
--                                    (200 / 100 / 75 sqm per unit)
--   Class B  all hazard classes    : 10 m at 5-B / 10-B / 40-B
--                                    (200 / 100 / 75 sqm per unit)
--   Higher-rated units are permitted up to 15 m. Class D: 15 m from hazard.
--
-- VenFlo records neither the hazard class nor the extinguisher rating, so the
-- engine enforces the 15 m outer ceiling as the only hard limit, uses 10 m as
-- the placement target, and reports everything else as a warning with the
-- limitation named. The old metric keeps its key (the assistant, landing page
-- and references join on it); its value and citation are corrected here.

UPDATE FireCodeRule SET
    Frcode_Value = 15.0,
    Frcode_Title = 'Fire Extinguisher Travel Distance — RIRR Outer Ceiling',
    Frcode_Section = 'RA 9514 RIRR 2019 §10.2.6.9.G.2 (Tables 7-8)',
    Frcode_Description = 'RIRR 2019 Table 7 (Class A) requires 15/12/10 m at low/moderate/high hazard (2-A/3-A/4-A, 200/100/75 sqm per unit); Table 8 (Class B) is 10 m at every hazard (5-B/10-B/40-B, 200/100/75 sqm per unit); higher-rated units are permitted up to 15 m. VenFlo records neither the hazard class nor the extinguisher rating, so 15 m is enforced only as the outer ceiling every row allows: beyond it the layout fails; within it the check warns and lists the limits that were not evaluated. The previous 23 m figure was the NFPA 10 (US) Class A convention and is not the assembly-occupancy requirement.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Extinguisher_Spacing_Max';

INSERT INTO FireCodeRule (
    Frcode_Category, Frcode_Section, Frcode_Title, Frcode_Metric,
    Frcode_Value, Frcode_Unit, Frcode_Operator, Frcode_Description,
    Frcode_ComplianceLevel, Frcode_Version, Frcode_UpdatedBy
)
SELECT
    'Fire Systems',
    'RA 9514 RIRR 2019 §10.2.6.9.G.2 (Tables 7-8)',
    'Fire Extinguisher Travel Distance — Strict Limit',
    'Extinguisher_Travel_Strict_Max',
    10.0, 'meters', '<=',
    'Strictest RIRR 2019 travel limit: 10 m for high-hazard Class A (4-A, 75 sqm/unit) and every Class B row (5-B/10-B/40-B, 200/100/75 sqm per unit). Used as the coverage target for Auto Arrange and Auto Resolve, and reported as the unverified band when the hazard class or rating is unknown.',
    'mandatory', 1,
    (SELECT Frcode_UpdatedBy FROM FireCodeRule
     WHERE Frcode_Metric = 'Extinguisher_Spacing_Max' LIMIT 1)
WHERE NOT EXISTS (
    SELECT 1 FROM FireCodeRule WHERE Frcode_Metric = 'Extinguisher_Travel_Strict_Max'
);

-- The reference article moves from "pending verification" to "partly
-- verified": the RIRR text is now confirmed, but the hazard-dependent values
-- cannot be applied without data VenFlo does not record.
UPDATE FireCodeArticle SET
    FrcA_Verification = 'partial',
    FrcA_RuleTag = '10–15 m (hazard-dependent)',
    FrcA_PlainText = 'Portable extinguishers shall be sited so that travel distance from any point on the floor to the nearest unit does not exceed the limit for the hazard class. RA 9514 RIRR 2019 §10.2.6.9.G.2 Tables 7-8: Class A low/moderate/high = 15/12/10 m at 2-A/3-A/4-A and 200/100/75 sqm per unit; Class B = 10 m at every hazard (5-B/10-B/40-B); higher-rated units are permitted up to 15 m; Class D = 15 m from the hazard. VenFlo does not record the hazard class or extinguisher rating, so it enforces only the 15 m outer ceiling as a hard limit and reports the rest as a limitation.',
    FrcA_HowChecked = 'VenFlo seeds a walkable distance field at each placed extinguisher and reports the worst-served floor point plus any uncovered area. It flags any unit in a door opening or its approach and any unit with no walkable route. Because the hazard class and rating are not recorded, a result within the 15 m ceiling is reported as a warning listing the limits that were not evaluated — never as a flat pass. A layout with no extinguishers placed is a failing check.'
WHERE FrcA_Title = 'Fire Extinguisher Placement';
