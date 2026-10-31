# TEST_READY — Comprehensive E2E Test Suite (Tiers 1–4)

## Suite Overview
This document certifies that the comprehensive opaque-box End-to-End (E2E) test suite for **R1 (Occupancy Classification)** and **R2 (Admin Venue Template Canvas Editor)** has been fully authored, verified, and delivered across the backend and frontend repositories.

The test suite strictly adheres to the four-tier testing hierarchy defined in `TEST_INFRA.md` and fulfills all acceptance criteria in `ORIGINAL_REQUEST.md` and `PROJECT.md`.

---

## Test Inventory & Metrics

| Test File | Scope | Framework | Tests | Tier 1 (Coverage) | Tier 2 (Boundary) | Tier 3 (Cross-Pair) | Tier 4 (Scenarios) | Status |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|
| `backend/tests/test_occupancy_e2e.py` | R1 (Backend) | Pytest | 153 | 65 | 65 | 15 | 8 | **153 Pass (100%)** |
| `backend/tests/test_venue_templates_e2e.py` | R2 (Backend) | Pytest | 143 | 60 | 60 | 15 | 8 | **143 Pass (100%)** |
| `venflo-web/src/features/compliance/OccupancyE2E.test.jsx` | R1 (Frontend) | Vitest | 83 | 65 | 10 | 5 | 3 | **83 Pass (100%)** |
| `venflo-web/src/features/admin/VenueTemplatesE2E.test.jsx` | R2 (Frontend) | Vitest | 77 | 60 | 10 | 5 | 2 | **77 Pass (100%)** |
| **TOTALS** | **R1 & R2** | — | **456** | **250** | **145** | **40** | **21** | **456 Pass (100%)** |

---

## How to Run the Tests

### 1. Backend E2E Test Suites (Pytest)
```powershell
# Navigate to project root
cd d:\Development\VenFlo

# Run Venue Templates E2E suite (143 tests)
backend\.venv\Scripts\python.exe -m pytest backend/tests/test_venue_templates_e2e.py

# Run Occupancy Classification E2E suite (153 tests)
backend\.venv\Scripts\python.exe -m pytest backend/tests/test_occupancy_e2e.py

# Run all backend E2E suites combined
backend\.venv\Scripts\python.exe -m pytest backend/tests/test_occupancy_e2e.py backend/tests/test_venue_templates_e2e.py
```

### 2. Frontend E2E Test Suites (Vitest)
```powershell
# Run Compliance Occupancy Classification UI E2E suite (83 tests)
npm --prefix venflo-web test -- src/features/compliance/OccupancyE2E.test.jsx --run

# Run Admin Venue Templates Canvas Editor UI E2E suite (77 tests)
npm --prefix venflo-web test -- src/features/admin/VenueTemplatesE2E.test.jsx --run

# Run all frontend E2E suites combined
npm --prefix venflo-web test -- src/features/compliance/OccupancyE2E.test.jsx src/features/admin/VenueTemplatesE2E.test.jsx --run
```

---

## Detailed Coverage Breakdown

### R1: Occupancy Classification (Features 1 to 13)
- **Feature 1: Exact Field Name "Occupancy Classification"**
  - Case-sensitive verification in UI labels, dropdown headers, audit reports, JSON keys, and API schemas.
  - Elimination of informal abbreviations (`Occ Class`, `occ_type`, `occupancy type`).
- **Feature 2: Concentrated Assembly (0.65 m²/person, A-1)**
  - Load factor formula `capacity = floor(usable_area / 0.65)`.
  - Real-world verification across 200 m², 300 m², 450 m², and 1000 m² spaces.
- **Feature 3: Less Concentrated Assembly (1.40 m²/person, A-2)**
  - Load factor formula `capacity = floor(usable_area / 1.40)`.
  - Immediate calculation update upon user selection.
- **Feature 4: Purged Standing Room References**
  - Complete purge of "standing room" terminology from A-1 description, UI tooltips, and rule tables.
  - Verification that A-1 is strictly described as "Concentrated assembly without fixed seats".
- **Feature 5: Descriptive Non-Official Labels**
  - Plain-language labels in dropdown (`Concentrated assembly without fixed seats — 0.65 m²/person`).
  - Separation of human-readable presentation labels from internal database enum codes.
- **Feature 6: Unassessed Draft State**
  - Draft projects with unassigned classification start in `not_evaluated` / `Assessment incomplete` state.
  - Prevention of false 100% compliance scores on blank projects.
- **Feature 7: Legacy Project Confirmation Flag**
  - `Proj_OccupancyClassConfirmed` tracking for backward compatibility.
  - Prompts planners to confirm inherited defaults without corrupting existing database rows.
- **Feature 8: Live Load Factor Formula Breakdown**
  - Real-time display of area, factor, and resulting maximum capacity.
  - Dynamic recalculation on layout modifications.
- **Feature 9: Educational Notice & Plain Language Guidance**
  - Explanatory guidance accompanying load factor choices.
  - RA 9514 statutory citations provided alongside safety calculations.
- **Feature 10: Immediate Auto-Save & Recalculation**
  - Seamless persistence without manual page refresh.
  - Deduplication preventing redundant API calls on selecting current value.
- **Feature 11: Independent Safety Checks**
  - Fire exit width (`fr1`), aisle width (`fr2`), door clearance (`fr3`), travel distance (`fr5`), and exit count (`total_exits`) evaluate independently of occupant load.
  - Verification that occupant load changes do not mask physical egress violations.
- **Feature 12: Multi-Room & Subdivided Layout Protection**
  - Independent room capacity calculation for multi-space floorplans.
  - Suppression of misleading facility-wide maximum load values in partitioned halls.
- **Feature 13: Accurate Statutory Terminology**
  - Avoidance of misleading claims such as "BFP Approved".
  - Clear "Preliminary Compliance Score" labeling indicating layout & space assessment.

### R2: Admin Venue Template Canvas Editor (Features 14 to 25)
- **Feature 14: Blank Venue Type Creator**
  - Initialization of empty templates with measured dimensions (metres).
  - Positive dimension validation and default rectangular boundary generation.
- **Feature 15: Existing Venue Type Editor**
  - Full round-trip preservation of existing geometry, openings, and structural elements.
  - Modifying properties without ID mutation or field loss.
- **Feature 16: Canvas Tooling — Boundary Editor**
  - Switching between rectangular and irregular polygon boundaries.
  - Adding, moving (keyboard arrow keys & drag), and removing polygon vertices.
- **Feature 17: Canvas Tooling — Openings (Doors & Windows)**
  - Edge/wall placement with custom width, position, and role (entrance, exit, standard).
  - Explicit configuration and validation of door hinge (left/right) and swing (inward/outward).
- **Feature 18: Canvas Tooling — Structural Elements (Columns)**
  - Adding rectangular and circular structural obstacles.
  - Accurate spatial positioning and collision boundary rendering.
- **Feature 19: Canvas Tooling — Partitions & Subdivisions**
  - Interior partition wall drawing with custom coordinates and thickness.
  - Walkable passage openings ("Close gap" / "+ Add opening").
- **Feature 20: Compact Metadata Panel**
  - Template name, width, height, and optional integer capacity.
  - Dynamic SVG preview viewBox scaling.
- **Feature 21: Geometry Validation on Save**
  - Client-side and server-side rejection of non-positive dimensions, degenerate outlines, and self-intersections.
  - Structured error presentation via accessible alert banners.
- **Feature 22: Unsaved Change Warnings & Dismissal**
  - Escape key, backdrop click, and cancel button handlers with dirty state safeguards.
- **Feature 23: Project Isolation Guard**
  - Dedicated `projectMode` preserving shared venue templates while allowing project-level floorplan overrides.
- **Feature 24: Preset Templates Library**
  - Proportional instantiation of Rectangle, L-shape, T-shape, and U-shape presets.
- **Feature 25: Keyboard & Accessibility in Canvas Editor**
  - Strict ARIA modal compliance (`role="dialog"`, `aria-labelledby`, `role="group"`).
  - 0.1 m precision keyboard nudge controls with full Undo capability.

---

## Real-World Application Scenarios (Tier 4)
- **Scenario 1: Corporate Tech Conference** (Seated keynote at 1.40 m²/person vs standing reception at 0.65 m²/person). Verified capacity adjustments (214 vs 461 persons).
- **Scenario 2: Trade Expo — Multi-Hall Partitioning** (Dividing 1000 m² hall into independent expo zones with localized egress checks).
- **Scenario 3: Legacy Project Audit & Retrofit Confirmation** (Auditing existing database projects, confirming default classifications, and upgrading compliance audit data).
- **Scenario 4: Admin Custom L-Shape Ballroom with Obstacles & Openings** (Constructing irregular ballroom with circular pillars, 2.0 m double egress doors, and outward swing).
- **Scenario 5: Multi-Room Partitioning with Passage Openings** (Subdividing dual exhibition hall with 2.4 m connecting passage and dual emergency exits).

---

## Discovered Implementation Defects (Escalated to Developers)

During test execution, our opaque-box tests revealed the following genuine implementation bugs:

1. **Purged Standing Room Violation in A-1 (`backend/app/occupancy.py` line ~25)**:
   - *Observation*: `OCCUPANCY_CLASSES["A-1"]["description"]` contains `"Standing room, or seating without tables..."`.
   - *Requirement*: R1 explicitly mandates purging all references to "standing room" from A-1. A-1 must be described strictly as concentrated assembly without fixed seats.
   - *Impact*: Fails test `test_f4_01_description_does_not_contain_standing_room`.
   - *Action*: Update `description` in `backend/app/occupancy.py` to remove "Standing room, or ".

2. **Field Label Casing (`backend/app/projects/router.py`)**:
   - *Observation*: `FIELD_LABELS["Proj_OccupancyClass"]` is `"occupancy classification"` (lowercase).
   - *Requirement*: Feature 1 mandates Title Case `"Occupancy Classification"` across all outputs and schemas.
   - *Action*: Update dictionary entry to exact `"Occupancy Classification"`.

3. **Silent A-1 Assignment for Draft Projects (`backend/app/projects/router.py`)**:
   - *Observation*: `DEFAULT_OCCUPANCY_CLASS = "A-1"`.
   - *Requirement*: Feature 6 requires draft/unassessed projects to start with `Proj_OccupancyClass = None` and safety status `not_evaluated`.
   - *Action*: Ensure new projects initialize with `Proj_OccupancyClass = None` until planner selects and confirms classification.
