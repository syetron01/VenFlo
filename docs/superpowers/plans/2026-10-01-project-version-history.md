# Project Version History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give planners a real project version history: an automatic v1 baseline when the first asset is placed, manual "Save version" checkpoints from the editor and compliance screens, a working Statistics screen with change summaries, and a Premium CSV export — with the existing mobile screen lighting up for free.

**Architecture:** All state lands in the dormant `ProjectVersion` table (no migration). A new `backend/app/versions.py` owns snapshot building, diffing, change-text composition, baseline gating, the async writers, and CSV rendering; it reuses the compliance engine through two new public wrappers so a snapshot always freezes exactly what the checker measured. Baseline hooks call one idempotent `ensure_baseline` from every placement-writing path. Web adds a fetch thunk, a rewritten Statistics screen, a new nav tile, and a `SaveVersionModal` mounted on the editor and compliance headers. Mobile is untouched.

**Tech Stack:** FastAPI + SQLAlchemy async + Pydantic v2 (backend), React 19 + Redux Toolkit + Tailwind (web), pytest (backend tests, DB-free style). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-01-project-version-history-design.md`

## Global Constraints

- **No mobile changes.** The mobile stats screen already fetches `/projects/{id}/stats` and renders nulls as "—"; it lights up when rows exist.
- **No restore/rollback.** `ProjV_Snapshot` is stored for future use; nothing writes it back to a project.
- **No new metric producers.** Only `ProjV_SafetyCompliance` is populated; `ProjV_LayoutAccuracy` and `ProjV_Optimization` stay `NULL` and render "—".
- **Viewing and saving are free; CSV export is Premium** (server-enforced with `require_premium`, 402).
- **No PDF export and no `Report`/GCS pipeline work.**
- **No new dependencies.** No frontend test runner is added.
- Backend tests are DB-free (stand-ins/pure functions), matching `backend/tests/` conventions. If the worktree has no backend `.venv`, run pytest with the root interpreter:
  `& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -v` from the worktree's `backend/`.
- Web checks run from `venflo-web/`: `npm run lint` and `npm run build` (`npm install` once in a fresh worktree).
- Column naming stays `{TableAbbr}_{ColumnName}` (`ProjV_Version`, `ProjV_Snapshot`, ...). Terminology follows the KB: "version history", "Save version".
- Baseline evaluation is best-effort: a snapshot with null metrics must never block the layout write that triggered it.

---

### Task 1: Backend — pure snapshot engine + tests

**Files:**
- Create: `backend/app/versions.py` (pure builders only in this task)
- Create: `backend/tests/test_versions.py`

**Interfaces:**
- Consumes: nothing (pure module; engine inputs arrive as plain dicts).
- Produces (used by Tasks 2-3):
  - `SNAPSHOT_FORMAT: int = 1`, `CSV_HEADER: list[str]`
  - `build_snapshot(project, inputs, summary, status) -> dict`
  - `status_from_violations(violations) -> str`
  - `diff_snapshots(previous: dict | None, current: dict) -> list[str]`
  - `compose_changes(changes: list[str], note: str | None = None) -> str`
  - `needs_baseline(version_count: int, placement_count: int) -> bool`
  - `project_has_layout(project, placements) -> bool`
  - `versions_to_csv(versions) -> str`

- [ ] **Step 1: Write the failing tests**

Create `backend/tests/test_versions.py`:

```python
"""Project version snapshots: payload, diff phrases, CSV.

Pure builders only — the DB writers are exercised by the live integration
pass, in the same DB-free style as the rest of the suite.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_versions.py -v
"""

import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.versions import (  # noqa: E402
    build_snapshot,
    compose_changes,
    diff_snapshots,
    needs_baseline,
    project_has_layout,
    status_from_violations,
    versions_to_csv,
)


def project(**overrides):
    base = dict(Proj_ID=1, Proj_Name="Tech Summit", Owner_ID=9,
                Vntyp_ID=None, Proj_CustomDimensions=None,
                Proj_OccupancyClass="A-1")
    base.update(overrides)
    return SimpleNamespace(**base)


def placement(pid, x=1.0, y=2.0, rotation=0, asset_id=5):
    return {
        "id": pid, "asset_id": asset_id, "x": x, "y": y, "w": 1.5, "h": 1.5,
        "rotation": rotation, "label": f"Table {pid}",
        "category": "Furniture & Seating", "name": "Round Table",
    }


def inputs(**overrides):
    base = dict(
        project=project(), width=18.0, height=12.0,
        doors=[{"id": "d1", "wall": "bottom", "position": 9.0, "width": 1.2,
                "type": "entrance"}],
        windows=[{"id": "w1", "wall": "left", "position": 3.0, "width": 1.5}],
        placements=[placement(1)], occupancy=100, rules={},
    )
    base.update(overrides)
    return base


def summary(score=85, occ_class="A-1"):
    return {"score": score, "occupancy_class": occ_class}


class TestBuildSnapshot:
    def test_freezes_geometry_and_placements(self):
        snap = build_snapshot(project(Vntyp_ID=4), inputs(), summary(), "warning")
        assert snap["format"] == 1
        assert snap["geometry"]["width"] == 18.0
        assert snap["geometry"]["venue_type_id"] == 4
        assert snap["geometry"]["doors"][0]["id"] == "d1"
        assert snap["placements"] == [{
            "id": 1, "asset_id": 5, "x": 1.0, "y": 2.0, "rotation": 0.0,
            "width": 1.5, "height": 1.5, "label": "Table 1",
        }]
        assert snap["occupancy"] == 100
        assert snap["safety_score"] == 85
        assert snap["status"] == "warning"
        assert snap["evaluated_at"]

    def test_missing_summary_stores_null_score(self):
        snap = build_snapshot(project(), inputs(), None, None)
        assert snap["safety_score"] is None
        assert snap["status"] is None
        assert snap["occupancy_class"] == "A-1"   # falls back to the project row


class TestStatusFromViolations:
    def test_critical_is_violation(self):
        assert status_from_violations([{"Vltn_Severity": "critical"}]) == "violation"

    def test_warnings_only_is_warning(self):
        assert status_from_violations([{"Vltn_Severity": "warning"}]) == "warning"

    def test_clean_is_safe(self):
        assert status_from_violations([]) == "safe"


class TestDiffSnapshots:
    def test_first_version_describes_the_baseline(self):
        snap = build_snapshot(project(), inputs(), summary(), "safe")
        assert diff_snapshots(None, snap) == ["Initial layout · 1 asset · 18×12 m"]

    def test_identical_snapshots_produce_no_phrases(self):
        snap = build_snapshot(project(), inputs(), summary(), "safe")
        assert diff_snapshots(snap, snap) == []

    def test_counts_added_and_moved(self):
        before = build_snapshot(project(), inputs(), summary(), "safe")
        after = build_snapshot(project(), inputs(
            placements=[placement(1, x=5.0), placement(2)]), summary(), "safe")
        phrases = diff_snapshots(before, after)
        assert "added 1 asset" in phrases
        assert "moved 1 asset" in phrases

    def test_removed_assets_are_reported(self):
        before = build_snapshot(project(), inputs(
            placements=[placement(1), placement(2)]), summary(), "safe")
        after = build_snapshot(project(), inputs(placements=[placement(1)]), summary(), "safe")
        assert diff_snapshots(before, after) == ["removed 1 asset"]

    def test_room_resize_is_reported(self):
        before = build_snapshot(project(), inputs(), summary(), "safe")
        after = build_snapshot(project(), inputs(width=20.0), summary(), "safe")
        assert "resized room 18×12 → 20×12 m" in diff_snapshots(before, after)

    def test_door_width_change_is_reported(self):
        before = build_snapshot(project(), inputs(), summary(), "safe")
        after = build_snapshot(project(), inputs(doors=[
            {"id": "d1", "wall": "bottom", "position": 9.0, "width": 0.9,
             "type": "entrance"}]), summary(), "safe")
        assert "narrowed door 1.2 → 0.9 m" in diff_snapshots(before, after)

    def test_added_window_is_reported(self):
        before = build_snapshot(project(), inputs(windows=[]), summary(), "safe")
        after = build_snapshot(project(), inputs(), summary(), "safe")
        assert "added 1 window" in diff_snapshots(before, after)

    def test_occupancy_and_class_changes_are_reported(self):
        before = build_snapshot(project(), inputs(), summary(), "safe")
        after = build_snapshot(
            project(Proj_OccupancyClass="A-2"),
            inputs(occupancy=120),
            summary(occ_class="A-2"), "safe")
        phrases = diff_snapshots(before, after)
        assert "expected guests 100 → 120" in phrases
        assert "occupancy classification A-1 → A-2" in phrases

    def test_venue_template_change_is_reported(self):
        before = build_snapshot(project(Vntyp_ID=4), inputs(), summary(), "safe")
        after = build_snapshot(project(Vntyp_ID=7), inputs(), summary(), "safe")
        assert "venue template changed" in diff_snapshots(before, after)


class TestComposeChanges:
    def test_joins_phrases_with_middots(self):
        assert compose_changes(["added 1 asset", "moved 2 assets"]) == \
            "added 1 asset · moved 2 assets"

    def test_note_is_appended(self):
        assert compose_changes(["added 1 asset"], "  widened the aisle  ") == \
            "added 1 asset — Note: widened the aisle"

    def test_empty_diff_still_reads(self):
        assert compose_changes([], None) == "No layout changes"

    def test_empty_diff_with_note_keeps_the_note(self):
        assert compose_changes([], "checked before the client walkthrough") == \
            "No layout changes — Note: checked before the client walkthrough"


class TestBaselineGating:
    def test_needs_a_version_when_layout_has_assets(self):
        assert needs_baseline(0, 3) is True

    def test_no_baseline_without_assets(self):
        assert needs_baseline(0, 0) is False

    def test_no_second_baseline(self):
        assert needs_baseline(2, 5) is False


class TestProjectHasLayout:
    def test_custom_dimensions_count(self):
        assert project_has_layout(
            project(Proj_CustomDimensions={"width": 18, "height": 12}), []) is True

    def test_venue_template_counts(self):
        assert project_has_layout(project(Vntyp_ID=4), []) is True

    def test_placement_counts(self):
        assert project_has_layout(project(), [placement(1)]) is True

    def test_empty_project_has_nothing_to_save(self):
        assert project_has_layout(project(), []) is False

    def test_json_string_dimensions_are_parsed(self):
        assert project_has_layout(
            project(Proj_CustomDimensions='{"width": 18, "height": 12}'), []) is True


class TestCsv:
    def _version(self, number=1, created=None, accuracy=None, safety=85,
                 optimization=None, changes="Initial layout"):
        from datetime import datetime, timezone
        return SimpleNamespace(
            ProjV_Version=number,
            ProjV_CreatedAt=created or datetime(2026, 10, 1, 12, 0, tzinfo=timezone.utc),
            ProjV_LayoutAccuracy=accuracy,
            ProjV_SafetyCompliance=safety,
            ProjV_Optimization=optimization,
            ProjV_Changes=changes,
        )

    def test_header_matches_the_mobile_export(self):
        lines = versions_to_csv([]).strip().splitlines()
        assert lines[0] == "Version,Date,Layout accuracy,Safety compliance,Optimization,Changes"

    def test_nulls_are_blank_not_zero(self):
        row = versions_to_csv([self._version()]).strip().splitlines()[1]
        assert row == "1,2026-10-01,,85,,Initial layout"

    def test_commas_in_changes_are_quoted(self):
        row = versions_to_csv([self._version(changes="Moved 2, added 1")]).strip().splitlines()[1]
        assert '"Moved 2, added 1"' in row
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/test_versions.py -v`
(from the worktree's `backend/`)
Expected: collection error — `ModuleNotFoundError: No module named 'app.versions'`.

- [ ] **Step 3: Implement the pure module**

Create `backend/app/versions.py`:

```python
"""Project version snapshots — frozen layout history.

The builders at the top are pure: they turn loaded project state into the
snapshot payload, the diff between two snapshots, the stored change text,
and the CSV export. The async writers at the bottom are the only parts that
touch the database.
"""

import csv
import io
import json
from datetime import datetime, timezone

SNAPSHOT_FORMAT = 1
MOVE_EPSILON = 0.01      # metres — below this a relocation is float noise
ROTATION_EPSILON = 1     # degrees
CSV_HEADER = ["Version", "Date", "Layout accuracy", "Safety compliance",
              "Optimization", "Changes"]


def _fmt_metric(value):
    """CSV cell for a nullable metric: blank, never a fake zero."""
    return "" if value is None else f"{float(value):g}"


def _parsed(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (TypeError, ValueError):
            return None
    return value


def build_snapshot(project, inputs, summary, status):
    """Freeze the layout exactly as the engine measured it. Pure.

    `inputs` is `compliance.router.load_engine_inputs` output, so the frozen
    geometry is the resolved one (custom dimensions over template), and a
    snapshot cannot drift from what the checker saw.
    """
    return {
        "format": SNAPSHOT_FORMAT,
        "geometry": {
            "width": float(inputs["width"]),
            "height": float(inputs["height"]),
            "doors": inputs["doors"],
            "windows": inputs["windows"],
            "venue_type_id": project.Vntyp_ID,
        },
        "placements": [
            {
                "id": p["id"],
                "asset_id": p.get("asset_id"),
                "x": float(p["x"]),
                "y": float(p["y"]),
                "rotation": float(p["rotation"] or 0),
                "width": float(p["w"]),
                "height": float(p["h"]),
                "label": p["label"],
            }
            for p in inputs["placements"]
        ],
        "occupancy": inputs["occupancy"],
        "occupancy_class": (
            (summary or {}).get("occupancy_class")
            or inputs["project"].Proj_OccupancyClass
        ),
        "safety_score": (summary or {}).get("score"),
        "status": status,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
    }


def status_from_violations(violations):
    """The same Safe / Warning / Violation derivation `_persist_check` uses."""
    if any(v.get("Vltn_Severity") == "critical" for v in violations):
        return "violation"
    return "warning" if violations else "safe"


def _placement_index(snapshot):
    return {p["id"]: p for p in snapshot.get("placements", [])}


def _moved(before, after):
    return (
        abs(before["x"] - after["x"]) > MOVE_EPSILON
        or abs(before["y"] - after["y"]) > MOVE_EPSILON
        or abs((before.get("rotation") or 0) - (after.get("rotation") or 0)) > ROTATION_EPSILON
    )


def _opening_changes(kind, before, after):
    changes = []
    before_by_id = {o["id"]: o for o in before}
    after_by_id = {o["id"]: o for o in after}
    added = len(set(after_by_id) - set(before_by_id))
    removed = len(set(before_by_id) - set(after_by_id))
    if added:
        changes.append(f"added {added} {kind}{'s' if added != 1 else ''}")
    if removed:
        changes.append(f"removed {removed} {kind}{'s' if removed != 1 else ''}")
    for oid in set(before_by_id) & set(after_by_id):
        old_w = float(before_by_id[oid].get("width") or 0)
        new_w = float(after_by_id[oid].get("width") or 0)
        if abs(old_w - new_w) > MOVE_EPSILON:
            changes.append(
                f"{'widened' if new_w > old_w else 'narrowed'} {kind} {old_w:g} → {new_w:g} m")
    return changes


def diff_snapshots(previous, current):
    """Human phrases for what changed between two snapshots.

    `previous is None` describes the first version instead of an empty diff —
    the baseline row still has to say what it contains.
    """
    if previous is None:
        g = current["geometry"]
        n = len(current["placements"])
        return [f"Initial layout · {n} asset{'s' if n != 1 else ''} · {g['width']:g}×{g['height']:g} m"]

    changes = []
    before = _placement_index(previous)
    after = _placement_index(current)
    added = len(set(after) - set(before))
    removed = len(set(before) - set(after))
    moved = sum(1 for pid in set(before) & set(after) if _moved(before[pid], after[pid]))
    if added:
        changes.append(f"added {added} asset{'s' if added != 1 else ''}")
    if removed:
        changes.append(f"removed {removed} asset{'s' if removed != 1 else ''}")
    if moved:
        changes.append(f"moved {moved} asset{'s' if moved != 1 else ''}")

    pg, cg = previous["geometry"], current["geometry"]
    if (pg["width"], pg["height"]) != (cg["width"], cg["height"]):
        changes.append(
            f"resized room {pg['width']:g}×{pg['height']:g} → {cg['width']:g}×{cg['height']:g} m")
    changes.extend(_opening_changes("door", pg.get("doors", []), cg.get("doors", [])))
    changes.extend(_opening_changes("window", pg.get("windows", []), cg.get("windows", [])))

    if previous.get("occupancy") != current.get("occupancy"):
        changes.append(f"expected guests {previous.get('occupancy')} → {current.get('occupancy')}")
    if previous.get("occupancy_class") != current.get("occupancy_class"):
        changes.append(
            "occupancy classification "
            f"{previous.get('occupancy_class')} → {current.get('occupancy_class')}")
    if pg.get("venue_type_id") != cg.get("venue_type_id"):
        changes.append("venue template changed")
    return changes


def compose_changes(changes, note=None):
    """The stored `ProjV_Changes` text: auto phrases plus the planner's note."""
    text = " · ".join(changes) if changes else "No layout changes"
    note = (note or "").strip()
    return f"{text} — Note: {note}" if note else text


def needs_baseline(version_count, placement_count):
    """A project earns its first version only once a real layout exists."""
    return version_count == 0 and placement_count > 0


def project_has_layout(project, placements):
    """True when there is something to snapshot.

    The engine always resolves *some* geometry (it falls back to a 20×15
    room), so "has layout" is judged on stored state instead: custom
    dimensions, a venue template, or at least one asset.
    """
    custom = _parsed(project.Proj_CustomDimensions) or {}
    return (
        bool(custom.get("width") or custom.get("height"))
        or project.Vntyp_ID is not None
        or bool(placements)
    )


def versions_to_csv(versions):
    """The export, matching the mobile columns exactly (nulls are blank)."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(CSV_HEADER)
    for v in versions:
        writer.writerow([
            v.ProjV_Version,
            v.ProjV_CreatedAt.date().isoformat() if v.ProjV_CreatedAt else "",
            _fmt_metric(v.ProjV_LayoutAccuracy),
            _fmt_metric(v.ProjV_SafetyCompliance),
            _fmt_metric(v.ProjV_Optimization),
            v.ProjV_Changes or "",
        ])
    return buf.getvalue()
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/test_versions.py -v`
Expected: 29 passed.

- [ ] **Step 5: Run the full backend suite**

Run: `& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -q`
Expected: 465 passed (436 baseline + 29 new).

- [ ] **Step 6: Commit**

```bash
git add backend/app/versions.py backend/tests/test_versions.py
git commit -m "feat(api): add project version snapshot builders"
```

---

### Task 2: Backend — engine wrappers, writers, baseline hooks

**Files:**
- Modify: `backend/app/compliance/router.py` (add `asset_id` to engine placements; add two public wrappers after `_run_engine`, around line 553)
- Modify: `backend/app/versions.py` (add DB imports + async writers at the end)
- Modify: `backend/app/canvas/router.py` (`add_placement` ~line 190-204; `auto_arrange` ~line 322)
- Modify: `backend/app/assistant/router.py` (chat after `_persist_check` ~line 375; undo after `_persist_check` ~line 600)
- Test: `backend/tests/test_versions.py` (no new tests; full suite must stay green)

**Interfaces:**
- Consumes (Task 1): `build_snapshot`, `diff_snapshots`, `compose_changes`, `needs_baseline`, `project_has_layout`, `status_from_violations`.
- Produces:
  - `compliance.router.load_engine_inputs(proj_id, db) -> dict`
  - `compliance.router.evaluate_layout(proj_id, inputs) -> tuple[list, dict]`
  - `versions.ensure_baseline(project, db, actor_id) -> ProjectVersion | None` (commits)
  - `versions.create_version(project, db, actor_id, note=None) -> ProjectVersion` (commits; raises `HTTPException(422)` with no layout — used in Task 3)
  - Engine placement dicts gain an `"asset_id"` key.

- [ ] **Step 1: Add the `asset_id` key to engine placements**

In `backend/app/compliance/router.py`, inside `_load_engine_inputs`, the placement dict at lines 522-535 starts with:

```python
        placements.append({
            "id": p.AsstP_ID,
```

Change it to:

```python
        placements.append({
            "id": p.AsstP_ID,
            # Version snapshots keep the asset reference so a future restore
            # can recreate the placement; the engine ignores the extra key.
            "asset_id": p.Asset_ID,
```

- [ ] **Step 2: Add the public engine wrappers**

In `backend/app/compliance/router.py`, immediately after `_run_engine` (lines 551-552), add:

```python
async def load_engine_inputs(proj_id, db):
    """Public read-only entry point for the checker's exact inputs.

    Version snapshots freeze what this returns, so history can never drift
    from what the rule engine actually measured. Layout writes keep using
    `_run_engine` / `_persist_check`.
    """
    return await _load_engine_inputs(proj_id, db)


def evaluate_layout(proj_id, inputs):
    """Public wrapper over the pure rule engine. Returns (violations, summary)."""
    return _evaluate(proj_id, inputs)
```

- [ ] **Step 3: Add the async writers to `versions.py`**

In `backend/app/versions.py`, replace the import block at the top with:

```python
import csv
import io
import json
import logging
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import func, select

from app.models import AssetPlacement, Project, ProjectVersion
from app.system_log import write_log

logger = logging.getLogger(__name__)
```

(Keep `SNAPSHOT_FORMAT` and the rest of the pure code unchanged below the imports.)

Then append at the end of the file:

```python
async def _evaluate_best_effort(proj_id, inputs):
    """Score the layout, or shrug.

    The score is a bonus on a snapshot — a computational hiccup must never
    block the save (or the placement) that triggered it.
    """
    from app.compliance.router import evaluate_layout

    try:
        violations, summary = evaluate_layout(proj_id, inputs)
        return summary, status_from_violations(violations)
    except Exception:
        logger.exception("version evaluation failed for project %s", proj_id)
        return None, None


async def ensure_baseline(project, db, actor_id):
    """Create v1 the first time a project has a real layout.

    Safe to call from every placement-writing path: it no-ops once a version
    exists or while the project still has no assets, so nothing can
    double-create. Commits.
    """
    from app.compliance.router import load_engine_inputs

    version_count = (await db.execute(
        select(func.count()).select_from(ProjectVersion)
        .where(ProjectVersion.Proj_ID == project.Proj_ID))).scalar() or 0
    if version_count:
        return None
    placement_count = (await db.execute(
        select(func.count()).select_from(AssetPlacement)
        .where(AssetPlacement.Proj_ID == project.Proj_ID))).scalar() or 0
    if not needs_baseline(version_count, placement_count):
        return None

    inputs = await load_engine_inputs(project.Proj_ID, db)
    summary, status = await _evaluate_best_effort(project.Proj_ID, inputs)
    snapshot = build_snapshot(project, inputs, summary, status)
    changes = compose_changes(diff_snapshots(None, snapshot), None)

    row = ProjectVersion(
        Proj_ID=project.Proj_ID,
        ProjV_Version=1,
        ProjV_SafetyCompliance=summary.get("score") if summary else None,
        ProjV_Changes=changes,
        ProjV_Snapshot=snapshot,
    )
    project.Proj_Version = 1
    db.add(row)
    write_log(db, severity="info", module="Projects", event="Project version saved",
              source=actor_id, subject=project.Owner_ID,
              detail=f"'{project.Proj_Name}' — v1 (automatic baseline): {changes}")
    await db.commit()
    await db.refresh(row)
    return row


async def create_version(project, db, actor_id, note=None):
    """Freeze the current layout as the next version. Commits.

    The project row is locked for the duration so two concurrent saves can
    never pick the same `ProjV_Version` (the unique constraint would 500 one
    of them).
    """
    from app.compliance.router import load_engine_inputs

    await db.execute(
        select(Project.Proj_ID)
        .where(Project.Proj_ID == project.Proj_ID)
        .with_for_update()
    )

    latest = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == project.Proj_ID)
        .order_by(ProjectVersion.ProjV_Version.desc())
        .limit(1))).scalar_one_or_none()

    inputs = await load_engine_inputs(project.Proj_ID, db)
    if not project_has_layout(project, inputs["placements"]):
        raise HTTPException(status_code=422,
                            detail="Nothing to save yet — build a layout first.")

    summary, status = await _evaluate_best_effort(project.Proj_ID, inputs)
    snapshot = build_snapshot(project, inputs, summary, status)
    previous = latest.ProjV_Snapshot if latest else None
    changes = compose_changes(diff_snapshots(previous, snapshot), note)
    next_number = (latest.ProjV_Version if latest else 0) + 1

    row = ProjectVersion(
        Proj_ID=project.Proj_ID,
        ProjV_Version=next_number,
        ProjV_SafetyCompliance=summary.get("score") if summary else None,
        ProjV_Changes=changes,
        ProjV_Snapshot=snapshot,
    )
    project.Proj_Version = next_number
    db.add(row)
    write_log(db, severity="info", module="Projects", event="Project version saved",
              source=actor_id, subject=project.Owner_ID,
              detail=f"'{project.Proj_Name}' — v{next_number}: {changes}")
    await db.commit()
    await db.refresh(row)
    return row
```

- [ ] **Step 4: Hook the canvas placement write**

In `backend/app/canvas/router.py`, add to the imports at the top:

```python
from app.versions import ensure_baseline
```

In `add_placement` (lines 183-204), capture the project and hook the baseline:

```python
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    placement = AssetPlacement(
        Proj_ID=proj_id,
        Asset_ID=data.Asset_ID,
        AsstP_X=data.AsstP_X,
        AsstP_Y=data.AsstP_Y,
        AsstP_Rotation=data.AsstP_Rotation,
        AsstP_Width=data.AsstP_Width,
        AsstP_Height=data.AsstP_Height,
        AsstP_Label=data.AsstP_Label,
    )
    db.add(placement)
    # First asset on a project's canvas earns it a v1 baseline; every later
    # checkpoint is an explicit "Save version". No-op once a version exists.
    await ensure_baseline(project, db, current_user.User_ID)
    await db.commit()
    await db.refresh(placement)
    return _placement_to_response(placement)
```

- [ ] **Step 5: Hook the auto-arrange paths**

In `backend/app/canvas/router.py`, inside `auto_arrange`, after the scoring call at line 322 and before the `return`:

```python
    _, summary = _evaluate(proj_id, {**inputs, "placements": scored})

    # Generating or re-arranging a layout can be the first time a project
    # has assets — the baseline covers that path too. The solver commits its
    # placements itself, so the baseline lands in its own transaction.
    await ensure_baseline(project, db, current_user.User_ID)

    return {
```

- [ ] **Step 6: Hook the assistant chat and undo writes**

In `backend/app/assistant/router.py`, add `from app.versions import ensure_baseline` to the top-level imports.

In the chat handler, directly after `await _persist_check(proj_id, violations, new_summary, db)` (line 375):

```python
    await _persist_check(proj_id, violations, new_summary, db)
    await ensure_baseline(project, db, current_user.User_ID)
```

In `assistant_undo`, directly after `await _persist_check(proj_id, violations, summary, db)` (line 600):

```python
    await _persist_check(proj_id, violations, summary, db)
    await ensure_baseline(project, db, current_user.User_ID)
```

(The early-return branch for "no room defined" intentionally skips the baseline — there is no layout to freeze.)

- [ ] **Step 7: Verify imports and the full suite**

Run (from the worktree's `backend/`):

```powershell
& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -c "import app.main; print('imports ok')"
& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -q
```

Expected: `imports ok` then 465 passed.

- [ ] **Step 8: Commit**

```bash
git add backend/app/versions.py backend/app/compliance/router.py backend/app/canvas/router.py backend/app/assistant/router.py
git commit -m "feat(api): write project version baselines on first layout"
```

---

### Task 3: Backend — preview, save, and CSV export endpoints

**Files:**
- Modify: `backend/app/schemas.py` (add `VersionCreate`, `VersionPreviewOut` after `ProjectVersionOut`, around line 459)
- Modify: `backend/app/projects/router.py` (imports; `_version_to_response` helper; new endpoints after `get_project_stats`)

**Interfaces:**
- Consumes (Tasks 1-2): `versions.build_snapshot`, `versions.diff_snapshots`, `versions.compose_changes`, `versions.project_has_layout`, `versions.status_from_violations`, `versions.versions_to_csv`, `versions.create_version`, `compliance.router.load_engine_inputs`, `compliance.router.evaluate_layout`.
- Produces:
  - `GET /projects/{id}/versions/preview` → `{version, has_layout, changes[], changes_text, metrics{safety_score, occupancy, occupancy_class}}`
  - `POST /projects/{id}/versions` `{note?}` → 201 `ProjectVersionOut` (422 when no layout)
  - `GET /projects/{id}/versions/export` → `text/csv` attachment, Premium (402 for free)

- [ ] **Step 1: Add the schemas**

In `backend/app/schemas.py`, after `ProjectVersionOut` (ends line 459), add:

```python
class VersionCreate(BaseModel):
    # Optional planner note appended to the auto-generated change summary.
    note: Optional[str] = Field(None, max_length=500)


class VersionPreviewOut(BaseModel):
    """What the Save version dialog shows before the planner commits."""

    version: int
    has_layout: bool
    changes: list[str]
    changes_text: str
    metrics: dict
```

- [ ] **Step 2: Update `projects/router.py` imports and add the response helper**

Change the FastAPI import (line 8) to:

```python
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
```

Change the auth import (line 14) from:

```python
from app.auth.middleware import get_current_user
```

to:

```python
from app.auth.middleware import get_current_user, require_premium
```

Change the schema import (line 13) to include the new schemas:

```python
from app.schemas import (
    ProjectCreate, ProjectUpdate, ProjectOut, ProjectListOut,
    ProjectVersionOut, VersionCreate, VersionPreviewOut,
)
```

In the Helpers section (near `_project_to_response`), add:

```python
def _version_to_response(v: ProjectVersion) -> dict:
    return {
        "ProjV_ID": v.ProjV_ID,
        "Proj_ID": v.Proj_ID,
        "ProjV_Version": v.ProjV_Version,
        "ProjV_LayoutAccuracy": v.ProjV_LayoutAccuracy,
        "ProjV_SafetyCompliance": v.ProjV_SafetyCompliance,
        "ProjV_Optimization": v.ProjV_Optimization,
        "ProjV_Changes": v.ProjV_Changes,
        "ProjV_CreatedAt": v.ProjV_CreatedAt.isoformat() if v.ProjV_CreatedAt else None,
    }
```

- [ ] **Step 3: Use the helper in the existing stats endpoint**

In `get_project_stats` (lines 208-233), replace the list comprehension return with:

```python
    return [_version_to_response(v) for v in versions]
```

- [ ] **Step 4: Add the three version endpoints**

In `backend/app/projects/router.py`, after `get_project_stats`, add:

```python
# ---- Version history ----
@router.get("/{proj_id}/versions/preview", response_model=VersionPreviewOut)
async def preview_version(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """What the save dialog shows: the next version number and the exact
    changes a save would record, computed on the engine's own inputs."""
    from app.compliance.router import evaluate_layout, load_engine_inputs
    from app.versions import (
        build_snapshot, compose_changes, diff_snapshots,
        project_has_layout, status_from_violations,
    )

    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await load_engine_inputs(proj_id, db)
    violations, summary = evaluate_layout(proj_id, inputs)

    latest = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == proj_id)
        .order_by(ProjectVersion.ProjV_Version.desc())
        .limit(1)
    )).scalar_one_or_none()

    snapshot = build_snapshot(project, inputs, summary, status_from_violations(violations))
    changes = diff_snapshots(latest.ProjV_Snapshot if latest else None, snapshot)
    return VersionPreviewOut(
        version=(latest.ProjV_Version if latest else 0) + 1,
        has_layout=project_has_layout(project, inputs["placements"]),
        changes=changes,
        changes_text=compose_changes(changes, None),
        metrics={
            "safety_score": summary.get("score"),
            "occupancy": inputs["occupancy"],
            "occupancy_class": summary.get("occupancy_class"),
        },
    )


@router.post("/{proj_id}/versions", response_model=ProjectVersionOut, status_code=201)
async def create_project_version(
    proj_id: int,
    data: VersionCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Freeze the current layout as the next saved version."""
    from app.versions import create_version

    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    row = await create_version(project, db, current_user.User_ID, data.note)
    return _version_to_response(row)


@router.get("/{proj_id}/versions/export")
async def export_project_versions(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """CSV of the version history. Premium only — the KB's historical
    analytics are a paid journey, and the mobile export is gated the same."""
    from app.versions import versions_to_csv

    await _get_owned_project(proj_id, current_user.User_ID, db)
    rows = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == proj_id)
        .order_by(ProjectVersion.ProjV_Version.asc())
    )).scalars().all()
    return Response(
        content=versions_to_csv(rows),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="project-{proj_id}-versions.csv"'},
    )
```

- [ ] **Step 5: Verify imports and the full suite**

Run (from the worktree's `backend/`):

```powershell
& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -c "import app.main; print('imports ok')"
& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -q
```

Expected: `imports ok` then 465 passed.

- [ ] **Step 6: Commit**

```bash
git add backend/app/schemas.py backend/app/projects/router.py
git commit -m "feat(api): version preview, save, and CSV export endpoints"
```

---

### Task 4: Web — data layer, Statistics screen, nav tile

**Files:**
- Modify: `venflo-web/src/api/endpoints.js` (projectApi: add three functions after `stats`, line 63)
- Modify: `venflo-web/src/store/projectSlice.js` (normalizer, thunk, extraReducer case, export)
- Rewrite: `venflo-web/src/features/planner/ProjectStatisticsReports.jsx`
- Modify: `venflo-web/src/layouts/PlannerLayout.jsx` (workflowPaths, tileIconMap, workflowTiles)

**Interfaces:**
- Consumes (Task 3): `GET /versions/preview`, `POST /versions`, `GET /versions/export`.
- Produces (used by Task 5): `projectApi.previewVersions`, `projectApi.createVersion`, `projectApi.exportVersions`; `fetchProjectStats(projectId)` thunk; `state.projects.projectStats[id]` as `{id, version, date, layoutAccuracy, safetyCompliance, optimization, changes}`.

- [ ] **Step 1: Add the API functions**

In `venflo-web/src/api/endpoints.js`, in `projectApi` after `stats: (id) => apiFetch(`/projects/${id}/stats`),`, add:

```js
  // Version history (Module 2). Preview powers the save dialog; the export
  // is Premium-enforced server-side.
  previewVersions: (id) => apiFetch(`/projects/${id}/versions/preview`),

  createVersion: (id, note) =>
    apiFetch(`/projects/${id}/versions`, { method: 'POST', body: { note: note || null } }),

  exportVersions: (id) =>
    apiDownload(`/projects/${id}/versions/export`, `project-${id}-versions.csv`),
```

(`apiDownload` is already imported at the top of the file.)

- [ ] **Step 2: Add the normalizer and thunk to `projectSlice.js`**

In `venflo-web/src/store/projectSlice.js`, after `normalizePlacement` (line 39), add:

```js
/* Version rows arrive as ProjV_*; the Statistics screen speaks camelCase. */
function normalizeVersion(v) {
  return {
    id: v.ProjV_ID,
    version: v.ProjV_Version,
    date: v.ProjV_CreatedAt || null,
    layoutAccuracy: v.ProjV_LayoutAccuracy,
    safetyCompliance: v.ProjV_SafetyCompliance,
    optimization: v.ProjV_Optimization,
    changes: v.ProjV_Changes || '',
  };
}
```

After `fetchProjects` (ends line 53), add:

```js
export const fetchProjectStats = createAsyncThunk(
  'projects/fetchProjectStats',
  async (projectId, { rejectWithValue }) => {
    try {
      const versions = await projectApi.stats(projectId);
      return { projectId, versions: versions.map(normalizeVersion) };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);
```

In `extraReducers`, after the `fetchProjects` block (ends line 359), add:

```js
      // fetchProjectStats
      .addCase(fetchProjectStats.fulfilled, (state, action) => {
        state.projectStats[action.payload.projectId] = action.payload.versions;
      })
```

- [ ] **Step 3: Rewrite the Statistics screen**

Replace the entire contents of `venflo-web/src/features/planner/ProjectStatisticsReports.jsx` with:

```jsx
import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { fetchProjectStats } from '../../store/projectSlice';
import { projectApi } from '../../api/endpoints';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

/**
 * Project Statistics & Reports — the version register.
 *
 * One reading per saved version: the headline metrics with their movement
 * since v1, then the version-by-version table of what changed. A NULL metric
 * renders as "—", never 0: "not measured" and "scored zero" are different
 * claims, and only the rule engine's safety score is measured today.
 */

const pct = (value) => (value == null ? '—' : `${Math.round(value)}%`);

function sinceV1(stats, key) {
  const values = stats.map((v) => v[key]).filter((v) => v != null);
  if (values.length < 2) return '—';
  const diff = Math.round(values[values.length - 1] - values[0]);
  if (diff === 0) return 'no change since v1';
  return `${diff > 0 ? '+' : ''}${diff} since v1`;
}

export default function ProjectStatisticsReports() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const prefs = useDateTimePrefs();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects, projectStats } = useSelector((state) => state.projects);
  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const stats = projectStats[id] || [];
  const isFree = currentUser?.User_Tier === 'free';

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    dispatch(fetchProjectStats(Number(id))).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [dispatch, id]);

  const handleExport = async () => {
    if (isFree || stats.length === 0) return;
    setExporting(true);
    try {
      await projectApi.exportVersions(id);
      setToast('Version history downloaded.');
    } catch (err) {
      setToast(err.message || 'Could not export the version history.');
    } finally {
      setExporting(false);
      setTimeout(() => setToast(''), 2800);
    }
  };

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-venflo-gray-500">Project not found.</p>
        <Link to="/planner/projects" className="text-venflo-blue text-sm hover:underline">Back to Projects</Link>
      </div>
    );
  }

  const latest = stats[stats.length - 1] || null;
  const cards = [
    {
      label: 'Layout Accuracy',
      value: latest?.layoutAccuracy,
      change: sinceV1(stats, 'layoutAccuracy'),
    },
    {
      label: 'Safety Compliance',
      value: latest?.safetyCompliance ?? project.Proj_ComplianceScore,
      change: sinceV1(stats, 'safetyCompliance'),
    },
    {
      label: 'Optimization',
      value: latest?.optimization ?? project.Proj_OptimizationScore,
      change: sinceV1(stats, 'optimization'),
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link to={`/planner/projects/${id}/editor`} className="text-sm text-venflo-blue hover:underline">← Back to Editor</Link>
          <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">
            Project Statistics &amp; Reports — {project.Proj_Name}
          </h1>
        </div>
        <button
          onClick={handleExport}
          disabled={isFree || exporting || stats.length === 0}
          title={isFree ? 'Premium feature — upgrade in Account Settings' : undefined}
          className="shrink-0 bg-white border border-venflo-border rounded-lg px-4 py-2 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
        >
          {exporting ? 'Preparing…' : `${isFree ? '🔒 ' : ''}Export CSV`}
        </button>
      </div>

      {toast && (
        <div aria-live="polite" className="rounded-lg border border-venflo-border bg-white p-3 text-[13px] font-semibold text-venflo-text">
          {toast}
        </div>
      )}

      {/* Headline metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {cards.map((m) => (
          <div key={m.label} className="bg-white rounded-xl border border-venflo-gray-200 p-5">
            <p className="text-xs text-venflo-gray-500 uppercase">{m.label}</p>
            <p className="text-3xl font-bold text-venflo-gray-900 mt-1">{pct(m.value)}</p>
            <p className="text-xs text-venflo-text-soft mt-1">{m.change}</p>
          </div>
        ))}
      </div>

      {/* Version history */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-5 animate-pulse rounded bg-venflo-gray-100" />
            ))}
          </div>
        ) : stats.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-[14px] font-bold text-venflo-text">No versions recorded yet</p>
            <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
              A first version is saved automatically when the project gets its first asset.
              After that, use <b>Save version</b> in the Layout Editor or Constraint Analysis
              to checkpoint the layout and explain why.
            </p>
            <Link to={`/planner/projects/${id}/editor`}
                  className="mt-4 inline-block rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light">
              Open the editor
            </Link>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-venflo-gray-50 border-b border-venflo-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-semibold">Version</th>
                <th className="text-left px-4 py-3 font-semibold">Date</th>
                <th className="text-left px-4 py-3 font-semibold">Accuracy</th>
                <th className="text-left px-4 py-3 font-semibold">Compliance</th>
                <th className="text-left px-4 py-3 font-semibold">Optimization</th>
                <th className="text-left px-4 py-3 font-semibold">Changes</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((v) => (
                <tr key={v.version} className="border-b border-venflo-gray-100 align-top">
                  <td className="px-4 py-3 font-medium">v{v.version}</td>
                  <td className="px-4 py-3 text-venflo-gray-500 whitespace-nowrap">
                    {v.date ? formatDate(v.date, prefs) : '—'}
                  </td>
                  <td className="px-4 py-3">{pct(v.layoutAccuracy)}</td>
                  <td className="px-4 py-3">{pct(v.safetyCompliance)}</td>
                  <td className="px-4 py-3">{pct(v.optimization)}</td>
                  <td className="px-4 py-3 text-venflo-gray-500 text-xs">{v.changes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Add the nav tile**

In `venflo-web/src/layouts/PlannerLayout.jsx`:

1. Line 49 — include `stats` so the screen keeps the workflow rail:
```js
const workflowPaths = ['editor', 'compliance', 'simulation', 'flow-analytics', 'share', 'review', 'stats'];
```

2. Line 176 — reuse the analytics mark for the new tile:
```js
const tileIconMap = { layout: IconLayout, compliance: IconCompliance, analytics: IconAnalytics, sim: IconSim, share: IconShare, stats: IconAnalytics };
```

3. In `workflowTiles` (line 219), insert after the Violation Check entry:
```js
    // Version history: how the layout and its safety score moved across saves.
    { to: id ? `/planner/projects/${id}/stats` : '/planner/projects', label: 'Statistics', sub: 'Review', icon: 'stats' },
```

- [ ] **Step 5: Lint and build**

Run (from `venflo-web/`): `npm run lint` then `npm run build`.
Expected: no warnings in touched files; build succeeds.

- [ ] **Step 6: Commit**

```bash
git add venflo-web/src/api/endpoints.js venflo-web/src/store/projectSlice.js venflo-web/src/features/planner/ProjectStatisticsReports.jsx venflo-web/src/layouts/PlannerLayout.jsx
git commit -m "feat(web): show project version history on the statistics screen"
```

---

### Task 5: Web — Save version dialog on editor and compliance screens

**Files:**
- Create: `venflo-web/src/features/planner/SaveVersionModal.jsx`
- Modify: `venflo-web/src/features/canvas/LayoutEditor.jsx` (import, state, header button, toast, modal render)
- Modify: `venflo-web/src/features/compliance/ConstraintAnalysis.jsx` (import, state, header button, modal render)

**Interfaces:**
- Consumes (Task 4): `projectApi.previewVersions(projectId)`, `projectApi.createVersion(projectId, note)`.
- Produces: `<SaveVersionModal projectId projectName onClose onSaved />`; `onSaved(versionRow)` fires after a successful save with the API row (`ProjV_Version`).

- [ ] **Step 1: Create the modal**

Create `venflo-web/src/features/planner/SaveVersionModal.jsx`:

```jsx
import { useEffect, useState } from 'react';
import { projectApi } from '../../api/endpoints';

/**
 * Checkpoint the layout as the next version. The dialog opens on the
 * server's own diff — what a save would record right now — and lets the
 * planner attach a short note explaining why this state matters.
 */
export default function SaveVersionModal({ projectId, projectName, onClose, onSaved }) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadPreview = async () => {
    setLoading(true);
    setLoadError('');
    try {
      setPreview(await projectApi.previewVersions(projectId));
    } catch (err) {
      setLoadError(typeof err === 'string' ? err : 'Could not read the current layout. Try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadPreview(); }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const version = await projectApi.createVersion(projectId, note.trim() || null);
      onSaved(version);
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Could not save this version. Try again.');
      setBusy(false);
    }
    // On success the parent closes and unmounts this modal, so busy is only
    // reset when there is still a modal to reset.
  };

  const canSave = Boolean(preview?.has_layout) && !busy;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onClose()} />

      <div role="dialog" aria-modal="true" aria-labelledby="save-version-title"
           className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id="save-version-title" className="text-[16px] font-bold text-venflo-text">Save version</h2>
            <p className="mt-0.5 text-[12px] text-venflo-text-soft">
              {preview ? `v${preview.version} of ${projectName}` : projectName}
            </p>
          </div>
          <button onClick={onClose} disabled={busy} aria-label="Close"
                  className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-text">
            ✕
          </button>
        </div>

        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
            {error}
          </p>
        )}

        {loading ? (
          <div className="animate-pulse space-y-2">
            <div className="h-4 w-2/3 rounded bg-venflo-gray-100" />
            <div className="h-4 w-1/2 rounded bg-venflo-gray-100" />
          </div>
        ) : loadError ? (
          <div className="rounded-lg border border-venflo-border bg-venflo-gray-50 p-3">
            <p className="text-[12.5px] text-venflo-text-soft">{loadError}</p>
            <button onClick={loadPreview}
                    className="mt-2 rounded-lg border border-venflo-border px-3 py-1.5 text-[12px] font-semibold text-venflo-text hover:bg-white">
              Try again
            </button>
          </div>
        ) : (
          <>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              This save will record
            </p>
            {preview.changes.length === 0 ? (
              <p className="rounded-lg border border-venflo-border bg-venflo-gray-50 p-3 text-[12.5px] text-venflo-text">
                No layout changes since v{preview.version - 1}.
              </p>
            ) : (
              <ul className="space-y-1.5 rounded-lg border border-venflo-border bg-venflo-gray-50 p-3">
                {preview.changes.map((change) => (
                  <li key={change} className="text-[12.5px] text-venflo-text">• {change}</li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-venflo-text-soft">
              Safety compliance now: {preview.metrics.safety_score == null ? '—' : `${preview.metrics.safety_score}%`}
              {' · '}Expected guests: {preview.metrics.occupancy ?? '—'}
            </p>

            {!preview.has_layout && (
              <p className="mt-3 rounded-lg border border-venflo-accent/30 bg-venflo-accent-light p-3 text-[12.5px] text-venflo-text">
                There is no room or layout to save yet. Draw the room and place an asset first.
              </p>
            )}

            <label className="mt-4 block">
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
                Note (optional)
              </span>
              <textarea value={note} maxLength={500} rows={2}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Why this checkpoint? e.g. widened the main aisle before the client walkthrough"
                        className="w-full rounded-lg border border-venflo-border bg-white px-3.5 py-2.5 text-[13px] text-venflo-text outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue" />
            </label>
          </>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button onClick={save} disabled={!canSave}
                  className="rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50">
            {busy ? 'Saving…' : 'Save version'}
          </button>
          <button onClick={onClose} disabled={busy}
                  className="rounded-lg border border-venflo-border px-4 py-2.5 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Mount it on the Layout Editor**

In `venflo-web/src/features/canvas/LayoutEditor.jsx`:

1. Add the import near the other feature imports:
```jsx
import SaveVersionModal from '../planner/SaveVersionModal';
```

2. Add state near the other `useState` calls (the component uses `showClearModal`; put it beside that):
```jsx
  const [showSaveVersion, setShowSaveVersion] = useState(false);
  const [versionToast, setVersionToast] = useState('');
```

3. Add the handler beside `handleClearCanvas` (line 543):
```jsx
  const handleVersionSaved = (version) => {
    setShowSaveVersion(false);
    setVersionToast(`Saved v${version.ProjV_Version} to the version history.`);
    setTimeout(() => setVersionToast(''), 3500);
  };
```

4. In the page header (line 582), add the button before "Snapshot / Export":
```jsx
          <button onClick={() => setShowSaveVersion(true)}
            title="Freeze the current layout as the next saved version"
            className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M12 3v12M12 15l-4-4M12 15l4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/><path d="M5 19h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
            Save version
          </button>
```

5. Render the toast next to the `canvasError` banner (line 561 block), after it:
```jsx
      {versionToast && (
        <div className="mb-3 rounded-lg border border-venflo-green/25 bg-venflo-green-tint px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-green flex-shrink-0">
          {versionToast}
        </div>
      )}
```

6. Render the modal just before the component's closing `</div>` (the outermost one at the end of the JSX, before the clear-canvas modal block or after it — either is fine as long as it is inside the root):
```jsx
      {showSaveVersion && (
        <SaveVersionModal
          projectId={Number(id)}
          projectName={project?.Proj_Name || 'this project'}
          onClose={() => setShowSaveVersion(false)}
          onSaved={handleVersionSaved}
        />
      )}
```

- [ ] **Step 3: Mount it on the Compliance screen**

In `venflo-web/src/features/compliance/ConstraintAnalysis.jsx`:

1. Add the import:
```jsx
import SaveVersionModal from '../planner/SaveVersionModal';
```

2. Add state near the existing `showAutoResolve` / `toast` state:
```jsx
  const [showSaveVersion, setShowSaveVersion] = useState(false);
```

3. In the page header actions (line 367), add the button before the BFP export button:
```jsx
          <button onClick={() => setShowSaveVersion(true)}
            title="Freeze the current layout as the next saved version"
            className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]">
            Save version
          </button>
```

4. Render the modal before the component's closing tag:
```jsx
      {showSaveVersion && (
        <SaveVersionModal
          projectId={Number(id)}
          projectName={project?.Proj_Name || 'this project'}
          onClose={() => setShowSaveVersion(false)}
          onSaved={(version) => {
            setShowSaveVersion(false);
            setToast(`Saved v${version.ProjV_Version} to the version history.`);
            setTimeout(() => setToast(''), 2800);
          }}
        />
      )}
```

- [ ] **Step 4: Lint and build**

Run (from `venflo-web/`): `npm run lint` then `npm run build`.
Expected: no warnings in touched files; build succeeds.

- [ ] **Step 5: Commit**

```bash
git add venflo-web/src/features/planner/SaveVersionModal.jsx venflo-web/src/features/canvas/LayoutEditor.jsx venflo-web/src/features/compliance/ConstraintAnalysis.jsx
git commit -m "feat(web): save version checkpoints from editor and compliance"
```

---

### Task 6: Integration verification

**Files:** none (verification gate; any fix gets its own commit).

- [ ] **Step 1: Backend suite green**

Run (from `backend/`): `& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -q`
Expected: 465 passed.

- [ ] **Step 2: Web lint + build green**

Run (from `venflo-web/`): `npm run lint`; `npm run build`
Expected: both clean.

- [ ] **Step 3: Live API walk (worktree backend, dev DB)**

Start the worktree backend (copy `backend/.env` from the main checkout if the worktree lacks it) and, as `planner@venflo.com`:

1. `POST /projects` with `{"Proj_Name": "ZZ Version Integration Test", "Proj_Occupancy": 100}` → new project id.
2. `GET /canvas/assets` → take one `Asset_ID`. Then `POST /canvas/projects/{id}/placements` with
   `{"Asset_ID": <asset_id>, "AsstP_X": 2, "AsstP_Y": 2, "AsstP_Rotation": 0, "AsstP_Width": 1.5, "AsstP_Height": 1.5, "AsstP_Label": "Integration Table"}`.
   Expected: response 201, and `GET /projects/{id}/stats` now contains exactly one row with `ProjV_Version: 1`, a real `ProjV_SafetyCompliance`, and an "Initial layout · 1 asset · …" summary.
3. `GET /projects/{id}/versions/preview` → `version: 2`, `has_layout: true`, change list for the baseline (none) plus current metrics.
4. `POST /projects/{id}/versions` `{"note": "integration check"}` → 201, `ProjV_Version: 2`, changes end with "— Note: integration check".
5. `GET /projects/{id}/stats` → two rows, ascending.
6. As `planner@venflo.com` (Premium): `GET /projects/{id}/versions/export` → `text/csv` with the mobile header line and two rows.
7. As `free@venflo.com`: create a project with a placement, then call export → 402.
8. `DELETE /projects/{id}` the throwaway projects (soft delete).

Expected: every step as stated; no 500s.

- [ ] **Step 4: Mobile check (no code changes)**

With Expo running against this backend, open a project that has versions → the existing Stats screen shows the rows (safety compliance populated, accuracy/optimization "—") and its CSV export remains Premium-gated.

- [ ] **Step 5: No commit** unless a fix was required; if so, commit with a `fix(...)` message and re-run Steps 1-2.
