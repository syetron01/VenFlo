# VenFlo — Compliance Engine Reference

The authoritative specification for VenFlo's **Regulatory Logic Layer** (Constraint Analysis module). Every rule the engine enforces, where its number comes from, how it is computed, and how the UI consumes it.

## 1. Purpose & Principles

- **Deterministic and explainable.** VenFlo v1 is a rule-based engine — not machine learning. Every violation names the rule it breached, the measured value, the required value, and the legal citation. (KB: "v1 is rule-based, not ML".)
- **Rule values are data, not code.** All thresholds live in the `FireCodeRule` table and are editable by Administrators (Fire Code Rules Management, with versioning and rollback). Correcting a citation or value is a data change.
- **Every violation is cited.** Violations store the rule's RA 9514 / NFPA section and plain-language description for the planner and for BFP audit reports.

## 2. Regulatory Authority & Citations

### 2.1 Citation chain

1. **Republic Act No. 9514** — "An Act Establishing a Comprehensive Fire Code of the Philippines," signed December 19, 2008.
2. **RA 9514 RIRR 2019** — Revised Implementing Rules and Regulations (2019 revision), the current operative regulations. Official copy published by the Bureau of Fire Protection:
   - https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf
3. **BFP Form BFP-QSF-FSED-061** — Fire Safety Inspection Checklist, the official form used by BFP fire safety inspectors (evacuation signage dimensions, inspection items). Available via https://bfp.gov.ph/downloads/
4. **NFPA 101 (Life Safety Code)** and **NFPA 170 (Fire Safety Symbols)** — referenced by the BFP form for evacuation-diagram conventions and secondary assembly rules.

### 2.2 Per-rule verification status

| Rule | VenFlo value | Source figure | Status | Citation |
|---|---|---|---|---|
| fr1 Exit Width Min | 0.91 m | 915 mm standard egress width (legal minimum clear opening: 710 mm) | ⚠️ PARTIAL — VenFlo enforces the 915 mm standard as a conservative design practice | RIRR 2019, Rule 10 — Means of Egress, Division 5 |
| fr2 Aisle / Corridor Width Min | **1.12 m** | 1120 mm minimum corridor width serving ≥ 50 persons | ✅ CONFIRMED | RIRR 2019, Rule 10 (user source: PDF 3 Slide 6) |
| fr3 Exit Clearance Min | 1.5 m | VenFlo design rule (keep egress path zone unobstructed) | ⚠️ VENFLO DESIGN RULE — conservative operating rule, not a code literal | RA 9514 general egress-access obstruction prohibition (RIRR Rule 10, §10.2.5.2 access must remain unobstructed) |
| fr4 Occupant Load Factor | 0.65 m²/person | Concentrated use 0.65; less-concentrated 1.40; standing 0.28 | ✅ CONFIRMED | RIRR 2019 (user source: PDF 3 Slide 6) |
| fr5 Travel Distance Max | 30 m | 30 m to nearest exit | ✅ CONFIRMED | RIRR 2019, §10.2.5.x |
| fr6 Extinguisher Travel — outer ceiling | 15 m | RIRR 2019 Table 7 (Class A low hazard, 2-A) / Table 8 (higher-rated units permitted up to 15 m) | ⚠️ PARTIAL — hazard class and extinguisher rating are not recorded, so 15 m is enforced only as the outer ceiling every row allows; within it the check warns and names the limits it could not evaluate | RA 9514 RIRR 2019, §10.2.6.9.G.2 (Tables 7–8) |
| fr6 Extinguisher Travel — strict limit | 10 m | RIRR 2019 Table 7 high hazard (4-A) and every Class B row | ⚠️ PLACEMENT TARGET — used by Auto Arrange / Auto Resolve; not a hard fail because the applicable row is unknown | RA 9514 RIRR 2019, §10.2.6.9.G.2 (Tables 7–8) |
| fr7 Dead-End Corridor Max | 6.0 m | 6.0 m | ✅ CONFIRMED | RIRR 2019, Rule 10 |
| derived — Number of Exits | 2 / 3 / 4 | 1–499 → 2, 500–1000 → 3, >1000 → 4 | ✅ CONFIRMED | RIRR 2019, Rule 10 |
| derived — Exit Separation | ≥ ½ room diagonal | ½ diagonal (⅓ if sprinklered) | ✅ CONFIRMED | RIRR 2019, Rule 10 |
| derived — Seating Rows | 0.83 m back-to-back; 14 seats between aisles; 7 wall-to-aisle | identical | ✅ CONFIRMED | RIRR 2019 (user source: PDF 3 Slide 7) |

Reference dataset with per-value `source_document` fields: `backend/reference/bfp_ra9514_rules.json`.

## 3. Engine Inputs

| Input | Source |
|---|---|
| Room dimensions | `Proj_CustomDimensions` (width/height) → venue type template (`Vntyp_Dimensions`) → 20×15 m default, labelled `geometry_source: default` |
| Doors / windows | `Proj_CustomDimensions.doors` / `.windows`, else the venue template's `Vntyp_StructuralData.doors` / `.windows`, else the generic default — a template's own openings are never replaced by the default |
| Structural columns | `Vntyp_StructuralData.columns` (or `Proj_CustomDimensions.columns`); fixed blocking obstacles in fr5/fr6 travel fields |
| Boundary | `Vntyp_StructuralData.boundary`; a polygon is stored and drawn, but compliance and simulation measure the bounding rectangle and report that limitation in `summary.geometry_limitations` |
| Geometry source | `summary.geometry_source` = `project` / `template` / `default`; template geometry carries a "verify against the physical venue" limitation |
| Placements | `AssetPlacement` joined to `Asset` (dimensions, category, name) |
| Occupancy | `Proj_Occupancy` |
| Rules | `FireCodeRule` where `Frcode_IsActive` (metric, operator, value, unit, compliance level) |

All geometry in meters; coordinates origin = top-left of the room. Resolution lives in `app/venue_types.py::resolve_geometry` (mirrored by `venflo-web/src/utils/venueGeometry.js` and `venflo-mobile`), so the engine, the solver and every screen measure the same room.

## 4. Rule Set

| ID | Metric | Op | Value | Unit | Level |
|---|---|---|---|---|---|
| fr1 | Exit_Width_Min | ≥ | 0.91 | m | mandatory |
| fr2 | Aisle_Width_Min | ≥ | 1.12 | m | mandatory |
| fr3 | Exit_Clearance_Min | ≥ | 1.5 | m | mandatory |
| fr4 | Occupant_Load_Factor | ≥ | 0.65 | m²/person | mandatory |
| fr5 | Travel_Dist_Max | ≤ | 30 | m | mandatory |
| fr6 | Extinguisher_Spacing_Max | ≤ | 15 | m | mandatory |
| fr6 | Extinguisher_Travel_Strict_Max | ≤ | 10 | m | mandatory |
| fr7 | DeadEnd_Corridor_Max | ≤ | 6.0 | m | recommended |
| d1 | Number of Exits (derived) | — | 2/3/4 | — | mandatory |
| d2 | Exit Separation (derived) | — | ½ diagonal | — | mandatory |
| d3 | Seating Row Spacing (derived) | — | 0.83 m | — | recommended |

## 5. Check Algorithms

Coordinates in meters. Door opening = segment on its wall centered at `position` with length `width`.

1. **fr1 Exit Width** — for every door: `width < 0.91` → violation at door position. Severity: critical (mandatory).
2. **fr2 Aisle Width** — for every pair of placements, the aisle width is the
   separation on the axis where they are apart, and only when they overlap on
   the other axis. Pairs separated on *both* axes (diagonal neighbours) have
   open floor between them, not a passage, and are skipped — measuring them
   produced large numbers of unfixable false "critical" violations. If
   `0 < g < 1.12` → violation at the gap midpoint. Severity: critical (mandatory) — raised from the manuscript's warning; width below code minimum on an egress aisle is a critical breach. *(Manuscript originally used warning; see §8 open questions.)*
3. **fr3 Exit Clearance** — distance from each placement's bounding box to each door opening segment `< 1.5 m` → violation at the placement. Critical.
4. **fr4 Occupant Load** — `occupancy > floor_area / 0.65` → violation at room center; message states the computed max. Critical.
5. **fr5 Travel Distance** — for each room corner, distance to the nearest door center; max > 30 m → violation at that corner. Critical.
6. **fr6 Extinguisher Placement** — walkable distance field seeded at each unit, plus doorway/approach and reachability checks. Fails when a unit overlaps a door opening or its approach, a unit has no walkable route, no units are placed, or the farthest point exceeds the 15 m RIRR outer ceiling. Otherwise warns (never flat-passes) with the hazard-specific limits it could not evaluate: the 10/12 m rows, minimum ratings (2-A/3-A/4-A, 5-B/10-B/40-B) and area-per-unit limits (200/100/75 m²), because VenFlo records neither the hazard class nor the extinguisher rating. RIRR 2019 §10.2.6.9.G.2 Tables 7–8. Door-swing clearance is reported as unchecked when the blueprint lacks swing geometry.
7. **fr7 Dead-End** — single-room layout has no corridors → always passes (dormant until interior walls exist).
8. **d1 Number of Exits** — count doors of type `entrance`/`exit`; required = 2 (1–499), 3 (500–1000), 4 (>1000); shortfall → violation at room center. Critical.
9. **d2 Exit Separation** — doors of type `entrance`/`exit`: distance between the two farthest-separated exits must be ≥ ½ room diagonal (⅓ if sprinklered — v1 assumes not sprinklered). Short → violation at the closer pair midpoint. Critical.
10. **d3 Seating Rows** — table/chairs placements arranged in row-like clusters (same x or y within 0.5 m): back-to-back gap `< 0.83 m` → violation at the tight gap. Warning (recommended).

## 6. Severity & Scoring

- mandatory breach → `critical`; recommended breach → `warning`
- Score = `100 − (critical × 15 + warning × 5)`, clamped to `[0, 100]`

## 7. Output Model

`POST /compliance/projects/{id}/check` deletes and re-inserts the project's violations, then returns:

```json
{
  "violations": [{ "Vltn_ID", "Proj_ID", "Frcode_ID", "Vltn_X", "Vltn_Y",
                   "Vltn_Severity", "Vltn_Description", "Vltn_ResolvedFlag", "Vltn_DetectedAt" }],
  "summary": {
    "total_exits": 2,
    "occupant_load": 150,
    "obstructions": 3,
    "score": 55,
    "checks": [{ "rule_id": "fr1", "metric": "Exit_Width_Min", "title": "Minimum Exit Width",
                 "status": "pass|warn|fail", "detail": "..." }]
  }
}
```

## 8. Data Flow

| Endpoint | Contract |
|---|---|
| `POST /compliance/projects/{id}/check` | Run engine; replace violation set; return violations + summary |
| `GET /compliance/projects/{id}/violations` | Current violations |
| `PATCH /compliance/violations/{id}/resolve` | Mark resolved |
| `POST /compliance/projects/{id}/nlp-query` | Rule-grounded keyword answers (Gemini later) |
| `GET /compliance/projects/{id}/audit` | **STUB — returns HTTP 501.** BFP audit export is not implemented (see §10). |

## 9. UI Mapping (Constraint Analysis page)

| UI element | Consumes |
|---|---|
| Score ring | `summary.score` |
| Summary Findings | `summary.total_exits`, `summary.occupant_load`, `summary.obstructions` |
| Rules Panel | `fireCodeRules` (store) |
| Violation pins on blueprint | `violations` X/Y (meters) → pixel overlay on BlueprintVenue |
| Violation list / history | `violations` sorted by `Vltn_DetectedAt` |
| NLP box | `/nlp-query` |
| Export BFP | premium-gated; future PDF |

## 10. Known Limitations / Future Work

- **Gemini NLP** — replace keyword matcher with Gemini chat grounded in `bfp_ra9514_rules.json`.
- **BFP Audit PDF/DXF** — mirror BFP-QSF-FSED-061 checklist items; include evacuation-sign dimensions (330.2×215.9 / 609.6×457.2 / 609.6×914.4 mm by floor-area tier).
- **Interior corridors** — fr7 activates when interior walls/partitions are added to the blueprint model.
- **RSET vs ASET** — lives in the Simulation module (Phase: Flow Analytics), not this engine.
- **Open questions**: fr2 severity (critical vs manuscript's warning); fr6 value pending full RIRR confirmation; fr3 is a VenFlo design rule — cite as such.

## Sources

- Republic Act No. 9514 (2008) — https://lawphil.net/statutes/repacts/ra2008/ra_9514_2008.html
- RA 9514 RIRR 2019 (official BFP copy) — https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf
- BFP forms & downloads — https://bfp.gov.ph/downloads/
- BFP manuals — https://bfp.gov.ph/category/manual/
- NFPA 101 — https://www.nfpa.org/codes-and-standards/nfpa-101-standard-development/101
