# Venue structure implementation

This implements the existing Edit Floor Plan, Interactive Canvas Controls,
Add/Update Venue Type, Auto Arrange, Violation Check and simulation/report modules.
`List of Modules.md` and the knowledge base are unchanged.

## Editing

- Admin: Display Management -> create/edit a venue type.
- Planner: Layout Editor -> **Venue** in the existing inspector. Structural
  editing uses the existing canvas and bottom toolbar; there is no separate
  Structure workspace or second viewport.
- Rectangle, L, T and U room presets are placed inside the venue or beside an
  existing room. Walls may run at any straight angle. Selected rooms expose
  corner and wall-midpoint handles; walls also have precise length, angle and
  thickness inputs. Openings attach to their parent wall, including shared walls.
- Doors support single, double and sliding symbols. Door width is clear aperture
  width. Windows, open passages and deployed/retracted dividers remain distinct.
  Internal doors never become final exterior exits because of their role label.
- Fixed polygon features represent columns, piers, obstructions, stages and
  ramps. Stage/ramp access is an explicit, reviewed 2D setting, not certification.
- Valid changes autosave through the existing project update path. Invalid
  changes remain editable and visible, with errors and Undo/Redo. The existing
  toolbar and keyboard shortcuts operate the active selection. Native drag
  previews run locally; compilation occurs after a committed edit, not per frame.
- Furniture remains on the same canvas and is not moved by structural editing.
  Switching to an asset uses the existing Properties workflow. Narrow screens
  collapse the Venue panel after choosing a drawing tool. Save Version keeps an
  explicit checkpoint. Shared templates are not modified by project edits.

## Geometry contract

Existing rectangle/wall/position geometry remains readable. Structural format 2
adds `boundary.edge_ids`, opening `edge_id`, column `shape` and `partitions`.
Format 3 adds an authoritative `floorplan` graph: shared nodes, thick walls,
wall-attached openings, named spaces, fixed features, groups and source
dimensions. One compiler derives the public architectural drawing, indoor
walkable mesh, event-space placement mask, adjacency and exterior openings.
The original image reference stays private in the editable graph.
No database migration is required: the existing JSON structural/project fields
hold the additive representation. Templates and project saves share validation.
Self-intersecting or zero-area outlines, out-of-bounds structure, invalid edge
references and overlapping/out-of-range partition openings are rejected.

`backend/app/venue_geometry.py` supplies the actual room polygon, measured opening
spans/inward normals and fixed obstacle footprints. A circle uses a 96-segment
footprint, matched in web containment/clipping. Partitions are split at gaps.
Placement and Auto Fix validate whole footprints rather than centre points.
Compliance path fields exclude missing corners and fixed structure; occupant
load calculations for legacy single-room plans use the configured load factor.
Multi-room occupant-load, exit-count, separation and corridor checks that lack a
supported room/route basis explicitly report `not_evaluated`; no overall score
is claimed. Geometry and configured opening/clearance checks still run. Venue
changes invalidate the previous assessment. These checks do not certify a venue.

JuPedSim subtracts those same obstacles from the actual boundary. Recessed-edge
doors get native inset exit stages aligned with the opening. Disconnected
components block simulation. Polygon halls, circular columns and partitioned
layouts require JuPedSim; the exploratory builtin solver cannot silently replace
them with rectangular geometry. Simulation model revision is `venflo-sfm-9`.

Web editor/review/simulation/share views and PNG/PDF output draw the structure.
Heat overlays are clipped to the actual floor. Run and version snapshots retain
partitions and boundary IDs. Historical runs remain unchanged and must be rerun
to use the new model.

## Boundaries

Connected indoor spaces on one level are supported: halls, foyers, corridors and
support rooms. Excluded rooms/outdoor context can remain visible. Active
disconnected components block simulation rather than being silently dropped.
There is no booking/configuration manager, CAD/BIM, 3D, multi-floor or outdoor
simulation. Room-photo capture keeps its existing scope; blueprint capture uses
the new graph. Geometry and physical structure are frozen for each saved run.

## Verification and operation

`backend/tests/test_floorplan.py` covers shared walls, topology, actual floor area,
placement targeting, legacy conversion, privacy and native JuPedSim routing.
The frontend tests cover one canvas, Venue controls, autosave, errors and history.
`backend/validation/verify_floorplan.py OUTPUT_DIR` generates synthetic reference
drawings and a dense-plan timing record; these are not measured reconstructions
of the supplied images. A 1,012-wall stress fixture can take several seconds to
compile on this development machine. Preview compilation runs off the API event
loop and never runs for each pointer movement.

For portable multilingual PDF text, configure `VENFLO_PDF_CJK_FONT` with an
embeddable Unicode TrueType font. Windows also discovers Yu Gothic / MS Gothic.

## Direct room editing

The Layout Editor's Venue inspector owns structural tools on the existing
canvas. Drag a Rectangle, L, U or T template from Venue, or select a template
and click the canvas. Rooms can be positioned separately before joining; their
compiled meshes retain every component and never add floor across the gap.
Disconnected active floor still blocks simulation.

Drag a room's floor to move the whole room and its attached openings. Shared
walls and junctions detach from neighbouring rooms during a rigid room move;
dragging a shared wall or corner instead edits the connected boundary. Wall
handles move perpendicular to their wall, intersecting adjoining straight
wall lines. Corners move freely with coordinate and angle magnets. The circular handle rotates the selected
room. Rotation uses 15-degree aids within 3 degrees; Shift constrains rotation
to 15-degree increments. Alt disables geometric snapping. Handle hit targets
stay the same screen size across zoom levels.

Selected doors, double doors, windows and passages move along their host wall.
Dragging either endpoint changes clear width with the opposite endpoint held
fixed. Neighbouring openings and wall ends limit the edit. Opening height is
saved as drawing metadata; 2D routing uses the clear width. Door swing normals
turn with their host wall during previews.

Pointer previews run inside the structural scene, at most once per animation
frame, without API calls. Live edge lengths, corner angles, rotation angle,
alignment guides, area and four-sided dimension rails describe the preview.
Preview floor areas carry an approximate marker; server compilation supplies
the committed usable area, including clipping against fixed structure.
Local and server validation reject collapsed, crossing or invalid edits.

One completed drag creates one structural undo entry after validation. Escape,
pointer cancellation and window blur abandon an unfinished drag. A released
edit is flushed if the editor unmounts during validation. Snapshot export and
Save version await structural persistence; selection/drag handles are excluded
from PNG snapshots. Generated blueprints use this same authoritative graph.

`floorplanInteraction.test.js` covers the geometry operations and door swing
rotation. `VenueStructureScene.test.jsx` covers the actual scene/controller
gesture path, API isolation during movement, one-step undo, cancellation,
invalid release and leaving during validation. Layout Editor tests gate
version checkpoints on a successful structural flush. Backend tests cover
separated/joined rooms, repeated split IDs, unused nodes, opening metadata and
reload invariants, alongside exports and native simulation geometry.

The web editor keeps one compiled structural scene and one 25-pixels-per-metre
scale in Venue and Asset. Switching tabs changes editing controls, without
changing the floor drawing or asset coordinates. Existing legacy plans are
compiled on opening, including while Asset is selected. Clicking a door or
window there opens its Venue inspector and endpoint handles.

Corner magnets combine independent X/Y alignment with 45/90/135/180-degree
interior angles, straight middle corners, and wall direction aids. Angular
targets acquire within 3 degrees and release past 5 degrees; coordinate magnets
retain a target to 1.5 times their acquisition distance. Shift adds 15-degree
direction targets; Alt bypasses magnets. A coordinate-aligned ray cannot block
an interior-angle target that constrains the remaining coordinate.

Wall length and position locks are stored in the authoritative graph. A length
lock preserves its reference span. A position lock preserves the infinite wall
line, allowing endpoints to slide along it. The browser and compiler enforce
both constraints; splitting a length-locked wall and joining constrained walls
require unlocking first. Invalid locked drags do not enter history or save.

The floor defaults to white. The Venue floor-color control persists a validated
six-digit hex color in the graph and compiled architecture; canvas consumers
and PDF drawings use that same color. This is appearance metadata and does not
alter simulation walkability or compliance geometry.
