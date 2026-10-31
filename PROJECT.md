# Project: VenFlo — RA 9514 Occupancy Classification & Full-Screen Admin Venue Template Canvas

## Architecture
VenFlo is a dual-tier full-stack application (FastAPI backend + React/Tailwind/Konva frontend) for event layout planning and fire code compliance under Republic Act No. 9514 (Fire Code of the Philippines of 2008).

### 1. Occupancy Classification & Compliance Subsystem
- **Data Model**: `Project` table in PostgreSQL / SQLite.
  - `Proj_OccupancyClass`: Nullable string (`NULL`, `'A-1'`, `'A-2'`).
  - `Proj_OccupancyClassConfirmed`: Boolean (`FALSE` for legacy inherited defaults and new unconfirmed drafts, `TRUE` when explicitly selected/confirmed by planner).
  - `Proj_Status`: Expanded check constraint: `'draft'`, `'active'`, `'completed'`, `'archived'`.
- **Occupancy Module (`backend/app/occupancy.py`)**:
  - `OCCUPANCY_CLASSES`: Internal codes `'A-1'` and `'A-2'`.
  - Factors: 0.65 m²/person (concentrated assembly without fixed seats), 1.40 m²/person (less concentrated assembly).
  - Standing room (0.28 m²/person in RIRR §10.2.8.1.A) is purged from A-1 description and omitted from UI dropdowns.
  - `normalize_occupancy_class(value)`: Returns `None` if value is `None`/empty, preserving unassessed state.
- **Compliance Engine (`backend/app/compliance/router.py`, `audit.py`, `audit_pdf.py`, `backend/app/share/router.py`)**:
  - Rule `Occupant_Load_Factor` (`fr4`) titled `"RA 9514 occupant-load check"`.
  - When `occ_class is None`: returns `status: "not_evaluated"` / `"info"`, detail: `"Not assessed—select an occupancy classification"`. Other fire safety rules (exits, doors, travel distance) continue to execute and evaluate normally.
  - When `Proj_OccupancyClassConfirmed is False`: returns `status: "warn"`, detail: `"Requires verification — occupancy classification inherited default requires confirmation."`
  - Multi-room layouts: flags warning that a single facility-wide classification cannot establish individual room capacities.
  - Purged all hardcoded `0.65` and `'Assembly (A-1)'` fallbacks across audit assembly, PDF generation, and public share briefs.
- **Frontend UI (`ConstraintAnalysis.jsx`, `CreateProjectModal`, `ReviewConfirm.jsx`, `ComplianceAuditPanel.jsx`, `StatisticsPanel.jsx`)**:
  - Exact label `"Occupancy Classification"` across all components.
  - Dropdown options with exact descriptions:
    * `"Concentrated assembly without fixed seats — 0.65 m²/person"`
    * `"Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person"`
  - Plain-language formula breakdown:
    `"Net usable area ÷ selected m²/person = calculated occupant load"`
    Displaying selected factor, calculated occupant load, expected occupancy, and area-based educational notice.
  - Confirmation banner and button for unverified inherited defaults.
  - Immediate save and recalculation on classification change.

### 2. Admin Venue Template Canvas Subsystem
- **Data Model & Geometry Pipeline**:
  - `VenueType` table stores template geometry in `Vntyp_StructuralData` (Format 3 JSON graph) and `Vntyp_Dimensions`.
  - In `PUT /canvas/venue-types/{vt_id}`, updates occur in-place under the same ID without duplication.
  - **Project Isolation Guard**: When updating `VenueType`, pre-edit geometry is automatically snapshotted into `Proj_CustomDimensions` for any project referencing `vt_id` whose `Proj_CustomDimensions` is null/empty. Existing project layouts are never mutated.
  - Dedicated admin preview endpoint: `POST /canvas/venue-types/structure/preview` with admin authentication, compiling floorplan graphs via `backend/app/floorplan.py` (`compile_floorplan`) without requiring a dummy planner project.
  - Strictly structural: excludes event furniture (`AssetPlacement`) and stage placements.
- **Frontend Full-Screen Workspace (`VenueTypeEditor.jsx`, `DisplayManagement.jsx`)**:
  - Full-screen canvas editor (`fixed inset-0 z-50 bg-[#F4F6FB] flex flex-col`) replaces the modal dialog.
  - Top header: Name input, Dimension inputs, Cancel (with unsaved changes prompt), Save Template.
  - Primary Konva Canvas: Reuses `Stage`, `VenueStructureScene`, `ArchitectureVenue`, `useCanvasViewport`.
  - Structural tools: Boundary, dimensions, doors, exits, windows, columns, partitions, internal openings, supported spaces.
  - Interactions: Direct selection, corner dragging, angle/grid snapping, pan, zoom, undo/redo (`Ctrl+Z`, `Ctrl+Shift+Z`), numeric inspector.
  - Validation: Real-time geometry validation highlights invalid objects and displays clear error messages, preventing save and preserving draft.

---

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Exact Field Name | Field name displayed exactly as "Occupancy Classification" across all views, reports, and PDFs | M1, M2 | ORIGINAL_REQUEST §R1 |
| 2 | Statutory Factor 0.65 | Concentrated assembly without fixed seats — 0.65 m²/person description | M1, M2 | ORIGINAL_REQUEST §R1 |
| 3 | Statutory Factor 1.40 | Less concentrated assembly, such as a conference or exhibit room — 1.40 m²/person description | M1, M2 | ORIGINAL_REQUEST §R1 |
| 4 | Purge Standing Room from A-1 | Remove "standing room" from 0.65 m² definition; omit standing room from UI dropdowns | M1, M2 | ORIGINAL_REQUEST §R1 |
| 5 | Non-Official A-1/A-2 Labels | Do not present internal codes A-1/A-2 as official legal statutory labels | M1, M2 | ORIGINAL_REQUEST §R1 |
| 6 | Draft Status & Unassessed New Projects | New projects do not silently select A-1; unconfirmed projects show "Not assessed—select an occupancy classification" | M1, M2 | ORIGINAL_REQUEST §R1 |
| 7 | Legacy Project Confirmation | Existing projects preserve saved values; unverified defaults flag explicit confirmation requests | M1, M2 | ORIGINAL_REQUEST §R1 |
| 8 | Calculation Formula Breakdown | Display "Net usable area ÷ selected m²/person = calculated occupant load" showing factor, calculated load, expected occupancy | M2 | ORIGINAL_REQUEST §R1 |
| 9 | Area vs Seating Notice | Educational note explaining area-based calculation is not the number of physical seats provided | M2 | ORIGINAL_REQUEST §R1 |
| 10 | Immediate Save & Recalculate | Changing classification saves immediately and reruns dependent check with no stale state or hidden fallbacks | M1, M2 | ORIGINAL_REQUEST §R1 |
| 11 | Independent Safety Checks | Other fire-safety checks (exits, doors, travel) remain fully operational when classification is unconfirmed | M1 | ORIGINAL_REQUEST §R1 |
| 12 | Multi-Room Protection | Prevent single project-wide classification from claiming individual room capacities | M1, M2 | ORIGINAL_REQUEST §R1 |
| 13 | Statutory Terminology | Use "RA 9514 occupant-load check" rather than claiming whole venue "RA 9514 compliant" | M1, M2 | ORIGINAL_REQUEST §R1 |
| 14 | Admin Canvas Create Venue Type | "Create New Venue Type" opens full-screen canvas editor with blank venue | M4 | ORIGINAL_REQUEST §R2 |
| 15 | Admin Canvas Edit Venue Type | "Edit" opens full-screen canvas with loaded structure; saves in-place to same ID without duplicating | M3, M4 | ORIGINAL_REQUEST §R2 |
| 16 | Canvas Structural Editing Tools | Canvas drawing and editing for boundary, dimensions, doors, exits, windows, columns, partitions, internal openings, supported spaces | M4 | ORIGINAL_REQUEST §R2 |
| 17 | Canvas Interactions & Inspector | Selection, drag, pan, zoom, grid, undo/redo, and numeric inspector matching planner visual language | M4 | ORIGINAL_REQUEST §R2 |
| 18 | Compact Template Details Panel | Template name and capacity editable in compact panel while canvas remains primary workspace | M4 | ORIGINAL_REQUEST §R2 |
| 19 | Shared Geometry Engine Reuse | Reuse VenueStructureScene, ArchitectureVenue, useCanvasViewport, compile_floorplan without fake planner projects | M3, M4 | ORIGINAL_REQUEST §R2 |
| 20 | Admin Structure Preview API | Endpoint `POST /canvas/venue-types/structure/preview` for compiling/validating template geometry | M3 | ORIGINAL_REQUEST §R2 |
| 21 | Pure Structural Template Scope | Strictly exclude event furniture (`AssetPlacement`) and stage placements from structural templates | M3, M4 | ORIGINAL_REQUEST §R2 |
| 22 | Geometry Validation on Save | Validate dimensions and geometry before saving; highlight invalid objects/fields; preserve draft on failure | M4 | ORIGINAL_REQUEST §R2 |
| 23 | Save & Cancel with Unsaved Prompts | Clear Save Template and Cancel actions; navigation warning prevents accidental loss of unsaved changes | M4 | ORIGINAL_REQUEST §R2 |
| 24 | Existing Project Isolation Guard | Editing shared template snapshots pre-edit geometry to Proj_CustomDimensions for existing projects to prevent silent mutation | M3 | ORIGINAL_REQUEST §R2 |
| 25 | Desktop Responsiveness & Accessibility | Full-screen editor usable at common desktop resolutions and keyboard accessible | M4 | ORIGINAL_REQUEST §R2 |

---

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Occupancy Classification Backend Engine & Schema | DB migration, models, normalizer, compliance engine, audit, PDF, share briefs, eliminate hidden A-1 fallbacks, pytest suite | none | DONE |
| M2 | Occupancy Classification Frontend Experience | ConstraintAnalysis UI, CreateProjectModal draft flow, formula breakdown, legacy confirmation banner, label consistency, Vitest suite | M1 | DONE |
| M3 | Admin Venue Template Backend API & Project Isolation | Admin preview endpoint (`/canvas/venue-types/structure/preview`), project isolation snapshot guard in `PUT /canvas/venue-types/{id}`, template validation, pytest suite | none | DONE |
| M4 | Full-Screen Admin Venue Template Canvas Editor | Full-screen canvas workspace in `DisplayManagement.jsx` & `AdminVenueTemplateCanvasEditor.jsx`, Konva scene integration, toolbars, inspector, validation highlights, unsaved change warnings, Vitest suite | M3 | DONE |
| M-E2E | E2E Testing Suite (Tiers 1-4) | Comprehensive opaque-box test suite for occupancy compliance and admin canvas editor; publishes TEST_READY.md | none | DONE |
| M-FINAL | Final Integration, E2E Pass & Adversarial Hardening | Phase 1: Pass 100% of E2E test suite (Tiers 1-4). Phase 2: Adversarial coverage hardening (Tier 5) | M1, M2, M3, M4, M-E2E | DONE |

---

## Interface Contracts

### M1 ↔ M2 (Occupancy Classification API Contract)
- **GET /projects/{proj_id}**:
  - `Proj_OccupancyClass`: `string | null` (`"A-1"`, `"A-2"`, or `null`).
  - `Proj_OccupancyClassConfirmed`: `boolean` (`true` if explicitly confirmed/selected, `false` if unconfirmed or inherited default).
  - `Proj_Status`: `string` (`"draft"`, `"active"`, `"completed"`, `"archived"`).
- **PUT /projects/{proj_id}**:
  - Accepts `Proj_OccupancyClass: string | null`, `Proj_OccupancyClassConfirmed: boolean`, `Proj_Status: string`.
- **GET /compliance/projects/{proj_id}/summary**:
  - `occupancy_class`: `string | null`
  - `occupancy_class_label`: `string | null` (e.g. `"Concentrated assembly without fixed seats — 0.65 m²/person"`, or `null`)
  - `load_factor`: `number | null` (`0.65`, `1.40`, or `null`)
  - `max_occupant_load`: `number | null`
  - `occupant_load_check`: `{ rule_id: "fr4", title: "RA 9514 occupant-load check", status: "pass" | "fail" | "warn" | "not_evaluated", detail: string }`
  - When `occupancy_class is null`: `status: "not_evaluated"`, `detail: "Not assessed—select an occupancy classification"`.
  - When `Proj_OccupancyClassConfirmed is false`: `status: "warn"`, `detail: "Requires verification — occupancy classification inherited default requires confirmation."`

### M3 ↔ M4 (Admin Venue Template Canvas API Contract)
- **POST /canvas/venue-types/structure/preview**:
  - Headers: Authorization Bearer (Admin user)
  - Body: `{ floorplan: object, width: number, height: number }`
  - Response (200 OK): Format 3 compiled structure `{ format: 3, width: number, height: number, floorplan: object, boundary: object, doors: array, windows: array, columns: array, partitions: array, spaces: array }`
  - Response (422 Unprocessable Entity): `{ detail: string, error_node_id?: string }`
- **POST /canvas/venue-types**:
  - Headers: Authorization Bearer (Admin user)
  - Body: `{ Vntyp_Name: string, Vntyp_Description?: string, Vntyp_Capacity?: number, Vntyp_Dimensions: object, Vntyp_StructuralData: object }`
  - Response (201 Created): VenueType object with newly generated `Vntyp_ID`.
- **PUT /canvas/venue-types/{vt_id}**:
  - Headers: Authorization Bearer (Admin user)
  - Body: `{ Vntyp_Name: string, Vntyp_Description?: string, Vntyp_Capacity?: number, Vntyp_Dimensions: object, Vntyp_StructuralData: object }`
  - Logic: Snapshots pre-edit geometry to `Proj_CustomDimensions` for all existing projects referencing `vt_id` without custom dimensions. Updates `VenueType` record in-place under the existing `vt_id`.
  - Response (200 OK): Updated VenueType object (same `Vntyp_ID`).

---

## Code Layout

### Backend (`backend/`)
- `app/models.py`: Database models (`Project`, `VenueType`).
- `migrations/028_occupancy_classification_confirmation.sql`: Migration for `Proj_OccupancyClass` nullable, `Proj_OccupancyClassConfirmed`, `Proj_Status` draft.
- `app/occupancy.py`: Occupancy constants, statutory descriptions, safe normalizer.
- `app/compliance/router.py`: Compliance rule evaluation, check summaries.
- `app/compliance/audit.py`: Compliance audit data builder.
- `app/compliance/audit_pdf.py`: PDF report generation.
- `app/share/router.py`: Public project share endpoints.
- `app/canvas/router.py`: Canvas preview endpoints (including new admin preview).
- `app/venue_types.py`: Venue type CRUD operations, validation, and project isolation logic.
- `app/floorplan.py`: Floorplan compilation, validation, and legacy adaptation.
- `tests/test_occupancy_class.py`: Occupancy classification and compliance unit tests.
- `tests/test_ra9514_compliance_audit.py`: RA 9514 compliance audit tests.
- `tests/test_venue_types.py`: Venue type CRUD and project isolation tests.

### Frontend (`venflo-web/`)
- `src/features/compliance/ConstraintAnalysis.jsx`: Occupancy classification dropdown, formula breakdown, confirmation banner, recalculation.
- `src/features/planner/CreateProjectModal.jsx` / `Dashboard.jsx`: Draft project creation flow.
- `src/features/planner/ReviewConfirm.jsx`: Review and confirmation screen labels and explanations.
- `src/features/reports/ComplianceAuditPanel.jsx`, `StatisticsPanel.jsx`: Reports and audit views.
- `src/features/share/ShareBrief.jsx`, `ResponderBrief.jsx`: Public share views.
- `src/features/admin/DisplayManagement.jsx`: Venue types list and full-screen editor launcher.
- `src/features/admin/AdminVenueTemplateCanvasEditor.jsx`: Full-screen admin venue template canvas editor (replaces the previous compact editor in production).
- `src/features/canvas/useVenueStructure.jsx`: Hook for structural editing, extended for admin preview.
- `src/features/canvas/VenueStructureScene.jsx`: Konva scene for structural elements.
- `src/features/canvas/ArchitectureVenue.jsx`: Venue rendering and grid.
- `src/features/admin/DisplayManagement.test.jsx`: Admin display management tests.
- `src/features/admin/VenueTypeEditor.test.jsx`: Admin canvas editor tests.
- `src/features/compliance/ConstraintAnalysis.test.jsx`: Constraint analysis tests.
