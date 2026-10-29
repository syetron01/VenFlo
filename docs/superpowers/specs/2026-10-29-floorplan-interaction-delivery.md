# Recorded floor-plan interaction implementation

Implemented in the existing web Layout Editor and Venue inspector. The native
mobile application remains a viewer. No separate structural workspace or
Structure toolbar action was added.

## Delivered behavior

- Room templates support palette drag/drop and choose-then-click placement.
- Room floors support rigid movement; shared boundaries detach for whole-room
  movement and remain connected during wall/corner editing.
- Directional edge handles move walls along their normal. Corner handles allow
  oblique geometry. Circular room handles rotate the complete boundary and its
  attached openings.
- Alignment guides, live dimensions/angles/area, and screen-sized handles work
  in the existing camera. Alt bypasses snapping; Shift aids rotation.
- Wall-attached openings support body movement and endpoint width resizing.
  Single/double/sliding door style, hinge, swing, height and role remain in Venue.
- Local previews do not call the backend. Release validates before adding
  history or saving. Invalid gestures return to the last valid drawing.
- Structural undo/redo, cancellation, unmount flushing, version checkpoints and
  PNG snapshots use the validated geometry. Snapshots exclude edit controls.
- Backend normalization handles separated rooms, partial shared-wall joins,
  former perimeter alignment, collision-safe repeated split IDs and unused
  corner cleanup. Real walkable/placement meshes preserve disconnected regions.

## Visual decisions

The implementation preserves the incumbent navy/white inspector, restrained
borders and existing typography. Canvas selection uses blue outlines and white
directional handles. Corner handles show four arrows, edge handles show the
wall normal, and rotation uses a circular arrow with a dashed leader. Handles
remain constant in screen pixels. Local wall measurements and corner angles
appear during reshaping; permanent dimension rails frame the plan. On narrow
web viewports, choosing a tool collapses the inspector and structural selection
does not force it back over the canvas.

## Verification

- Full web suite: 257 tests passed in 43 files.
- Backend geometry, project, blueprint, report/export and simulation-readiness
  regressions: 162 tests passed.
- Production build passed; existing large-bundle advisory remains.
- Changed-file lint found only the existing ArchitectureVenue helper-export
  Fast Refresh advisory. The UI detector returned no findings.
- Native browser verification used an isolated synthetic venue with the actual
  React/Konva scene, controller and Python compiler. It covered palette drag,
  room movement, rotation, edge resize, door resize, detachment/rejoining, corner
  deformation and narrow-screen click placement.
- A nine-step JS-helper/Python-compiler journey checked placement, separation,
  rejoining, corner deformation, rotation, wall resizing, door resizing and
  exact save/reload equality.

The independent review found a pending-edit version-checkpoint race and an
opening preview-normal rotation error. Both were fixed and covered by passing
regression tests. Follow-up independent review was unavailable because its
agent hit a usage limit; the final fix verification was performed in-thread.

## Limits

The authenticated application was not exercised against the user's projects.
Browser verification used synthetic data and did not change real projects.
Preview area is approximate until server validation, especially where structure
clips a room. Disconnected active floor cannot run as one crowd simulation;
existing readiness feedback continues to identify this. Wall-opening offset
rescaling retains VenFlo's proportional policy when wall lengths change; the
reference recording did not establish a different policy. Keyboard modifiers
and snap increments above are explicit VenFlo choices.
