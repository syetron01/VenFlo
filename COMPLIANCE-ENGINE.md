# VenFlo — Compliance Engine Reference

The authoritative specification for VenFlo's **Regulatory Logic Layer** (Constraint Analysis module). Every rule the engine enforces, its statutory legal basis under Republic Act No. 9514 and the 2019 Revised Implementing Rules and Regulations (RIRR), how it is computed, its verification status, and how the UI consumes it.

## 1. Purpose & Principles

- **RA 9514 as the Sole Legal Basis.** Republic Act No. 9514 (Fire Code of the Philippines of 2008) is the sole statutory authority for VenFlo's compliance verdicts. The 2019 Revised Implementing Rules and Regulations (RIRR) promulgated by the Bureau of Fire Protection (BFP) represent the administrative implementation of RA 9514, not an independent law.
- **No Independent Authority for External Codes.** External standards such as NFPA 101 (Life Safety Code) or NFPA 170 do not serve as independent legal grounds for compliance in VenFlo. Where technical guidelines or BFP inspection forms reference international practices, they are strictly subordinate to RA 9514 and the 2019 RIRR.
- **Simulation and Research Separation.** Crowd simulation models (Social Force Model, RiMEA validation benchmarks, ASET/RSET calculations) are engineering research tools and are kept strictly distinct from statutory compliance checks.
- **Deterministic and Explainable.** VenFlo v1 is a deterministic rule-based engine. Every violation records the rule breached, the measured value, the statutory or recommended threshold, the exact RA 9514 / RIRR citation, and the verification status.
- **Rule Values are Data, Not Code.** Thresholds are stored in the `FireCodeRule` table and can be administered via Fire Code Rules Management with full versioning and rollback capability.
- **Statutory Rules vs. Design Recommendations.** Verified statutory mandates (e.g., minimum 0.71 m clear door opening, 46 m unsprinklered travel distance, physical door obstruction) trigger critical breaches. VenFlo engineering best practices (e.g., 0.91 m recommended door width, 1.5 m exit clearance buffer zone) are reported strictly as advisory design recommendations, never as statutory violations.
- **Missing Inputs Require Verification.** Where layout parameters cannot establish full applicability (such as unplaced furniture for aisle width, missing occupancy, fire sprinkler coverage for exit separation, or physical equipment ratings for extinguishers), the engine reports `warn` ("Requires Verification") rather than a flat pass or fail.
- **Preliminary Check, Not Certification.** VenFlo outputs are preliminary layout checks against the specific RA 9514 provisions evaluated. They do not constitute official BFP inspection, approval, certification, or filing.

## 2. Regulatory Authority & Citations

### 2.1 Citation Chain

1. **Republic Act No. 9514** — "An Act Establishing a Comprehensive Fire Code of the Philippines," signed December 19, 2008. Sole statutory legal basis.
2. **RA 9514 RIRR (2019 Revision)** — Revised Implementing Rules and Regulations (official 448-page publication), the operative administrative rules published by the Bureau of Fire Protection (BFP):
   - Official BFP repository: https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/
   - Bundled official copy: `backend/reference/ra-9514-rirr-2019.pdf` (served at `/kb/source-documents/ra-9514`)
   - Operative chapters: Rule 9 ("Enforcement and Administration of Fire Safety Measures") and Rule 10 ("Fire Safety Measures"), specifically Chapter 2, Division 2 ("General Requirements"), Division 3 ("Classification of Occupancy"), Division 5 ("Means of Egress"), Division 6 ("Features of Fire Protection"), and Division 8 ("Places of Assembly").
3. **BFP Form BFP-QSF-FSED-061** — Fire Safety Inspection Checklist used by BFP inspectors. Referenced for inspection context and layout checks.
4. **Subordinate / Research References** — Simulation methodologies (Helbing's Social Force Model, RiMEA test scenarios) are research tools and do not constitute statutory requirements.

### 2.2 Per-Rule Verification Status

| Rule ID | Metric Name | Threshold | Legal Basis & Citation | Verification Status & Applicability Conditions |
|---|---|---|---|---|
| **fr1** | Exit_Width_Min | **0.71 m** statutory clear min<br>(0.91 m design threshold; 1.22 m max leaf) | RA 9514 RIRR 2019 §10.2.5.3 para E.1–E.2; §10.2.5.2 para F | **Verified Statutory Minimum**: Clear opening < 0.71 m is a critical breach. Widths 0.71 m–0.91 m pass statutory door clear minimum but trigger an advisory warning against VenFlo's 0.91 m recommended threshold. Door leaves > 1.22 m trigger an advisory note requiring multi-leaf door verification (§10.2.5.3 para E.2). |
| **fr2** | Aisle_Width_Min | **1.12 m** corridor (≥ 50 occ)<br>**0.915 m** general (< 50 occ) | RA 9514 RIRR 2019 §10.2.8.2 para D; §10.2.5.2 para F; §10.2.8.2 para H.2 | **Verified Statutory Minimum**: Exit access corridor serving ≥ 50 persons must be ≥ 1.12 m; general means of egress minimum is 0.915 m (< 50 persons). Gap below threshold between overlapping furniture clusters is a critical breach. If no furniture is placed, reports `warn`. |
| **fr3** | Exit_Clearance_Min | **0.71 m** physical block<br>**Leaf width** landing zone | RA 9514 RIRR 2019 Rule 10, Div. 2, para 4; §10.2.5.2 para H.1; §10.2.5.3 para E.1, E.3 | **Verified Statutory Rule**: Physical obstruction (`distance < 0.71 m`) in front of an exit door is a critical breach. Intrusions inside the doorway landing (`0.71 m <= d < door_width`) trigger a `warn` per §10.2.5.3 para E.3. |
| **fr4** | Occupant_Load_Factor | **0.65 m²/person** net (concentrated)<br>1.40 m²/person net (less concentrated) | RA 9514 RIRR 2019 §10.2.8.1 paras 1–3 | **Verified Statutory Minimum**: Max capacity = Net Floor Area / factor. Exceeding max capacity is a critical breach. If project occupancy is missing or 0, reports `warn`. VenFlo uses internal keys `A-1`/`A-2` for these two RIRR 2019 assembly categories. |
| **fr5** | Travel_Dist_Max | **46.0 m** unsprinklered max<br>(61.0 m sprinklered) | RA 9514 RIRR 2019 §10.2.8.2 para E; §10.2.5.2 para J | **Verified Statutory Threshold**: Measured travel distance > 46.0 m is a critical statutory fail (61.0 m applies only with approved, supervised automatic sprinkler protection). Distances ≤ 46.0 m pass. |
| **fr6** | Extinguisher_Spacing_Max | **15.0 m** outer ceiling walk distance | RA 9514 RIRR 2019 §10.2.6.9 para G.2 (Tables 7 & 8) & para E | **Verified Ceiling / Requires Field Verification**: Farthest floor point > 15.0 m or blocked doorway approach is a critical fail. When ≤ 15.0 m, reports `warn` ("Requires Verification") because equipment ratings (2-A/3-A/4-A, 5-B/10-B/40-B), hazard classification, and mounting heights (§10.2.6.9 para E.9) require BFP field inspection. |
| **fr7** | DeadEnd_Corridor_Max | **6.0 m** corridor / **6.1 m** assembly aisle | RA 9514 RIRR 2019 §10.2.5.2 para I; §10.2.8.2 para H.2.d | **Verified Statutory Limit / Requires Verification**: Maximum allowable dead-end corridor/pocket is 6.0 m (and 6.1 m for assembly dead-end aisles). In single-room open-plan layouts without interior partitions, reports `warn`. |
| **d1** | Number_of_Exits | **2** (≤ 500 occ)<br>**3** (501–1,000 occ)<br>**4** (> 1,000 occ) | RA 9514 RIRR 2019 §10.2.8.2 para B & §10.2.5.2 para G | **Verified Statutory Threshold**: Missing doors below required count is a critical breach. If occupancy is 0 or unconfigured, reports `warn`. |
| **d2** | Exit_Separation | **≥ 1/2 diagonal** (unsprinklered)<br>≥ 1/3 diagonal (sprinklered) | RA 9514 RIRR 2019 §10.2.5.2 para H.4 (b, c, e) | **Verified Statutory Threshold**: Straight-line distance between the **nearest edges** of exit door openings. Separation < 1/3 diagonal fails critical; 1/3 to < 1/2 diagonal reports `warn` (requires verification of approved, supervised automatic sprinkler system); ≥ 1/2 diagonal passes. For 3+ exits, at least two must comply. |
| **d3** | Seating_Row_Spacing | **0.305 m** (305 mm) clear aisle accessway | RA 9514 RIRR 2019 §10.2.8.2 para H.1.a | **Verified Statutory Minimum / Advisory Warning**: Clear front-to-back aisle accessway between seating rows < 0.305 m (305 mm) triggers a warning (+7.6 mm per seat over 14 up to 560 mm max; verify seat counts on site). |
| **d4** | Egress_Capacity_Min | **5.0 mm/person** combined; **1/2** main exit, **2/3** other exits | RA 9514 RIRR 2019 §10.2.5.2 para C (Table 1) & §10.2.8.2 para C.1–C.2 | **Verified Statutory Capacity**: Combined clear exit width must be ≥ `occupancy × 5.0 mm`; largest/main exit ≥ 1/2 occupant load; remaining exits ≥ 2/3 occupant load. Shortfalls emit critical breaches. |
| **d5** | Exit_Door_Swing | **Outward** swing (≥ 50 persons) | RA 9514 RIRR 2019 §10.2.5.3 para B.1 | **Verified Statutory Requirement**: Any exit/entrance door configured `inward` for ≥ 50 persons emits a critical breach; doors missing swing metadata report `warn` for on-site verification. |
| **d6** | Fire_Protection_Triggers | **>300** FDAS/Sprinklers; **≥150** live/dance; **>1,394 m²** exhibit; **>1,000** standpipes | RA 9514 RIRR 2019 §10.2.8.8 (D.1, E), §10.2.8.15 para C, §10.2.6.8 para B.1 | **Dynamic Statutory Advisories**: Flags `warn` and populates the Audit PDF with specific MEP fire protection systems triggered by the project's occupant load and floor area. |

Reference dataset with per-value citations: `backend/reference/bfp_ra9514_rules.json`.

## 3. Engine Inputs

| Input | Source |
|---|---|
| Room dimensions | `Proj_CustomDimensions` (width/height) → venue type template (`Vntyp_Dimensions`) → 20×15 m default fallback |
| Doors / openings | `Proj_CustomDimensions.doors` / `.windows`, else venue template `Vntyp_StructuralData.doors` / `.windows` |
| Structural columns | `Vntyp_StructuralData.columns` (or `Proj_CustomDimensions.columns`); blocking obstacles in path clearance |
| Boundary | `Vntyp_StructuralData.boundary`; bounding rectangle measured for path and travel algorithms |
| Geometry source | `summary.geometry_source` = `project` / `template` / `default`; defaults require on-site verification |
| Placements | `AssetPlacement` joined to `Asset` (dimensions, category, name) |
| Occupancy | `Proj_Occupancy` |
| Rules | `FireCodeRule` where `Frcode_IsActive` |

## 4. Rule Set

| ID | Metric | Op | Statutory Threshold | Design Threshold | Level | Legal Basis |
|---|---|---|---|---|---|---|
| fr1 | Exit_Width_Min | ≥ | 0.71 m (≤ 1.22 m leaf) | 0.91 m | mandatory | RA 9514 RIRR 2019 §10.2.5.3 para E |
| fr2 | Aisle_Width_Min | ≥ | 1.12 m (≥50) / 0.915 m (<50) | 1.12 m | mandatory | RA 9514 RIRR 2019 §10.2.8.2 para D / §10.2.5.2 para F |
| fr3 | Exit_Clearance_Min | ≥ | 0.71 m | 1.50 m | recommended | RA 9514 RIRR 2019 Div. 2 para 4 & §10.2.5.2 para H.1 / VenFlo Design Rec |
| fr4 | Occupant_Load_Factor | ≥ | 0.65 / 1.40 m²/p net | 0.65 / 1.40 m²/p | mandatory | RA 9514 RIRR 2019 §10.2.8.1 paras 1–2 |
| fr5 | Travel_Dist_Max | ≤ | 46.0 m (61.0 m spk) | 30.0 m | mandatory | RA 9514 RIRR 2019 §10.2.8.2 para E |
| fr6 | Extinguisher_Spacing_Max | ≤ | 15.0 m | 10.0 m | mandatory | RA 9514 RIRR 2019 §10.2.6.9 para G.2 (Tables 7–8) |
| fr7 | DeadEnd_Corridor_Max | ≤ | 6.0 m (6.1 m aisle) | 6.0 m | mandatory | RA 9514 RIRR 2019 §10.2.5.2 para I / §10.2.8.2 para H.2.d |
| d1 | Number of Exits (derived) | ≥ | 2 (≤500) / 3 (501–1000) / 4 (>1000) | 2 / 3 / 4 | mandatory | RA 9514 RIRR 2019 §10.2.8.2 para B & §10.2.5.2 para G |
| d2 | Exit Separation (derived) | ≥ | ½ diag (⅓ spk, nearest edges) | ½ diag | mandatory | RA 9514 RIRR 2019 §10.2.5.2 para H.4 |
| d3 | Seating Row Spacing (derived) | ≥ | 0.305 m clear | 0.305 m | mandatory (advisory finding in v1) | RA 9514 RIRR 2019 §10.2.8.2 para H.1.a |

## 5. Check Algorithms

Coordinates in meters. Door opening = segment on its wall centered at `position` with length `width`.

1. **fr1 Exit Width** —
   - If door width < 0.71 m: critical statutory violation.
   - If 0.71 m ≤ width < 0.91 m: advisory warning (meets statutory minimum, below 0.91 m design recommendation).
   - If width > 1.22 m: advisory warning (requires multi-leaf verification under §10.2.5.3.B.1).
   - If width ≥ 0.91 m: pass.
2. **fr2 Aisle Width** —
   - For every pair of placements that overlap on one axis and are separated on the other: if gap < 1.12 m, critical statutory breach.
   - Seat-to-seat pairs are excluded: the 305 mm clear accessway between rows of seating is d3's scope (§10.2.8.2 para H.1.a), not a 1.12 m egress aisle. Tables, structures and seat-to-table pairs remain measured here.
   - If no furniture is placed on the canvas: reports `warn` ("Requires Verification — no furniture placed to evaluate aisle clearances").
3. **fr3 Exit Clearance** —
   - Distance from placement bounding box to door segment `d < 0.71 m`: critical statutory breach (physical exit obstruction under §10.2.5.2.B / §10.2.5.3.B.1).
   - Distance `0.71 m ≤ d < 1.5 m`: advisory warning ("VenFlo Design Recommendation: Maintain 1.5 m clearance buffer").
   - Distance ≥ 1.5 m: pass.
4. **fr4 Occupant Load** —
   - If project occupancy is missing or ≤ 0: reports `warn` ("Requires Verification — occupant load not configured").
   - If occupancy > floor_area / 0.65: critical statutory breach under §10.2.8.1.A.
   - Otherwise pass.
5. **fr5 Travel Distance** —
   - Distance from farthest room corner to nearest exit door:
   - If max travel > 46.0 m: critical statutory breach under §10.2.8.2.C.
   - If 30.0 m < max travel ≤ 46.0 m: advisory warning (within unsprinklered statutory limit, exceeds conservative 30 m benchmark; requires on-site verification of automatic fire suppression).
   - If max travel ≤ 30.0 m: pass.
6. **fr6 Extinguisher Placement** —
   - If 0 units placed: critical breach.
   - If unit overlaps door opening or approach: critical breach.
   - If farthest floor point > 15.0 m outer ceiling: critical breach.
   - If all floor points ≤ 15.0 m: reports `warn` ("Requires Verification — walk distance within 15 m outer ceiling, but physical equipment ratings (UL 2-A/4-A), hazard class, and mounting heights require on-site BFP verification").
7. **fr7 Dead-End Corridor** —
   - Maximum allowable depth is 6.0 m under §10.2.5.2 para I (assembly dead-end aisles 6.1 m under §10.2.8.2 para H.2.d).
   - The walkable floor is thinned to a skeleton; each endpoint is a pocket tip. A tip's depth is its walking distance to the nearest opening — free half-width > 2.5 m, or within 1.5 m of a designated exit. Tips in passages narrower than 0.7 m are ignored, and tips within 2 m are one pocket.
   - Any pocket deeper than the rule value: critical statutory breach pinned at the tip (warning when the rule row is configured as recommended).
   - No exit door, or the rule is not configured: reports `warn`. Multi-room layouts: `not_evaluated`.
8. **d1 Number of Exits** —
   - If occupancy ≤ 0: reports `warn`.
   - If door count < required (2 for 1–499, 3 for 500–1000, 4 for >1000): critical breach under §10.2.8.2.A.
9. **d2 Exit Separation** —
   - If exit separation < 1/3 room diagonal: critical breach under §10.2.5.2.C.
   - If 1/3 diagonal ≤ separation < 1/2 diagonal: reports `warn` ("Requires Verification — meets 1/3 diagonal for sprinklered buildings; verify approved automatic suppression on site").
   - If separation ≥ 1/2 diagonal: pass.
10. **d3 Seating Rows** —
    - Row membership comes from the Admin's Simulation behavior (`Asset_BehaviorRules`): a `seating` role or declared seats makes an asset a seat, unless its name identifies a table (seats around a table stay on fr2's aisle rule). Explicit `barrier`/`queue`/`dwell`/`attract` roles are not seats. Assets without behavior rules fall back to chair/seat/bench/pew/sofa/couch/armchair/settee/stool name tokens.
    - Footprints are normalised for 0°/90°/180°/270° rotation and grouped by centre within 0.25 m; the clear front-to-back gap below 305 mm triggers an advisory warning under §10.2.8.2 para H.1.a.
    - v1 evaluates only the 305 mm base dimension, not the +7.6 mm per seat over 14 (up to 560 mm) escalation.

## 6. Severity & Scoring

- Statutory breaches → `critical`
- Design recommendations & unverified conditions → `warning` / `warn`
- Score = `100 − (critical × 15 + warning × 5)`, clamped to `[0, 100]`

## 7. Preliminary RA 9514 Compliance Report (PDF)

The endpoint `GET /compliance/projects/{id}/audit` generates a downloadable PDF titled **PRELIMINARY FIRE SAFETY COMPLIANCE REPORT (RA 9514)** (`Preliminary-RA9514-Report-<Project>.pdf`).

### Required Report Elements:
1. **Pre-Inspection Advisory Banner**: Prominently states that this document is a preliminary digital layout check against the specific RA 9514 provisions VenFlo evaluates. It is NOT an official Bureau of Fire Protection (BFP) inspection, certificate, or filing.
2. **Evaluated Scope & Measured Values**: Lists exact dimensions, measured travel distances, door clear widths, and exit separation.
3. **Statutory Findings & Design Recommendations**: Clearly segregates critical statutory breaches from advisory design recommendations.
4. **Baseline Assumptions**: Records unmodeled conditions (assumes single-story indoor venue, dry conditions, unobstructed overhead clearance).
5. **Statutory Requirements Requiring Field Verification**: Explicitly details items that cannot be verified by 2D geometry and require physical BFP inspection:
   - Fire detection and alarm system (FDAS) audibility and pull stations (§10.2.6.6)
   - Automatic sprinkler coverage, hydraulic design, and riser valves (§10.2.6.7)
   - Emergency egress lighting (minimum 10.7 lux for 1.5 hours), illuminated EXIT signs, and posted evacuation plans (§10.2.5.11 / §10.2.5.12 / §10.2.5.13)
   - Door swing directions (outward for ≥ 50 persons, max 178 mm projection) and panic hardware (§10.2.5.3 paras B & F; §10.2.8.2 para G)
   - Interior finish flame-spread ratings (Class A in egress/assembly) and flame-retardant certifications of draperies and decorative materials (§10.2.8.8 para B, §10.2.6.4, §10.2.8.5 & §10.2.8.7)
   - Portable fire extinguisher hydrostatic test dates, gauge pressure, mounting heights (§10.2.6.9 para E.9), and valid BFP inspection tags (§10.2.6.9)

## 8. Data Flow

| Endpoint | Contract |
|---|---|
| `POST /compliance/projects/{id}/check` | Run engine; replace violation set; return violations + summary |
| `GET /compliance/projects/{id}/violations` | Current violations |
| `PATCH /compliance/violations/{id}/resolve` | Mark violation resolved |
| `POST /compliance/projects/{id}/nlp-query` | Rule-grounded Gemini / regex answers citing RA 9514 and 2019 RIRR |
| `GET /compliance/projects/{id}/audit` | Download Preliminary RA 9514 Compliance Report (PDF) |

## Sources

- Republic Act No. 9514 (Fire Code of the Philippines of 2008) — https://lawphil.net/statutes/repacts/ra2008/ra_9514_2008.html
- RA 9514 2019 Revised Implementing Rules and Regulations (official BFP page & 448-page PDF) — https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/
- Bureau of Fire Protection (BFP) Forms & Publications — https://bfp.gov.ph/downloads/
