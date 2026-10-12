# Venue Capture Simplification — Design

**Date:** 2026-10-11
**Status:** Approved
**Area:** `venflo-web/src/features/planner/` (UploadVenue, ReviewConfirm), `backend/app/capture/` (calibration provenance)

## Problem

Planner feedback: AI Venue Capture asks for too many actions when capturing images.
The source-based critique (`.impeccable/critique/2026-10-11__venflo-web-src-features-planner-uploadvenue-jsx.md`)
confirmed it:

- The happy path costs ~16 distinct actions; following the UI's implied path costs
  ~36. After saving the scale, the flow lands on "Outline walls" presented as
  numbered step 03 with a `Walls 0/4` counter (`UploadVenue.jsx:488`, `:594`,
  `:398`) — even though the backend auto-segments every untraced wall
  (`router.py:645-662`). Following it adds sixteen precise taps and four saves.
- The scale screen exposes three parallel routes at once — known-object detection,
  AI estimation, and manual two-tap measuring with object and length fields
  (`UploadVenue.jsx:755+`) — instead of one recommended confirmation.
- Four independent upload tiles make the planner manage corner assignment
  (`UploadVenue.jsx:665+`), "Next" enables after one photo (`:713`) while
  Generate needs four.
- Two overlapping confirmations at the end: "Use these dimensions" applies, then
  Review & Refine shows two buttons that both just open the editor
  (`ReviewConfirm.jsx:146-153`), plus a stale banner claiming "AI photo capture
  is not available yet" on the photo path (`ReviewConfirm.jsx:189`).

A latent integrity gap was found while tracing the flow: calibration stores the
pixel span measured on one specific photo (`Capture_RefPixels`,
`Capture_RefImageWidth`, migration 009), but nothing records *which* photo that
was. Retaking that photo — or starting over (`POST /session`, which clears photos
but not `Capture_Ref*`) — silently leaves a scale whose pixels no longer point at
a stored image. Every dimension derived from it would be fiction.

## Requirements (as approved)

1. The default flow is guided: **four photos → one confirmed scale → AI generates
   → review**. The walls step does not exist as a step; there is no walls counter,
   no premature Next button.
2. Photos are uploaded one at a time, corner by corner, in shooting order.
   File uploads only — no live camera (mobile is view-only, and web follows the
   KB upload description). Auto-advance after each upload's quality check;
   completed shots collapse to a thumbnail strip with per-photo quality status,
   tap to retake.
3. The scale is confirmed, not configured: detection auto-runs on arrival. The
   best candidate is the single primary card (photo + outline overlay, prefilled
   standard length, still editable, with its basis). Other candidates and manual
   measuring are collapsed disclosures. If detection finds nothing, the AI
   estimate runs automatically with the existing EST badge and notice; if the AI
   is unavailable, the manual two-tap path is the fallback with a plain notice.
   The KB anchor holds: the reference is always planner-confirmed.
4. Confirming the scale auto-generates. No Generate button in the happy path; a
   "Generate floor plan" trigger remains only as retry after a failure.
5. Manual wall tracing survives only as **Refine outline** on the result card,
   and auto-opens when generation flags `trace_required`. It is never counted,
   numbered, or presented as required.
6. Integrity: calibration records its corner. Retaking any photo invalidates the
   derived numbers; retaking the reference photo, or starting over, also clears
   the calibration itself, and the planner re-confirms the scale.
7. Review & Refine keeps its role (Layout Assistant, "Balanced Integration"),
   with the photo banner fixed and the duplicate editor buttons deduped.
8. Kept unchanged: PremiumGate, the "Skip and type the dimensions instead"
   shortcut, both manual twins, `DEMO_CAPTURE_DIMENSIONS`, the provenance table,
   and the estimated-scale confidence cap.

## Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Scale fallback | Auto-estimate, badged | The planner still confirms every reference on screen; the estimate inherits an EST badge, the amber notice, and the confidence cap. Fewer decisions, provenance stays honest, manual one click away |
| Walls step | Advanced correction on the result | The backend already auto-segments; the numbered step was pure implied work (critique P1). Recovery paths stay reachable |
| Photos | Guided one-at-a-time uploads | Critique P2. The planner never manages corner assignment; no camera exists to add |
| Generation trigger | Auto after scale confirm | Confirm is the last input; removes a dead button gated on four conditions. The apply action remains explicit |
| Review surfaces | Streamlined, not merged | Result card applies dimensions; Review & Refine refines layout. Merging would rework a stability-critical shared screen for no user gain |
| Integrity fix | Corner-tracked calibration (migration 024) | The product's core claim is measured honesty; a stale scale is the one failure mode that corrupts every downstream number silently |
| KB deviation | Keep photos-before-calibration | Already documented at `router.py:16-18`: detection needs photos to scan. KB lists calibration first; the reference remains planner-confirmed as the KB requires |

## Architecture

### 1. Frontend flow (`venflo-web/src/features/planner/`)

`UploadVenue.jsx` (1122 lines) is split along its natural seams, flat in the
planner folder like its siblings:

| File | Responsibility |
|---|---|
| `UploadVenue.jsx` | Screen shell: capture load, stage→step mapping, API orchestration, retake invalidation handling |
| `VenuePlan.jsx` | The survey plan SVG (extracted as-is: corner stations, view cone, wall labels) |
| `CapturePhotos.jsx` | Guided capture card + thumbnail strip |
| `CaptureScale.jsx` | Detection offer, estimate fallback, manual measure, confirmation |
| `CaptureResult.jsx` | Generating state, result card, Refine outline panel |
| `captureUi.jsx` | Shared locals: `CaptureImg`/`useMediaUrl`, `Btn`, `Notice`, `Eyebrow`, `PhotoCanvas`, `Overlay` |

Steps become `photos → scale → result`; `STAGE_STEP` maps server stages
`photos→photos`, `calibration→scale`, `generate→scale` (a set scale with nothing
measured is the scale step's retry state), `review|applied→result`. The step
rail shows three entries; backward jumps stay allowed (retake), forward jumps are
gated (scale needs 4 photos, result needs calibration).

**Photos step.** One card for the next missing corner in `CORNER_ORDER`; the
survey plan highlights that corner and its view cone (existing behavior). Upload
→ existing quality check → warnings/advisories shown on the card and the
thumbnail → auto-advance to the next corner. The fourth upload's check
auto-advances to the scale step. The strip keeps all four shots with status
colors and tap-to-retake. Removed: four parallel pickers, "Next — set the scale",
the walls counter.

**Scale step.** A small state machine owns the step:

- No calibration: on entry run `detect`. Candidates → primary card (best-ranked:
  photo + `Overlay`, label, "2.03 m over 468 px", basis, editable length input,
  primary **Use this scale**). Remaining candidates sit under "Other detected
  objects (n)". "Or measure it yourself" disclosure keeps the two-tap
  `PhotoCanvas` + object select + length. Empty detection → auto-run `estimate`;
  EST candidates render with badge + existing amber notice. Detection or estimate
  unavailable (no key/network) → plain notice: measure manually, it needs no AI.
- Calibrated, no derived (reload/retry): calibration summary card (existing
  notice) + primary **Generate floor plan** (the only explicit generate trigger).
- Confirm → save calibration (now sending its corner) → auto-generate →
  result step. "Re-scan" re-runs detection on demand.
- If an upload response shows calibration was cleared (reference photo replaced),
  the shell returns to this step and detection re-runs.

**Result step.** While generating: indeterminate staged copy ("Segmenting
walls…", "Measuring and reconciling…"), no fake percentage; the 150 s model
timeout is normal. Errors route, they don't dead-end:

| Server outcome | Screen |
|---|---|
| `trace_required` | Refine outline panel auto-opens, flagged corners highlighted, message keeps "outline the walls yourself — that needs no AI" |
| Unusable corners | Red notice naming corners + "Reshoot" back to those photos |
| Missing dimension (`estimate.not ok`) | Notice + "Refine outline" suggestion for the offending wall |
| Generic failure | Notice + retry |

The result card keeps dimensions + confidence chip + reasoning + non-rectangular
notice + warnings + provenance table, primary **Use these dimensions** (apply →
Review & Refine), secondary **Refine outline** (disclosure: per-corner chips,
four-tap `PhotoCanvas` polygon, save/clear, then **Measure again** re-runs
generate), and **Start over**.

### 2. Capture-state integrity (`backend/app/capture/`)

New pure helpers module `session_state.py`, unit-testable against a stub capture
object (no DB):

- `set_calibration_ref(capture, *, length_m, pixels, image_width, label, estimated, corner)`
  — applies the values; router keeps validation (`CORNER_ORDER`, numeric checks).
- `replace_photo(capture, corner) -> bool` — clears the trace drawn on the
  replaced photo (existing behavior, `router.py:407-411`), clears the derived
  block (width/height/polygon/confidence/diagnostics), and when
  `corner == capture.Capture_RefCorner` also clears the whole `Capture_Ref*`
  block; returns whether calibration was invalidated.
- `reset_capture(capture)` — clears derived, diagnostics, walls, status, and the
  calibration block. Photo-row deletion stays in the router.

Router wiring: `upload_photo`, `reset_session`, and `set_calibration` call the
helpers; `_capture_response` exposes `calibration.corner`; `PUT /calibration`
accepts an optional `corner` validated against `CORNER_ORDER`.

Schema: migration `024_capture_ref_corner.sql` adds
`Capture_RefCorner VARCHAR(20) NULL` with a comment explaining it exists so a
stale scale can never survive its photo. Model column added alongside
`Capture_RefLabel` (`models.py:188`).

### 3. Review & Refine (`ReviewConfirm.jsx`)

- Photo-mode banner states the truth: dimensions came from AI venue capture —
  four corner photos measured against a confirmed reference.
- The two identical editor buttons collapse to one **Continue to Layout Editor**.
- Assistant and everything else untouched.

## Data Flow

1. Planner creates a project from the dashboard (unchanged), lands on capture.
2. Uploads corner 1 → quality report returns → card advances to corner 2 →
   … → corner 4 → auto-advance to scale.
3. Scale step auto-runs detection. Found: planner confirms prefilled length
   (editing only if wrong) → calibration saved with its corner → generate fires.
   Not found: estimate runs, EST card confirmed, same path. AI down: manual tap.
4. Generate response renders dimensions + confidence + provenance; planner
   applies → `Proj_CustomDimensions` written → Review & Refine.
5. Retake of the reference photo → `replace_photo` clears the scale → the shell
   returns to the scale step and re-detects. Other retakes keep the scale.

## Messages (representative)

- Photo card: "Corner 2 of 4 — stand at Front-Right and face the left wall
  square-on." with the existing angle warning below.
- Scale primary: "**Door leaf** — found in Front-Right · 2.03 m over 468 px ·
  standard door-leaf height" + "Use this scale".
- Estimate fallback: existing amber copy ("This length is an estimate, not a
  measurement…") and EST badges, unchanged.
- Manual fallback: "AI detection isn't available right now — measure a reference
  yourself, it needs no AI."
- Outline panel intro: "Outline any wall by hand — where the AI traced it wrong,
  or where it couldn't see it. Same arithmetic either way."
- Review banner: "Room dimensions came from AI venue capture — four corner photos
  measured against a confirmed scale."

## Testing

Backend (`backend/tests/`, run `.venv/Scripts/python.exe -m pytest tests/ -v`):

- New `test_capture_session_state.py`: `replace_photo` clears calibration + derived
  only for the reference corner and preserves them otherwise; `reset_capture`
  clears calibration; `set_calibration_ref` stores the corner.
- `test_capture_reference.py` / `test_capture_measure.py` stay green (pipeline
  arithmetic untouched).

Frontend (`vitest`, `npm test`): extract the flow decisions as pure helpers and
test them — next-missing-corner selection, stage→step mapping, and the scale
orchestration decision function (calibrated / detect / estimate / manual). A
`CaptureFlow` smoke test with a mocked `captureApi` covers guided advance and the
auto-generate call.

## Verification

- Backend: full pytest suite green.
- Frontend: `npm test`, `npm run build`, then a manual walkthrough as a premium
  planner: happy path with the key (4 uploads → confirm → auto-generate → apply);
  keyless path (detect fails → estimate → manual); retake the reference photo and
  confirm the scale resets; `DEMO_CAPTURE_DIMENSIONS` walkthrough unchanged.
- Action count: happy path ≤ 10 interactions after project creation (4 uploads,
  1 confirm, 1 apply plus file-picker interaction), down from ~16 minimum /
  ~36 when the walls step was followed.

## Out of Scope

- Backend segmentation/measurement pipeline logic, confidence math, plausibility
  ranking (untouched).
- Mobile app (view-only confirmed), live camera capture, venue-type selection on
  the capture screen.
- Free tier behavior and PremiumGate.
- The `.impeccable` critique is reference material, not a deliverable to rewrite.
