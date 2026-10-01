# v1 on Create + Trimmed Version History — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every new project (and duplicate) starts with a real v1 snapshot; only **Save version** adds v2+. The version history drops all metric cards and the Layout Accuracy / Optimization fields, leaving a plain table: **Version · Date · Compliance · Changes**.

**Architecture:** `create_version` gains an `initial=True` mode used by `create_project` and `duplicate_project`; the first-asset auto-baseline (`ensure_baseline` + `needs_baseline`) and its canvas/assistant hooks are deleted. `next_version_number` becomes the pure numbering helper. The API response and both CSV exports drop the two never-populated metric fields; the DB columns stay (nullable, never written). Web and mobile version-history UIs match the four-column shape.

**Tech Stack:** FastAPI + SQLAlchemy async (backend), React + Redux (web), React Native/Expo (mobile), pytest (DB-free tests).

## Global Constraints

- Editing never creates a version: v1 at creation/duplication, then only explicit Save version increments.
- No migrations; `ProjectVersion.ProjV_LayoutAccuracy` / `ProjV_Optimization` stay in the DB but are no longer exposed or written.
- No new dependencies. Web has no test runner; verification is lint/build + live smoke.
- Backend tests stay DB-free. If the worktree has no backend `.venv`, run pytest via the root interpreter:
  `& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -v` from the worktree's `backend/`.
- The stored `Project.Proj_Version` counter and the list's `v{N}` chip are untouched (pre-existing seed rows may still show a stale counter with no history — accepted, out of scope).
- Baseline: 466 backend tests pass; web `npm run lint` / `npm run build` clean.

---

### Task 1: Backend — creation-time v1, numbering, baseline removal

**Files:**
- Modify: `backend/app/versions.py`
- Modify: `backend/app/projects/router.py` (create + duplicate)
- Modify: `backend/app/canvas/router.py` (remove hooks)
- Modify: `backend/app/assistant/router.py` (remove hooks)
- Modify: `backend/tests/test_versions.py`

**Interfaces:**
- Produces: `versions.next_version_number(existing_versions) -> int`; `versions.create_version(project, db, actor_id, note=None, *, initial=False, initial_changes="Project created")`.
- Removes: `versions.ensure_baseline`, `versions.needs_baseline`.

- [ ] **Step 1: Replace `needs_baseline` with the numbering helper**

In `backend/app/versions.py`, replace the `needs_baseline` function (lines 177-179) with:

```python
def next_version_number(existing_versions):
    """The number the next snapshot receives — the first version is v1."""
    numbers = list(existing_versions)
    return max(numbers) + 1 if numbers else 1
```

- [ ] **Step 2: Add the `initial` mode to `create_version` and delete `ensure_baseline`**

In `backend/app/versions.py`, delete the whole `ensure_baseline` function (lines 230-279, from `async def ensure_baseline` through its `return row`), then replace `create_version` with:

```python
async def create_version(project, db, actor_id, note=None, *, initial=False,
                         initial_changes="Project created"):
    """Freeze the current layout as the next version. Commits.

    `initial=True` writes the creation-time v1: it is allowed before any
    layout exists, and its change text says how the project began. Every
    later version comes from an explicit Save version.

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
    if not initial and not project_has_layout(project, inputs["placements"]):
        raise HTTPException(status_code=422,
                            detail="Nothing to save yet — build a layout first.")

    summary, status = await evaluate_best_effort(project.Proj_ID, inputs)
    snapshot = build_snapshot(project, inputs, summary, status)
    previous = latest.ProjV_Snapshot if latest else None
    if initial:
        changes = initial_changes
    else:
        changes = compose_changes(diff_snapshots(previous, snapshot), note)
    next_number = next_version_number([latest.ProjV_Version] if latest else [])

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

Then trim the now-unused imports at the top of the file:

```python
from sqlalchemy import select

from app.models import Project, ProjectVersion
```

(`func` and `AssetPlacement` were only used by `ensure_baseline`; `Project` and `ProjectVersion` remain.)

- [ ] **Step 3: Create v1 in `create_project`**

In `backend/app/projects/router.py`, replace the tail of `create_project` (lines 113-119) with:

```python
    write_log(db, severity="info", module="Projects",
              event=f"Project created — {label}" if label else "Project created",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"'{project.Proj_Name}'{venue}")
    # v1 is the project as created; every later version comes from an
    # explicit Save version. `create_version` commits this transaction.
    from app.versions import create_version
    await create_version(project, db, current_user.User_ID, initial=True)
    await db.refresh(project)
    return _project_to_response(project)
```

- [ ] **Step 4: Give duplicates their own v1**

In `backend/app/projects/router.py`, replace the body of `duplicate_project` (lines 193-207) with:

```python
    source = await _get_owned_project(proj_id, current_user.User_ID, db)
    clone = Project(
        Owner_ID=current_user.User_ID,
        Vntyp_ID=source.Vntyp_ID,
        Proj_Name=f"{source.Proj_Name} (Copy)",
        Proj_VenueName=source.Proj_VenueName,
        Proj_EventDate=source.Proj_EventDate,
        Proj_Occupancy=source.Proj_Occupancy,
        Proj_OccupancyClass=source.Proj_OccupancyClass,
    )
    db.add(clone)
    await db.flush()
    # A duplicate is a new project: it starts its own history at v1 rather
    # than inheriting the source's snapshots.
    from app.versions import create_version
    await create_version(clone, db, current_user.User_ID, initial=True,
                         initial_changes=f"Duplicated from “{source.Proj_Name}”")
    await db.refresh(clone)
    return _project_to_response(clone)
```

- [ ] **Step 5: Remove the canvas hooks**

In `backend/app/canvas/router.py`:
- Delete the import `from app.versions import ensure_baseline`.
- In `add_placement`, delete the baseline comment and call (leaving `db.add(placement)` followed by `await db.commit()`):

```python
    db.add(placement)
    await db.commit()
    await db.refresh(placement)
```

- In `auto_arrange`, delete the baseline comment and call between the scoring line and the `return`:

```python
    _, summary = _evaluate(proj_id, {**inputs, "placements": scored})

    return {
```

- [ ] **Step 6: Remove the assistant hooks**

In `backend/app/assistant/router.py`:
- Delete the import `from app.versions import ensure_baseline`.
- In the chat handler, keep `await _persist_check(proj_id, violations, new_summary, db)` and delete the following `await ensure_baseline(...)` line.
- In `assistant_undo`, keep `await _persist_check(proj_id, violations, summary, db)` and delete the following `await ensure_baseline(...)` line.

- [ ] **Step 7: Update the tests**

In `backend/tests/test_versions.py`:
- Change the import block: remove `needs_baseline`, add `next_version_number` (alphabetical order in the tuple):

```python
from app.versions import (  # noqa: E402
    build_snapshot,
    compose_changes,
    diff_snapshots,
    next_version_number,
    project_has_layout,
    status_from_violations,
    versions_to_csv,
)
```

- Replace `class TestBaselineGating` (lines 165-173) with:

```python
class TestNextVersionNumber:
    def test_first_version_is_v1(self):
        # A project's first snapshot — written at creation — is v1.
        assert next_version_number([]) == 1

    def test_later_saves_increment_by_one(self):
        assert next_version_number([1]) == 2
        assert next_version_number([1, 2]) == 3

    def test_numbering_does_not_depend_on_row_order(self):
        assert next_version_number([3, 1, 2]) == 4
```

- [ ] **Step 8: Verify**

Run (from the worktree's `backend/`):

```powershell
& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -c "import app.main; print('imports ok')"
& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -q
```

Expected: `imports ok` and 466 passed (three `TestBaselineGating` tests removed, three `TestNextVersionNumber` tests added).

- [ ] **Step 9: Commit**

```bash
git add backend/app/versions.py backend/app/projects/router.py backend/app/canvas/router.py backend/app/assistant/router.py backend/tests/test_versions.py
git commit -m "feat(api): start every project history at v1 on creation"
```

---

### Task 2: Backend — history without accuracy/optimization

**Files:**
- Modify: `backend/app/schemas.py`
- Modify: `backend/app/projects/router.py` (`_version_to_response`)
- Modify: `backend/app/versions.py` (CSV)
- Modify: `backend/tests/test_versions.py`

**Interfaces:**
- Produces: `ProjectVersionOut` fields `ProjV_ID, Proj_ID, ProjV_Version, ProjV_SafetyCompliance, ProjV_Changes, ProjV_CreatedAt`; CSV columns `Version,Date,Compliance,Changes`.

- [ ] **Step 1: Trim `ProjectVersionOut`**

In `backend/app/schemas.py`, replace the class (lines 448-459) with:

```python
class ProjectVersionOut(BaseModel):
    ProjV_ID: int
    Proj_ID: int
    ProjV_Version: int
    ProjV_SafetyCompliance: Optional[float] = None
    ProjV_Changes: Optional[str] = None
    ProjV_CreatedAt: Optional[datetime] = None

    class Config:
        from_attributes = True
```

- [ ] **Step 2: Trim the response mapping**

In `backend/app/projects/router.py`, in the Helpers section, `_version_to_response` becomes:

```python
def _version_to_response(v: ProjectVersion) -> dict:
    return {
        "ProjV_ID": v.ProjV_ID,
        "Proj_ID": v.Proj_ID,
        "ProjV_Version": v.ProjV_Version,
        "ProjV_SafetyCompliance": v.ProjV_SafetyCompliance,
        "ProjV_Changes": v.ProjV_Changes,
        "ProjV_CreatedAt": v.ProjV_CreatedAt.isoformat() if v.ProjV_CreatedAt else None,
    }
```

- [ ] **Step 3: Trim the CSV**

In `backend/app/versions.py`:

```python
CSV_HEADER = ["Version", "Date", "Compliance", "Changes"]
```

and the writer rows become:

```python
        writer.writerow([
            v.ProjV_Version,
            v.ProjV_CreatedAt.date().isoformat() if v.ProjV_CreatedAt else "",
            _fmt_metric(v.ProjV_SafetyCompliance),
            _csv_cell(v.ProjV_Changes),
        ])
```

- [ ] **Step 4: Update the CSV tests**

In `backend/tests/test_versions.py`, replace the whole `TestCsv` class with:

```python
class TestCsv:
    def _version(self, number=1, created=None, safety=85, changes="Initial layout"):
        from datetime import datetime, timezone
        return SimpleNamespace(
            ProjV_Version=number,
            ProjV_CreatedAt=created or datetime(2026, 10, 1, 12, 0, tzinfo=timezone.utc),
            ProjV_SafetyCompliance=safety,
            ProjV_Changes=changes,
        )

    def test_header_is_version_date_compliance_changes(self):
        lines = versions_to_csv([]).strip().splitlines()
        assert lines[0] == "Version,Date,Compliance,Changes"

    def test_nulls_are_blank_not_zero(self):
        row = versions_to_csv([self._version(safety=None)]).strip().splitlines()[1]
        assert row == "1,2026-10-01,,Initial layout"

    def test_commas_in_changes_are_quoted(self):
        row = versions_to_csv([self._version(changes="Moved 2, added 1")]).strip().splitlines()[1]
        assert '"Moved 2, added 1"' in row

    def test_changes_with_formula_prefix_are_escaped(self):
        row = versions_to_csv([self._version(changes="=HYPERLINK(1)")]).strip().splitlines()[1]
        assert "'=HYPERLINK(1)" in row
```

- [ ] **Step 5: Verify**

Run the same import check + full suite from the worktree's `backend/`.
Expected: 466 passed.

- [ ] **Step 6: Commit**

```bash
git add backend/app/schemas.py backend/app/projects/router.py backend/app/versions.py backend/tests/test_versions.py
git commit -m "refactor(api): drop unused accuracy and optimization from version history"
```

---

### Task 3: Web — cards out, four-column table

**Files:**
- Modify: `venflo-web/src/features/planner/VersionHistoryModal.jsx`
- Modify: `venflo-web/src/store/projectSlice.js`

**Interfaces:**
- Consumes: `ProjectVersionOut` without the two removed fields; `normalizeVersion` without `layoutAccuracy`/`optimization`.

- [ ] **Step 1: Rewrite the modal body**

In `venflo-web/src/features/planner/VersionHistoryModal.jsx`:
- Update the module docstring to:

```jsx
/**
 * Version history for one project, opened from the project register's
 * Version column: the version-by-version table of what changed. Compliance
 * is the rule engine's score at that save; a NULL renders as "—", never 0.
 */
```

- Delete the `sinceV1` helper (lines 18-24).
- Delete `const latest = ...` and the whole `cards` array (lines 73-90).
- Delete the entire "Headline metrics" grid (lines 127-136).
- Replace the table's header row with:

```jsx
                <tr>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Version</th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Date</th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Compliance</th>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Changes</th>
                </tr>
```

- Replace the row cells with:

```jsx
                    <td className="px-4 py-3 font-medium">v{v.version}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-venflo-gray-500">
                      {v.date ? formatDate(v.date, prefs) : '—'}
                    </td>
                    <td className="px-4 py-3">{pct(v.safetyCompliance)}</td>
                    <td className="px-4 py-3 text-xs text-venflo-gray-500">{v.changes}</td>
```

- Update the empty-state copy to match creation-time v1:

```jsx
              <p className="text-[14px] font-bold text-venflo-text">No versions recorded yet</p>
              <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
                Every project starts at v1 when it is created. Use <b>Save version</b>
                in the Layout Editor or Constraint Analysis to record later checkpoints.
              </p>
```

(`pct`, loading/error/empty/export logic, `formatDate`, and the dialog shell stay unchanged.)

- [ ] **Step 2: Trim the version normalizer**

In `venflo-web/src/store/projectSlice.js`, `normalizeVersion` becomes:

```js
/* Version rows arrive as ProjV_*; the version-history modal speaks camelCase. */
function normalizeVersion(v) {
  return {
    id: v.ProjV_ID,
    version: v.ProjV_Version,
    date: v.ProjV_CreatedAt || null,
    safetyCompliance: v.ProjV_SafetyCompliance,
    changes: v.ProjV_Changes || '',
  };
}
```

- [ ] **Step 3: Lint and build**

From `venflo-web/`: `npm run lint` then `npm run build`.
Expected: no warnings in the touched files; build succeeds.

- [ ] **Step 4: Commit**

```bash
git add venflo-web/src/features/planner/VersionHistoryModal.jsx venflo-web/src/store/projectSlice.js
git commit -m "feat(web): reduce version history to the four saved columns"
```

---

### Task 4: Mobile — match the trimmed history

**Files:**
- Modify: `venflo-mobile/src/api/types.ts`
- Modify: `venflo-mobile/src/screens/stats/ProjectStatsScreen.tsx`

**Interfaces:**
- Consumes: `ProjectVersionOut` without `ProjV_LayoutAccuracy` / `ProjV_Optimization`.
- Produces: mobile history rows and CSV with `Version,Date,Compliance,Changes` only.

- [ ] **Step 1: Trim the mobile type**

In `venflo-mobile/src/api/types.ts`, replace `ProjectVersionOut` (lines 460-469) with:

```ts
export interface ProjectVersionOut {
  ProjV_ID: number;
  Proj_ID: number;
  ProjV_Version: number;
  ProjV_SafetyCompliance?: number | null;
  ProjV_Changes?: string | null;
  ProjV_CreatedAt?: string | null;
}
```

- [ ] **Step 2: Remove the metric cards and trim the rows**

In `venflo-mobile/src/screens/stats/ProjectStatsScreen.tsx`:
- Change the React import to `import { useEffect, useState } from 'react';` (drop `useMemo`).
- Delete `import MetricCard from '../../components/MetricCard';`.
- Delete the `project` selector (line 37) — it was only used by the metric cards. Keep the `dispatch(fetchProject(projectId));` call so the shell's store data stays hydrated.
- Delete `const first = ...` and `const latest = ...` (lines 52-53) and the whole `metrics` `useMemo` block (lines 55-83).
- Delete the metric-card row (lines 169-179, the `<View className="flex-row gap-3">…</View>`).
- Replace the empty state with:

```tsx
          <EmptyState
            title="No versions recorded yet"
            body="Every project starts at v1 when it is created. Use Save version on the web to record later checkpoints."
          />
```

- Replace the per-row metric line with a single compliance reading:

```tsx
                <View className="mt-1 flex-row gap-4">
                  <AppText tone="soft" className="text-[11px]">
                    Compliance {fmt(version.ProjV_SafetyCompliance)}
                  </AppText>
                </View>
```

- Replace the CSV block with:

```tsx
      const header = 'Version,Date,Compliance,Changes';
      const rows = stats.map((v) =>
        [
          String(v.ProjV_Version),
          csvEscape(v.ProjV_CreatedAt ? formatDate(v.ProjV_CreatedAt, prefs) : ''),
          v.ProjV_SafetyCompliance ?? '',
          csvEscape(v.ProjV_Changes ?? ''),
        ].join(',')
      );
```

- [ ] **Step 3: Self-check**

Re-read the file: no remaining references to `MetricCard`, `metrics`, `ProjV_LayoutAccuracy`, `ProjV_Optimization`, `first`, `latest`, or the removed `project` selector. There is no mobile test runner; correctness is by inspection (no new Expo APIs used).

- [ ] **Step 4: Commit**

```bash
git add venflo-mobile/src/api/types.ts venflo-mobile/src/screens/stats/ProjectStatsScreen.tsx
git commit -m "feat(mobile): reduce version history to the four saved columns"
```

---

### Task 5: Integration verification

**Files:** none (verification gate; any fix gets its own commit).

- [ ] **Step 1: Backend suite**

From `backend/`: `& "D:\Development\VenFlo\backend\.venv\Scripts\python.exe" -m pytest tests/ -q`
Expected: 466 passed.

- [ ] **Step 2: Web lint + build**

From `venflo-web/`: `npm run lint`; `npm run build`
Expected: clean on touched files; build succeeds.

- [ ] **Step 3: Live API walk (worktree backend + dev DB)**

As `planner@venflo.com`:
1. `POST /projects` with `{"Proj_Name": "ZZ Version v1 Test", "Proj_Occupancy": 100}`.
   Expected: 201, `Proj_Version: 1`; `GET /projects/{id}/stats` has exactly one row: `ProjV_Version: 1`, `ProjV_Changes: "Project created"`, a numeric `ProjV_SafetyCompliance`, and **no** `ProjV_LayoutAccuracy` / `ProjV_Optimization` keys.
2. `POST /canvas/projects/{id}/placements` with one asset.
   Expected: 201, and `GET /projects/{id}/stats` still has exactly one row (editing does not version).
3. `POST /projects/{id}/versions` with `{"note": "integration check"}`.
   Expected: 201, `ProjV_Version: 2`, changes end with "— Note: integration check"; stats now has two rows.
4. `POST /projects/{old_id}/duplicate` for a project with history.
   Expected: 201; the clone's `GET /stats` has one row — `ProjV_Version: 1`, `ProjV_Changes: "Duplicated from “...“"`.
5. `GET /projects/{id}/versions/export` (Planner is Premium): CSV header is exactly `Version,Date,Compliance,Changes`.
6. Soft-delete the throwaway projects (`DELETE /projects/{id}`).

- [ ] **Step 4: Manual web smoke**

Projects list → open the Version history modal: no metric cards, table headers `Version · Date · Compliance · Changes`, v1 row present for a freshly created project. (Mobile smoke optional; no mobile runner.)

- [ ] **Step 5: No commit** unless a fix was required; if so, commit with a `fix(...)` message and re-run Steps 1-2.
