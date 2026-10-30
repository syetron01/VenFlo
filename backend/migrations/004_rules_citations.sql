-- ============================================================================
-- VenFlo — Migration 004: Rule value & citation corrections
-- Aligns FireCodeRule rows with the verified RA 9514 RIRR 2019 figures
-- (see COMPLIANCE-ENGINE.md §2 and backend/reference/bfp_ra9514_rules.json).
-- ============================================================================

-- fr2: aisle/corridor minimum 1.2m -> 1.12m (RIRR 2019: 1120mm for >= 50 persons)
UPDATE firecoderule
SET frcode_value = 1.12,
    frcode_version = frcode_version + 1,
    frcode_description = 'Minimum corridor width serving 50 or more persons shall be not less than 1.12 meters (1120 mm). Source: RA 9514 RIRR 2019, Rule 10.'
WHERE frcode_metric = 'Aisle_Width_Min';

-- fr1: dual citation (legal min 0.71m clear opening; 0.915m standard egress width)
UPDATE firecoderule
SET frcode_description = 'Minimum clear door opening shall be not less than 0.71 meters (710 mm). The standard egress door width is 0.915 meters (915 mm) — VenFlo enforces the 915 mm standard as a conservative design practice. Source: RA 9514 RIRR 2019, Rule 10, Division 5.'
WHERE frcode_metric = 'Exit_Width_Min';

-- fr4: occupant load factors confirmed (0.65 / 1.40 / 0.28)
UPDATE firecoderule
SET frcode_description = 'Occupant load factors (RA 9514 RIRR 2019): concentrated use without fixed seats 0.65 sqm/person; less-concentrated use 1.40 sqm/person; standing/waiting 0.28 sqm/person. VenFlo enforces 0.65 sqm/person for assembly layouts.'
WHERE frcode_metric = 'Occupant_Load_Factor';

-- fr3: VenFlo design rule citation
UPDATE firecoderule
SET frcode_compliancelevel = 'recommended',
    frcode_description = 'Exit access shall remain unobstructed at all times (RA 9514 RIRR 2019, Rule 10 sec 10.2.5.2). VenFlo design rule: keep a 1.5-meter clearance zone free of obstructions around every exit door.'
WHERE frcode_metric = 'Exit_Clearance_Min';

-- fr5: RIRR citation
UPDATE firecoderule
SET frcode_description = 'Exits shall be arranged so that travel distance to the nearest exit does not exceed 30 meters. Source: RA 9514 RIRR 2019, sec 10.2.5.'
WHERE frcode_metric = 'Travel_Dist_Max';

-- fr6: RIRR citation
UPDATE firecoderule
SET frcode_description = 'Portable fire extinguishers shall be located so travel distance does not exceed limits in RA 9514 RIRR 2019 §10.2.6.9.G.2 Tables 7-8 (15m Class A outer ceiling / 10m strict Class B). Hazard classification and extinguisher ratings require physical verification.'
WHERE frcode_metric = 'Extinguisher_Spacing_Max';

-- fr7: RIRR citation
UPDATE firecoderule
SET frcode_section = 'RA 9514 RIRR 2019 § 10.2.5.2.E',
    frcode_description = 'Dead-end corridors shall not exceed 6.0 meters in depth. Source: RA 9514 RIRR 2019, Rule 10, Division 5, Section 10.2.5.2.E & Division 8, Section 10.2.8.2.D.'
WHERE frcode_metric = 'DeadEnd_Corridor_Max';
