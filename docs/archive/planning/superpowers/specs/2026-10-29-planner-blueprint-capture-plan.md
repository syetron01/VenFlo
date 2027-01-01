# Planner blueprint capture — proposed implementation plan

Status: Approved by the user and implemented on 2026-10-29. See
`BLUEPRINT-CAPTURE.md` for usage, migration and verification details.

The user subsequently simplified the interaction: upload an image, automatically
generate a draft with Gemini, then review at `/review`. **Continue to Layout
Editor** is the approval action. The former separate preparation/calibration
workspace described below is superseded by that flow.

## Product decision

Add a blueprint-image input inside the existing web planner module **Create New
Project with Captured Photos**. After selecting that project-creation option, the
planner chooses **Venue photos** or **Blueprint photo / image**. Both lead to the
existing project review and Layout Editor workflow.

The feature creates editable geometry for the planner's project. It does not
create or update shared Venue Type templates. It is planner-only, with project
ownership and the existing Premium capture entitlement enforced by the backend.
There is no admin importer, mobile capture flow, or additional top-level module.

The user will update the study documents that restrict capture to four corners.
This plan leaves those documents and `List of Modules.md` unchanged.

## Alignment with the existing module list

| Proposed behavior | Existing module |
| --- | --- |
| Choose blueprint image, generate and confirm a project draft | Create New Project with Captured Photos |
| Inspect the generated structure over the source image | View Floor Plan; Interactive Canvas Controls |
| Correct geometry, dimensions and opening roles | Edit Floor Plan |
| Add and arrange event assets after capture | Drag and Drop Assets; Auto Arrange; AI Chat Assistant for Asset Placement |
| Assess the confirmed geometry | Existing Violation Check and Heat Map & Simulation modules |
| Include the resulting floor plan in reports | Generate and Export Project Reports |

Blueprint interpretation is an input method within project creation. It does not
establish a separate architectural drawing system or a new compliance standard.

## First-release scope

- One selected, enclosed indoor hall on one level, including irregular outlines.
- One JPEG, PNG or WebP image, using the existing 12 MB upload limit plus a decoded
  pixel limit. A clear scan, exported image or photograph of a printed plan works
  through the same upload control. A photograph taken elsewhere can be uploaded;
  a live camera interface is not required for the first release.
- Extract the interior walkable outline, doors/openings, windows, rectangular or
  circular columns, and horizontal/vertical fixed partitions with gaps. Store
  features in the geometry format already used by the application.
- Scope selection by cropping a sheet or marking the target hall. Other rooms on
  the sheet are excluded. Ambiguous room boundaries require correction.
- Preserve measurements, uncertain detections and source-image associations for
  review. Text dimensions are suggestions for confirmation, not authoritative
  lengths inferred by the model.
- Furniture symbols remain part of the reference image initially. They are not
  silently converted into assets or structural barriers. The existing editor,
  assistant and Auto Arrange handle event furniture after capture.

Deferred: PDF/DWG/DXF/BIM import, multiple sheets, connected rooms or floors,
curved walls, diagonal fixed partitions, automatic asset-library matching,
paper-document management, and reconstruction of unreadable drawing content.
Unsupported structure must be identified for correction; it cannot disappear
silently from the generated plan.

## Planner experience

### 1. Choose the source

Keep **Create New Project with Captured Photos** in project creation. Inside that
flow, offer two choices with short explanations:

- **Venue photos** — the current guided room-photo workflow.
- **Blueprint photo / image** — upload an existing drawing and review the detected
  venue structure.

Keep the existing project-details step and capture entitlement. Resume a saved
session at its actual source and review stage. Changing the source makes the
current draft stale; source switching with work in progress requires an explicit
discard action. A previously applied plan remains intact until a replacement is
reviewed and applied.

### 2. Upload and prepare

Show the uploaded image as the main workspace. Provide crop, rotation, zoom and
pan, with an action to select the relevant hall. Check decoding, image size,
legibility and obvious perspective distortion before analysis. Give a specific
recovery action: replace the image, adjust the crop, or trace manually.

Retain the original image and a reproducible transform to the working image.
Cropping, replacing or changing perspective correction invalidates dependent
detections and calibration. A display-only rotation must preserve coordinate
mapping; an edited analysis image gets a new revision.

### 3. Detect and establish scale

Analyze the prepared image to propose structural features and visible dimension
labels. Show the draft as an overlay. The planner confirms the measurement used
for scale by selecting its endpoints, entering a length and choosing metres,
centimetres, millimetres, feet or inches. Store canonical geometry in metres.

For an undistorted drawing, one confirmed reference establishes uniform scale.
A photographed sheet with perspective distortion needs explicit correction using
known rectangular sheet bounds and aspect ratio, or additional independent
measurements sufficient to check the mapping. A single line does not establish
reliable two-axis scale for an oblique photograph. If correction cannot be
established, require a clearer image or manual geometry instead of guessing.

Do not calculate size from the words "1:100" alone: image resizing changes that
relationship. Where a second dimension is visible, use it as a consistency check
and flag discrepancies. Any tolerance is a configurable validation value to be
chosen from representative fixtures, not presented as an accuracy guarantee.

### 4. Review and correct

Use the current canvas controls and structural editor behavior. The main view
shows the source image with editable geometry and a source-opacity control. A
compact inspector lists items needing review and their measurements. Selecting
an item highlights the same feature in the image and generated geometry.

Allow outline-corner edits, opening moves/width edits, column and partition edits,
removal of false detections, and addition of missing features. Support Undo/Redo
for draft changes. Provide a clean-plan preview as well as the overlay.

Door symbols may establish an opening without establishing its operating role.
The planner explicitly identifies entrances and exits; the model must not infer
an emergency-exit designation from a gap or door swing alone. Review also covers
interior clear dimensions and partition opening widths. A model confidence score
does not replace these confirmations.

Show a concrete summary before apply: bounds, usable area, structure counts,
confirmed scale and unresolved items. Block apply for invalid geometry or
unresolved required measurements. Downstream simulation keeps its existing
readiness checks, including valid exits and connected walkable floor.

### 5. Apply to the project

The primary action is **Use this floor plan**. It validates and writes the
reviewed geometry to the project's existing geometry fields, records the accepted
capture revision, and proceeds through the current project review flow.
Generation and draft editing do not change the active project floor plan.

After applying, the planner uses the existing Layout Editor for asset placement,
Auto Arrange, Violation Check, Simulation and reports. Source images remain
private capture references and are not attached automatically to share links or
exports. The source-overlay review is part of capture; a persistent blueprint
underlay in the main Layout Editor can be considered separately.

## Technical approach

1. Extend `UploadVenue.jsx` and `captureFlow.js` to branch by capture source while
   keeping the existing room-photo steps intact. Add focused blueprint workspace
   components rather than adding blueprint conditions throughout every corner
   photo component. Reuse the existing visual language and canvas navigation.
2. Reuse capture ownership, image storage and authenticated retrieval, Premium
   gating, Gemini client configuration, timeouts and diagnostics conventions.
   Add a blueprint extraction prompt and strict response schema. Treat text in
   images as source data; it cannot instruct the service to call tools or change
   application behavior.
3. Return image-coordinate geometry and dimension candidates from vision.
   Deterministic code handles transforms, unit conversion, scaling, snapping,
   edge association and validation. Preserve opening edge IDs after edits.
   The model does not calculate compliance or approve the venue.
4. Add explicit capture-source metadata with legacy sessions defaulting to venue
   photos. Plan an additive migration for `Capture_InputKind` and a versioned
   `Capture_BlueprintDraft` JSON payload. Keep `Capture_Method` as Upload and
   preserve its existing values. Do not put a blueprint into a fake corner slot
   or expand `Photo_CornerLabel` to hold unrelated data.
5. The blueprint payload records the private image reference and digest,
   transformations, analysis revision, pixel-coordinate draft, calibration
   references, metre-coordinate geometry, review issues and accepted revision.
   Existing capture review status remains the review status; detailed stages are
   derived from the saved draft. Record extraction model/prompt version and
   user edits so the accepted result is reproducible without rerunning AI.
6. Add project-scoped operations for upload/preparation, analysis, draft editing,
   calibration and apply. The implementation should choose the smallest route
   extension consistent with the current capture router. Every operation checks
   planner role, entitlement and project ownership. Use draft revisions to reject
   stale analysis results and stale apply requests; retry must not create duplicate
   captures or assets.
7. Apply reuses the shared venue geometry validator. The resulting boundary,
   columns, partitions, windows and doors use the existing project geometry
   contract, so planning, compliance, JuPedSim, snapshots and exports need no
   separate blueprint geometry implementation. Historical simulation snapshots
   remain unchanged; a geometry change requires a new check/run.

## Failure and recovery behavior

| State | Planner recovery |
| --- | --- |
| File fails decoding, size or pixel limits | Choose a supported image; keep any previous applied plan |
| Drawing is blurred, skewed or ambiguous | Adjust preparation, upload another image or trace manually |
| No usable dimension | Select and enter a measured reference; no invented scale |
| Dimensions disagree | Show the conflicting references and require correction |
| AI unavailable, timed out or returned invalid data | Retry or trace the same source manually |
| Unsupported structure or unresolved opening role | Highlight the issue and let the planner correct it |
| Self-intersection, misplaced structure or invalid gap | Reject apply and highlight the offending feature |
| Page reload or interrupted request | Restore saved draft; do not rerun analysis automatically |
| Source changed while analysis was running | Discard the stale result and identify the revision to analyze |

Manual recovery uses the same scale and geometry validation as AI recovery.
Neither route bypasses confirmation. Avoid a long modal wizard: use one focused
workspace with clear stage progress and a primary action for the current stage.
All essential edits have numeric/keyboard alternatives to pointer dragging.

## Delivery sequence

1. **Capture foundation:** additive persistence, source branching, private image
   preparation, draft resume/revision rules, manual tracing and scale conversion.
   Establish the full review-to-apply path before attaching AI.
2. **Blueprint extraction:** structured vision output, feature overlays,
   review-issue handling, dimension suggestions and manual correction. Add
   perspective preparation with explicit calibration requirements.
3. **Integration and verification:** project application, provenance, permissions,
   legacy-photo regressions, downstream geometry checks, desktop/narrow-screen
   verification and export inspection.

These are implementation milestones for one feature, not new product modules.
No deployment or schema migration is run during planning.

## Acceptance criteria

- A planner reaches blueprint capture only through the specified project-creation
  option. Admin and mobile surfaces gain no capture entry points. Backend tests
  reject unauthorized roles, tiers and cross-project access.
- Existing venue-photo capture still uploads, calibrates, generates, resumes and
  applies correctly. Previously stored sessions require no manual repair.
- A dimensioned rectangular image and an irregular hall fixture can both be
  reviewed into valid metre-coordinate geometry, including a circular column,
  partition gap and recessed-edge door.
- Calibration and coordinate transforms have deterministic tests, including
  rotation, crop, units, perspective preparation and mismatched references.
- A failed or unavailable AI service permits manual completion without a
  fabricated outline or measurement. Invalid AI output never becomes active
  project geometry.
- Replacing an image invalidates the dependent draft. Reload, retry and stale
  request tests establish that only the reviewed revision can be applied.
- A fixed reviewed fixture produces matching geometry and usable area in the
  editor, Auto Arrange, Violation Check, JuPedSim and PNG/PDF output. Images are
  not accidentally exposed through sharing or report payloads.
- Before claiming extraction accuracy, compare representative annotated scans
  and photos against measured ground truth. Record dimension error, structure
  detection misses and manual correction effort separately. Unit/integration
  tests establish behavior; they do not establish real-world AI accuracy.

## Approval baseline

Approve the planner-only, image-only, single-hall feature described here. Keep the
existing Premium entitlement and current room-photo workflow. Generate structural
geometry first, require confirmed scale and reviewed edits, then apply to the
project. Furniture recognition and document/CAD imports remain deferred.
