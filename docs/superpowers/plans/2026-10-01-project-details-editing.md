# Project Details Editing (Web) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a web planner rename a project and edit its identity details (project name, venue type, venue name, event date) from the project list, persisted through `PUT /projects/{id}`.

**Architecture:** Backend first — `ProjectUpdate` gains `Vntyp_ID` (LayoutEditor already sends it; Pydantic silently drops it today), `Proj_Name` gets length bounds, venue-type existence is checked (422, not a foreign-key 500), and detail changes write a `SystemLog` row. Web adds one `EditProjectModal` following the existing `DeleteDialog`/`CreateProjectModal` conventions, wired to a pencil action in `ProjectList` and dispatched through the existing `updateProjectAsync` thunk. Mobile is untouched (view-only per design spec); renamed details appear automatically because mobile reads the same `GET /projects` endpoints.

**Tech Stack:** FastAPI + Pydantic v2 + SQLAlchemy async, React 19 + Redux Toolkit + Tailwind, pytest. No new dependencies.

## Global Constraints

- **No mobile changes.** Mobile stays view-only (project maintenance is web-only per `docs/superpowers/specs/2026-09-28-venflo-mobile-feature-parity-design.md`).
- **No `Proj_Description` field.** It does not exist in the KB data dictionary (24) — no migration for it.
- **Edit surface scope:** `Proj_Name`, `Vntyp_ID`, `Proj_VenueName`, `Proj_EventDate` only. Layout (`Proj_CustomDimensions`/placements), occupancy, occupancy class, and status keep their existing editors.
- **No new dependencies** (web has no test runner — do not add one; verify web with lint/build + manual smoke).
- Backend tests run from `backend/`: `.venv\Scripts\python.exe -m pytest tests/ -v`
- Web checks run from `venflo-web/`: `npm run lint` and `npm run build`

---

### Task 1: Backend — accept venue-type updates, validate, audit

**Files:**
- Modify: `backend/app/schemas.py:117-124`
- Modify: `backend/app/projects/router.py:130-147` + helpers section (near line 218)
- Create: `backend/tests/test_project_update.py`

**Interfaces:**
- Consumes: `normalize_occupancy_class` (`router.py:15`), `write_log` (`router.py:17`), `VenueType` (`router.py:12`) — all already imported.
- Produces:
  - `ProjectUpdate.Vntyp_ID: Optional[int]` — accepted by `PUT /projects/{id}`.
  - `app.projects.router.apply_project_update(project, data) -> list[str]` — applies only fields present in `data`, returns changed DB field names.
  - `app.projects.router.FIELD_LABELS: dict[str, str]` — audit labels, one per `ProjectUpdate` field.

- [ ] **Step 1: Write the failing test**

Create `backend/tests/test_project_update.py`:

```python
"""Project detail updates: which fields the API accepts and what is audited.

Renaming and re-venuing a project is an identity change, not a layout change.
These tests pin the update contract down without a database, in the same
stand-in style as test_occupancy_class.py.
"""

import sys
from datetime import date
from pathlib import Path

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.occupancy import DEFAULT_OCCUPANCY_CLASS  # noqa: E402
from app.projects.router import FIELD_LABELS, apply_project_update  # noqa: E402
from app.schemas import ProjectUpdate  # noqa: E402


class _Project:
    """Stand-in for a Project row — the applier only touches these attrs."""

    def __init__(self, **overrides):
        self.Proj_Name = "Tech Summit 2026"
        self.Vntyp_ID = 1
        self.Proj_VenueName = "SMX Function Room 1"
        self.Proj_EventDate = date(2026, 11, 5)
        self.Proj_Status = "active"
        self.Proj_Occupancy = 100
        self.Proj_OccupancyClass = "A-1"
        self.Proj_CustomDimensions = None
        for key, val in overrides.items():
            setattr(self, key, val)


class TestProjectUpdateSchema:
    def test_accepts_venue_type(self):
        # The LayoutEditor has always sent this; the API used to drop it.
        assert ProjectUpdate(Vntyp_ID=3).model_dump(exclude_unset=True) == {"Vntyp_ID": 3}

    def test_venue_type_can_be_cleared_explicitly(self):
        assert ProjectUpdate(Vntyp_ID=None).model_dump(exclude_unset=True) == {"Vntyp_ID": None}

    def test_name_longer_than_the_column_is_rejected(self):
        with pytest.raises(ValidationError):
            ProjectUpdate(Proj_Name="x" * 151)

    def test_blank_name_is_rejected(self):
        with pytest.raises(ValidationError):
            ProjectUpdate(Proj_Name="")


class TestApplyProjectUpdate:
    def test_rename_is_applied_and_reported(self):
        project = _Project()
        changed = apply_project_update(project, ProjectUpdate(Proj_Name="Tech Summit 2027"))
        assert project.Proj_Name == "Tech Summit 2027"
        assert changed == ["Proj_Name"]

    def test_venue_type_is_applied_and_reported(self):
        project = _Project()
        changed = apply_project_update(project, ProjectUpdate(Vntyp_ID=7))
        assert project.Vntyp_ID == 7
        assert changed == ["Vntyp_ID"]

    def test_clearing_the_venue_type_is_a_change(self):
        project = _Project()
        changed = apply_project_update(project, ProjectUpdate(Vntyp_ID=None))
        assert project.Vntyp_ID is None
        assert changed == ["Vntyp_ID"]

    def test_unchanged_value_is_not_reported(self):
        project = _Project()
        assert apply_project_update(project, ProjectUpdate(Proj_Name="Tech Summit 2026")) == []

    def test_omitted_fields_are_left_alone(self):
        project = _Project()
        apply_project_update(project, ProjectUpdate(Proj_VenueName="Cebu Convention Hall"))
        assert project.Proj_EventDate == date(2026, 11, 5)
        assert project.Vntyp_ID == 1

    def test_every_edited_detail_is_reported_together(self):
        project = _Project()
        changed = apply_project_update(project, ProjectUpdate(
            Proj_Name="Renamed",
            Vntyp_ID=9,
            Proj_VenueName="New Hall",
            Proj_EventDate=date(2027, 1, 15),
        ))
        assert set(changed) == {"Proj_Name", "Vntyp_ID", "Proj_VenueName", "Proj_EventDate"}

    def test_occupancy_class_is_normalized_as_on_create(self):
        project = _Project()
        apply_project_update(project, ProjectUpdate(Proj_OccupancyClass="Mercantile (M)"))
        assert project.Proj_OccupancyClass == DEFAULT_OCCUPANCY_CLASS


class TestFieldLabels:
    def test_every_update_field_has_a_human_label(self):
        # A future ProjectUpdate field without a label would KeyError the audit
        # writer at runtime; fail here instead.
        for field in ProjectUpdate.model_fields:
            assert field in FIELD_LABELS
```

- [ ] **Step 2: Run test to verify it fails**

Run: `.venv\Scripts\python.exe -m pytest tests/test_project_update.py -v`
Expected: collection error — `ImportError: cannot import name 'apply_project_update' from 'app.projects.router'`.

- [ ] **Step 3: Add `Vntyp_ID` and name bounds to `ProjectUpdate`**

In `backend/app/schemas.py`, replace the `ProjectUpdate` class (lines 117-124) with:

```python
class ProjectUpdate(BaseModel):
    # Same ceiling as the column (String(150)) and as ProjectCreate. The
    # lower bound keeps a rename from blanking a required field.
    Proj_Name: Optional[str] = Field(None, max_length=150, min_length=1)
    # The venue template used to be create-only because this field was
    # missing; the editor's venue-type select sends it already.
    Vntyp_ID: Optional[int] = None
    Proj_VenueName: Optional[str] = None
    Proj_EventDate: Optional[date] = None
    Proj_Status: Optional[str] = None
    Proj_Occupancy: Optional[int] = None
    Proj_OccupancyClass: Optional[str] = None
    Proj_CustomDimensions: Optional[dict] = None
```

- [ ] **Step 4: Extract the applier + labels and rewrite the update handler**

In `backend/app/projects/router.py`, replace the `update_project` handler (lines 130-147) with:

```python
# ---- Update ----
@router.put("/{proj_id}", response_model=ProjectOut)
async def update_project(
    proj_id: int,
    data: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(proj_id, current_user.User_ID, db)

    # Same guard as create: a dangling Vntyp_ID used to surface as an
    # unhandled ForeignKeyViolationError — a 500 that told the planner
    # nothing and looked like the server was broken.
    fields_set = data.model_dump(exclude_unset=True)
    if fields_set.get("Vntyp_ID") is not None:
        exists = await db.execute(
            select(VenueType.Vntyp_ID).where(VenueType.Vntyp_ID == fields_set["Vntyp_ID"]))
        if exists.scalar_one_or_none() is None:
            raise HTTPException(
                status_code=422,
                detail=f"Venue type {fields_set['Vntyp_ID']} does not exist. "
                       f"Pick one from the venue type list, or clear the selection.")

    changed = apply_project_update(project, data)
    # Room geometry is auto-saved while the planner drags, so it is kept out
    # of the audit trail — logging it would bury every real event under
    # hundreds of door-position writes.
    audited = [f for f in changed if f != "Proj_CustomDimensions"]
    if audited:
        labels = ", ".join(FIELD_LABELS[f] for f in audited)
        write_log(db, severity="info", module="Projects", event="Project updated",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=f"'{project.Proj_Name}' — {labels}")
    await db.commit()
    await db.refresh(project)
    return _project_to_response(project)
```

Then add to the Helpers section (just above `_parse_json`, line 228):

```python
# Human labels for the audit trail. One entry per ProjectUpdate field; the
# test suite fails if a future field is added without one.
FIELD_LABELS = {
    "Proj_Name": "project name",
    "Vntyp_ID": "venue type",
    "Proj_VenueName": "venue name",
    "Proj_EventDate": "event date",
    "Proj_Status": "status",
    "Proj_Occupancy": "expected guests",
    "Proj_OccupancyClass": "occupancy classification",
    "Proj_CustomDimensions": "room geometry",
}


def apply_project_update(project: Project, data: ProjectUpdate) -> list[str]:
    """Apply an update payload to a project in place.

    Only fields the client actually sent (`exclude_unset`) are touched.
    Returns the names of the fields whose values changed, so the caller can
    decide what is worth an audit entry.
    """
    changed: list[str] = []
    for key, val in data.model_dump(exclude_unset=True).items():
        # An unknown classification would leave the engine with no load-factor
        # rule to read, so it is coerced rather than stored as-is.
        if key == "Proj_OccupancyClass":
            val = normalize_occupancy_class(val)
        if getattr(project, key) != val:
            changed.append(key)
        setattr(project, key, val)
    return changed
```

- [ ] **Step 5: Run test to verify it passes**

Run: `.venv\Scripts\python.exe -m pytest tests/test_project_update.py -v`
Expected: 12 passed.

- [ ] **Step 6: Run the full backend suite (regression gate)**

Run: `.venv\Scripts\python.exe -m pytest tests/ -q`
Expected: all existing tests still pass.

- [ ] **Step 7: Commit**

```bash
git add backend/app/schemas.py backend/app/projects/router.py backend/tests/test_project_update.py
git commit -m "feat(api): accept venue type and audit project detail updates"
```

---

### Task 2: Web — Edit Details modal wired into the project list

**Files:**
- Create: `venflo-web/src/features/planner/EditProjectModal.jsx`
- Modify: `venflo-web/src/features/planner/ProjectList.jsx` (imports, selector, state, handler, icon, `RowActions`, render)

**Interfaces:**
- Consumes: `updateProjectAsync` (`projectSlice.js:80`), `state.assets.venueTypes` (hydrated by `PlannerLayout.jsx:210`), `showToast` from `ProjectList`.
- Produces: `<EditProjectModal project venueTypes onCancel onSubmit />` where `onSubmit(updates)` returns a promise that **rejects** on failure so the modal shows the error inline.

- [ ] **Step 1: Create the modal component**

Create `venflo-web/src/features/planner/EditProjectModal.jsx`:

```jsx
import { useEffect, useRef, useState } from 'react';

/**
 * Edit the project's identity details — the name it is filed under, the venue
 * it describes, and when it runs. The layout itself is not touched here: room
 * dimensions, doors, and asset placement stay in the editor.
 */

const inputClass =
  'w-full rounded-lg border border-venflo-border bg-white px-3.5 py-2.5 text-[13px] text-venflo-text outline-none focus:border-transparent focus:ring-2 focus:ring-venflo-blue';

export default function EditProjectModal({ project, venueTypes = [], onCancel, onSubmit }) {
  const [name, setName] = useState(project.Proj_Name || '');
  const [venueTypeId, setVenueTypeId] = useState(
    project.Vntyp_ID != null ? String(project.Vntyp_ID) : '',
  );
  const [venueName, setVenueName] = useState(project.Proj_VenueName || '');
  const [eventDate, setEventDate] = useState(project.Proj_EventDate || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const firstField = useRef(null);

  useEffect(() => { firstField.current?.focus(); }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, busy]);

  const nameOk = name.trim().length > 0;

  const save = async () => {
    if (!nameOk) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit({
        Proj_Name: name.trim(),
        Vntyp_ID: venueTypeId ? Number(venueTypeId) : null,
        Proj_VenueName: venueName.trim() || null,
        Proj_EventDate: eventDate || null,
      });
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Could not save those changes. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onCancel()} />

      <div role="dialog" aria-modal="true" aria-labelledby="edit-details-title"
           className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id="edit-details-title" className="text-[16px] font-bold text-venflo-text">
            Edit project details
          </h2>
          <button onClick={onCancel} disabled={busy} aria-label="Close"
                  className="rounded p-1 text-venflo-text-soft hover:bg-venflo-gray-50 hover:text-venflo-text">
            ✕
          </button>
        </div>

        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-[12.5px] font-semibold text-venflo-red">
            {error}
          </p>
        )}

        <div className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Project name <span className="text-venflo-red">*</span>
            </span>
            <input ref={firstField} type="text" value={name} maxLength={150}
                   onChange={(e) => setName(e.target.value)} className={inputClass}
                   placeholder="e.g. Tech Summit 2026" />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Venue type
            </span>
            <select value={venueTypeId} onChange={(e) => setVenueTypeId(e.target.value)} className={inputClass}>
              <option value="">Custom (no template)</option>
              {venueTypes.map((vt) => (
                <option key={vt.VenuT_ID} value={vt.VenuT_ID}>{vt.VenuT_Name}</option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-venflo-text-soft">
              The template the room is measured from. Changing it does not redraw assets already on the canvas.
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Venue name
            </span>
            <input type="text" value={venueName} maxLength={200}
                   onChange={(e) => setVenueName(e.target.value)} className={inputClass}
                   placeholder="e.g. SMX Convention Center — Function Room 1" />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
              Event date
            </span>
            <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={inputClass} />
          </label>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button onClick={save} disabled={busy || !nameOk}
                  className="rounded-lg bg-venflo-blue px-5 py-2.5 text-[13px] font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
          <button onClick={onCancel} disabled={busy}
                  className="rounded-lg border border-venflo-border px-4 py-2.5 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50">
            Cancel
          </button>
          {!nameOk && (
            <span className="text-[12px] font-semibold text-venflo-accent">Give the project a name.</span>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Wire it into `ProjectList.jsx`**

Make these edits:

1. Import (after line 8):
```jsx
import EditProjectModal from './EditProjectModal';
```

2. Venue types selector (after line 141):
```jsx
  const { venueTypes } = useSelector((state) => state.assets);
```

3. Modal state (after `const [confirmDelete, ...]` at line 151):
```jsx
  const [editing, setEditing] = useState(null);      // project open in the edit modal
```

4. Save handler (after `setStatus`, line 244):
```jsx
  /* Details are saved from the modal, so failures are rethrown for the modal
     to show beside the form rather than the page banner behind the overlay. */
  const saveDetails = async (project, updates) => {
    try {
      const updated = await dispatch(
        updateProjectAsync({ projectId: project.Proj_ID, updates }),
      ).unwrap();
      setEditing(null);
      showToast(`Saved changes to “${updated?.Proj_Name ?? project.Proj_Name}”.`);
    } catch (err) {
      throw typeof err === 'string' ? err : 'Could not save those changes. Try again.';
    }
  };
```

5. Pencil icon (after `IconTrash`, line 125):
```jsx
function IconEdit({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 19.5h4.2L19 9.2a2.1 2.1 0 0 0 0-3l-1.2-1.2a2.1 2.1 0 0 0-3 0L4.5 15.3v4.2Z" {...line} />
      <path d="M13.7 6.1l4.2 4.2" {...line} />
    </svg>
  );
}
```

6. `RowActions` (lines 568-591) — add `onEdit` and the button before Duplicate:
```jsx
function RowActions({ project, busy, onEdit, onDuplicate, onDelete }) {
  return (
    <div className="flex justify-end gap-1.5">
      <button
        onClick={() => onEdit(project)}
        disabled={busy}
        title={`Edit ${project.Proj_Name}`}
        aria-label={`Edit details of ${project.Proj_Name}`}
        className="rounded-lg border border-venflo-border p-2 text-venflo-text-soft transition-colors hover:bg-venflo-gray-50 hover:text-venflo-text disabled:opacity-40"
      >
        <IconEdit />
      </button>
      {/* existing Duplicate and Delete buttons unchanged */}
```

7. Pass `onEdit={setEditing}` to both `RowActions` call sites (desktop line 405, mobile line 430), and render the modal after the `DeleteDialog` block (line 458):
```jsx
      {editing && (
        <EditProjectModal
          project={editing}
          venueTypes={venueTypes}
          onCancel={() => setEditing(null)}
          onSubmit={(updates) => saveDetails(editing, updates)}
        />
      )}
```

- [ ] **Step 3: Lint**

Run (from `venflo-web/`): `npm run lint`
Expected: no errors.

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 5: Manual smoke test**

1. Start backend: `backend> .venv\Scripts\python -m uvicorn app.main:app --port 8000`
2. Start web: `venflo-web> npm run dev`
3. Log in, open `/planner/projects`.
4. Click the pencil on a row → modal opens prefilled (name, venue type, venue name, date).
5. Rename the project, change the event date and venue type → Save changes.
   Expected: toast "Saved changes to …", row shows the new name/date.
6. Reload the page. Expected: values persisted.
7. Open that project's editor → Venue tab shows the selected venue type.
   Expected: it sticks (previously it silently reverted).
8. Blank the name → Save disabled; stop the backend and save a change → inline red error inside the modal (not behind the overlay).

- [ ] **Step 6: Commit**

```bash
git add venflo-web/src/features/planner/EditProjectModal.jsx venflo-web/src/features/planner/ProjectList.jsx
git commit -m "feat(web): edit project details from the project list"
```

---

### Task 3: Integration verification (no code unless a fix is needed)

**Files:** none (verification gate; any fix found gets its own commit).

- [ ] **Step 1: Backend suite green**

Run (from `backend/`): `.venv\Scripts\python.exe -m pytest tests/ -q`
Expected: all pass, including the 12 new tests.

- [ ] **Step 2: Web lint + build green**

Run (from `venflo-web/`): `npm run lint`; `npm run build`
Expected: both clean.

- [ ] **Step 3: Audit trail**

With both servers running: rename a project, then log in as admin → **System Logs**.
Expected: a `Projects` / "Project updated" info entry naming the project and the changed labels ("project name, event date"). Layout-only auto-saves must NOT produce entries.

- [ ] **Step 4: Mobile reflects the rename (view-only, no code change)**

Start Expo: `venflo-mobile> npm run start`, log in, open the project list and the project's workspace.
Expected: the new name, venue, and date display; there is no edit affordance (view-only per the mobile design spec). If mobile fails to show them, the bug is in mobile's fetch — fix separately, still keeping it view-only.

- [ ] **Step 5: No commit** unless a fix was required; if so, commit it with a `fix(...)` message and re-run Steps 1-2.
