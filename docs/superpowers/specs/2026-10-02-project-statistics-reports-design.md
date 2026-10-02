# Project Statistics & Reports — Design

**Date:** 2026-10-02
**Status:** Approved design, implementing
**Feature area:** Module 2 (Project & Layout Lifecycle) — View Project Statistics & Generate Report;
Module 4 (Constraint Analytics) — View Compliance Report; Module 5 (Flow Analytics) — Export Flow Analytics Report
**KB references:** `20-…user-interface-design-web.md:51` (Project Statistics & Reports screen),
`27-…program-specification-list-of-modules.md` (M2 #4, M4 #5/#6, M5 #3),
`24-…data-dictionary.md` (Report table 22), `23-…database-design-erd.md` (`Project ||--o{ Report`),
`22-…storyboard.md` (Free/Premium gates), `15-…program-workflow.md` (export path)

## Goal

A planner-only, per-project Reports page at `/planner/projects/:id/reports` with three
clearly separated report types (Project Statistics, Compliance Audit, Flow Analytics) and a
Generated Reports history. Every generated report is an immutable snapshot: later layout
edits, fire-code rule changes, or simulation runs cannot alter it. Nothing is reported that
the platform cannot actually measure.

Reachable from the Project List (row action) and the project workflow rail. The existing
export buttons in Constraint Analysis (BFP audit PDF) and Flow Analytics (CSV; PDF was a
501 stub) remain as contextual shortcuts and route through the same generation path so they
also appear in the history.

## Decisions (confirmed)

1. **Tier gating mirrors existing gates.** The page and the Statistics/Compliance tabs are
   viewable by Free; all generation/exports require Premium (matching the existing
   versions-CSV and BFP-PDF gates); the Flow Analytics tab is Premium-gated like the
   existing Flow Analytics page. Downloads of an already-generated artifact are allowed for
   the project owner regardless of current tier.
2. **Frozen bytes on disk.** At generation the PDF/CSV is rendered once and persisted under
   `backend/storage/reports/`; re-download serves the stored bytes verbatim. No
   rebuild-on-download.
3. **Compliance Audit evaluates the current live layout** at generation time, reusing the
   existing engine-fresh audit path. Metadata records the last saved version number,
   `evaluated_at`, and geometry source/limitations.
4. **Flow PDF is drawn server-side with reportlab** from the stored heatmap cells, per-minute
   series, and metrics. Deterministic, testable, no browser dependency.

## Data model

Migration `019_report_traceability.sql` (raw SQL, `ADD COLUMN IF NOT EXISTS`, latest is 018):

| Column | Type | Purpose |
|---|---|---|
| `rprt_sourceversion` | INT NULL | Saved project version number at generation |
| `rprt_sourcerun` | INT NULL FK simulationrun ON DELETE SET NULL | Source simulation run (Flow Analytics only) |
| `rprt_meta` | JSONB NULL | Snapshot summary for the history UI and reproducibility |

`Report` model columns use `quote=False`, matching every other model column. No status
column: generation is synchronous within the request; a failure rolls back and leaves no
partial history row.

`rprt_meta` shape per type (all values are what was actually measured; absence is `null`):

- Project Statistics: `{version_count, latest_version, latest_score, measured_versions}`
- Compliance Audit: `{project_version, evaluated_at, score, occupant_load, occupancy_class,
  critical, warning, unverified[], geometry_source, geometry_limitations[]}`
- Flow Analytics: `{sim_id, phase, engine, agent_count, rset, aset, aset_model}`

## Storage

- Frozen file: `backend/storage/reports/report_{Rprt_ID}.{pdf|csv}`.
- `Rprt_FileURL` stores the API path `/reports/{id}/download` (precedent: `Far_HeatmapURL`).
- Bytes are built before insert; the row is flushed to obtain the ID, the file is written,
  then the transaction commits. Disk-write failure → rollback + 500.
- Missing file on download → `410 Gone` with a regenerate message. Render has no persistent
  disk, so this is the same known limitation as simulation payloads; the UI offers
  regeneration.

## API

New router `app/reports/router.py`, prefix `/reports`:

| Endpoint | Guard | Behavior |
|---|---|---|
| `POST /reports/projects/{proj_id}` | `require_premium` | Body `{Rprt_Type, Rprt_Format, Sim_ID?}`; generates and freezes; validates types against the DB enums |
| `GET /reports/projects/{proj_id}` | owner | History newest-first |
| `GET /reports/{rprt_id}/download` | owner | Serves stored bytes with proper filename |

Ownership via a new `get_owned_report` in `app/ownership.py` (404, soft-delete aware).
Preconditions (honest empty states, never fabricated data):

- Project Statistics: the project has at least one saved version (v1 exists from creation).
- Compliance Audit: `project_has_layout` is true, else `409` with an actionable message.
- Flow Analytics: `Sim_ID` is required, the run is owned by the caller, and a
  `FlowAnalyticsReport` row exists (no completed run → no report).

The runs list response gains `has_analytics` so the UI only offers completed runs.

## Reuse (no invented metrics)

- **Compliance Audit**: the audit data assembly moves from `export_bfp_audit`
  (`app/compliance/router.py:1469-1532`) into `app/compliance/audit.py`; both the existing
  endpoint and the reports service call it and the unchanged `build_audit_pdf`. The engine
  still runs fresh on current placements; the PDF keeps its "planning assessment, not BFP
  certification" declaration, and the UI states the same.
- **Flow Analytics**: the CSV builder (`app/simulation/router.py:443-488`) moves to
  `app/simulation/flow_export.py`, gains the formula-prefix guard, and is joined by
  `build_flow_pdf` (reportlab: heatmap cells, per-minute line chart, config/metrics/
  limitations tables). The existing `501` at `simulation/router.py:430` is replaced with the
  real PDF; both existing endpoints stay available.
- **Project Statistics**: new builders over `ProjectVersion` — project/venue details,
  version table (Version/Date/Compliance/Changes), compliance-score trend (reportlab chart;
  text when fewer than two measured points), CSV with the guard.

## Frontend

- Route in `App.jsx`; `Reports.jsx` page with three tabs plus a Generated Reports history
  section.
- Workflow rail: add `reports` to `workflowPaths` and a Reports tile. Fix
  `PlannerLayout`'s `useParams()` (it is the layout route, so `:id` is never populated and
  the rail tiles currently fall back to `/planner/projects`) using
  `useMatch('/planner/projects/:id/*')`.
- Project List gains a Reports row action.
- Tabs:
  - **Project Statistics** — project/venue details, saved-version table, SVG sparkline of
    measured compliance scores, change summaries, CSV/PDF export.
  - **Compliance Audit** — declaration banner, evaluated version/layout metadata, occupant
    load/class, stored findings with citations, unverified checks, PDF export; empty state
    points to Constraint Analysis when no check is on record.
  - **Flow Analytics** (Premium) — completed-run selector, extracted shared heatmap/stats/
    chart/limitation components from `FlowAnalytics.jsx`, CSV/PDF export, empty state with a
    link to Simulation.
- Generated Reports history: Type, Format, Generated, Source (vN / run phase + time),
  re-download. Skeleton loading, failure + retry, generation-in-progress spinner and
  duplicate-submit guard, empty state.
- Shortcuts: Constraint Analysis BFP PDF and Flow Analytics CSV/PDF call
  generate-then-download so shortcuts also produce history entries; existing backend
  endpoints remain untouched.

## Honesty rules

- Missing values render "Not measured" (UI/PDF) or blank (CSV) — never `0` or placeholder
  charts.
- No flow report exists without a completed run; no compliance report without a layout.
- ASET is labeled as a placeholder model; RSET only exists for Event Close runs;
  extinguisher/RIRR checks are listed as unverified; the audit is a planning assessment,
  not BFP certification.

## Metrics that remain unavailable

Layout accuracy and optimization scores have no calculation in the engine and are not
displayed or exported. Real ASET is not computed (`placeholder-linear-area`). BFP
certification is not provided.

## Out of scope

Report deletion, emailing/sharing reports, DXF output, mobile Reports UI, and GCS
persistence for frozen files (same as simulation payloads today).

## Testing

- Backend pure-function tests: statistics CSV/PDF contents and null handling; flow CSV/PDF
  builders and graceful missing payload; storage freeze/serve byte-identity and stability
  after source data changes; request validation; `require_premium` 402 and ownership 404
  with fakes.
- Frontend vitest: Reports page empty states, tier locks, tab behavior, history re-download
  using the stored report id, generation failure/retry; reports slice; extracted chart
  component.
- Verification: `backend/.venv/Scripts/python.exe -m pytest tests/ -v`, `npm run test`,
  `npm run build`, `npm run lint`.
