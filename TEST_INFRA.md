# E2E Test Infra: VenFlo RA 9514 & Admin Venue Template Canvas

## Test Philosophy
- Opaque-box, requirement-driven derived strictly from `ORIGINAL_REQUEST.md`.
- No dependency on implementation internals.
- Verification methodology: Category-Partition + Boundary Value Analysis (BVA) + Pairwise Combinatorial Testing + Real-World Workload Testing.
- Progressive testability: Tier 1 tests give clear pass/fail signals on core features; Tier 2 stresses boundaries and limits; Tier 3 evaluates pairwise feature interactions; Tier 4 exercises realistic end-to-end MICE event workflows.

---

## Feature Inventory (Requirements Mapping)
| # | Feature | Source (Requirement) | Tier 1 (Min 5) | Tier 2 (Min 5) | Tier 3 (Pairwise) | Tier 4 (Scenario) |
|---|---------|---------------------|:--------------:|:--------------:|:-----------------:|:-----------------:|
| 1 | Exact Field Name "Occupancy Classification" | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 2 | Concentrated Assembly factor 0.65 m²/person | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 3 | Less Concentrated Assembly factor 1.40 m²/person | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 4 | Removal of "standing room" from 0.65 m² definition | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 5 | Non-Official A-1/A-2 Labels in UI | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 6 | Unassessed draft state for new projects ("Not assessed—select an occupancy classification") | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 7 | Legacy project unverified default confirmation & uncertainty flags | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 8 | Plain language calculation formula "Net usable area ÷ selected m²/person = calculated occupant load" | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 9 | Area-based calculation educational note vs seating capacity | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 10 | Immediate save and re-run check on classification change | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 11 | Independent fire-safety checks (exits, doors, travel distance) when unconfirmed | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 12 | Multi-room protection: no single global factor asserting room capacity | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 13 | Statutory terminology: "RA 9514 occupant-load check" without claiming whole venue compliance | ORIGINAL_REQUEST §R1 | 5 | 5 | ✓ | ✓ |
| 14 | Admin "Create New Venue Type" opens full-screen canvas editor with blank venue | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 15 | Admin "Edit" loads saved structure and updates existing ID without duplicating | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 16 | Canvas drawing/editing for boundary, dimensions, doors, exits, windows, columns, partitions, internal openings, supported spaces | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 17 | Canvas interactions: selection, drag, pan, zoom, grid, undo/redo, numeric inspector | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 18 | Compact template details panel (name, capacity) while canvas is primary | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 19 | Shared geometry engine reuse without fake planner projects | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 20 | Admin structure preview endpoint | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 21 | Pure structural template: strict exclusion of event furniture and stage placements | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 22 | Geometry validation on save with visual error highlights, preventing save & preserving draft | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 23 | Save Template and Cancel actions with unsaved-change warnings | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 24 | Existing project isolation guard (snapshotting to Proj_CustomDimensions on template edit) | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |
| 25 | Desktop responsiveness and keyboard accessibility | ORIGINAL_REQUEST §R2 | 5 | 5 | ✓ | ✓ |

---

## Test Architecture
- **Backend Test Runner**: Pytest (`backend/.venv/Scripts/python.exe -m pytest`)
  - Test suites: `backend/tests/e2e/test_occupancy_e2e.py`, `backend/tests/e2e/test_venue_templates_e2e.py`
- **Frontend Test Runner**: Vitest (`npm --prefix venflo-web test -- --run`)
  - Test suites: `venflo-web/src/features/compliance/e2e_occupancy.test.jsx`, `venflo-web/src/features/admin/e2e_venue_templates.test.jsx`
- **Pass/Fail Semantics**: All assertions must pass with 0 exit code.

---

## Real-World Application Scenarios (Tier 4)
| # | Scenario | Features Exercised | Complexity |
|---|----------|--------------------|------------|
| 1 | Corporate Tech Conference in Grand Ballroom | F1, F2, F3, F8, F9, F10, F11, F13 | High |
| 2 | Trade Expo with Multi-Hall Partitioning | F2, F8, F11, F12, F13 | High |
| 3 | Legacy Project Audit & Retrofit Confirmation | F1, F6, F7, F10, F13 | Medium |
| 4 | Municipal Convention Center Template Creation | F14, F16, F17, F18, F19, F20, F21, F22, F23, F25 | High |
| 5 | Shared Venue Template Renovation with Existing Bookings | F15, F19, F20, F24 | High |

---

## Coverage Thresholds
- Tier 1: ≥5 per feature (25 × 5 = 125 test cases)
- Tier 2: ≥5 per feature (25 × 5 = 125 test cases)
- Tier 3: Pairwise coverage of major feature interactions (≥25 test cases)
- Tier 4: ≥5 realistic application scenarios (≥13 test cases)
- **Total test suite target: ≥288 test cases**
