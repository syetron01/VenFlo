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
2. **RA 9514 RIRR (2019 Revision)** — Revised Implementing Rules and Regulations, the operative administrative rules published by the Bureau of Fire Protection (BFP):
   - Official BFP repository: https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf
   - Operative chapters: Rule 10 ("Fire Safety Measure"), specifically Division 5 ("Means of Egress"), Division 6 ("Features of Fire Protection"), and Division 8 ("Places of Assembly").
3. **BFP Form BFP-QSF-FSED-061** — Fire Safety Inspection Checklist used by BFP inspectors. Referenced for inspection context and layout checks.
4. **Subordinate / Research References** — Simulation methodologies (Helbing's Social Force Model, RiMEA test scenarios) are research tools and do not constitute statutory requirements.

### 2.2 Per-Rule Verification Status

| Rule ID | Metric Name | Threshold | Legal Basis & Citation | Verification Status & Applicability Conditions |
|---|---|---|---|---|
| **fr1** | Exit_Width_Min | **0.71 m** statutory clear min<br>(0.91 m design threshold) | RA 9514 RIRR 2019 §10.2.5.3.B.1 | **Verified Statutory Minimum**: Clear opening < 0.71 m is a critical breach. Widths 0.71 m–0.91 m pass statutory minimum but trigger an advisory warning against VenFlo's 0.91 m design recommendation. Door leaves > 1.22 m trigger an advisory note requiring multi-leaf door verification (§10.2.5.3.B.1). |
| **fr2** | Aisle_Width_Min | **1.12 m** clear corridor/aisle | RA 9514 RIRR 2019 §10.2.8.2.B / §10.2.5.2.D | **Verified Statutory Minimum**: Enforced for corridors/aisles serving ≥ 50 persons. Gap < 1.12 m between overlapping furniture clusters is a critical breach. If no furniture is placed, reports `warn` ("Requires Verification — layout contains no placed assets to measure clear aisle path"). |
| **fr3** | Exit_Clearance_Min | **0.71 m** physical block<br>(1.5 m design buffer) | Statutory: RA 9514 RIRR 2019 §10.2.5.2.B / §10.2.5.3.B.1<br>Buffer: VenFlo Design Recommendation | **Split Evaluation**: Physical obstruction (`distance < 0.71 m`) in front of an exit door is a critical statutory breach. Distances from 0.71 m up to 1.5 m are reported as an advisory warning ("VenFlo Design Recommendation"), never as a statutory violation. |
| **fr4** | Occupant_Load_Factor | **0.65 m²/person** (concentrated)<br>1.40 m²/person (unconcentrated) | RA 9514 RIRR 2019 §10.2.8.1.A (Table 10.2.8.1) | **Verified Statutory Minimum**: Max capacity = Net Floor Area / factor. Exceeding max capacity is a critical breach. If project occupancy is missing or 0, reports `warn` ("Requires Verification — occupant load not configured"). |
| **fr5** | Travel_Dist_Max | **46.0 m** unsprinklered max<br>(61.0 m sprinklered; 30 m benchmark) | RA 9514 RIRR 2019 §10.2.8.2.C (Places of Assembly) | **Verified Statutory Threshold**: Measured travel distance > 46.0 m is a critical statutory fail. Measured distances 30.0 m–46.0 m trigger an advisory warning (within unsprinklered statutory limit, but exceeds conservative 30 m benchmark; requires on-site verification of automatic fire suppression). Distances ≤ 30.0 m pass. |
| **fr6** | Extinguisher_Spacing_Max | **15.0 m** outer ceiling walk distance | RA 9514 RIRR 2019 §10.2.6.9.G.2 (Tables 7 & 8) | **Verified Ceiling / Requires Field Verification**: Farthest floor point > 15.0 m or blocked doorway approach is a critical fail. When ≤ 15.0 m, reports `warn` ("Requires Verification") because equipment UL ratings (2-A/3-A/4-A, 5-B/10-B/40-B), hazard classification, and mounting heights cannot be digitally verified and require BFP field inspection. |
| **fr7** | DeadEnd_Corridor_Max | **6.0 m** max corridor depth | RA 9514 RIRR 2019 §10.2.5.2.E / §10.2.8.2.D | **Verified Statutory Limit / Requires Verification**: Maximum allowable dead-end corridor in assembly occupancies is 6.0 m. In single-room open-plan layouts without interior partitions, reports `warn` ("Requires Verification — corridor boundaries not modeled; verify partitions on site"). |
| **d1** | Number_of_Exits | **2** (1–499 occ)<br>**3** (500–1000 occ)<br>**4** (>1000 occ) | RA 9514 RIRR 2019 §10.2.8.2.A | **Verified Statutory Threshold**: Missing doors below required count is a critical breach. If occupancy is 0 or unconfigured, reports `warn` ("Requires Verification"). |
| **d2** | Exit_Separation | **≥ 1/2 diagonal** (unsprinklered)<br>≥ 1/3 diagonal (sprinklered) | RA 9514 RIRR 2019 §10.2.5.2.C | **Verified Statutory Threshold**: Separation < 1/3 diagonal fails critical. Separation between 1/3 and 1/2 diagonal reports `warn` ("Requires Verification — meets 1/3 diagonal for sprinklered buildings; requires verification of approved automatic suppression"). ≥ 1/2 diagonal passes. |
| **d3** | Seating_Row_Spacing | **0.83 m** row spacing<br>14 seats between aisles | RA 9514 RIRR 2019 §10.2.8.2.B | **Verified Standard / Advisory Warning**: Back-to-back seat spacing < 0.83 m triggers an advisory warning. |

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
| fr1 | Exit_Width_Min | ≥ | 0.71 m | 0.91 m | mandatory | RA 9514 RIRR §10.2.5.3.B.1 |
| fr2 | Aisle_Width_Min | ≥ | 1.12 m | 1.12 m | mandatory | RA 9514 RIRR §10.2.8.2.B |
| fr3 | Exit_Clearance_Min | ≥ | 0.71 m | 1.50 m | recommended | RA 9514 RIRR §10.2.5.2.B (statutory) / VenFlo Design Rec |
| fr4 | Occupant_Load_Factor | ≥ | 0.65 m²/p | 0.65 m²/p | mandatory | RA 9514 RIRR §10.2.8.1.A |
| fr5 | Travel_Dist_Max | ≤ | 46.0 m | 30.0 m | mandatory | RA 9514 RIRR §10.2.8.2.C |
| fr6 | Extinguisher_Spacing_Max | ≤ | 15.0 m | 10.0 m | mandatory | RA 9514 RIRR §10.2.6.9.G.2 |
| fr7 | DeadEnd_Corridor_Max | ≤ | 6.0 m | 6.0 m | recommended | RA 9514 RIRR §10.2.5.2.E |
| d1 | Number of Exits (derived) | ≥ | 2 / 3 / 4 | 2 / 3 / 4 | mandatory | RA 9514 RIRR §10.2.8.2.A |
| d2 | Exit Separation (derived) | ≥ | ½ diag (⅓ spk) | ½ diag | mandatory | RA 9514 RIRR §10.2.5.2.C |
| d3 | Seating Row Spacing (derived) | ≥ | 0.83 m | 0.83 m | recommended | RA 9514 RIRR §10.2.8.2.B |

## 5. Check Algorithms

Coordinates in meters. Door opening = segment on its wall centered at `position` with length `width`.

1. **fr1 Exit Width** —
   - If door width < 0.71 m: critical statutory violation.
   - If 0.71 m ≤ width < 0.91 m: advisory warning (meets statutory minimum, below 0.91 m design recommendation).
   - If width > 1.22 m: advisory warning (requires multi-leaf verification under §10.2.5.3.B.1).
   - If width ≥ 0.91 m: pass.
2. **fr2 Aisle Width** —
   - For every pair of placements that overlap on one axis and are separated on the other: if gap < 1.12 m, critical statutory breach.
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
   - Maximum allowable depth is 6.0 m under §10.2.5.2.E / §10.2.8.2.D.
   - In open-plan single rooms without interior walls, reports `warn` ("Requires Verification — corridor boundaries not modeled; verify partitions on site").
8. **d1 Number of Exits** —
   - If occupancy ≤ 0: reports `warn`.
   - If door count < required (2 for 1–499, 3 for 500–1000, 4 for >1000): critical breach under §10.2.8.2.A.
9. **d2 Exit Separation** —
   - If exit separation < 1/3 room diagonal: critical breach under §10.2.5.2.C.
   - If 1/3 diagonal ≤ separation < 1/2 diagonal: reports `warn` ("Requires Verification — meets 1/3 diagonal for sprinklered buildings; verify approved automatic suppression on site").
   - If separation ≥ 1/2 diagonal: pass.
10. **d3 Seating Rows** —
    - Clustered table/chair rows: back-to-back spacing < 0.83 m triggers advisory warning under §10.2.8.2.B.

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
   - Emergency egress lighting (minimum 10.8 lux) and illuminated EXIT signs (§10.2.5.11 / §10.2.5.12)
   - Panic hardware and door swing directions (§10.2.5.3.C)
   - Flame-spread ratings and fire-retardant certifications of draperies and interior finishes (§10.2.6.8)
   - Portable fire extinguisher hydrostatic test dates, gauge pressure, mounting heights, and valid BFP inspection tags (§10.2.6.9)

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
- RA 9514 2019 Revised Implementing Rules and Regulations (BFP official copy) — https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf
- Bureau of Fire Protection (BFP) Forms & Publications — https://bfp.gov.ph/downloads/
