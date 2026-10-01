# Project Version History — Design

**Date:** 2026-10-01
**Status:** Approved design, pending implementation plan
**Feature area:** Project & Layout Lifecycle Management (web) + Shared backend

## Goal

Give planners a checkpoint history of a project's layout: each saved version freezes the
layout state, records the safety-compliance score, and summarizes what changed. The web
Statistics screen becomes a real, navigable history with a working CSV export, and the
already-built mobile stats screen starts showing real rows with zero mobile changes.

## Context

The feature is ~60% scaffolded and abandoned:

- `ProjectVersion` table/model/schema/read endpoint already exist
  (`backend/app/models.py:480-495`, migration `001_initial_schema.sql:404-420`,
  `backend/app/schemas.py:448-459`, `GET /projects/{id}/stats` at
  `backend/app/projects/router.py:208-233`). **Nothing ever writes a row**, so the endpoint
  always returns `[]`.
- `Project.Proj_Version` (int, default 1) is never incremented.
- Mobile already fetches and renders `/stats` with an empty state, metric cards, a version
  list, and Premium-gated exports (`venflo-mobile/src/screens/stats/ProjectStatsScreen.tsx`).
- Web has a dead shell (`venflo-web/src/features/planner/ProjectStatisticsReports.jsx`):
  no fetch thunk, wrong field names, inert export buttons, no empty state, no nav entry.
- KB intent (`venflo_knowledge_base/20-…user-interface-design-web.md:51`): Planner-only
  "Project Statistics & Reports" — layout accuracy / safety compliance / optimization with
  change since the initial version, a version-by-version change table, CSV/PDF export.
- Only safety compliance has a real producer today (`Proj_SafetyScore`, 0–100, written by
  `_persist_check` at `backend/app/compliance/router.py:859-887`). Layout accuracy has no
  numeric source (capture stores only a `High|Medium|Low` enum); `Proj_OptimizationScore`
  has no producer (documented in `backend/migrations/006_project_scores.sql:11-14`).

## Decisions

| # | Decision | Choice |
|---|---|---|
| 1 | What creates a version | Manual "Save version" checkpoint, plus an automatic v1 baseline |
| 2 | Restore / rollback | **Out of scope** — view-only. `ProjV_Snapshot` is stored now so restore can be added later without a migration |
| 3 | Missing metrics | Store only real values: `ProjV_SafetyCompliance` from the engine; `ProjV_LayoutAccuracy` / `ProjV_Optimization` stay `NULL` (rendered "—"). No invented numbers, no migration later |
| 4 | Baseline trigger | First persisted asset (any path). Baseline runs the rule engine read-only so v1 carries a real score. Capture-apply alone (geometry, no assets) does not baseline |
| 5 | Tier gating | Viewing and saving free; CSV export Premium (server-enforced), matching mobile's existing export gating |
| 6 | Save interaction | "Save version" buttons on Layout Editor + Compliance screens; dialog shows server-computed change preview + optional note |
| 7 | Web exports | CSV only. PDF (and the unused `Report`/GCS pipeline) is a follow-up |

## Architecture

### Snapshot payload — `ProjV_Snapshot` (JSONB)

```json
{
  "format": 1,
  "geometry": { "width": 18.0, "height": 12.0, "venue_type_id": 4,
                "doors": [ { "id": "d1", "wall": "bottom", "position": 9.0,
                             "width": 1.2, "type": "entrance",
                             "hinge": "left", "swing": "inward" } ],
                "windows": [] },
  "placements": [ { "id": 41, "asset_id": 7, "x": 3.2, "y": 5.0,
                    "rotation": 90, "width": 1.5, "height": 1.5,
                    "label": "Table A" } ],
  "occupancy": 120,
  "occupancy_class": "A-1",
  "safety_score": 85.0,
  "status": "warning",
  "evaluated_at": "2026-10-01T12:00:00Z"
}
```

Resolved geometry is frozen (custom dimensions if present, else the venue template),
so a later admin template edit cannot rewrite history. `format` versions the payload for
future evolution.

### New module `backend/app/versions.py`

One responsibility: turning current project state into immutable version rows. No router
imports, so it is unit-testable without a database.

- `build_snapshot(project, geometry, placements, summary) -> dict` — assembles the payload
  above; pure.
- `diff_snapshots(previous: dict | None, current: dict) -> list[str]` — deterministic
  change phrases (see "Change summary" below).
- `compose_changes(changes: list[str], note: str | None) -> str` — joins phrases with
  `" · "`; appends `" — Note: <note>"` when a note is given; returns
  `"No layout changes"` (plus note) when the phrase list is empty.
- `async def ensure_baseline(project, db) -> ProjectVersion | None` — creates v1 only when
  the project has no version rows **and** at least one `AssetPlacement`, sets
  `Project.Proj_Version = 1`, and no-ops otherwise, so every write path can call it safely.
  (Seed/demo projects can carry `Proj_Version > 1` with zero version rows; the baseline
  re-syncs the counter to the real history.)
- `async def create_version(project, db, note=None) -> ProjectVersion` — locks the project
  row (`SELECT … FOR UPDATE`), computes `next = max(ProjV_Version) + 1`, evaluates the
  layout, builds the snapshot, diffs against the latest stored snapshot, composes the
  change text, inserts the row, sets `Project.Proj_Version = next`, stages a `SystemLog`
  entry (`"Project version saved"`, detail `"'<name>' — v<N>: <changes>"`), and commits.

Engine access: the compliance engine's input loader and evaluator are exposed as thin
public wrappers in `app/compliance/router.py` (`load_engine_inputs`, `evaluate_layout`)
so snapshot resolution and scoring always match the checker exactly. `versions.py` uses
those wrappers; it never calls `_persist_check`, so baselines/checkpoints do not write
violation rows or mutate `Proj_SafetyScore`/`Proj_LastCheckedAt`.

Baseline evaluation is **best-effort**: if evaluation raises, `ensure_baseline` still
creates v1 with `safety_score: null` and never fails the planner's placement write.

### Baseline hooks

`ensure_baseline` is called after placement writes in:

- `backend/app/canvas/router.py` — `POST /canvas/projects/{id}/placements` (first asset)
  and the auto-arrange generate path (after the solver's own commit; the baseline lands
  in its own transaction, which the unique constraint makes idempotent).
- `backend/app/assistant/router.py` — after chat/undo turns that write placements.

Capture apply (geometry only) intentionally does not call it; the first asset placed
afterwards creates the baseline. Multiple hooks cannot double-create because
`ensure_baseline` checks for existing rows and the unique constraint
`(Proj_ID, ProjV_Version)` is the backstop.

### Endpoints (all ownership-checked via `get_owned_project`)

| Route | Auth | Purpose |
|---|---|---|
| `GET /projects/{id}/stats` | any planner | Existing; starts returning real rows. Unchanged contract |
| `GET /projects/{id}/versions/preview` | any planner | `{ version, has_layout, changes: [str], changes_text, metrics: { safety_score, occupancy, occupancy_class } }` for the save dialog |
| `POST /projects/{id}/versions` | any planner | Body `{ note?: str }` (max 500 chars). Creates the snapshot; returns `ProjectVersionOut`; `422` when the project has no layout (no placements and no geometry) |
| `GET /projects/{id}/versions/export` | Premium | Streams the CSV (attachment, `text/csv`) |

Schemas: `VersionPreviewOut`, `VersionCreate` added to `backend/app/schemas.py`.
CSV columns match mobile exactly:
`Version,Date,Layout accuracy,Safety compliance,Optimization,Changes`; null metrics are
empty cells.

No migration: the table, columns, and unique constraint already exist. (`DECIMAL(5,2)`
in the DDL vs `Float` in the ORM is a pre-existing cosmetic mismatch; scores are
multiples of 5 in 0–100, and only nullable values are stored, so it is harmless.)

## Web UX

### `SaveVersionModal.jsx` (new, `venflo-web/src/features/planner/`)

- Mounted by a "Save version" button in the **Layout Editor** header and the
  **Compliance** screen header.
- On open: `GET /versions/preview` → change list, current metrics, next version number.
- Optional note textarea ("why I saved this"); Save → `POST /versions` → toast
  "Saved v<N>", refetch stats, close.
- Conventions copied from `EditProjectModal`: Escape/backdrop close unless busy, inline
  `role="alert"` error, disabled save while busy, focus on open.
- Preview failure → inline retry; `422 no layout` → message from the server.

### Statistics screen rewrite (`ProjectStatisticsReports.jsx`)

- `projectSlice.js`: new `fetchProjectStats` thunk + `normalizeVersion` mapping `ProjV_*`
  to `{ version, date, layoutAccuracy, safetyCompliance, optimization, changes }`
  (`projectStats[id]`), fixing today's field mismatch.
- Empty state: "No versions recorded yet" with guidance to save one from the editor
  (mobile-consistent copy).
- Headline cards: change since v1 computed from the first non-null value; `NULL` renders
  "—" (never 0).
- Version table **oldest → newest** (v1 first) so the improvement narrative reads
  chronologically; columns Version · Date · Accuracy · Compliance · Optimization · Changes.
- **Export CSV** button calls the new endpoint via `apiDownload`; for Free users it shows
  the Premium lock/upsell (existing `PremiumGate` pattern) — the server enforces it too.
- Nav: add a **"Statistics"** tile to the project workflow nav in `PlannerLayout.jsx`,
  so the screen stops being URL-only.

### Mobile

No code changes. The existing screen already calls `/stats`, renders nulls as "—", gates
exports, and shows its empty state; it lights up as soon as rows exist.

## Change summary

`diff_snapshots` compares the previous snapshot (or none, for v1) against the current
state and emits deterministic phrases:

- placements: `added N asset(s)`, `removed N asset(s)`, `moved N asset(s)`
  (matched by placement id; moved when x/y/rotation changed beyond 0.01/1°)
- geometry: `resized room <w>×<h> → <w>×<h> m`
- doors: `added N door(s)`, `removed N door(s)`, `widened door <old> → <new> m`
- windows: `added N window(s)`, `removed N window(s)`
- event: `expected guests <old> → <new>`, `occupancy classification <old> → <new>`,
  `venue template changed`

Baseline text: `Initial layout · <N> assets · <w>×<h> m`. Subsequent saves join phrases
with `" · "`. A save with no structural change stores `No layout changes` (plus note) —
allowed, because a planner may want to record a checkpoint reason.

## Error handling

- Save with no layout → `422` with a clear message shown in the dialog.
- Free-user export → server refuses; UI shows the Premium upsell.
- Concurrent saves → project row lock serializes numbering; unique constraint backstops.
- Baseline evaluation failure → baseline still created with null metrics; never blocks
  the placement write that triggered it.
- All version writes join the existing audit trail via `write_log`.

## Testing & verification

- `backend/tests/test_versions.py`, DB-free style (stand-ins, same as
  `test_project_update.py` / `test_occupancy_class.py`): `build_snapshot` shape,
  `diff_snapshots` phrases (baseline, moves, geometry, doors, occupancy, no-change),
  `compose_changes` with/without note, baseline gating (no duplicate, no baseline without
  placements, best-effort evaluation failure), CSV row generation.
- Live API verification on the dev DB: create project → place asset (v1 baseline appears)
  → save with note (v2) → `GET /stats` returns rows → Premium export returns CSV → Free
  export refused.
- Web: `npm run lint` + `npm run build` + manual smoke (dialog, table, empty state,
  export, nav tile).
- Mobile: manual confirmation that rows appear; no code changes.

## Out of scope (future work)

- Restore/rollback to a version (snapshot payload is ready for it).
- PDF "Project Statistics" report and the `Report`/GCS pipeline.
- Producers for layout accuracy and optimization metrics.
- Mobile changes of any kind.
