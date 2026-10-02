# Project Statistics & Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Planner-only per-project Reports page at `/planner/projects/:id/reports` with three frozen report types (Project Statistics, Compliance Audit, Flow Analytics) and a Generated Reports history.

**Architecture:** A new `app/reports` package freezes PDF/CSV bytes once into `backend/storage/reports/`, records traceability in the existing `Report` table (+ migration 019), and re-downloads stored bytes verbatim. Existing domain builders (audit PDF, flow CSV) are extracted into reusable modules so contextual shortcut endpoints and stored reports share one code path.

**Tech Stack:** FastAPI + SQLAlchemy async + reportlab (backend); React + Redux Toolkit + react-router v7 + Konva + vitest (frontend).

## Global Constraints

- No comments in code unless required for non-obvious intent, matching existing style.
- DB columns: add with `quote=False` in models; raw SQL `ADD COLUMN IF NOT EXISTS` in `migrations/019_report_traceability.sql`.
- Report types exactly: `Project Statistics`, `Compliance Audit`, `Flow Analytics`. Formats exactly: `PDF`, `CSV`.
- Missing values render "Not measured" (UI/PDF) or blank (CSV) — never `0`, never a placeholder chart.
- Generation endpoints `require_premium` (HTTP 402); ownership resolves via `app/ownership.py` (404, soft-delete aware).
- Do not display layout accuracy or optimization scores. ASET is always labeled `placeholder-linear-area`.
- Frozen files: `backend/storage/reports/report_{Rprt_ID}.{pdf|csv}`; `Rprt_FileURL` = `/reports/{id}/download`.
- Backend tests are pure-function/fake-DB only (existing culture, no conftest); run `backend/.venv/Scripts/python.exe -m pytest tests/ -v` from `backend`.
- Do not commit unless the user explicitly asks.

---

### Task 1: Traceability schema + ownership helper

**Files:**
- Create: `backend/migrations/019_report_traceability.sql`
- Modify: `backend/app/models.py` (Report block, ~398-408)
- Modify: `backend/app/schemas.py` (add near version schemas)
- Modify: `backend/app/ownership.py`
- Test: `backend/tests/test_reports_access.py`

**Interfaces:**
- Produces: `Report.Rprt_SourceVersion`, `Report.Rprt_SourceRun`, `Report.Rprt_Meta`; `ReportCreate(Rprt_Type: str, Rprt_Format: str, Sim_ID: int | None)`; `ReportOut`; `async def get_owned_report(rprt_id: int, user_id: int, db) -> Report`.
- `get_owned_report` joins `Report` → `Project`, filters `Owner_ID == user_id`, `Proj_DeletedAt.is_(None)`, else `HTTPException(404, "Report not found")`.

- [ ] Step 1: Write `019_report_traceability.sql`:
  `ALTER TABLE report ADD COLUMN IF NOT EXISTS Rprt_SourceVersion INT, ADD COLUMN IF NOT EXISTS Rprt_SourceRun INT REFERENCES simulationrun(Sim_ID) ON DELETE SET NULL, ADD COLUMN IF NOT EXISTS Rprt_Meta JSONB;` + header comment.
- [ ] Step 2: Add the three columns to `Report` with `quote=False`; add `ReportOut`/`ReportCreate` to `schemas.py`.
- [ ] Step 3: Add `get_owned_report` to `ownership.py` following `get_owned_run`'s comment/error style.
- [ ] Step 4: Tests — fake-DB ownership (found/foreign/deleted), `ReportCreate` defaults, `require_premium` raises 402 for free and passes premium. Mirror the FakeDB/FakeResult pattern in `backend/tests/test_platform_health.py`.
- [ ] Step 5: Run pytest for the new file; expect pass.

### Task 2: Report format + frozen storage helpers

**Files:**
- Create: `backend/app/reports/__init__.py`, `backend/app/reports/format.py`, `backend/app/reports/storage.py`
- Test: `backend/tests/test_reports_storage.py`

**Interfaces:**
- `format.py`: `csv_cell(value) -> str` (formula guard, same rule as `app/versions.py:34-37`), `fmt_metric(value) -> str | None` (None → None), `slug(name) -> str`, `display_metric(value) -> str` (None → `"Not measured"`).
- `storage.py`: `REPORTS_DIR` (backend/storage/reports), `report_path(rprt_id, fmt) -> Path`, `save_report_bytes(rprt_id, fmt, data: bytes) -> Path`, `read_report_bytes(path: Path) -> bytes`, `report_media_type(fmt) -> str`, `report_extension(fmt) -> str`.
- `save_report_bytes` creates the dir (`mkdir(parents=True, exist_ok=True)`) and writes bytes. `read_report_bytes` raises `FileNotFoundError`.

- [ ] Step 1: Tests — csv_cell guards `= + - @`; fmt_metric(None) → None; display_metric(None) → "Not measured"; save then read returns identical bytes (tmp_path monkeypatch or direct path helpers with tmp dir); media types.
- [ ] Step 2: Run tests to fail, implement, run to pass.

### Task 3: Statistics builders

**Files:**
- Create: `backend/app/reports/statistics.py`
- Test: `backend/tests/test_reports_statistics.py`

**Interfaces:**
- `build_statistics_csv(project, versions: list) -> bytes` — header block: Project, Venue, Event Date, Venue Type, Occupancy, Occupancy Class, Dimensions, Latest Version; blank row; `Version,Date,Compliance,Changes` rows (Compliance blank when None; Changes passed through `csv_cell`).
- `build_statistics_pdf(project, versions: list, generated_at: datetime) -> bytes` — reportlab; sections: Project & Venue Details, Saved-Version History table, Compliance-Score Trend (line chart when ≥2 measured scores, else explanatory text), Change Summaries; footer note that layout accuracy/optimization are not measured.
- `statistics_meta(versions: list) -> dict` → `{version_count, latest_version, latest_score, measured_versions}`.
- `project_venue_rows(project)` shared by CSV/PDF/summary.
- Versions are `ProjectVersion`-like objects with `ProjV_Version`, `ProjV_SafetyCompliance`, `ProjV_Changes`, `ProjV_CreatedAt`.

- [ ] Step 1: Tests — CSV contains project name and version rows, blank compliance for None, formula prefix guarded; PDF starts with `%PDF` and is non-trivial; PDF with all-None scores does not crash; meta counts measured.
- [ ] Step 2: Implement and pass.

### Task 4: Extract compliance audit data assembly

**Files:**
- Create: `backend/app/compliance/audit.py`
- Modify: `backend/app/compliance/router.py:1456-1539` (endpoint becomes thin) and `_slug` move/import
- Test: `backend/tests/test_project_update.py` still passes + import smoke check

**Interfaces:**
- `async def build_audit_data(project, proj_id, db) -> dict` returns exactly the dict currently passed to `build_audit_pdf` (keys: project, summary, checks, violations, exits, load_factor, rule_count, evacuation) plus `meta` with `{project_version, occupied… }`? Split: returns `(pdf_data: dict, meta: dict)` where `meta = {project_version, score, occupant_load, occupancy_class, critical, warning, unverified, geometry_source, geometry_limitations}`; `unverified` = `summary["checks"]` entries whose status is `warn`.
- Endpoint keeps identical output; imports `build_audit_data`, `_slug` from `app.compliance.audit`.

- [ ] Step 1: Move code; wire endpoint; run existing backend tests.
- [ ] Step 2: Add a unit test for `summarize_audit_meta` (pure helper taking summary/findings) asserting unverified extraction and null preservation.

### Task 5: Flow export module (CSV + PDF) + has_analytics

**Files:**
- Create: `backend/app/simulation/flow_export.py`
- Modify: `backend/app/simulation/router.py` (export endpoint ~421-494, `_sim_to_response` ~500, list endpoint ~329)
- Modify: `backend/app/schemas.py` if `SimulationRunOut` needs `has_analytics: bool = False`
- Test: `backend/tests/test_reports_flow_export.py`

**Interfaces:**
- `build_flow_csv(payload: dict, run_id: int) -> bytes` — exact current content, formula-guarded cells.
- `build_flow_pdf(payload, run, project, generated_at) -> bytes` — reportlab: header (project/venue/run/phase/engine/time), configuration table, metrics table (None → "Not measured"), RSET/ASET block with `aset_model` caveat, heatmap drawing from `payload["heatmap"]` (`grid`, `gx`, `gy`, `cell`, `max`) with HEAT colors + bottleneck marker, per-minute LineChart, limitations section (spawn_failed_count, ejected_count, unseated_count, geometry limitations from project/venue type if available, ASET placeholder note).
- `flow_meta(payload, run) -> dict` → `{sim_id, phase, engine, agent_count, rset, aset, aset_model}`.
- Runs list adds `has_analytics` computed from a `FlowAnalyticsReport` existence subquery/join.
- Existing endpoint: `format=csv` serves `build_flow_csv`; `format=pdf` serves `build_flow_pdf`; remove the 501.

- [ ] Step 1: Tests — CSV content and formula guard; PDF starts with `%PDF`; missing payload sections don't crash and show "Not measured"; `flow_meta` preserves None.
- [ ] Step 2: Implement; run tests. Manually compare CSV header lines unchanged from the previous implementation.

### Task 6: Reports service (generation + freezing)

**Files:**
- Create: `backend/app/reports/service.py`
- Test: `backend/tests/test_reports_service.py`

**Interfaces:**
- `validate_report_request(rprt_type, rprt_format, sim_id) -> None` raising `HTTPException(400, ...)` on bad type/format, and `HTTPException(400, "Sim_ID is required for Flow Analytics reports.")`.
- `async def generate_report(project, rprt_type, rprt_format, current_user, db, sim_id=None) -> Report` — dispatches:
  - Statistics: loads `ProjectVersion` rows; bytes from Task 3 builders.
  - Compliance: requires `project_has_layout(project)` else `HTTPException(409, "Save a venue layout before generating a compliance audit.")`; calls Task 4 then `build_audit_pdf`.
  - Flow: `get_owned_run`, `FlowAnalyticsReport` required else `HTTPException(409, "This simulation run has no completed analytics. Run a simulation first.")`; `_load_payload`-equivalent JSON read; Task 5 builders.
- `_freeze(db, project, rprt_type, rprt_format, data: bytes, meta: dict, source_version=None, source_run=None) -> Report` — insert + flush, write file, set `Rprt_FileURL`, commit, refresh.

- [ ] Step 1: Tests — validation matrix; meta honesty (None stays None). Freeze tested via fakes for `db.add/flush/commit/refresh` or move file-write assertion to storage tests.
- [ ] Step 2: Implement; pass.

### Task 7: Reports router + registration

**Files:**
- Create: `backend/app/reports/router.py`
- Modify: `backend/app/main.py` (import + include)
- Test: `backend/tests/test_reports_router_helpers.py` (response shaping / download filename helpers)

**Interfaces:**
- `GET /reports/projects/{proj_id}` → `list[ReportOut]` newest first (owner, `get_current_user`).
- `POST /reports/projects/{proj_id}` → `ReportOut` (`require_premium`).
- `GET /reports/{rprt_id}/download` → `StreamingResponse` bytes; filename by type: `Project-Statistics`, `Compliance-Audit`, `Flow-Analytics` slugged with project name; missing file → `410`.
- `_report_to_response(report) -> dict` and `download_filename(report, project) -> str`.

- [ ] Step 1: Helper tests; implement; register router; import smoke (`python -c "import app.main"` with venv).
- [ ] Step 2: Run full backend suite.

### Task 8: Frontend API + slice

**Files:**
- Modify: `venflo-web/src/api/endpoints.js`
- Create: `venflo-web/src/store/reportsSlice.js`
- Modify: `venflo-web/src/store/index.js`
- Test: `venflo-web/src/store/reportsSlice.test.js`

**Interfaces:**
- `reportsApi.list(projectId)`, `reportsApi.generate(projectId, body)`, `reportsApi.download(reportId, filename)`.
- Slice state `{byProject: {[id]: {items, status, error}}, generating: bool}`; `fetchReportsAsync(projectId)`, `generateReportAsync({projectId, body})` (prepends returned report), `clearReports(projectId)`.
- Mock `../api/endpoints` per `assetSlice.test.js` pattern.

- [ ] Step 1: Write slice tests; implement; run `npm run test -- reportsSlice`.

### Task 9: Extract shared flow components

**Files:**
- Create: `venflo-web/src/features/flow/heat.js`, `CrowdChart.jsx`, `RunStatsCards.jsx`, `ZoneBars.jsx`, `FlowSnapshotCanvas.jsx`, `RunLimitations.jsx`
- Modify: `venflo-web/src/features/planner/FlowAnalytics.jsx` (consume extracted pieces), `venflo-web/src/features/planner/Simulation.jsx` (use shared caveats)
- Test: `venflo-web/src/features/flow/flowComponents.test.jsx`

**Interfaces:**
- `heat.js`: `HEAT_RAMP`, `heatColor(v)`, `formatSeconds(sec)`, `zoneLabel(z)` (moved verbatim).
- `CrowdChart({ perMinute })` renders existing SVG or "No time-series data for this run.".
- `RunStatsCards({ report, agentCount })`, `ZoneBars({ zoneDist, agentCount })`.
- `FlowSnapshotCanvas({ project, venueType, placements, assets, heatmap, bottleneck, heatmapOn, title })` (moved canvas block).
- `RunLimitations({ payload })` renders integrity caveats; moved `runCaveats` from `Simulation.jsx` into a shared `caveats` util used by both.

- [ ] Step 1: Extract with zero behavior change; run frontend tests/build.
- [ ] Step 2: Component tests for empty chart, stats "Not measured" behavior, limitation lines.

### Task 10: Reports page + navigation + shortcuts

**Files:**
- Create: `venflo-web/src/features/reports/StatisticsPanel.jsx`, `ComplianceAuditPanel.jsx`, `FlowAnalyticsPanel.jsx`, `ReportHistory.jsx`, `venflo-web/src/features/planner/Reports.jsx`
- Modify: `venflo-web/src/App.jsx`, `venflo-web/src/layouts/PlannerLayout.jsx`, `venflo-web/src/features/planner/ProjectList.jsx`, `venflo-web/src/features/compliance/ConstraintAnalysis.jsx`, `venflo-web/src/features/planner/FlowAnalytics.jsx`
- Test: `venflo-web/src/features/reports/Reports.test.jsx`

**Interfaces:**
- Route `projects/:id/reports`; workflow tile `{label: 'Reports', sub: 'Export', icon: 'reports'}`; `useMatch('/planner/projects/:id/*')` id derivation in `PlannerLayout`.
- Reports page tabs + history; Free locks via disabled buttons/upgrade hint; Flow tab `PremiumGate`.
- Panels dispatch existing thunks (`fetchProjectStats`, `fetchRunsAsync`, `fetchAnalyticsAsync`, compliance violations) and `reportsApi.generate/download`.

- [ ] Step 1: Build panels + page; wire route/nav/actions; rewire the BFP and Flow export buttons to generate-then-download.
- [ ] Step 2: Tests for tabs, locks, empty states, history re-download id, failure/retry.

### Task 11: Full verification

- [ ] `backend/.venv/Scripts/python.exe -m pytest tests/ -v` (workdir `backend`)
- [ ] `npm run test`, `npm run build`, `npm run lint` (workdir `venflo-web`)
- [ ] Manual smoke: generate each type, edit layout, re-download byte-identical, free-account locks, no-run empty state.
