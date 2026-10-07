# Share Layout — Interactive Viewer + Rename — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add pan/zoom, layer toggles, compliance badge, and legend counts to the public Share Layout viewer, and rename "Emergency Response Brief" everywhere per scope.

**Architecture:** Enrich the public brief payload with live egress trace, pinned density grid, columns, and legend counts; rebuild the viewer's plan as a pan/zoom viewport with toggles; rename copy/comments/seeded KB content without touching identifiers.

**Tech Stack:** FastAPI + SQLAlchemy + pytest; React + Konva + vitest; React Native + Expo.

## Global Constraints

- **Do NOT commit** unless the user explicitly asks.
- Keep identifiers, file names, routes, and DB schema unchanged (`ResponderBrief.jsx`, `/share/{token}/brief`, `shareApi.brief`).
- The viewer stays read-only: Konva objects keep `listening={false}`; only the view transform changes.
- Do not add dependencies.
- Exact rename target is **Share Layout**; generic "brief" copy is reworded naturally.
- Backend tests are pure-unit (no DB harness). Run from `backend/`.
- Web checks from `venflo-web/`; mobile typecheck from `venflo-mobile/`.

---

### Task 1: Simulation payload storage module

**Files:**
- Create: `backend/app/simulation/storage.py`
- Modify: `backend/app/simulation/router.py` (`STORAGE_DIR` line 69, `_load_payload` lines 366-374)
- Create: `backend/tests/test_simulation_storage.py`

**Interfaces:**
- Produces: `load_run_payload(sim_id: int) -> dict`, `STORAGE_DIR: Path`.

- [ ] **Step 1: Write the failing test**

```python
"""Stored engine payload loader. Run: .venv/Scripts/python.exe -m pytest tests/test_simulation_storage.py -v"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation import storage  # noqa: E402


def test_missing_file_returns_empty(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    assert storage.load_run_payload(999) == {}


def test_bad_json_returns_empty(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    (tmp_path / "run_7.json").write_text("{not json", encoding="utf-8")
    assert storage.load_run_payload(7) == {}


def test_valid_payload_round_trips(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "STORAGE_DIR", tmp_path)
    payload = {"heatmap": {"grid": [1.0, 0.0], "gx": 2, "gy": 1, "cell": 1.0, "max": 1.0}}
    (tmp_path / "run_3.json").write_text(json.dumps(payload), encoding="utf-8")
    assert storage.load_run_payload(3) == payload
```

- [ ] **Step 2: Run test to verify it fails**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_storage.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'app.simulation.storage'`

- [ ] **Step 3: Implement**

`backend/app/simulation/storage.py`:

```python
"""Stored simulation payloads (heatmap grid, timesteps, chart series).

Extracted from the simulation router so the public share routes can read a
pinned run's heatmap without importing the engine modules.
"""

import json
from pathlib import Path

STORAGE_DIR = Path(__file__).resolve().parent.parent.parent / "storage" / "simulation"


def load_run_payload(sim_id: int) -> dict:
    """Load the stored engine payload for a run ({} if missing or unreadable)."""
    path = STORAGE_DIR / f"run_{sim_id}.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
```

In `simulation/router.py`: replace `STORAGE_DIR = Path(...)` with
`from app.simulation.storage import STORAGE_DIR, load_run_payload` and replace
`_load_payload` with a delegating wrapper (keep the name — call sites unchanged):

```python
def _load_payload(run_id):
    """Load the stored engine payload for a run ({} if the file is missing)."""
    return load_run_payload(run_id)
```

- [ ] **Step 4: Run tests**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_storage.py -v`
Expected: 3 passed

---

### Task 2: Brief payload enrichment

**Files:**
- Modify: `backend/app/share/router.py` (`_build_brief` lines 269-378; new helpers near `_latest_far_id`)
- Modify: `backend/tests/test_share_router_helpers.py`

**Interfaces:**
- Consumes: `load_run_payload`, `evaluate_layout`, `parse_behavior_rules`.
- Produces: `count_tables(placements) -> int`, `declared_seats(rules_rows) -> int`; brief fields
  `egress_route`, `density`, `legend`, `layout.columns`.

- [ ] **Step 1: Extend the helper tests**

Append to `backend/tests/test_share_router_helpers.py`:

```python
from app.share.router import count_tables, declared_seats  # noqa: E402


def test_count_tables_matches_names_case_insensitively():
    placements = [
        {"name": "Round Table (6-seater)"},
        {"name": "Rect Table (8-seater)"},
        {"name": "Stage"},
        {"name": None},
    ]
    assert count_tables(placements) == 2


def test_declared_seats_sums_parsed_rules():
    rows = [
        ('{"seats": 6}', "Round Table (6-seater)"),
        ('{"seats": 8, "seat_radius": 0.3}', "Rect Table (8-seater)"),
        (None, "Barrier"),
    ]
    assert declared_seats(rows) == 14
```

- [ ] **Step 2: Run to verify failure**

Run: `.venv/Scripts/python.exe -m pytest tests/test_share_router_helpers.py -v`
Expected: FAIL — cannot import `count_tables`

- [ ] **Step 3: Implement helpers and payload fields**

Imports at top of `share/router.py`:

```python
from app.compliance.router import (
    _door_center,
    _load_engine_inputs,
    _violation_to_response,
    evaluate_layout,
)
from app.simulation.engine import parse_behavior_rules
from app.simulation.storage import load_run_payload
```

Helpers:

```python
MAX_DENSITY_CELLS = 10_000


def count_tables(placements: list[dict]) -> int:
    """Placements whose display name reads as a table."""
    return sum(1 for p in placements if "table" in str(p.get("name") or "").lower())


def declared_seats(rules_rows: list[tuple]) -> int:
    """Sum of seats declared in Asset_BehaviorRules across placements."""
    return sum(parse_behavior_rules(raw, name)["seats"] for raw, name in rules_rows)


async def _legend_summary(proj_id, placements, exit_count, db) -> dict:
    result = await db.execute(
        select(Asset.Asset_BehaviorRules, Asset.Asset_Name)
        .join(AssetPlacement, AssetPlacement.Asset_ID == Asset.Asset_ID)
        .where(AssetPlacement.Proj_ID == proj_id)
    )
    return {
        "exits": exit_count,
        "tables": count_tables(placements),
        "seats": declared_seats(result.all()),
        "items": len(placements),
    }


async def _density_grid(link: SharedLink, db) -> dict | None:
    """Pinned run heatmap, frozen at publish. None when absent or too large."""
    if not link.Far_ID:
        return None
    far = (await db.execute(
        select(FlowAnalyticsReport).where(FlowAnalyticsReport.Far_ID == link.Far_ID)
    )).scalar_one_or_none()
    if far is None:
        return None
    heatmap = load_run_payload(far.Sim_ID).get("heatmap")
    if not heatmap or len(heatmap.get("grid") or []) > MAX_DENSITY_CELLS:
        return None
    return heatmap
```

(`Asset` and `AssetPlacement` may already be imported; add them if not. `load_run_payload` and
`parse_behavior_rules` imports are safe — `engine.py` imports only `json/math/re`.)

In `_build_brief`, after `evacuation = await _evacuation_summary(link, db)`:

```python
    _, engine_summary = evaluate_layout(proj_id, inputs)
    density = await _density_grid(link, db)
    legend = await _legend_summary(proj_id, inputs["placements"], len(exits), db)
```

Add to the return dict:

```python
        "egress_route": engine_summary.get("travel_trace"),
        "density": density,
        "legend": legend,
```

and change the layout block to include columns:

```python
        "layout": {
            "placements": inputs["placements"],
            "windows": inputs.get("windows", []),
            "doors": doors,
            "columns": inputs.get("columns", []),
        },
```

- [ ] **Step 4: Run tests**

Run: `.venv/Scripts/python.exe -m pytest tests/ -q`
Expected: all pass (the two new helper assertions included)

---

### Task 3: Seeded KB rename migration

**Files:**
- Create: `backend/migrations/020_rename_share_layout_kb.sql`

- [ ] **Step 1: Read the insertion column lists**

Read `backend/migrations/010_kb_content.sql` around lines 330-355 to confirm the
`ComplianceGuidelineItem` column names before writing the UPDATE.

- [ ] **Step 2: Write the migration**

Target the article by title and the guideline rows by (stage, order); replace the brand
only, using `REPLACE()` so it is idempotent:

```sql
-- Rename the seeded "Emergency Response Brief" brand to "Share Layout".
-- Text-targeted and idempotent; does not rewrite the already-applied 010 file.
UPDATE FireCodeArticle
   SET FrcA_HowChecked = REPLACE(FrcA_HowChecked, 'Emergency Response Brief', 'Share Layout')
 WHERE FrcA_Title = 'Posted Evacuation Diagram'
   AND FrcA_HowChecked LIKE '%Emergency Response Brief%';

UPDATE ComplianceGuidelineItem
   SET CmpG_ItemDescription = REPLACE(CmpG_ItemDescription, 'Emergency Response Brief', 'Share Layout')
 WHERE CmpG_ItemDescription LIKE '%Emergency Response Brief%';

UPDATE ComplianceGuidelineItem
   SET CmpG_ItemTitle = REPLACE(CmpG_ItemTitle, 'Emergency Response Brief', 'Share Layout')
 WHERE CmpG_ItemTitle LIKE '%Emergency Response Brief%';
```

(Column names must be confirmed against 010 in Step 1; adjust `CmpG_ItemTitle`/`CmpG_ItemDescription`
if the schema differs.)

- [ ] **Step 3: Syntax check (no DB run)**

Run: `.venv/Scripts/python.exe -c "from app.main import app; print('ok')"` (ensures nothing broke; migration runs on next `init_db.py`).

---

### Task 4: Backend comment/docstring rename

**Files:**
- Modify: `backend/app/share/router.py`, `backend/app/share/throttle.py`, `backend/app/projects/router.py`

- [ ] **Step 1: Rename comments only**

Replace brand mentions and generic "brief" in module docstrings/comments with "Share Layout"
/ "shared layout", e.g. router docstring line 2 → `Share Layout — tokenized, view-only sharing.`
and `get_response_brief` docstring → `"""The Share Layout document for a valid token.`
Leave API JSON keys and function names untouched. Follow the tone of surrounding prose.

- [ ] **Step 2: Verify**

Run: `.venv/Scripts/python.exe -m pytest tests/ -q`
Expected: all pass

---

### Task 5: Web plan-view math utility

**Files:**
- Create: `venflo-web/src/features/share/planView.js`
- Create: `venflo-web/src/features/share/planView.test.js`

**Interfaces:**
- Produces: `fitScale({ width, height }, { width, height }, padding) -> number`,
  `clampScale(scale, fit) -> number`, `zoomAround(view, factor, point) -> {x, y, scale}`,
  `panBy(view, dx, dy) -> {x, y, scale}`, `MIN_FACTOR = 0.5`, `MAX_FACTOR = 4`.

- [ ] **Step 1: Write the tests**

```js
import { describe, expect, it } from 'vitest';
import { clampScale, fitScale, panBy, zoomAround } from './planView';

describe('planView', () => {
  it('fits the venue inside the box', () => {
    expect(fitScale({ width: 20, height: 15 }, { width: 400, height: 300 }, 20)).toBeCloseTo(18);
  });

  it('clamps zoom to the supported factor range', () => {
    expect(clampScale(0.001, 10)).toBeCloseTo(5);
    expect(clampScale(999, 10)).toBeCloseTo(40);
  });

  it('zooms around the pointer so the point under it stays put', () => {
    const view = { x: 0, y: 0, scale: 10 };
    const next = zoomAround(view, 2, { x: 100, y: 50 });
    expect(next.scale).toBeCloseTo(20);
    expect(next.x).toBeCloseTo(-100);
    expect(next.y).toBeCloseTo(-50);
    expect(next.scale * 50 + next.y).toBeCloseTo(50);
  });

  it('pans without changing scale', () => {
    expect(panBy({ x: 1, y: 2, scale: 3 }, 4, -5)).toEqual({ x: 5, y: -3, scale: 3 });
  });
});
```

- [ ] **Step 2: Implement**

```js
/* Pure view-transform math for the public floor plan viewport. */
export const MIN_FACTOR = 0.5;
export const MAX_FACTOR = 4;

export function fitScale(venue, box, padding = 20) {
  const w = Math.max(1, box.width - padding * 2);
  const h = Math.max(1, box.height - padding * 2);
  return Math.min(w / Math.max(venue.width, 0.01), h / Math.max(venue.height, 0.01));
}

export function clampScale(scale, fit) {
  return Math.min(fit * MAX_FACTOR, Math.max(fit * MIN_FACTOR, scale));
}

export function zoomAround(view, factor, point) {
  const scale = view.scale * factor;
  const k = scale / view.scale;
  return {
    x: point.x - (point.x - view.x) * k,
    y: point.y - (point.y - view.y) * k,
    scale,
  };
}

export function panBy(view, dx, dy) {
  return { x: view.x + dx, y: view.y + dy, scale: view.scale };
}
```

- [ ] **Step 3: Run the tests**

Run: `npx vitest run src/features/share/planView.test.js`
Expected: 4 passed

---

### Task 6: Viewer upgrade (`ResponderBrief.jsx` + CSS)

**Files:**
- Modify: `venflo-web/src/features/share/ResponderBrief.jsx`
- Modify: `venflo-web/src/features/share/ResponderBrief.css`
- Modify: `venflo-web/src/features/share/ResponderBrief.test.jsx`

**Interfaces:**
- Consumes: `brief.egress_route`, `brief.density`, `brief.legend`, `brief.layout.columns`;
  `planView.js`; `heatColor` from `features/flow/heat.js`.

- [ ] **Step 1: Update the test fixture and assertions**

Add to the `brief` fixture: `egress_route: { from: [2, 2], to: [18, 13], path: [[2, 2], [18, 13]], distance: 15, max_allowed: 30 }`,
`density: null`, `legend: { exits: 0, tables: 1, seats: 6, items: 3 }`, and
`layout.columns = []`. Update renamed button text assertions (`Open the brief` → `Open the layout`).
Add:

```jsx
it('shows the compliance badge, toggles, and legend counts', async () => {
  shareApi.meta.mockResolvedValue({ requires_passcode: false });
  shareApi.brief.mockResolvedValue(brief);
  render(<ResponderBrief />);
  expect(await screen.findByText(/not verified/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /egress route/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /obstacle outlines/i })).toBeInTheDocument();
  expect(screen.getByText(/seats/i)).toBeInTheDocument();
});
```

- [ ] **Step 2: Rework the FloorPlan component**

- Measure the wrapper; build `view` state `{x, y, scale}` with `fitScale` on mount/resize
  (store `fit` in state too).
- Pointer events on the Stage wrapper: keep a `pointers` Map ref; one pointer → pan via
  `panBy`; two → pinch factor `dist/prevDist` via `zoomAround` around the midpoint; wheel →
  `zoomAround(view, 1.0015 ** -deltaY, pointer)`; clamp every update with `clampScale`.
- Buttons: `−`, `Fit`, `+` (aria-labels "Zoom out", "Fit to screen", "Zoom in").
- Scene Group `x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}`.
- Compute scene content with metre→scene scale fixed at 1 (i.e., scene coordinates are
  metres × `BASE`), so the transform owns all zoom; keep the existing drawing math but move
  it into scene space.
- Layers: density cells (from `density.grid`, `heatColor(v / density.max)`, opacity 0.5)
  when toggled on; obstacle outlines when toggled on (stroke-only rects for placements and
  columns); egress polyline + from/to markers when toggled on and `egress_route` exists.
- Toggle chips: `<button aria-pressed>` for each; density chip renders only when
  `density` is non-null; egress chip only when `egress_route` exists.

- [ ] **Step 3: Badge and legend**

- Replace the verdict block with a badge: label "Compliance & Safety", states
  PASSED / FAILED / NOT VERIFIED using the existing hazard logic, with the safety score.
- Add a legend card after the plan: Emergency exits, Tables, Seats, Items from
  `brief.legend`; retain the symbol key.

- [ ] **Step 4: Rename viewer copy**

Bar title → `Share Layout`; `document.title = `${name} — Share Layout``; loading aria-label
→ "Loading the shared layout"; gate copy → "This layout is protected..."; button →
"Open the layout"; footer "View-only..." stays; section labels unchanged.

- [ ] **Step 5: CSS additions**

Add `.rb-planwrap { touch-action: none; }`, `.rb-viewctl`, `.rb-chip[aria-pressed='true']`,
`.rb-badge` state colors, and `.rb-counts` grid to `ResponderBrief.css`, matching the page's
existing dark contrast system.

- [ ] **Step 6: Run tests + lint**

Run: `npx vitest run src/features/share` then `npm run lint`
Expected: all pass; no new lint warnings

---

### Task 7: Web rename sweep

**Files:**
- Modify: `venflo-web/src/features/share/ShareBrief.jsx`
- Modify: `venflo-web/src/features/share/poster.js`
- Modify: `venflo-web/src/features/planner/ProjectList.jsx`
- Modify: `venflo-web/src/layouts/PlannerLayout.jsx`, `venflo-web/src/App.jsx`,
  `venflo-web/src/api/endpoints.js`, `venflo-web/src/api/client.js`
- Modify: `venflo-web/src/features/share/ShareBrief.test.jsx`

- [ ] **Step 1: Rename ShareBrief copy**

h1 → `Share Layout`; "Publish the brief" → `Publish the layout link`; button →
`Publish layout link`; toasts and body copy reworded ("layout link", "shared layout");
alt text; download names `venflo-share-layout-poster-${id}.png` /
`venflo-share-layout-qr-${id}.png`; "What responders get" → `What viewers get`;
"Open what responders see" → `Open what viewers see`; remaining "brief" copy reworded.

- [ ] **Step 2: Rename poster + comments + tests**

`poster.js:100` → `tracked(ctx, 'SHARE LAYOUT', M, 88, 2.5);`; comments in
poster/App/PlannerLayout/endpoints/client referring to the brand; `ProjectList.jsx:735-736`
dialog copy → "a share link for this venue... does not take the shared layout offline";
`ShareBrief.test.jsx` button regex → `/publish layout link/i`.

- [ ] **Step 3: Verify**

Run: `npx vitest run` and `npm run lint`
Expected: all pass

---

### Task 8: Mobile rename

**Files:**
- Modify: `venflo-mobile/src/screens/share/ShareProjectScreen.tsx`
- Modify: `venflo-mobile/src/api/config.ts` (comment)

- [ ] **Step 1: Rename strings**

`Active response brief` → `Active share link`; `Create a response brief` → `Create a share link`;
share-sheet message → `${project.Proj_Name} — VenFlo shared layout: ${shareUrl}`; body copy
reworded ("The shared layout shows ..."); passcode alert copy → "The shared layout becomes
readable..."; config comment → "shared layout".

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no output

---

### Task 9: Docs + full verification

**Files:**
- Modify: `DEVELOPMENT-ROADMAP.md` (line 10 and 25 brand mentions)

- [ ] **Step 1: Update roadmap**

Replace `Emergency Response Brief` with `Share Layout` in the two rows; keep the `/r/:token`
description.

- [ ] **Step 2: Full verification**

```bash
# backend
cd backend && .venv/Scripts/python.exe -m pytest tests/ -q
# web
cd venflo-web && npm run lint && npx vitest run
# mobile
cd venflo-mobile && npx tsc --noEmit
```

- [ ] **Step 3: Brand sweep**

Run a case-insensitive search for `emergency response brief` across the repo; the only
remaining hits may be historical spec/plan docs and the manuscript/KB source. Report any
unexpected hits.

- [ ] **Step 4: Manual smoke (report results, no commit)**

Pinch/pan on a phone viewport; toggle egress/obstacles/density; check badge states; verify
legend counts against the plan; confirm `020` applies via `init_db.py` on a dev database.
