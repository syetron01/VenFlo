-- ============================================================================
-- VenFlo — Migration 027: Align Compliance System with RA 9514 and 2019 RIRR
--
-- Statutory Legal Basis: Republic Act No. 9514 (Fire Code of the Philippines)
-- Implementing Regulation: RA 9514 Revised Implementing Rules and Regulations (RIRR 2019)
--
-- 1. Remove NFPA 101 as an independent legal basis. Dead-end corridor limit
--    is governed directly by RA 9514 RIRR 2019 Rule 10, §10.2.5.2.E & §10.2.8.2.D.
-- 2. Clarify Exit Clearance (1.5 m) as a VenFlo Design Recommendation
--    (compliance level: 'recommended', not statutory 'mandatory'), derived from
--    the general unobstructed exit access mandate of RA 9514 RIRR §10.2.5.2.B.
-- 3. Update Exit Width to cite RA 9514 RIRR §10.2.5.3.B.1 (0.71 m statutory
--    minimum clear opening; 0.915 m standard egress width).
-- 4. Update Travel Distance to cite RA 9514 RIRR §10.2.8.2.C (46 m unsprinklered
--    assembly / 61 m sprinklered assembly; 30 m conservative design benchmark).
-- 5. Update Extinguisher Spacing to clarify RA 9514 RIRR §10.2.6.9.G.2 Tables 7-8.
-- ============================================================================

-- 1. fr7 Dead-End Corridor Limit: replace NFPA 101 with RA 9514 RIRR 2019
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.5.2.E',
    Frcode_Description = 'Dead-end corridors shall not exceed 6.0 meters in depth. Source: RA 9514 RIRR 2019, Rule 10, Division 5, Section 10.2.5.2.E & Division 8, Section 10.2.8.2.D.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'DeadEnd_Corridor_Max';

-- 2. fr3 Exit Clearance Zone: VenFlo design recommendation
UPDATE FireCodeRule
SET Frcode_ComplianceLevel = 'recommended',
    Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.5.2.B',
    Frcode_Title = 'Exit Clearance Zone (VenFlo Design Recommendation)',
    Frcode_Description = 'Means of egress and access to exits shall remain unobstructed at all times (RA 9514 RIRR 2019, Rule 10, Section 10.2.5.2.B). VenFlo Design Recommendation: maintain a 1.5-meter clearance zone free of furniture and temporary equipment around exit doors.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Exit_Clearance_Min';

-- 3. fr1 Exit Width: statutory 0.71 m minimum clear opening / 0.915 m standard design
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.5.3.B.1',
    Frcode_Description = 'Minimum statutory clear door opening shall be not less than 0.71 meters (710 mm) measured at 90 degrees open. The standard egress door width is 0.915 meters (915 mm) — enforced by VenFlo as an architectural design recommendation. Single door leaves shall not exceed 1.22 meters (1220 mm). Source: RA 9514 RIRR 2019, Rule 10, Division 5, Section 10.2.5.3.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Exit_Width_Min';

-- 4. fr5 Travel Distance: 46 m unsprinklered / 61 m sprinklered / 30 m design benchmark
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.8.2.C',
    Frcode_Description = 'Travel distance to the nearest exit in assembly occupancies shall not exceed 46 meters without an automatic fire suppression system, or 61 meters with an approved automatic sprinkler system (RA 9514 RIRR 2019 §10.2.8.2.C). VenFlo evaluates a conservative 30-meter design guideline (Section 10.2.5.2 single-exit benchmark).',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Travel_Dist_Max';

-- 5. fr6 Extinguisher Spacing
UPDATE FireCodeRule
SET Frcode_Section = 'RA 9514 RIRR 2019 § 10.2.6.9.G.2 (Tables 7-8)',
    Frcode_Description = 'Portable fire extinguishers shall be located so travel distance does not exceed limits in RIRR 2019 Tables 7-8 (Class A: 15/12/10 m at 2-A/3-A/4-A; Class B: 10 m at 5-B/10-B/40-B; outer ceiling 15 m). Because hazard classification and equipment ratings are not recorded in layout data, coverage within 15 m requires physical verification by BFP or domain expert.',
    Frcode_Version = Frcode_Version + 1,
    Frcode_UpdatedAt = NOW()
WHERE Frcode_Metric = 'Extinguisher_Spacing_Max';

-- 6. Knowledge Base Articles updates
UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.2.E',
    FrcA_SourceUrl = 'https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf',
    FrcA_PlainText = 'A dead-end corridor — a corridor offering only one direction of egress travel — shall not exceed 6.0 meters in depth (RA 9514 RIRR 2019 Rule 10, Division 5, Section 10.2.5.2.E & Division 8, Section 10.2.8.2.D). In single-room layout models without defined corridors, corridor geometry is absent; on-site corridor dead-ends require physical verification if partitions or tunnels are erected.'
WHERE FrcA_Title = 'Dead-End Corridor Limit';

UPDATE FireCodeArticle
SET FrcA_Compliance = 'recommended',
    FrcA_Verification = 'design-rule',
    FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.5.2.B',
    FrcA_PlainText = 'Exit access shall remain unobstructed at all times (RA 9514 RIRR 2019 Rule 10, Section 10.2.5.2.B). VenFlo applies a 1.5-meter clearance zone around exit doors as an in-house design recommendation. Direct physical blockage of a doorway is a statutory violation; keeping the 1.5 m buffer clear is an advisory design recommendation.'
WHERE FrcA_Title = 'Exit Clearance Zone';

UPDATE FireCodeArticle
SET FrcA_Section = 'RA 9514 RIRR 2019 § 10.2.8.2.C',
    FrcA_PlainText = 'Travel distance from any occupiable point to the nearest exit in an assembly space shall not exceed 46 meters without sprinkler protection, or 61 meters in buildings protected by an approved automatic sprinkler system (RA 9514 RIRR 2019 § 10.2.8.2.C). Travel distance is measured along the actual walking path. VenFlo applies a 30-meter conservative design guideline; venues exceeding 30 meters require verification of building sprinkler protection.'
WHERE FrcA_Title = 'Maximum Travel Distance';

UPDATE FireCodeArticle
SET FrcA_SourceUrl = 'https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf'
WHERE FrcA_SourceUrl IS NULL OR FrcA_SourceUrl LIKE '%nfpa%';
