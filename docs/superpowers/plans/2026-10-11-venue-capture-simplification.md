# Venue Capture Simplification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the four-step capture flow (photos → scale → walls → generate) with the approved guided flow: four guided photos → one confirmed scale → auto-generate → review, with manual wall tracing demoted to an on-demand "Refine outline" correction and calibration made corner-aware so a stale scale cannot outlive its photo.

**Architecture:** Backend: new pure helpers module `backend/app/capture/session_state.py` (unit-testable, no DB), one column `Capture_RefCorner` (migration 024), and thin router wiring; `POST /photos/{corner}` returns `calibration_cleared`. Frontend: `UploadVenue.jsx` is split into `captureFlow.js` (pure helpers), `captureUi.jsx` (shared locals), `VenuePlan.jsx` (extracted), `CapturePhotos.jsx`, `CaptureScale.jsx`, `CaptureResult.jsx`, plus a shell rewrite. ReviewConfirm gets a copy/dedupe fix.

**Tech Stack:** FastAPI + SQLAlchemy async + PostgreSQL (backend, pytest); React 19 + Vite + Tailwind + vitest/testing-library (web). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-11-venue-capture-simplification-design.md`

## Global Constraints

- Run backend tests from `backend/`: `.venv/Scripts/python.exe -m pytest tests/ -v`
- Run web checks from `venflo-web/`: `npm test`, `npm run lint`, `npm run build`
- Windows PowerShell: never use `&&` to chain; use `;` or separate commands.
- Server-enforced invariant stays: generate requires 4 photos + a saved calibration. Never weaken it.
- Column naming `Capture_*`; migration number is **024**.
- Keep existing explanatory comment style in backend modules; comments are expected in this codebase (the capture module documents rationale heavily).
- Do not touch: `gemini.py`, `vision.py`, `measure.py`, `references.py`, `storage.py` logic; PremiumGate behavior; Dashboard copy.
- One commit per task, conventional commits (`feat(capture):`, `refactor(web):`, `test(capture):` …).
- Copy/terminology follows the KB (`heuristic constraint engine`, etc.) — do not invent new terms.

---

### Task 1: Capture session-state helpers (backend, pure)

**Files:**
- Create: `backend/app/capture/session_state.py`
- Create: `backend/tests/test_capture_session_state.py`

**Interfaces:**
- Consumes: nothing.
- Produces: `set_calibration_ref(capture, *, length_m, pixels, image_width, label, estimated, corner=None) -> None`, `clear_calibration(capture) -> None`, `clear_derived(capture) -> None`, `replace_photo(capture, corner) -> bool`, `reset_capture(capture) -> None`. Task 2 calls all of these from the router.

- [ ] **Step 1: Write the failing tests**

Create `backend/tests/test_capture_session_state.py`:

```python
"""Capture session integrity: what a replaced photo or a reset invalidates.

Calibration's pixel span belongs to one specific photo. These are the rules
that keep a scale from outliving its image — pure state, no database.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.capture.session_state import (  # noqa: E402
    clear_calibration,
    replace_photo,
    reset_capture,
    set_calibration_ref,
)


def capture(**overrides):
    base = dict(
        Capture_RefLengthM=2.03, Capture_RefPixels=800.0,
        Capture_RefImageWidth=1600, Capture_RefEstimated=False,
        Capture_RefLabel="Door leaf — found in Front-Right",
        Capture_RefCorner="Front-Right", Capture_DefaultHeightUsed=2.03,
        Capture_DerivedWidth=10.0, Capture_DerivedHeight=8.0,
        Capture_GeneratedPolygon="[]", Capture_OverallConfidence="High",
        Capture_Diagnostics={"analysis": {}},
        Capture_ManualWalls={"Front-Right": {"label": "left", "polygon": [[0, 0]]}},
        Capture_Status="Confirmed",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


class TestSetCalibrationRef:
    def test_it_records_the_corner_with_the_span(self):
        c = capture(Capture_RefCorner=None)
        set_calibration_ref(c, length_m=1.5, pixels=300.0, image_width=1600,
                            label="Round table", estimated=False, corner="Back-Left")
        assert c.Capture_RefCorner == "Back-Left"
        assert c.Capture_RefPixels == 300.0
        assert c.Capture_DefaultHeightUsed == 1.5


class TestClearCalibration:
    def test_every_ref_field_goes(self):
        c = capture()
        clear_calibration(c)
        assert (c.Capture_RefLengthM, c.Capture_RefPixels, c.Capture_RefImageWidth,
                c.Capture_RefLabel, c.Capture_RefCorner,
                c.Capture_DefaultHeightUsed) == (None,) * 6
        assert c.Capture_RefEstimated is False


class TestReplacePhoto:
    def test_retaking_the_reference_photo_clears_the_scale(self):
        c = capture()
        assert replace_photo(c, "Front-Right") is True
        assert c.Capture_RefLengthM is None
        assert c.Capture_RefPixels is None
        assert c.Capture_RefCorner is None
        assert c.Capture_DefaultHeightUsed is None

    def test_any_photo_change_drops_the_derived_room(self):
        c = capture()
        replace_photo(c, "Front-Left")
        assert c.Capture_DerivedWidth is None
        assert c.Capture_DerivedHeight is None
        assert c.Capture_OverallConfidence is None
        assert c.Capture_Diagnostics is None

    def test_retaking_another_corner_keeps_the_scale(self):
        c = capture()
        assert replace_photo(c, "Back-Left") is False
        assert c.Capture_RefLengthM == 2.03
        assert c.Capture_RefCorner == "Front-Right"

    def test_the_replaced_corners_trace_goes_but_others_stay(self):
        c = capture(Capture_ManualWalls={
            "Front-Right": {"label": "left", "polygon": [[0, 0]]},
            "Front-Left": {"label": "back", "polygon": [[1, 1]]},
        })
        replace_photo(c, "Front-Right")
        assert "Front-Right" not in c.Capture_ManualWalls
        assert "Front-Left" in c.Capture_ManualWalls

    def test_a_confirmed_capture_returns_to_pending_review(self):
        c = capture()
        replace_photo(c, "Front-Left")
        assert c.Capture_Status == "Pending Review"

    def test_a_legacy_capture_without_a_corner_keeps_its_scale(self):
        c = capture(Capture_RefCorner=None)
        assert replace_photo(c, "Front-Right") is False
        assert c.Capture_RefLengthM == 2.03


class TestResetCapture:
    def test_start_over_clears_the_scale_and_the_room(self):
        c = capture()
        reset_capture(c)
        assert c.Capture_RefLengthM is None
        assert c.Capture_RefCorner is None
        assert c.Capture_DerivedWidth is None
        assert c.Capture_ManualWalls is None
        assert c.Capture_Status == "Pending Review"
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `.venv/Scripts/python.exe -m pytest tests/test_capture_session_state.py -v` (workdir `backend`)
Expected: FAIL with `ModuleNotFoundError: No module named 'app.capture.session_state'`

- [ ] **Step 3: Write the implementation**

Create `backend/app/capture/session_state.py`:

```python
"""What a replaced photo or a reset invalidates on a capture.

Calibration stores a pixel span measured on one specific photo. Nothing about
that pair is portable: retake the photo and the span no longer points at
anything, start over and it describes a room that is gone. These rules live
here — pure, no database — so the router does only I/O and the invariants are
unit-testable.
"""


def clear_derived(capture):
    """Drop the derived room. Anything measured from the old photos is stale."""
    capture.Capture_DerivedWidth = None
    capture.Capture_DerivedHeight = None
    capture.Capture_GeneratedPolygon = None
    capture.Capture_OverallConfidence = None
    capture.Capture_Diagnostics = None


def clear_calibration(capture):
    """Drop the scale reference. Every derived number rests on it."""
    capture.Capture_RefLengthM = None
    capture.Capture_RefPixels = None
    capture.Capture_RefImageWidth = None
    capture.Capture_RefEstimated = False
    capture.Capture_RefLabel = None
    capture.Capture_RefCorner = None
    capture.Capture_DefaultHeightUsed = None


def set_calibration_ref(capture, *, length_m, pixels, image_width, label,
                        estimated, corner=None):
    """Record a confirmed reference and the corner it was measured on."""
    capture.Capture_RefLengthM = length_m
    capture.Capture_RefPixels = pixels
    capture.Capture_RefImageWidth = image_width
    capture.Capture_RefEstimated = estimated
    capture.Capture_RefLabel = label
    capture.Capture_RefCorner = corner
    capture.Capture_DefaultHeightUsed = length_m


def replace_photo(capture, corner):
    """A corner photo was replaced. Returns True when the scale was cleared.

    The trace drawn on this corner is meaningless on the new photo, and so is
    any derived room; if this was the calibration's own photo, the scale goes
    too and the planner re-confirms it. The capture also leaves Confirmed: it
    no longer describes the photos on file.
    """
    traced = dict(capture.Capture_ManualWalls or {})
    if corner in traced:
        traced.pop(corner)
        capture.Capture_ManualWalls = traced or None

    clear_derived(capture)
    capture.Capture_Status = "Pending Review"

    if capture.Capture_RefCorner and capture.Capture_RefCorner == corner:
        clear_calibration(capture)
        return True
    return False


def reset_capture(capture):
    """Start over: photos are deleted by the router; everything measured from
    them — scale included — goes with them."""
    clear_derived(capture)
    clear_calibration(capture)
    capture.Capture_ManualWalls = None
    capture.Capture_Status = "Pending Review"
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `.venv/Scripts/python.exe -m pytest tests/test_capture_session_state.py -v` (workdir `backend`)
Expected: all pass (11 tests).

- [ ] **Step 5: Commit**

```powershell
git add backend/app/capture/session_state.py backend/tests/test_capture_session_state.py
git commit -m "feat(capture): session-state helpers keep calibration with its photo"
```

---

### Task 2: Corner-aware calibration — migration, model, router wiring (backend)

**Files:**
- Create: `backend/migrations/024_capture_ref_corner.sql`
- Modify: `backend/app/models.py` (add column after `Capture_RefLabel`, currently line 188)
- Modify: `backend/app/capture/router.py` (imports; `_capture_response`; `set_calibration`; `upload_photo`; `reset_session`; `trace_wall`)
- Test: `backend/tests/test_capture_session_state.py` (already exists, must stay green) + full suite

**Interfaces:**
- Consumes: Task 1 helpers (`clear_derived`, `replace_photo`, `reset_capture`, `set_calibration_ref`).
- Produces: `PUT /capture/projects/{id}/calibration` accepts optional `corner` (validated against `CORNER_ORDER`); `GET`/`PUT` capture responses expose `calibration.corner`; `POST /photos/{corner}` response gains `"calibration_cleared": bool`. Task 6 sends `corner` in the calibration body and reads `calibration_cleared`.

- [ ] **Step 1: Create the migration**

Create `backend/migrations/024_capture_ref_corner.sql`:

```sql
-- 024_capture_ref_corner.sql
--
-- Which corner photo the calibration's pixel span was measured on.
--
-- The span (Capture_RefPixels) only means something against one specific
-- photograph. Until now nothing recorded WHICH one, so retaking that corner —
-- or resetting the session — left a scale whose pixels no longer pointed at a
-- stored image, and every dimension derived from it would have been fiction.
--
-- app/capture/session_state.py clears the calibration when this corner's photo
-- is replaced. Legacy rows keep NULL: no correspondence is claimed where none
-- was recorded.

ALTER TABLE VenueCapture
    ADD COLUMN IF NOT EXISTS Capture_RefCorner VARCHAR(20);

COMMENT ON COLUMN VenueCapture.Capture_RefCorner IS
    'Corner label of the photo the calibration reference was measured on; retaking that photo clears the calibration. NULL for captures recorded before this column existed.';
```

- [ ] **Step 2: Add the model column**

In `backend/app/models.py`, directly after the `Capture_RefLabel` line (line 188), add:

```python
    # Which photo the pixel span was measured on (migration 024). Retaking that
    # corner clears the calibration; see app/capture/session_state.py.
    Capture_RefCorner          = Column("Capture_RefCorner", String(20), nullable=True, quote=False)
```

- [ ] **Step 3: Wire the router**

In `backend/app/capture/router.py`:

3a. Add the import after the existing `from app.capture.references import (...)` import block:

```python
from app.capture.session_state import (clear_derived, replace_photo, reset_capture,
                                       set_calibration_ref)
```

3b. In `_capture_response`, add `corner` to the calibration dict (after `"estimated"`):

```python
        "calibration": {
            "label": capture.Capture_RefLabel,
            "length_m": capture.Capture_RefLengthM,
            "pixels": capture.Capture_RefPixels,
            "image_width": capture.Capture_RefImageWidth,
            "estimated": bool(capture.Capture_RefEstimated),
            "corner": capture.Capture_RefCorner,
            "scale": calibration_scale(capture.Capture_RefLengthM, capture.Capture_RefPixels,
                                       capture.Capture_RefImageWidth,
                                       capture.Capture_RefEstimated),
        } if capture.Capture_RefLengthM else None,
```

3c. In `set_calibration`, validate and store the corner. Replace the block that currently starts at `capture.Capture_RefLengthM = length` and ends with `capture.Capture_RefEstimated = bool(body.get("estimated"))` with:

```python
    corner = body.get("corner")
    if corner and corner not in CORNER_ORDER:
        raise HTTPException(422, f"Corner must be one of {', '.join(CORNER_ORDER)}.")
    # Provenance of the length, not of the pixels. Recorded because a scale
    # the model guessed and a scale measured off a published standard carry
    # very different weight to whoever reviews the resulting audit. The corner
    # is recorded because the pixel span only means something on that photo.
    set_calibration_ref(
        capture,
        length_m=length, pixels=pixels, image_width=image_width,
        label=(body.get("label") or "Custom reference")[:100],
        estimated=bool(body.get("estimated")), corner=corner)
```

3d. In `upload_photo`, replace the trace-clearing block (currently):

```python
    # Any trace for this corner was drawn on the photo just replaced, so its
    # coordinates no longer point at anything.
    if capture.Capture_ManualWalls and corner in capture.Capture_ManualWalls:
        remaining = {k: v for k, v in capture.Capture_ManualWalls.items() if k != corner}
        capture.Capture_ManualWalls = remaining or None
```

with:

```python
    # The replaced photo invalidates what was measured from it — its trace, any
    # derived room, and the calibration itself when this was the reference's
    # photo (the pixel span only means something on that photo).
    calibration_cleared = replace_photo(capture, corner)
```

and add to the response dict at the end of `upload_photo`:

```python
    return {"corner": corner, "quality": quality,
            "calibration_cleared": calibration_cleared,
            "capture": _capture_response(capture, photos)}
```

3e. In `reset_session`, replace the inline clears (from `capture.Capture_DerivedWidth = None` through `capture.Capture_Status = "Pending Review"`) with:

```python
    reset_capture(capture)
```

Keep the photo-row `delete(...)` above it.

3f. In `trace_wall`, replace the three-line clear plus comment (currently):

```python
    capture.Capture_ManualWalls = traced or None
    # The outlines changed, so any previously derived room is stale.
    capture.Capture_DerivedWidth = None
    capture.Capture_DerivedHeight = None
    capture.Capture_GeneratedPolygon = None
```

with:

```python
    capture.Capture_ManualWalls = traced or None
    # The outlines changed, so any previously derived room is stale.
    clear_derived(capture)
```

- [ ] **Step 4: Run the backend suite**

Run: `.venv/Scripts/python.exe -m pytest tests/ -v` (workdir `backend`)
Expected: all pass, including the Task 1 file and `test_capture_*` suites.

- [ ] **Step 5: Apply the migration and smoke the endpoint**

Run (workdir `backend`): `.venv/Scripts/python.exe init_db.py`
Expected: migration 024 applied (idempotent `IF NOT EXISTS`).

- [ ] **Step 6: Commit**

```powershell
git add backend/migrations/024_capture_ref_corner.sql backend/app/models.py backend/app/capture/router.py
git commit -m "feat(capture): track calibration's corner and invalidate stale scales"
```

---

### Task 3: Pure capture-flow helpers (web)

**Files:**
- Create: `venflo-web/src/features/planner/captureFlow.js`
- Test: `venflo-web/src/features/planner/captureFlow.test.js`

**Interfaces:**
- Consumes: nothing (no React, no API).
- Produces: `CORNERS` (array of `{ key, n, wall }`), `STEPS` (array of `{ id, label }` with ids `photos|scale|result`), `stageToStep(stage) -> 'photos'|'scale'|'result'`, `nextMissingCorner(captured) -> string|null`, `stepAvailable(step, { capturedCount, calibrated }) -> bool`, `stepDone(step, { capturedCount, calibrated, hasResult }) -> bool`, `resultFromCapture(capture) -> result|null` where result is `{ width, height, confidence, polygon, rectangular, reasoning, warnings, measurements }`. Tasks 4–8 import these.

- [ ] **Step 1: Write the failing tests**

Create `venflo-web/src/features/planner/captureFlow.test.js`:

```js
import { describe, expect, it } from 'vitest';
import {
  CORNERS, nextMissingCorner, resultFromCapture, stageToStep, stepAvailable, stepDone,
} from './captureFlow';

describe('captureFlow', () => {
  it('maps server stages onto the three steps', () => {
    expect(stageToStep('photos')).toBe('photos');
    expect(stageToStep('calibration')).toBe('scale');
    // A set scale with nothing measured is the retry state of the scale step.
    expect(stageToStep('generate')).toBe('scale');
    expect(stageToStep('review')).toBe('result');
    expect(stageToStep('applied')).toBe('result');
    expect(stageToStep(undefined)).toBe('photos');
  });

  it('walks corners in shooting order and stops when none are missing', () => {
    expect(nextMissingCorner([])).toBe('Front-Left');
    expect(nextMissingCorner(['Front-Left'])).toBe('Front-Right');
    expect(nextMissingCorner(CORNERS.map((c) => c.key))).toBeNull();
  });

  it('gates forward jumps on the inputs each step needs', () => {
    expect(stepAvailable('photos', {})).toBe(true);
    expect(stepAvailable('scale', { capturedCount: 3 })).toBe(false);
    expect(stepAvailable('scale', { capturedCount: 4 })).toBe(true);
    expect(stepAvailable('result', { calibrated: false })).toBe(false);
    expect(stepAvailable('result', { calibrated: true })).toBe(true);
  });

  it('marks steps done from capture state', () => {
    expect(stepDone('photos', { capturedCount: 4 })).toBe(true);
    expect(stepDone('photos', { capturedCount: 3 })).toBe(false);
    expect(stepDone('scale', { calibrated: true })).toBe(true);
    expect(stepDone('result', { hasResult: true })).toBe(true);
    expect(stepDone('result', { hasResult: false })).toBe(false);
  });

  it('rebuilds the result card after a reload from the stored capture', () => {
    const capture = {
      derived: { width: 20, height: 12, confidence: 'High', polygon: [[0, 0]] },
      diagnostics: {
        estimate: {
          method: 'Median of two facing readings',
          warnings: ['front: the wall was cut off'],
          measurements: [{ label: 'front', metres: 20 }],
          rectangular: true,
        },
      },
    };
    const r = resultFromCapture(capture);
    expect(r.width).toBe(20);
    expect(r.height).toBe(12);
    expect(r.confidence).toBe('high');
    expect(r.reasoning).toContain('Median');
    expect(r.warnings).toEqual(['front: the wall was cut off']);
    expect(r.measurements).toHaveLength(1);
  });

  it('returns null when nothing has been derived', () => {
    expect(resultFromCapture(null)).toBeNull();
    expect(resultFromCapture({ derived: null })).toBeNull();
    expect(resultFromCapture({ derived: { width: null } })).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- captureFlow` (workdir `venflo-web`)
Expected: FAIL — cannot resolve `./captureFlow`.

- [ ] **Step 3: Write the implementation**

Create `venflo-web/src/features/planner/captureFlow.js`:

```js
// The capture flow's fixed vocabulary and pure decisions. Kept free of React
// and API calls so the guided behavior can be tested without a browser.

// Shooting order. Each corner is assigned the wall it must face square-on: a
// diagonal corner shot leaves every wall oblique and therefore unmeasurable.
export const CORNERS = [
  { key: 'Front-Left', n: 1, wall: 'back' },
  { key: 'Front-Right', n: 2, wall: 'left' },
  { key: 'Back-Right', n: 3, wall: 'front' },
  { key: 'Back-Left', n: 4, wall: 'right' },
];

export const STEPS = [
  { id: 'photos', label: 'Photograph' },
  { id: 'scale', label: 'Confirm scale' },
  { id: 'result', label: 'Review' },
];

// Server stage -> the step that resolves it. "generate" stays on the scale
// step: it means a scale is set but nothing is measured yet, which is the
// retry state, not a result.
const STAGE_STEP = {
  photos: 'photos', calibration: 'scale', generate: 'scale',
  review: 'result', applied: 'result',
};

export function stageToStep(stage) {
  return STAGE_STEP[stage] || 'photos';
}

export function nextMissingCorner(captured = []) {
  return CORNERS.find((c) => !captured.includes(c.key))?.key ?? null;
}

export function stepAvailable(step, { capturedCount = 0, calibrated = false } = {}) {
  if (step === 'photos') return true;
  if (step === 'scale') return capturedCount === CORNERS.length;
  return calibrated;
}

export function stepDone(step, { capturedCount = 0, calibrated = false, hasResult = false } = {}) {
  if (step === 'photos') return capturedCount === CORNERS.length;
  if (step === 'scale') return calibrated;
  return hasResult;
}

// Rebuild the result card from the stored capture after a reload: the generate
// response's rich fields live in Capture_Diagnostics, the derived block has
// the dimensions. Returns null until a room has been derived.
export function resultFromCapture(capture) {
  const derived = capture?.derived;
  if (!derived?.width) return null;
  const estimate = capture?.diagnostics?.estimate || {};
  return {
    width: derived.width,
    height: derived.height,
    confidence: String(derived.confidence || '').toLowerCase(),
    polygon: derived.polygon,
    rectangular: estimate.rectangular ?? true,
    reasoning: estimate.method || '',
    warnings: estimate.warnings || [],
    measurements: estimate.measurements || [],
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- captureFlow` (workdir `venflo-web`)
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```powershell
git add venflo-web/src/features/planner/captureFlow.js venflo-web/src/features/planner/captureFlow.test.js
git commit -m "feat(capture): pure capture-flow helpers for the guided steps"
```

---

### Task 4: Extract shared capture UI + survey plan (web, pure refactor)

**Files:**
- Create: `venflo-web/src/features/planner/captureUi.jsx`
- Create: `venflo-web/src/features/planner/VenuePlan.jsx`
- Modify: `venflo-web/src/features/planner/UploadVenue.jsx` (remove moved definitions, add imports)

**Interfaces:**
- Consumes: `CORNERS` from `captureFlow.js` (Task 3).
- Produces: named exports from `captureUi.jsx`: `useMediaUrl`, `CaptureImg`, `Eyebrow`, `Btn`, `Notice`, `PhotoCanvas`, `Overlay`; default export `VenuePlan` from `VenuePlan.jsx`. Tasks 5–8 import these.

- [ ] **Step 1: Create `captureUi.jsx`**

Move the following **verbatim** from `venflo-web/src/features/planner/UploadVenue.jsx` into the new file, adding `export` to each declaration (keep the doc comments attached to each block):

- `useMediaUrl` hook and `CaptureImg` (currently lines 40–71)
- `Overlay` (currently lines 226–256)
- `PhotoCanvas` (currently lines 258–302)
- `Eyebrow`, `Btn`, `Notice` (currently lines 304–342)

The file header and imports:

```jsx
// Shared capture-screen pieces. Extracted from UploadVenue so the guided flow
// components share one tap surface, one image loader and one set of controls
// instead of drifting apart.

import { useEffect, useState } from 'react';
import { apiObjectUrl } from '../../api/client';

export function useMediaUrl(url) { /* moved verbatim */ }
export function CaptureImg({ url, ...rest }) { /* moved verbatim */ }
export function Overlay({ polygon, width, height }) { /* moved verbatim */ }
export function PhotoCanvas({ src, points, onTap, max, shape, tone = 'accent', onLoad, children }) { /* moved verbatim */ }
export function Eyebrow({ children }) { /* moved verbatim */ }
export function Btn({ variant = 'primary', className = '', ...props }) { /* moved verbatim */ }
export function Notice({ tone = 'amber', title, children }) { /* moved verbatim */ }
```

Do not paraphrase the bodies — cut them, exactly, including their explanatory comments.

- [ ] **Step 2: Create `VenuePlan.jsx`**

Move the survey plan **verbatim** from `UploadVenue.jsx` (currently lines 86–224: the section comment, `FRAME`, `planBox`, `cornerPoint`, `wallLine`, `VenuePlan`). File shape:

```jsx
import { CORNERS } from './captureFlow';

// ...the existing section comment, FRAME, planBox, cornerPoint, wallLine...

export default function VenuePlan({ captured, traced, active, onPick, result }) {
  // ...moved verbatim...
}
```

- [ ] **Step 3: Update `UploadVenue.jsx` to consume the moved code**

3a. Remove from `UploadVenue.jsx`: the moved `useMediaUrl`/`CaptureImg`, `Overlay`, `PhotoCanvas`, `Eyebrow`/`Btn`/`Notice`, the plan section (`FRAME`…`VenuePlan`), and the local `CORNERS` constant.

3b. Change the imports at the top of `UploadVenue.jsx` to:

```jsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { captureApi } from '../../api/endpoints';
import { apiObjectUrl } from '../../api/client';
import { fetchProjects } from '../../store/projectSlice';
import PremiumGate from '../../components/PremiumGate';
import { CORNERS } from './captureFlow';
import { Btn, CaptureImg, Eyebrow, Notice, Overlay, PhotoCanvas, useMediaUrl } from './captureUi';
import VenuePlan from './VenuePlan';
```

Keep `apiObjectUrl` only if still referenced (it is not after the move — remove it if so). Keep the old `STEPS`/`STAGE_STEP` constants in this file for now; Task 8 replaces them.

3c. Everything else in `UploadVenue.jsx` stays byte-identical: this task must not change behavior.

- [ ] **Step 4: Verify the refactor**

Run (workdir `venflo-web`): `npm run lint` then `npm test` then `npm run build`
Expected: lint clean (no unused imports), all tests pass, build succeeds.

- [ ] **Step 5: Commit**

```powershell
git add venflo-web/src/features/planner/captureUi.jsx venflo-web/src/features/planner/VenuePlan.jsx venflo-web/src/features/planner/UploadVenue.jsx
git commit -m "refactor(web): extract shared capture UI and survey plan"
```

---

### Task 5: Guided photos component (web)

**Files:**
- Create: `venflo-web/src/features/planner/CapturePhotos.jsx`
- Test: `venflo-web/src/features/planner/CapturePhotos.test.jsx`

**Interfaces:**
- Consumes: `CORNERS`, `nextMissingCorner` may be used by the shell, not here; `captureUi` exports; `capture` session shape (`photos`, `captured_corners`).
- Produces: default export `CapturePhotos({ capture, active, busy, onPick, onUpload, onContinue, editorHref })`. `onUpload(corner, file)` returns a promise (shell owns the API call); `busy` is the corner key currently uploading.

- [ ] **Step 1: Write the failing tests**

Create `venflo-web/src/features/planner/CapturePhotos.test.jsx`:

```jsx
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CapturePhotos from './CapturePhotos';

const capture = (overrides = {}) => ({
  photos: {}, captured_corners: [], ...overrides,
});

const baseProps = {
  active: 'Front-Left', busy: '', onPick: vi.fn(), onUpload: vi.fn(),
  onContinue: vi.fn(), editorHref: '/planner/projects/1/editor',
};

describe('CapturePhotos', () => {
  it('guides the next corner in shooting order', () => {
    render(<CapturePhotos {...baseProps} capture={capture({
      photos: { 'Front-Left': { url: null } }, captured_corners: ['Front-Left'],
    })} active="Front-Right" />);

    expect(screen.getByText(/corner 2 of 4/i)).toBeInTheDocument();
    expect(screen.getAllByText(/front-right/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/stand at/i)).toBeInTheDocument();
  });

  it('shows a photo quality warning on the guided card', () => {
    render(<CapturePhotos {...baseProps} capture={capture({
      photos: { 'Front-Left': { url: null, quality: { warnings: ['Blurred — hold steady.'] } } },
      captured_corners: ['Front-Left'],
    })} />);

    expect(screen.getByText(/blurred — hold steady/i)).toBeInTheDocument();
  });

  it('offers the scale confirmation once all four are captured', () => {
    const photos = Object.fromEntries(
      ['Front-Left', 'Front-Right', 'Back-Right', 'Back-Left'].map((k) => [k, { url: null }]));
    render(<CapturePhotos {...baseProps} capture={capture({
      photos, captured_corners: Object.keys(photos),
    })} />);

    expect(screen.getByText(/all four corners captured/i)).toBeInTheDocument();
    expect(screen.getByText(/continue to the scale/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- CapturePhotos` (workdir `venflo-web`)
Expected: FAIL — cannot resolve `./CapturePhotos`.

- [ ] **Step 3: Write the implementation**

Create `venflo-web/src/features/planner/CapturePhotos.jsx`:

```jsx
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Btn, CaptureImg, Eyebrow } from './captureUi';
import { CORNERS } from './captureFlow';

/**
 * Step 01 — the guided capture loop. One corner at a time, in shooting order:
 * the card is always the shot the capture still needs, the strip is what has
 * already been taken, and the planner never assigns corners.
 */
export default function CapturePhotos({ capture, active, busy, onPick, onUpload, onContinue, editorHref }) {
  const cornerInput = useRef(null);
  const photos = capture?.photos || {};
  const captured = capture?.captured_corners || [];
  const allCaptured = captured.length === CORNERS.length;
  const corner = CORNERS.find((c) => c.key === active) || CORNERS[0];
  const shot = photos[corner.key];
  const warn = shot?.quality?.warnings || [];
  const advise = shot?.quality?.advisories || [];

  return (
    <div>
      <Eyebrow>Step 01</Eyebrow>
      <h2 className="text-[17px] font-bold text-venflo-blue mt-1">
        {allCaptured ? 'All four corners captured' : `Corner ${corner.n} of 4`}
      </h2>
      <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
        Shoot clockwise. Stand at <strong className="font-mono">{corner.key}</strong> and
        face the <strong>{corner.wall} wall</strong> square-on, with its full run and
        the floor line in frame.
      </p>

      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        ref={(el) => { cornerInput.current = el; }}
        onChange={(e) => { onUpload(corner.key, e.target.files?.[0]); e.target.value = ''; }} />

      <div className="rounded-[--radius-md] border-2 border-venflo-border overflow-hidden bg-white">
        <div className="relative aspect-video bg-venflo-gray-100">
          {shot ? (
            <CaptureImg url={shot.url} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-content-center font-mono text-[34px] text-venflo-gray-300">
              {corner.n}
            </span>
          )}
          {busy === corner.key && (
            <span className="absolute inset-0 bg-white/80 grid place-content-center font-mono text-[11px] tracking-wider">
              CHECKING
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 px-3 py-2.5 border-t border-venflo-border">
          <div className="mr-auto min-w-0">
            <p className="font-mono text-[11px] tracking-wide text-venflo-gray-700">
              {corner.key.toUpperCase()} · FACE THE {corner.wall.toUpperCase()} WALL
            </p>
            {warn.length > 0 && <p className="text-[11.5px] text-venflo-red mt-0.5 leading-snug">{warn[0]}</p>}
            {!warn.length && advise.length > 0 && (
              <p className="text-[11.5px] text-[#7A5410] mt-0.5 leading-snug">{advise[0]}</p>
            )}
          </div>
          <Btn onClick={() => cornerInput.current?.click()} disabled={busy === corner.key}>
            {shot ? 'Retake this corner' : 'Choose photo'}
          </Btn>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3 mt-4">
        {CORNERS.map((c) => {
          const s = photos[c.key];
          const w = s?.quality?.warnings || [];
          return (
            <button key={c.key} type="button" onClick={() => onPick(c.key)}
              aria-label={`${c.key}${s ? ', photographed' : ''}, tap to ${s ? 'retake' : 'select'}`}
              className={`relative aspect-square rounded-[--radius-md] border-2 overflow-hidden
                motion-safe:transition focus-visible:outline-2 focus-visible:outline-offset-2
                focus-visible:outline-venflo-accent ${
                c.key === corner.key ? 'border-venflo-accent'
                  : w.length ? 'border-venflo-red'
                    : s ? 'border-venflo-green' : 'border-venflo-border border-dashed hover:border-venflo-blue'}`}>
              {s ? (
                <CaptureImg url={s.url} className="w-full h-full object-cover" />
              ) : (
                <span className="absolute inset-0 grid place-content-center font-mono text-[18px] text-venflo-gray-300">
                  {c.n}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="font-mono text-[10.5px] tracking-wide text-venflo-gray-500 mt-2">
        {captured.length}/4 CAPTURED — TAP A THUMBNAIL TO RETAKE ITS CORNER
      </p>

      <div className="flex items-center gap-3 mt-5">
        {allCaptured && (
          <Btn onClick={onContinue}>Continue to the scale</Btn>
        )}
        <Link to={editorHref}
          className="text-[12.5px] text-venflo-gray-500 hover:text-venflo-blue ml-auto">
          Skip and type the dimensions instead
        </Link>
      </div>
    </div>
  );
}
```

Note for the implementer: the hidden file input's `ref={(el) => { cornerInput.current = el; }}` is intentional (the input is unconditioned and must accept the next file for whichever corner is active).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- CapturePhotos` (workdir `venflo-web`)
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```powershell
git add venflo-web/src/features/planner/CapturePhotos.jsx venflo-web/src/features/planner/CapturePhotos.test.jsx
git commit -m "feat(capture): guided one-at-a-time photo step"
```

---

### Task 6: Scale confirmation step (web)

**Files:**
- Create: `venflo-web/src/features/planner/CaptureScale.jsx`
- Test: `venflo-web/src/features/planner/CaptureScale.test.jsx`

**Interfaces:**
- Consumes: `captureApi.detectReference/estimateReference/setCalibration` (existing); `captureUi` exports; `capture` shape (`photos`, `calibration`, `derived`).
- Produces: default export `CaptureScale({ projectId, capture, active, references, onConfirmed, onGenerate, onBackToPhotos })`. `onConfirmed(capture)` is the shell's auto-generate trigger; `onGenerate()` is the explicit retry (calibrated, nothing derived).

- [ ] **Step 1: Write the failing tests**

Create `venflo-web/src/features/planner/CaptureScale.test.jsx`:

```jsx
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CaptureScale from './CaptureScale';
import { captureApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', () => ({
  captureApi: {
    detectReference: vi.fn(),
    estimateReference: vi.fn(),
    setCalibration: vi.fn(),
  },
}));

const references = [{ key: 'door', label: 'Door leaf', length_m: 2.03 }];

const baseProps = {
  projectId: '7',
  capture: { photos: {}, captured_corners: [], calibration: null },
  active: 'Front-Left',
  references,
  onConfirmed: vi.fn(),
  onGenerate: vi.fn(),
  onBackToPhotos: vi.fn(),
};

const doorCandidate = {
  corner: 'Front-Right', key: 'door', label: 'Door leaf', suggested_length_m: 2.03,
  pixels: 800, image_width: 1600, image_height: 1200,
  polygon: [[700, 200], [1000, 200], [1000, 1000], [700, 1000]],
  estimated: false, oblique: false,
};

describe('CaptureScale', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('falls back to the estimate when detection finds nothing', async () => {
    captureApi.detectReference.mockResolvedValue({ candidates: [] });
    captureApi.estimateReference.mockResolvedValue({
      candidates: [{ ...doorCandidate, key: 'custom', label: 'Court line',
                     suggested_length_m: 4.9, estimated: true }],
    });
    render(<CaptureScale {...baseProps} />);

    expect(await screen.findByText(/court line/i)).toBeInTheDocument();
    expect(screen.getByText(/use this scale/i)).toBeInTheDocument();
  });

  it('falls back to the manual tap when the AI is unavailable', async () => {
    captureApi.detectReference.mockRejectedValue(new Error('no key'));
    captureApi.estimateReference.mockRejectedValue(new Error('no key'));
    render(<CaptureScale {...baseProps} />);

    expect(await screen.findByText(/isn't available right now/i)).toBeInTheDocument();
    expect(screen.getByText(/or measure it yourself/i)).toBeInTheDocument();
  });

  it('confirms the detected reference with its corner', async () => {
    captureApi.detectReference.mockResolvedValue({ candidates: [doorCandidate] });
    captureApi.setCalibration.mockResolvedValue({ calibration: { corner: 'Front-Right' } });
    const onConfirmed = vi.fn();
    render(<CaptureScale {...baseProps} onConfirmed={onConfirmed} />);

    fireEvent.click(await screen.findByText(/use this scale/i));
    await waitFor(() => expect(captureApi.setCalibration).toHaveBeenCalledWith('7',
      expect.objectContaining({ corner: 'Front-Right', length_m: 2.03, pixels: 800 })));
    expect(onConfirmed).toHaveBeenCalled();
  });

  it('shows the saved scale with a generate retry when nothing is derived yet', () => {
    render(<CaptureScale {...baseProps} capture={{
      photos: {}, captured_corners: [], calibration: {
        label: 'Door leaf — found in Front-Right', length_m: 2.03, pixels: 800,
        estimated: false, corner: 'Front-Right',
        scale: { metres_per_pixel: 0.0025 },
      },
    }} />);

    expect(screen.getByText(/scale set/i)).toBeInTheDocument();
    expect(screen.getByText(/generate floor plan/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- CaptureScale` (workdir `venflo-web`)
Expected: FAIL — cannot resolve `./CaptureScale`.

- [ ] **Step 3: Write the implementation**

Create `venflo-web/src/features/planner/CaptureScale.jsx`:

```jsx
import { useEffect, useMemo, useRef, useState } from 'react';
import { captureApi } from '../../api/endpoints';
import { Btn, CaptureImg, Eyebrow, Notice, Overlay, PhotoCanvas, useMediaUrl } from './captureUi';

/**
 * Step 02 — one scale confirmation. Detection runs on arrival and the best
 * candidate is the single primary card; the estimate is the automatic
 * fallback, and the manual tap is the path that needs no AI at all. Nothing is
 * saved until the planner confirms: the KB anchor is that every measurement
 * rests on a reference the planner accepted.
 */
export default function CaptureScale({ projectId, capture, active, references,
                                       onConfirmed, onGenerate, onBackToPhotos }) {
  const calibrated = capture?.calibration;
  const [phase, setPhase] = useState(calibrated ? 'idle' : 'scanning');
  const [offer, setOffer] = useState(null);
  const [picked, setPicked] = useState(-1);
  const [refKey, setRefKey] = useState('door');
  const [refLength, setRefLength] = useState('2.03');
  const [refPoints, setRefPoints] = useState([]);
  const [refNatural, setRefNatural] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [scanFailed, setScanFailed] = useState(false);
  const [reopening, setReopening] = useState(false);
  const scanned = useRef(false);

  const activeShot = capture?.photos?.[active];
  const activeShotSrc = useMediaUrl(activeShot?.url);
  const showing = !calibrated || reopening;

  const select = (res, i) => {
    const c = res.candidates[i];
    setPicked(i);
    setRefKey(c.key);
    setRefLength(String(c.suggested_length_m));
    setRefPoints([]);
  };

  const scan = async () => {
    setPhase('scanning'); setError(null); setOffer(null); setPicked(-1);
    setRefPoints([]); setScanFailed(false); setBusy('scan');
    try {
      let res = await captureApi.detectReference(projectId);
      if (!res.candidates?.length) res = await captureApi.estimateReference(projectId);
      if (res.candidates?.length) {
        setOffer(res);
        select(res, 0);
        setPhase('offer');
      } else {
        setPhase('manual');
      }
    } catch {
      // Detection and estimation are both model calls; without a key or
      // network neither can run. The manual tap is the twin that needs neither.
      setScanFailed(true);
      setPhase('manual');
    } finally { setBusy(''); }
  };

  useEffect(() => {
    if (!capture?.calibration && !scanned.current) { scanned.current = true; scan(); }
    // Runs once per mount: the shell remounts this step whenever the planner
    // returns to it with no saved scale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tapRef = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    setPicked(-1);
    setRefPoints(refPoints.length >= 2 ? [p] : [...refPoints, p]);
  };

  // Scale in metres per pixel of the photo the reference was measured on.
  const measured = useMemo(() => {
    if (picked >= 0 && offer?.candidates?.[picked]) {
      const c = offer.candidates[picked];
      return {
        pixels: c.pixels, imageWidth: c.image_width, estimated: !!c.estimated, corner: c.corner,
        label: `${c.label} — ${c.estimated ? 'estimated in' : 'found in'} ${c.corner}`,
      };
    }
    if (refPoints.length === 2 && refNatural) {
      const dx = (refPoints[1].x - refPoints[0].x) * refNatural.width;
      const dy = (refPoints[1].y - refPoints[0].y) * refNatural.height;
      return { pixels: Math.round(Math.hypot(dx, dy)), imageWidth: refNatural.width, corner: active };
    }
    return null;
  }, [picked, offer, refPoints, refNatural, active]);

  const confirm = async () => {
    if (!measured) return;
    setBusy('scale'); setError(null);
    try {
      const fallback = references.find((r) => r.key === refKey)?.label || 'Custom reference';
      const res = await captureApi.setCalibration(projectId, {
        length_m: Number(refLength), pixels: measured.pixels,
        image_width: measured.imageWidth, label: measured.label || fallback,
        estimated: !!measured.estimated, corner: measured.corner,
      });
      onConfirmed(res);
    } catch (e) { setError({ message: e.message }); setBusy(''); }
  };

  const best = picked >= 0 ? offer?.candidates?.[picked] : null;
  const others = (offer?.candidates || []).filter((_, i) => i !== picked);
  const manualReadout = measured && picked < 0;

  return (
    <div>
      <Eyebrow>Step 02</Eyebrow>
      <h2 className="text-[17px] font-bold text-venflo-blue mt-1">Confirm the scale</h2>
      <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
        Photos give shape but not size. Confirm one measurement whose real
        length you know — every wall is measured against it.
      </p>

      {error && <div className="mb-4"><Notice tone="red" title={error.message} /></div>}

      {!showing ? (
        <div className="space-y-4">
          <Notice tone={calibrated.estimated ? 'amber' : 'green'}
            title={calibrated.estimated ? 'Scale set from an estimate' : 'Scale set'}>
            <span className="font-mono text-[12px]">
              {calibrated.length_m} m over {calibrated.pixels} px
              {' = '}{calibrated.scale?.metres_per_pixel} m/px
            </span>
            <span className="block">{calibrated.label}</span>
            {calibrated.estimated && (
              <span className="block mt-1">
                The room will be capped below high confidence while the scale
                rests on an estimated length.
              </span>
            )}
          </Notice>
          <div className="flex items-center gap-3 flex-wrap">
            {!capture.derived && (
              <Btn variant="accent" onClick={onGenerate} disabled={busy === 'generate'}>
                Generate floor plan
              </Btn>
            )}
            <Btn variant="ghost" onClick={() => { setReopening(true); scan(); }} disabled={busy === 'scan'}>
              Update the scale
            </Btn>
            <button onClick={onBackToPhotos}
              className="text-[12.5px] text-venflo-gray-500 hover:text-venflo-blue">
              ← Retake a photo
            </button>
          </div>
        </div>
      ) : phase === 'scanning' ? (
        <Notice title="Looking for something with a known size…">
          A door, a door frame or a round banquet table — anything whose size is
          standard. If none is found, a length estimate is the fallback.
        </Notice>
      ) : (
        <div className="space-y-4">
          {best && (
            <div className="rounded-[--radius-md] border-2 border-venflo-accent overflow-hidden bg-white">
              {capture?.photos?.[best.corner] && (
                <div className="relative">
                  <CaptureImg url={capture.photos[best.corner].url}
                    className="block w-full h-40 object-cover" />
                  <Overlay polygon={best.polygon} width={best.image_width} height={best.image_height} />
                </div>
              )}
              <div className="p-3.5">
                <div className="flex items-start justify-between gap-1.5">
                  <p className="text-[13.5px] font-semibold text-venflo-gray-900">{best.label}</p>
                  {best.estimated && (
                    <span className="font-mono text-[9px] tracking-wider text-[#7A5410]
                      bg-venflo-accent-light px-1.5 py-0.5 rounded shrink-0">EST</span>
                  )}
                </div>
                <p className="font-mono text-[10.5px] text-venflo-gray-500 mt-0.5">
                  {best.corner.toUpperCase()} · {best.suggested_length_m} M OVER{' '}
                  {Math.round(best.pixels)} PX
                </p>
                {best.basis && (
                  <p className="text-[11.5px] text-venflo-gray-500 mt-1 leading-snug">{best.basis}</p>
                )}
                {best.oblique && (
                  <p className="text-[11px] text-[#7A5410] mt-1">Seen at an angle — it will measure short.</p>
                )}
                <div className="flex items-end gap-4 flex-wrap mt-3 pt-3 border-t border-venflo-border">
                  <label className="block">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.14em]
                      text-venflo-gray-500 mb-1">Real length (m)</span>
                    <input type="number" step="0.01" min="0.1" value={refLength}
                      onChange={(e) => setRefLength(e.target.value)}
                      className="w-28 px-3 py-2 border border-venflo-border rounded-[--radius-sm]
                        text-[13px] font-mono" />
                  </label>
                  <Btn variant="accent" onClick={confirm}
                    disabled={busy === 'scale' || !refLength || !measured}>
                    {busy === 'scale' ? 'Saving…' : 'Use this scale'}
                  </Btn>
                </div>
              </div>
            </div>
          )}

          {best?.estimated && (
            <Notice title="This length is an estimate, not a measurement">
              Every dimension derived from it inherits that error, and the capture
              is capped below high confidence because of it. If you can measure
              anything in the room — a doorway, a court line, a tape run along one
              wall — do that instead.
              {best.reasoning && <p className="mt-1 italic">{best.reasoning}</p>}
            </Notice>
          )}

          {!best && (
            <Notice title={scanFailed
              ? "AI detection isn't available right now"
              : 'Nothing here had a size we could confirm'}>
              {scanFailed
                ? 'Measure a reference yourself below — it needs no AI.'
                : 'Nothing in these photos could support an estimate either. Measure something yourself below, or reshoot a corner with a door or other known object fully in frame.'}
            </Notice>
          )}

          {others.length > 0 && (
            <details className="rounded-[--radius-md] border border-venflo-border bg-white">
              <summary className="px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-gray-700 cursor-pointer">
                Other objects found ({others.length})
              </summary>
              <div className="grid sm:grid-cols-3 gap-3 p-3 pt-0">
                {offer.candidates.map((c, i) => i !== picked && (
                  <button key={i} onClick={() => select(offer, i)}
                    className="text-left rounded-[--radius-md] border-2 border-venflo-border
                      overflow-hidden bg-white motion-safe:transition hover:border-venflo-gray-300">
                    {capture?.photos?.[c.corner] && (
                      <div className="relative">
                        <CaptureImg url={capture.photos[c.corner].url}
                          className="block w-full h-24 object-cover" />
                        <Overlay polygon={c.polygon} width={c.image_width} height={c.image_height} />
                      </div>
                    )}
                    <div className="p-2.5">
                      <p className="text-[12px] font-semibold text-venflo-gray-900">{c.label}</p>
                      <p className="font-mono text-[10px] text-venflo-gray-500 mt-0.5">
                        {c.corner.toUpperCase()} · {c.suggested_length_m} M OVER {Math.round(c.pixels)} PX
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </details>
          )}

          <details open={phase === 'manual'}
            className="rounded-[--radius-md] border border-venflo-border bg-white">
            <summary className="px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-gray-700 cursor-pointer">
              Or measure it yourself
            </summary>
            <div className="p-3.5 pt-0">
              <p className="text-[12.5px] text-venflo-gray-500 mt-1 mb-3">
                Pick the photo on the plan, then click the two ends of the object.
              </p>
              {activeShot ? (
                <PhotoCanvas src={activeShotSrc} points={refPoints} onTap={tapRef} max={2} shape="line"
                  onLoad={(e) => setRefNatural({
                    width: e.currentTarget.naturalWidth,
                    height: e.currentTarget.naturalHeight,
                  })}>
                  <span className="text-[12px] text-venflo-gray-500">
                    {refPoints.length === 0 && 'Click one end of the object.'}
                    {refPoints.length === 1 && 'Now click the other end.'}
                    {refPoints.length === 2 && 'Click again to re-measure.'}
                  </span>
                  {refPoints.length > 0 && (
                    <button onClick={() => setRefPoints([])}
                      className="ml-auto text-[12px] text-venflo-gray-500 hover:text-venflo-blue">
                      Reset
                    </button>
                  )}
                </PhotoCanvas>
              ) : (
                <Notice title="No photo for this corner yet">
                  Pick a photographed corner on the plan, or go back to step 01.
                </Notice>
              )}
              <div className="flex items-end gap-4 flex-wrap mt-4">
                <label className="block">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.14em]
                    text-venflo-gray-500 mb-1">Object</span>
                  <select value={refKey}
                    onChange={(e) => {
                      setRefKey(e.target.value);
                      const r = references.find((x) => x.key === e.target.value);
                      if (r?.length_m) setRefLength(String(r.length_m));
                    }}
                    className="px-3 py-2 border border-venflo-border rounded-[--radius-sm]
                      text-[13px] bg-white min-w-[13rem]">
                    {references.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.14em]
                    text-venflo-gray-500 mb-1">Real length (m)</span>
                  <input type="number" step="0.01" min="0.1" value={refLength}
                    onChange={(e) => setRefLength(e.target.value)}
                    className="w-28 px-3 py-2 border border-venflo-border rounded-[--radius-sm]
                      text-[13px] font-mono" />
                </label>
                <Btn onClick={confirm} disabled={busy === 'scale' || !refLength || !measured}>
                  {busy === 'scale' ? 'Saving…' : 'Save scale'}
                </Btn>
                {manualReadout && (
                  <p className="font-mono text-[11.5px] text-venflo-gray-500 pb-2.5">
                    {measured.pixels} PX ·{' '}
                    {refLength && `${(Number(refLength) / measured.pixels).toFixed(5)} M/PX`}
                  </p>
                )}
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
```

Notes for the implementer:
- The `eslint-disable-next-line` comment is inert for oxlint; if `npm run lint` complains about the effect's dependencies, replace the mount effect with the `scanned` ref pattern already used and adjust until lint is clean. Do not remove the ref guard (it prevents re-scans on parent re-render).
- `capture.derived` on the calibrated view guards the Generate retry.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- CaptureScale` (workdir `venflo-web`)
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```powershell
git add venflo-web/src/features/planner/CaptureScale.jsx venflo-web/src/features/planner/CaptureScale.test.jsx
git commit -m "feat(capture): one-confirmation scale step with automatic fallbacks"
```

---

### Task 7: Result step with on-demand outline correction (web)

**Files:**
- Create: `venflo-web/src/features/planner/CaptureResult.jsx`
- Test: `venflo-web/src/features/planner/CaptureResult.test.jsx`

**Interfaces:**
- Consumes: `CORNERS` from `captureFlow.js`; `captureUi` exports; `capture` shape (`photos`, `traced_walls`); shell error shape `{ kind: 'generate'|'apply'|'trace', message, traceRequired?: string[], unusable?: string[] }`.
- Produces: default export `CaptureResult({ capture, result, error, busy, active, onPick, onGenerate, onApply, onTrace, onClearTrace, onReshoot, onStartOver })`. `onTrace(corner, polygon)` and `onClearTrace(corner)` return promises; `onReshoot(corners)` returns to the photos step.

- [ ] **Step 1: Write the failing tests**

Create `venflo-web/src/features/planner/CaptureResult.test.jsx`:

```jsx
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CaptureResult from './CaptureResult';

const baseProps = {
  capture: { photos: {}, traced_walls: {} },
  result: null,
  error: null,
  busy: '',
  active: 'Front-Left',
  onPick: vi.fn(),
  onGenerate: vi.fn(),
  onApply: vi.fn(),
  onTrace: vi.fn(),
  onClearTrace: vi.fn(),
  onReshoot: vi.fn(),
  onStartOver: vi.fn(),
};

describe('CaptureResult', () => {
  it('shows the measured room with its confidence', () => {
    render(<CaptureResult {...baseProps} result={{
      width: 20, height: 12, confidence: 'high',
      reasoning: 'Median of two facing readings per dimension.',
      rectangular: true, warnings: [], measurements: [],
    }} />);

    expect(screen.getByText(/20 × 12 m/)).toBeInTheDocument();
    expect(screen.getByText(/high confidence/i)).toBeInTheDocument();
    expect(screen.getByText(/use these dimensions/i)).toBeInTheDocument();
  });

  it('auto-opens the outline tools when generation flags walls', () => {
    render(<CaptureResult {...baseProps} error={{
      kind: 'generate', message: 'The AI is unreachable. You can outline the walls yourself instead.',
      traceRequired: ['Front-Left', 'Back-Right'],
    }} />);

    expect(screen.getByText(/outline any wall by hand/i)).toBeInTheDocument();
    expect(screen.getByText(/front-left, back-right/i)).toBeInTheDocument();
  });

  it('offers a reshoot when corners are unusable', () => {
    render(<CaptureResult {...baseProps} error={{
      kind: 'generate', message: 'Reshoot these corners before generating: Front-Left.',
      unusable: ['Front-Left'],
    }} />);

    expect(screen.getByText(/reshoot front-left/i)).toBeInTheDocument();
  });

  it('shows staged progress while generating', () => {
    render(<CaptureResult {...baseProps} busy="generate" />);
    expect(screen.getByText(/measuring the room/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- CaptureResult` (workdir `venflo-web`)
Expected: FAIL — cannot resolve `./CaptureResult`.

- [ ] **Step 3: Write the implementation**

Create `venflo-web/src/features/planner/CaptureResult.jsx`:

```jsx
import { useEffect, useState } from 'react';
import { Btn, Eyebrow, Notice, PhotoCanvas, useMediaUrl } from './captureUi';
import { CORNERS } from './captureFlow';

/**
 * Step 03 — the measured room, and the two things a planner may do about it:
 * use it, or correct an outline by hand. The outline panel only exists here;
 * it is a correction, never a step, and it opens itself when generation
 * reports walls it could not measure.
 */
export default function CaptureResult({ capture, result, error, busy, active, onPick,
                                        onGenerate, onApply, onTrace, onClearTrace,
                                        onReshoot, onStartOver }) {
  const [refining, setRefining] = useState(false);
  const [wallPoints, setWallPoints] = useState([]);

  const traced = capture?.traced_walls || {};
  const traceCorner = CORNERS.find((c) => c.key === active) || CORNERS[0];
  const traceWallLabel = traceCorner.wall;
  const activeShot = capture?.photos?.[traceCorner.key];
  const activeShotSrc = useMediaUrl(activeShot?.url);

  const traceRequired = error?.kind === 'generate' ? (error.traceRequired || []) : [];
  useEffect(() => {
    if (traceRequired.length > 0) setRefining(true);
  }, [traceRequired.length]);

  const tapWall = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    setWallPoints(wallPoints.length >= 4 ? [p] : [...wallPoints, p]);
  };

  const saveWall = async () => {
    await onTrace(traceCorner.key, wallPoints.map((p) => [p.y * 1000, p.x * 1000]));
    setWallPoints([]);
  };

  if (busy === 'generate') {
    return (
      <div>
        <Eyebrow>Step 03</Eyebrow>
        <h2 className="text-[17px] font-bold text-venflo-blue mt-1">Measuring the room</h2>
        <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
          Segmenting walls from the four photos, then measuring every span
          against your scale. This can take up to a minute or two.
        </p>
        <Notice title="Working…">
          Reading the photos, measuring walls, checking the two readings of each
          dimension against each other.
        </Notice>
      </div>
    );
  }

  return (
    <div>
      <Eyebrow>Step 03</Eyebrow>
      <h2 className="text-[17px] font-bold text-venflo-blue mt-1">Review the measured room</h2>
      <p className="text-[13px] text-venflo-gray-500 mt-1 mb-4 max-w-lg">
        Each wall's pixel span converted at your scale, with the two readings of
        every dimension checked against each other.
      </p>

      {error?.kind === 'generate' && error.unusable?.length > 0 && (
        <div className="mb-4">
          <Notice tone="red" title={error.message}>
            <button onClick={() => onReshoot(error.unusable)} className="mt-1 font-semibold underline">
              Reshoot {error.unusable.join(', ')}
            </button>
          </Notice>
        </div>
      )}
      {error?.kind === 'generate' && !error.unusable?.length && traceRequired.length === 0 && (
        <div className="mb-4">
          <Notice tone="red" title={error.message}>
            <button onClick={onGenerate} className="mt-1 font-semibold underline">Measure again</button>
          </Notice>
        </div>
      )}
      {error && error.kind !== 'generate' && (
        <div className="mb-4"><Notice tone="red" title={error.message} /></div>
      )}

      {traceRequired.length > 0 && (
        <div className="mb-4">
          <Notice tone="amber" title="The AI could not measure every wall">
            Outline the remaining walls by hand — {traceRequired.join(', ')} — or
            reshoot those corners. Tracing needs no AI.
          </Notice>
        </div>
      )}

      {refining && (
        <div className="mb-4 rounded-[--radius-md] border border-venflo-border bg-white p-4">
          <p className="text-[12.5px] text-venflo-gray-600 mb-3">
            Outline any wall by hand — where the AI traced it wrong, or where it
            could not see it. Same arithmetic either way.
          </p>
          <div className="flex items-center gap-2 flex-wrap mb-3">
            {CORNERS.map((c) => (
              <button key={c.key} onClick={() => { onPick(c.key); setWallPoints([]); }}
                className={`px-2.5 py-1 rounded-full font-mono text-[10.5px] tracking-wide
                  border motion-safe:transition ${
                  active === c.key ? 'bg-venflo-blue text-white border-venflo-blue'
                    : traced[c.key] ? 'border-venflo-green text-venflo-green'
                      : traceRequired.includes(c.key) ? 'border-venflo-accent text-[#7A5410]'
                        : 'border-venflo-border text-venflo-gray-500 hover:bg-venflo-gray-50'}`}>
                {traced[c.key] ? '✓ ' : ''}{c.wall.toUpperCase()}
              </button>
            ))}
          </div>
          {activeShot ? (
            <>
              <p className="text-[12.5px] text-venflo-gray-600 mb-2">
                Click the four corners of the <strong>{traceWallLabel} wall</strong> —
                where it meets the ceiling on each side, then the floor.
              </p>
              <PhotoCanvas src={activeShotSrc}
                points={wallPoints.length ? wallPoints
                  : (traced[traceCorner.key]?.polygon || []).map(([y, x]) => ({ x: x / 1000, y: y / 1000 }))}
                onTap={tapWall} max={4} shape="polygon"
                tone={wallPoints.length ? 'accent' : traced[traceCorner.key] ? 'green' : 'accent'}>
                <span className="text-[12px] text-venflo-gray-500">
                  {wallPoints.length === 0 && traced[traceCorner.key] && 'Saved. Click to redraw.'}
                  {wallPoints.length === 0 && !traced[traceCorner.key] && 'Click the wall\u2019s corners.'}
                  {wallPoints.length > 0 && wallPoints.length < 4 && 'Keep going.'}
                  {wallPoints.length === 4 && 'Ready to save.'}
                </span>
                <span className="ml-auto flex items-center gap-3">
                  {wallPoints.length > 0 && (
                    <button onClick={() => setWallPoints([])}
                      className="text-[12px] text-venflo-gray-500 hover:text-venflo-blue">Reset</button>
                  )}
                  {traced[traceCorner.key] && !wallPoints.length && (
                    <button onClick={() => onClearTrace(traceCorner.key)}
                      className="text-[12px] text-venflo-red hover:underline">Remove</button>
                  )}
                </span>
              </PhotoCanvas>
              <div className="flex items-center gap-3 mt-3">
                <Btn onClick={saveWall} disabled={wallPoints.length !== 4 || busy === 'wall'}>
                  {busy === 'wall' ? 'Saving…' : `Save ${traceWallLabel} wall`}
                </Btn>
                <Btn variant="ghost" onClick={onGenerate}>Measure again</Btn>
              </div>
            </>
          ) : (
            <Notice title="No photo for this corner yet">Pick a photographed corner on the plan.</Notice>
          )}
        </div>
      )}

      {result && (
        <div className="space-y-3">
          <div className="rounded-[--radius-md] border border-venflo-border overflow-hidden">
            <div className="bg-venflo-navy-tint px-4 py-3 flex items-baseline gap-3 flex-wrap">
              <span className="font-mono text-[22px] font-bold text-venflo-blue">
                {result.width} × {result.height} m
              </span>
              <span className={`status-chip ${
                result.confidence === 'high' ? 'complete'
                  : result.confidence === 'medium' ? 'progress' : 'mandatory'}`}>
                {result.confidence} confidence
              </span>
            </div>
            {result.reasoning && (
              <p className="px-4 py-2.5 text-[12.5px] text-venflo-gray-500 bg-white">{result.reasoning}</p>
            )}
          </div>

          {!result.rectangular && (
            <Notice title="This room is not a simple rectangle">
              Venue capture is scoped to rectangular single-room venues. Use a
              venue template or type the dimensions in the editor.
            </Notice>
          )}

          {result.warnings?.length > 0 && (
            <Notice title={`${result.warnings.length} thing${result.warnings.length > 1 ? 's' : ''} to check`}>
              <ul className="space-y-1 mt-1">
                {result.warnings.map((w, i) => <li key={i}>· {w}</li>)}
              </ul>
            </Notice>
          )}

          {result.measurements?.length > 0 && (
            <details className="rounded-[--radius-md] border border-venflo-border bg-white">
              <summary className="px-4 py-2.5 text-[12.5px] font-semibold text-venflo-gray-700 cursor-pointer">
                Where these numbers came from
              </summary>
              <table className="w-full text-[12px] px-4 pb-3">
                <thead>
                  <tr className="text-left border-y border-venflo-border">
                    {['Wall', 'From', 'Span', 'Reads'].map((h, i) => (
                      <th key={h} className={`px-4 py-1.5 font-mono text-[10px] uppercase
                        tracking-[0.12em] text-venflo-gray-500 ${i === 3 ? 'text-right' : ''}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.measurements.map((m, i) => (
                    <tr key={i} className="border-b border-venflo-gray-100 last:border-0">
                      <td className="px-4 py-1.5 capitalize">
                        {m.label}
                        {m.orientation !== 'facing' && (
                          <span className="ml-1.5 font-mono text-[9.5px] text-[#7A5410] tracking-wider">
                            {m.clipped?.length ? 'CUT OFF' : 'OBLIQUE'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-1.5 font-mono text-[11px] text-venflo-gray-500">{m.corner}</td>
                      <td className="px-4 py-1.5 font-mono text-[11px] text-venflo-gray-500">{m.span_px} px</td>
                      <td className={`px-4 py-1.5 font-mono text-right font-bold ${
                        m.orientation === 'facing'
                          ? 'text-venflo-gray-900' : 'text-venflo-gray-300 line-through'}`}>
                        {m.metres} m
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-4 pb-3 text-[11.5px] text-venflo-gray-500">
                Struck-through readings never set a dimension. A wall shot at an
                angle reads short, and one cut off by the edge of the frame was
                never fully in shot — either way the number is a floor, not a
                measurement.
              </p>
            </details>
          )}

          <div className="flex items-center gap-3 flex-wrap">
            <Btn onClick={onApply} disabled={busy === 'apply'}
              className="!bg-venflo-green hover:!brightness-110">
              {busy === 'apply' ? 'Applying…' : 'Use these dimensions'}
            </Btn>
            <Btn variant="ghost" onClick={() => setRefining((v) => !v)}>
              {refining ? 'Hide outline tools' : 'Refine outline'}
            </Btn>
            <Btn variant="ghost" onClick={onStartOver}>Start over</Btn>
          </div>
        </div>
      )}

      {!result && refining === false && !traceRequired.length && !error && (
        <div className="flex items-center gap-3 mt-4">
          <Btn variant="ghost" onClick={onGenerate}>Measure the room</Btn>
          <Btn variant="ghost" onClick={onStartOver}>Start over</Btn>
        </div>
      )}
    </div>
  );
}
```

Implementation notes:
- `error.unusable?.length > 0` must guard before rendering the reshoot notice.
- Keep the measurement table columns identical to the shipped one (`label`, `corner`, `span_px`, `metres`, `orientation`, `clipped`).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- CaptureResult` (workdir `venflo-web`)
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```powershell
git add venflo-web/src/features/planner/CaptureResult.jsx venflo-web/src/features/planner/CaptureResult.test.jsx
git commit -m "feat(capture): result step with on-demand outline correction"
```

---

### Task 8: Rewire UploadVenue shell (web)

**Files:**
- Modify: `venflo-web/src/features/planner/UploadVenue.jsx` (replace file contents)
- Verify: `venflo-web/src/App.jsx` route unchanged, Dashboard entry unchanged

**Interfaces:**
- Consumes: Tasks 3–7 (`captureFlow.js`, `captureUi.jsx`, `VenuePlan.jsx`, `CapturePhotos.jsx`, `CaptureScale.jsx`, `CaptureResult.jsx`) and Task 2's `calibration_cleared` + `calibration.corner`.
- Produces: the guided flow, end to end.

- [ ] **Step 1: Replace `UploadVenue.jsx` with the shell**

Replace the entire file with:

```jsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { captureApi } from '../../api/endpoints';
import { fetchProjects } from '../../store/projectSlice';
import PremiumGate from '../../components/PremiumGate';
import {
  CORNERS, STEPS, nextMissingCorner, resultFromCapture,
  stageToStep, stepAvailable, stepDone,
} from './captureFlow';
import { Eyebrow, Notice } from './captureUi';
import VenuePlan from './VenuePlan';
import CapturePhotos from './CapturePhotos';
import CaptureScale from './CaptureScale';
import CaptureResult from './CaptureResult';

/**
 * AI Venue Capture — the guided flow: four photos → one confirmed scale →
 * measured room → review.
 *
 * The shell owns the capture session and the step; each step component owns
 * its own working state. The survey plan stays alongside as instruction,
 * progress and, once generated, the deliverable.
 *
 * Calibration is mandatory and enforced by the server at generate. A
 * photograph fixes a room's shape but not its size, so without a scale
 * reference any dimension would be invented — and it would flow straight into
 * occupant load and every compliance verdict downstream.
 */
export default function UploadVenue() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const isFree = currentUser?.User_Tier === 'free';

  const [capture, setCapture] = useState(null);
  const [references, setReferences] = useState([]);
  const [step, setStep] = useState(null);
  const [active, setActive] = useState('Front-Left');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    try { setCapture(await captureApi.get(id)); }
    catch (e) { setError({ message: e.message }); }
  }, [id]);

  useEffect(() => {
    captureApi.listReferences().then(setReferences).catch(() => setReferences([]));
    refresh();
  }, [refresh]);

  // Land on whatever the capture still needs, then let the planner steer.
  useEffect(() => {
    if (capture && step === null) setStep(stageToStep(capture.stage));
  }, [capture, step]);

  const captured = capture?.captured_corners || [];
  const calibrated = !!capture?.calibration;
  const activeCorner = CORNERS.find((c) => c.key === active) || CORNERS[0];
  const derived = useMemo(() => result ?? resultFromCapture(capture), [result, capture]);

  // --- actions -------------------------------------------------------------

  const upload = async (corner, file) => {
    if (!file) return;
    setBusy(corner); setError(null);
    try {
      const res = await captureApi.uploadPhoto(id, corner, file);
      const before = capture;
      setCapture(res.capture);
      // A photo change invalidates whatever was measured from the old set.
      setResult(null);
      const filled = (before?.captured_corners?.length || 0) < CORNERS.length
        && res.capture.captured_corners.length === CORNERS.length;
      if (res.calibration_cleared || filled) setStep('scale');
      else setActive(nextMissingCorner(res.capture.captured_corners) || corner);
    } catch (e) {
      setError({ message: e.message });
    } finally { setBusy(''); }
  };

  const generate = async () => {
    setBusy('generate'); setError(null);
    try {
      const res = await captureApi.generate(id);
      setResult(res); setCapture(res.capture); setStep('result');
    } catch (e) {
      const d = e.data?.detail;
      const analysis = typeof d === 'object' ? d?.analysis : null;
      const unusable = analysis
        ? Object.entries(analysis.per_corner || {})
          .filter(([, r]) => !r.quality?.usable).map(([c]) => c)
        : [];
      setError(typeof d === 'object' && d
        ? { kind: 'generate', message: d.message, traceRequired: d.trace_required || [], unusable }
        : { kind: 'generate', message: e.message });
      setStep('result');
    } finally { setBusy(''); }
  };

  const apply = async () => {
    setBusy('apply');
    try {
      await captureApi.apply(id);
      await dispatch(fetchProjects());
      navigate(`/planner/projects/${id}/review`, { state: { mode: 'photos' } });
    } catch (e) { setError({ kind: 'apply', message: e.message }); setBusy(''); }
  };

  const trace = async (corner, polygon) => {
    setBusy('wall'); setError(null);
    try {
      const res = await captureApi.traceWall(id, corner, polygon);
      setCapture(res);
      // An outline change makes any shown result stale (the server agrees).
      setResult(null);
    } catch (e) { setError({ kind: 'trace', message: e.message }); }
    finally { setBusy(''); }
  };

  const reshoot = (corners) => {
    setError(null);
    setActive(corners[0]);
    setStep('photos');
  };

  const startOver = async () => {
    const res = await captureApi.reset(id);
    setCapture(res);
    setResult(null); setError(null); setStep('photos'); setActive('Front-Left');
  };

  // --- render --------------------------------------------------------------

  // After the hooks, never before them - an early return above would change the
  // hook order between tiers.
  if (isFree) {
    return (
      <PremiumGate title="AI Venue Capture is a Premium feature">
        Photograph the venue's four corners and VenFlo derives a scaled floor plan
        from a calibration reference you measure on site. On the Free plan, set the
        room dimensions by hand instead.
      </PremiumGate>
    );
  }

  return (
    <div className="max-w-6xl mx-auto pb-12">
      <header className="mb-6">
        <Link to="/planner/projects"
          className="font-mono text-[11px] tracking-wider text-venflo-gray-500 hover:text-venflo-blue">
          ← PROJECTS
        </Link>
        <h1 className="text-[26px] font-bold text-venflo-blue mt-2 leading-tight">
          AI Venue Capture
        </h1>
        <p className="text-[13.5px] text-venflo-gray-500 mt-1 max-w-xl">
          Photograph a room from its four corners and turn it into a floor plan
          measured to scale. Built for simple, single-room rectangular venues.
        </p>
      </header>

      <div className="grid lg:grid-cols-[300px_1fr] gap-6 items-start">

        {/* ---- The plan: instruction, progress, and finally the result ---- */}
        <aside className="lg:sticky lg:top-6 bg-white rounded-[--radius-lg] border border-venflo-border p-4">
          <Eyebrow>Survey plan</Eyebrow>
          <div className="mt-2">
            <VenuePlan captured={captured} traced={capture?.traced_walls || {}}
              active={active} onPick={setActive}
              result={derived?.width ? derived : null} />
          </div>

          <div className="mt-1 pt-3 border-t border-venflo-border">
            {step === 'photos' ? (
              <>
                <p className="text-[13px] text-venflo-gray-900 leading-snug">
                  Stand at <strong className="font-mono">{activeCorner.key}</strong> and face the{' '}
                  <strong>{activeCorner.wall} wall</strong> square-on.
                </p>
                <p className="text-[12px] text-venflo-gray-500 mt-1.5 leading-relaxed">
                  A wall shot at an angle looks shorter than it is, and a room measured
                  short asks the fire code for fewer exits than it needs.
                </p>
              </>
            ) : (
              <p className="text-[13px] text-venflo-gray-900 leading-snug">
                {step === 'scale'
                  ? 'One known measurement fixes the size of every wall.'
                  : 'The measured room. Apply it, or refine an outline by hand.'}
              </p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-px mt-3 bg-venflo-border rounded-[--radius-sm] overflow-hidden">
            {[['Photos', `${captured.length}/4`], ['Scale', calibrated ? '✓' : '—']].map(([k, v]) => (
              <div key={k} className="bg-white px-3 py-2">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-venflo-gray-500">{k}</dt>
                <dd className="font-mono text-[15px] font-bold text-venflo-blue">{v}</dd>
              </div>
            ))}
          </dl>
        </aside>

        {/* ---- Working pane ---- */}
        <main>
          <nav className="flex flex-wrap items-center gap-x-1 gap-y-2 mb-4" aria-label="Capture steps">
            {STEPS.map((s, i) => {
              const can = stepAvailable(s.id, { capturedCount: captured.length, calibrated });
              const doneFlag = stepDone(s.id, {
                capturedCount: captured.length, calibrated, hasResult: !!derived,
              });
              return (
                <span key={s.id} className="flex items-center">
                  <button onClick={() => setStep(s.id)} disabled={!can}
                    aria-current={step === s.id ? 'step' : undefined}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[--radius-sm]
                      motion-safe:transition focus-visible:outline-2 focus-visible:outline-offset-2
                      focus-visible:outline-venflo-accent disabled:opacity-40 disabled:cursor-not-allowed ${
                      step === s.id ? 'bg-venflo-blue text-white'
                        : 'text-venflo-gray-500 hover:bg-venflo-gray-100'}`}>
                    <span className={`font-mono text-[10px] font-bold ${
                      doneFlag ? 'text-venflo-green' : ''}`}>
                      {doneFlag ? '✓' : String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[12.5px] font-semibold">{s.label}</span>
                  </button>
                  {i < STEPS.length - 1 && (
                    <span aria-hidden className="w-4 h-px bg-venflo-border mx-0.5" />
                  )}
                </span>
              );
            })}
          </nav>

          {error && step === 'photos' && (
            <div className="mb-4"><Notice tone="red" title={error.message} /></div>
          )}

          <section className="bg-white rounded-[--radius-lg] border border-venflo-border p-5">
            {!capture ? (
              <p className="text-[13px] text-venflo-gray-500">Loading the capture…</p>
            ) : (
              <>
                {step === 'photos' && (
                  <CapturePhotos capture={capture} active={active} busy={busy}
                    onPick={setActive} onUpload={upload}
                    onContinue={() => setStep('scale')}
                    editorHref={`/planner/projects/${id}/editor`} />
                )}
                {step === 'scale' && (
                  <CaptureScale projectId={id} capture={capture} active={active}
                    references={references}
                    onConfirmed={(next) => { setCapture(next); setStep('result'); generate(); }}
                    onGenerate={generate}
                    onBackToPhotos={() => setStep('photos')} />
                )}
                {step === 'result' && (
                  <CaptureResult capture={capture} result={derived} error={error} busy={busy}
                    active={active} onPick={setActive}
                    onGenerate={generate} onApply={apply}
                    onTrace={trace}
                    onClearTrace={(corner) => trace(corner, null)}
                    onReshoot={reshoot} onStartOver={startOver} />
                )}
              </>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify**

Run (workdir `venflo-web`): `npm run lint` ; `npm test` ; `npm run build`
Expected: all green. No references to the old `STEPS`/`STAGE_STEP`/`walls` step remain (`grep -n "walls" venflo-web/src/features/planner/UploadVenue.jsx` should return nothing).

- [ ] **Step 3: Commit**

```powershell
git add venflo-web/src/features/planner/UploadVenue.jsx
git commit -m "feat(capture): guided three-step shell replaces the four-step flow"
```

---

### Task 9: Review & Refine cleanup (web)

**Files:**
- Modify: `venflo-web/src/features/planner/ReviewConfirm.jsx` (banner `:187-191`, buttons `:145-154`)

**Interfaces:**
- Consumes: nothing new.
- Produces: truthful photo-mode banner; single editor button.

- [ ] **Step 1: Fix the stale photo banner**

Replace the photo-mode branch (currently):

```jsx
          ) : (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-[13px] text-blue-900">
              Venue dimensions were entered manually. AI photo capture is not available yet.
            </div>
          )}
```

with:

```jsx
          ) : (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-[13px] text-blue-900">
              <span className="font-semibold">Room dimensions came from AI venue capture.</span>{' '}
              Four corner photos, measured against a scale reference you confirmed.
            </div>
          )}
```

- [ ] **Step 2: Dedupe the editor buttons**

Replace the two-button wrapper (currently lines 145–154) with a single primary action:

```jsx
        <div className="flex gap-2.5">
          <Link to={`/planner/projects/${id}/editor`}
            className="px-5 py-2.5 bg-venflo-green text-white rounded-lg text-sm font-bold hover:bg-green-600">
            Continue to Layout Editor
          </Link>
        </div>
```

- [ ] **Step 3: Verify**

Run (workdir `venflo-web`): `npm run lint` ; `npm test` ; `npm run build`
Expected: all green.

- [ ] **Step 4: Commit**

```powershell
git add venflo-web/src/features/planner/ReviewConfirm.jsx
git commit -m "fix(web): truthful photo-capture banner and one editor button on review"
```

---

### Task 10: Full verification pass

**Files:** none (verification only).

- [ ] **Step 1: Backend suite**

Run (workdir `backend`): `.venv/Scripts/python.exe -m pytest tests/ -v`
Expected: full pass.

- [ ] **Step 2: Web suite + static checks**

Run (workdir `venflo-web`): `npm test` ; `npm run lint` ; `npm run build`
Expected: full pass, no warnings that reference capture files.

- [ ] **Step 3: Manual walkthrough (happy path, key configured)**

Start backend (`backend/`: `.venv/Scripts/python.exe -m uvicorn app.main:app --port 8000`) and web (`venflo-web/`: `npm run dev`); log in as `planner@venflo.com`. Create a new project via "Snap-a-photos", then:

1. Guided card shows Corner 1; upload one corner → card advances to Corner 2, thumbnail turns filled.
2. Upload all four → app auto-advances to the scale step; detection runs; best candidate card appears with photo overlay and prefilled length.
3. Confirm the scale → generation starts automatically; result card shows dimensions + confidence + provenance.
4. "Use these dimensions" → Review & Refine shows the new banner and one editor button.

- [ ] **Step 4: Manual walkthrough (keyless path)**

Stop the backend, remove/blank the Gemini key in `backend/.env`, restart:

1. Upload four corners, land on the scale step → "AI detection isn't available right now" notice; manual two-tap measure works; save scale → generate fails with `trace_required` → the outline panel auto-opens with the message "The AI could not measure every wall".
2. Trace all four walls (chip turns green), press "Measure again" → result card appears with dimensions (no model calls).

- [ ] **Step 5: Manual walkthrough (integrity)**

With a capture that has a saved scale and a derived result:

1. Retake the corner shown as the calibration's source (its label says "found in {corner}") → app returns to the scale step and re-runs detection; the old scale is gone.
2. Retake a different corner → scale stays; the derived result is cleared and "Generate floor plan" is offered.

- [ ] **Step 6: Manual walkthrough (demo override)**

Set `DEMO_CAPTURE_DIMENSIONS=20x15` in `backend/.env`, restart, run an estimated-scale capture → generate returns the fixed dimensions quickly; unset the variable afterwards.

- [ ] **Step 7: Final commit (if any doc updates were needed) or finish**

```powershell
git status
```

Expected: clean working tree; every task committed.

---

## Self-Review Notes

- **Spec coverage:** guided photos (Task 5), one-confirmation scale with auto-estimate badged fallback (Task 6), auto-generate on confirm (Task 8 shell), advanced outline correction (Task 7), corner-tracked calibration + invalidation (Tasks 1–2), Review cleanup (Task 9), verification incl. keyless/demo/integrity walks (Task 10). No spec requirement without a task.
- **Type consistency:** `resultFromCapture` shape matches the live generate response fields used by `CaptureResult`; `calibration_cleared` (upload response) consumed in Task 8; `calibration.corner` sent by Task 6 and stored by Task 2; helper names in Tasks 1–2 match imports in the router diff.
- **Known accepted deviations:** the step rail keeps backward jumps; "generate" stage maps to the scale step (retry), not the result step — callers rely on `stageToStep` only.
