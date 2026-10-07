# Share Layout — Interactive Viewer + Rename — Design

**Date:** 2026-10-06
**Status:** Approved design, pending implementation plan
**Feature area:** Generative Layout Design Canvas (web public viewer) + Shared backend + Mobile copy
**Builds on:** `2026-10-06-share-layout-gaps-design.md` (same branch, uncommitted)

## Goal

Turn the public tokenized viewer into the full "Share Layout" experience: an interactive
pan/zoom floor plan, a compliance and safety badge, layer toggles (egress route, obstacle
outlines, density zones), and a read-only legend of item counts. Rename every
"Emergency Response Brief" mention to "Share Layout" (user-facing copy, code comments,
seeded KB content) without changing identifiers, routes, or tables.

## Context

The viewer (`venflo-web/src/features/share/ResponderBrief.jsx`) currently renders a static
fit-to-width Konva plan with `listening={false}`, a verdict line, hazards list, figures,
egress doors, and the evacuation model. Backend `_build_brief` returns venue, occupancy,
exits, evacuation, compliance, and layout (placements/windows/doors).

Data available for the new features (verified):

- **Egress route** — `evaluate_layout(proj_id, inputs)` returns `summary["travel_trace"]`
  (`{from, to, path, distance, max_allowed}`), the deterministic worst-point walk to the
  nearest egress around obstacles (`compliance/router.py:706-751`, `:951`). Not in the
  brief today.
- **Density** — the pinned run's 1 m heatmap grid is stored in
  `backend/storage/simulation/run_{Sim_ID}.json` as
  `{grid, gx, gy, cell, max}`; `simulation/router.py::_load_payload` already reads it.
  Frozen with the link's `Far_ID`, consistent with RSET.
- **Obstacles** — placements are in the brief; structural columns exist in
  `_load_engine_inputs` (`inputs["columns"]`) but are discarded.
- **Legend counts** — exits are in the brief; tables from placement names; seats parse from
  `Asset_BehaviorRules` via `parse_behavior_rules` (light module, `simulation/engine.py`).
- **Pan/zoom precedent** — `LayoutEditor.jsx` uses a manual transform (buttons only, no
  wheel/touch). The public viewer is phone-first, so it needs pointer drag + pinch/wheel.
- **Rename surface** — mapped in the gap-closure research: 4 web UI files, 1 mobile file,
  backend comments/docstrings, 4 seeded KB rows (`migrations/010_kb_content.sql:237,362,377,378`),
  `DEVELOPMENT-ROADMAP.md`, and the two docs from this morning.

## Decisions

| # | Decision | Choice |
|---|---|---|
| 1 | Rename depth | All user-facing copy + code comments/docstrings + roadmap + seeded KB via migration 020. Identifiers, file names, routes, schemas unchanged. Manuscript/KB source untouched |
| 2 | Generic "brief" wording | Reworded naturally ("layout link", "shared layout", "Open the layout"), not a blind find/replace |
| 3 | Density source | Pinned run's real heatmap grid, included in the brief; hidden when the link has no simulation. Frozen at publish |
| 4 | Egress layer | The existing live `travel_trace` (single worst-point route), labeled as the code-check route |
| 5 | Pan/zoom | Dependency-free pointer events: drag pan, pinch zoom, wheel zoom anchored at cursor, +/−/Fit buttons, clamp 0.5×–4× of fit |
| 6 | Layer defaults | Obstacles on, egress off, density off |
| 7 | Badge semantics | Passed = checked and no hard hazards; Failed = hazard(s); Not verified = never checked. Warnings do not fail the badge |
| 8 | Legend counts | Emergency exits, Tables (name match), Seats (declared sum), Items (total placements) |
| 9 | Payload size | Density grid included only under a small-venue cap (10k cells); venue scope is small function rooms |
| 10 | Viewer remains read-only | No object dragging; Stage objects stay `listening={false}`; pan/zoom is view-only |

## Architecture

### Backend

**New `backend/app/simulation/storage.py`** — one responsibility: reading stored engine
payloads. `STORAGE_DIR` and `load_run_payload(sim_id) -> dict` (missing file or bad JSON
→ `{}`). `simulation/router.py` delegates its `_load_payload` to this module.

**`_build_brief` additions** (`backend/app/share/router.py`):

```python
"egress_route": summary.get("travel_trace"),      # live rule-engine artefact
"layout": {..., "columns": inputs.get("columns", [])},
"density": <heatmap dict or None>,                 # pinned run payload
"legend": {"exits": ..., "tables": ..., "seats": ..., "items": ...},
```

- Egress: `_, engine_summary = evaluate_layout(proj_id, inputs)` using the inputs already
  loaded. The engine runs one Dijkstra on 0.25 m cells; acceptable for the venue scope.
- Density: look up `FlowAnalyticsReport` by `link.Far_ID`, then
  `load_run_payload(far.Sim_ID).get("heatmap")`; `None` when absent or over the cell cap.
- Legend: helper queries `Asset_BehaviorRules` per placement, sums
  `parse_behavior_rules(...)["seats"]` (declared upper bound, same parser as the engine).
  Pure parts (`count_tables`, `declared_seats`) are unit-tested.

**Migration `020_rename_share_layout_kb.sql`** — updates the seeded strings in
`FireCodeArticle.FrcA_HowChecked` (Posted Evacuation Diagram), `ComplianceGuidelineItem`
(3/5 description, 4/5 title + description), replacing the brand with "Share Layout".
Idempotent and text-targeted; does not rewrite history for already-applied 010.

### Web

**New `venflo-web/src/features/share/planView.js`** — pure view-transform math:
`fitScale(venue, box)`, `clampScale(scale, fit)`, `zoomAroundPoint(view, factor, point)`,
`panBy(view, dx, dy)`. Unit-tested without a canvas.

**`ResponderBrief.jsx`**:
- Floor plan becomes a viewport: fixed Stage, scene Group transformed by
  `{x, y, scale}`; fit on mount/resize; pointer handlers for drag/pinch, `onWheel` zoom,
  and −/Fit/+ buttons; `touch-action: none` on the plan wrapper.
- Layer chips render conditionally; egress polyline from `egress_route.path`; obstacle
  outlines over placements + columns; density cells from `density.grid` via
  `features/flow/heat.js` `heatColor` normalized by `density.max`.
- Compliance & Safety badge replaces the plain verdict treatment while keeping the
  hazards list; score shown in the badge.
- New legend card with the four counts.
- All viewer copy renamed; bar title "Share Layout"; `document.title` updated.

**`ShareBrief.jsx` / `poster.js` / `ProjectList.jsx` / comments** — renamed copy, poster
header `SHARE LAYOUT`, download filenames `venflo-share-layout-*.png`.

### Mobile

`ShareProjectScreen.tsx` string rename only ("Active share link", "Create a share link",
share-sheet message, body copy), plus `api/config.ts` comment. No viewer work.

### Tests

- Backend: `test_simulation_storage.py`; extend `test_share_router_helpers.py` for
  `count_tables` and `declared_seats`.
- Web: `planView.test.js`; update `ResponderBrief.test.jsx` fixtures (new payload fields)
  and strings; add a toggle/legend smoke assertion; update `ShareBrief.test.jsx` strings.

## Out of scope

- Renaming files/components/API paths (`ResponderBrief`, `/share/{token}/brief`).
- Per-exit egress paths or agent trajectories in the public viewer.
- Premium gating changes; the brief keeps serving whatever the planner published.
- Manuscript and knowledge-base source edits (only seeded KB rows served by the app).

## Verification

- Backend: `.venv/Scripts/python.exe -m pytest tests/ -v`.
- Web: `npm run lint`, `npx vitest run`.
- Mobile: `npx tsc --noEmit`.
- Manual smoke: pinch/pan on a phone-sized viewport, each toggle, all three badge states,
  legend counts, poster reprint, migration 020 applied, and a repo search showing no
  remaining old-brand strings outside historical docs/manuscript.
