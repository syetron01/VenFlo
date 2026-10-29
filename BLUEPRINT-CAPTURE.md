# Planner blueprint capture

Open the web planner's **Create New Project with Captured Photos** workflow
(labelled Captured photos on the creation modal), then select
**Blueprint photo / image** beside Venue photos.

The planner flow is **upload image → Gemini generates → /review → Continue to
Layout Editor**. Upload one JPEG, PNG or WebP image, up to 12 MB and 24 megapixels.
Analysis starts automatically after upload. Retry analysis reuses the uploaded
image; it does not require another upload.

During upload and Gemini analysis, the selected image stays visible behind the
same frosted loading treatment as simulation: a spinner, indeterminate progress
bar and elapsed time. Completion opens review automatically.

Gemini returns the interior outline, openings, columns and partitions in metres.
It reads printed dimensions where available and labels estimated dimensions when
measurements are missing. Shared geometry validation rejects unusable responses.
The source image stays private. Event furniture is added in the Layout Editor.

The review route (`/planner/projects/:id/review?source=blueprint`) displays the
unapplied draft, dimensions, notes and an optional original-image preview. It
requires no tracing, perspective configuration, calibration form or checkbox.
**Continue to Layout Editor** approves and applies that saved revision, refreshes
the project and opens the editor for adjustments. Generation itself does not
replace the project's active floor plan. Estimated-dimension labels persist into
geometry limitations used by downstream analysis.

The result is project-owned geometry; it does not modify shared Venue Types.
Existing planning, compliance, JuPedSim and export geometry paths consume it.
Existing simulation snapshots remain historical; rerun after a geometry change.
Analysis and draft edits never replace an active floor plan until apply.

## Persistence and migration

Migration `backend/migrations/025_planner_blueprint_capture.sql` adds
`Capture_InputKind` (legacy default photos) and `Capture_BlueprintDraft` JSONB.
Corner labels, capture method/status values and existing photo steps remain.

For an existing database, run from backend:

```powershell
.\.venv\Scripts\python.exe apply_blueprint_migration.py
```

This applies only migration 025, records it when migration tracking exists, and
verifies both columns. It does not bootstrap databases or change privileges.
The migration is idempotent. Apply it before deploying code that reads the new
columns. The reported local missing-column error was repaired by this command.

Blueprint operations enforce planner role, Premium entitlement and ownership.
Every mutation requires the saved draft revision. Generation releases its row lock
during the model request and rechecks the revision before saving, so a stale
completion cannot replace a newer image or edit. Replacements invalidate all
dependent geometry and review. The review page's Continue action approves the
current revision and applies it atomically after geometry validation. It does not
invent default exits. Earlier preparation/calibration endpoints remain compatible
with existing drafts; those tools are no longer part of the planner UI.

Original and prepared images are stored separately under the existing protected
capture-media storage. Transforms, digests, extraction model/prompt version,
dimension suggestions, edits and accepted revision remain in the saved capture.
Shared/export layouts contain the resulting geometry, not blueprint image URLs.

## Verification and limits

Synthetic tests cover automatic generation, upload/retry navigation, review-only
preview, one-action approval, estimated-dimension labels, stale requests, invalid
model output, ownership/tier restrictions and existing capture compatibility.

A live request using the simplified generation prompt returned a valid 12 × 8 m
editable draft with both openings from a synthetic dimensioned drawing. This
checks service integration, not real-world extraction accuracy. Representative
measured drawings are still needed before making accuracy claims.

The current extraction prompt produces a format-3 single-floor wall graph with
adjoining halls, foyers, corridors, excluded support/outdoor context, shared walls,
internal openings, fixed features, original labels and dimension evidence.
Straight walls may have any angle. The deterministic compiler validates the
proposal before review; one bounded Gemini correction is attempted for invalid
topology, without adding a user step or upgrading an estimated scale claim.
The normal Venue inspector edits the accepted graph on the existing canvas.

PDF/CAD/BIM import, multiple sheets, true curved walls, 3D, multiple floors and
automatic furniture recognition remain outside scope. Existing captures remain
readable. Accepting a replacement removes stale authoritative geometry from the
previous capture. The module list and knowledge-base documents were not edited.
