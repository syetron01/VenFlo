# Real-world MICE floor plans — proposed implementation plan

Status: Core implementation completed; revised on 2026-10-29 following user
feedback. Structural tools live in the existing Venue inspector and use the
existing Layout Editor canvas. The separate Structure workspace was removed.

## 1. Intended outcome

A planner can import or draw a recognizable, editable, single-floor MICE venue:
adjoining halls, foyers, corridors, support rooms, thick walls, structural columns,
real openings and a stage. The same accepted structure drives placement,
compliance checks, crowd movement, saved versions, sharing and exports.

The interaction remains simple:

**Upload blueprint → Gemini analyzes with the blurred image preview → /review →
Continue to Layout Editor to approve.**

Detailed corrections belong in the existing Layout Editor. No new calibration
wizard, room-configuration wizard, approval checkbox or top-level product module.

## 2. Findings from the supplied references

| Reference | What the editor must represent | Important interpretation |
| --- | --- | --- |
| Grand Hall A / B | Two 14 × 16 m halls, a separating divider, pre-function space, surrounding circulation, many door openings, perimeter columns and support rooms | A and B are separate named spaces, with 224 m² printed for each. A divider's drawn appearance does not establish its operational state. Hall doors opening into circulation are internal connections, not automatic exits from the facility. |
| Ballroom / service and gallery corridors | Several named bays, an irregular lobby, varying corridor widths, adjacent kitchen/storage/conference/support rooms, double doors and stage access | Preserve the corridor's actual narrow/wide sections. The labels use feet and square feet. Printed dimensions/areas can refer to different extents or disagree, so retain their source instead of forcing every label to agree. A room called Ballroom can still be used for the project's supported MICE event types. |
| Function rooms A / B with foyer | Two divisible function spaces, a shared foyer, recessed edges, thick walls, structural piers, stage, paired door leaves and multilingual labels | A+B is a grouping of A and B, not a third overlapping room to count again. The dotted divider needs interpretation. Terrace is outdoor/context space and is excluded from indoor analysis. The shown height range is metadata, not a request for 3D simulation. |

The first target is editable architectural structure, rather than a pixel-perfect
copy of every symbol. Decorative details must not become crowd obstacles simply
because they look like dark shapes in the image.

## 3. What currently prevents this

The current project geometry stores one outer polygon, boundary-attached openings,
rectangular/circular columns and horizontal/vertical partition segments. The
structural editor is principally a form/modal, not a wall-drawing surface.

Specific limitations in the current implementation:

- The Gemini prompt requests one hall and has no representation for adjoining
  spaces, shared walls or an interior doorway connecting two rooms.
- Openings primarily reference outer-boundary edges; a door in a shared internal
  wall needs a different attachment model.
- Partitions are axis-aligned and have no complete wall/junction model.
- There is no authoritative space connectivity model, room targeting for asset
  placement, or distinction between internal portals and final external exits.
- JuPedSim preparation currently rejects disconnected walkable components. A
  faithful drawing can contain closed rooms, so rendering a complete plan and
  selecting a valid simulation domain must become separate decisions.
- Several checks assume one room, one occupancy classification and a global exit
  list. Drawing more rooms alone would not make those checks valid for a facility.

These require a shared geometry upgrade, not just more detailed Konva artwork.

## 4. Proposed scope

Include connected indoor spaces on one level: event halls, breakout rooms, indoor
foyers/lobbies and connecting corridors. Other drawn spaces can remain visible
context or be excluded from event use. Their role is visible and editable.

The entire floor plan can be drawn even when only some spaces are used by an
event. Readiness checks then evaluate the actual spaces and routes selected for
that event. A closed support room must not prevent drawing the rest of the plan.

This expands the earlier single-hall limitation to connected spaces on one floor.
It fits the existing module names, but the study's geometry/simulation scope needs
that clarification in addition to the user's planned four-corner wording update.
The module list and knowledge-base files remain read-only during implementation.

Defer multiple floors, elevator/stair movement, 3D/BIM/CAD authoring, structural or
MEP engineering, outdoor crowd simulation, and a separate venue-booking or
hall-configuration management system. Straight walls may run at any angle.
True curved walls can be approximated with reviewed short segments initially;
door swing arcs are drawing symbols and do not require a curved-wall engine.

## 5. The geometry foundation

Introduce a versioned floor-plan representation, provisionally format 3, while
preserving readers for existing rectangular and format-2 projects.

| Element | Proposed responsibility |
| --- | --- |
| Nodes | Shared wall endpoints/junctions with stable IDs and metre coordinates. |
| Walls | Segments between nodes, thickness, fixed/movable type and effective state. A shared wall is stored once. |
| Openings | Stable parent wall ID, centre position, clear width, door/window/open-passage type and optional leaf/swing details. |
| Spaces | Names and usage metadata linked to wall loops; interior polygons and adjacency are derived. |
| Fixed features | Rectangle, circle or polygon footprints for columns, piers, recesses, platforms and permanent obstructions. |
| Space groups | Labels such as A+B derived from member spaces, without adding overlapping area or occupants. |
| Dimensions and labels | Source text, parsed units/value, referenced feature/span and estimated/read/edited basis. |
| Source reference | Private blueprint image plus an alignment transform, for an optional locked underlay in the editor. |

Wall topology is authoritative. Derived room polygons, opening connections and
walkable meshes are caches tied to a geometry revision; users do not edit a
second independent copy of the same wall/room outline. Structural changes update
those dependencies together.

One deterministic geometry compiler produces:

1. Architectural drawing primitives and selectable entities.
2. Clear interior polygons and net usable area for each selected space.
3. Solid obstruction footprints, including real wall thickness and fixed features.
4. Internal opening connections between the spaces on either side.
5. Explicit exterior discharge openings and selected analysis boundaries.
6. The connected walkable domain used by routing and JuPedSim.

Areas subtract the union of wall/obstacle footprints once. Shared walls, touching
columns and grouped rooms cannot be counted twice. Boundary columns may straddle
wall faces; their intersecting footprint affects the interior without pretending
the whole structural column must fit inside a room.

## 6. Direct editing in the Layout Editor

Preserve the existing floating toolbar, compact inspector and asset workflow. Add
structural controls inside the existing **Venue** inspector. They operate the
same canvas, camera and bottom toolbar as furniture editing.

### Wall and outline editing

- Click points to draw connected wall segments; Enter finishes and Escape cancels.
- Snap to endpoints, junctions, midpoints, alignment guides and the metre grid.
- Use an orthogonal drawing aid by default, with a direct way to draw angled walls.
- Drag endpoints, move an entire wall or enter exact length, angle and thickness.
- Split/join walls, insert/remove corners and duplicate repeated structure.
- Move connected junctions together. Detaching a wall must be explicit.
- Prevent a split from silently bisecting a door. Reattach valid openings when a
  wall is split, merged or reversed; otherwise highlight the unresolved feature.

### Doors, windows and passages

- Drop an opening onto any wall, including an interior shared wall.
- Drag along the wall; enter its clear width precisely.
- Support single-leaf, double-leaf, sliding and open passages as appropriate
  symbols, with editable hinge and swing where relevant.
- Keep the total opening's clear width distinct from the number of leaves.
- Derive the adjoining spaces from geometry. Let the planner confirm the
  opening's operating role and availability in the normal properties inspector.
- A door swing symbol describes a door; it does not prove that the door is open,
  unlocked, an emergency exit or accessible during the event.

### Spaces and fixed features

- Detect enclosed spaces from walls and label them automatically.
- Click a space to rename it, set its use and choose whether it participates in
  the event. Hall/circulation proposals come from the blueprint, with ambiguous
  assignments shown in the review notes.
- Keep room names horizontal, readable and independent of asset-label toggles.
- Support polygonal obstructions and stage footprints, plus repeated columns.
- Represent a stage's usable access separately from its visual outline. If its
  height or access is unknown, do not quietly make every edge walkable.
- Show ramps/access paths in 2D, while making no claim of accessible-route
  certification from a wheelchair symbol alone. Vertical pedestrian movement is
  outside this release.

Every structural action participates in Undo/Redo, explicit version saving and
numeric/keyboard alternatives. Editing stays available in the editor instead of
adding steps to import. Whole-plan move/rotate transforms geometry and source
alignment together; a wall resize does not silently rescale the entire venue.

## 7. Rendering and visual fidelity

- Draw actual wall bodies, clean junctions and openings cut through their full
  thickness. Use a consistent rule for whether a wall reference denotes its
  centreline or interior face; conversion must preserve clear room dimensions.
- Render paired leaves, door swings, windows/glazing, movable-divider conventions,
  columns/piers and recessed wall returns.
- Use light room fills, horizontal room names and optional area labels. Keep
  furniture legible above the floor fill and separate from permanent structure.
- Offer source-underlay, labels and dimensions as simple visibility controls.
- Keep unselected objects restrained; reveal editing handles and measurements on
  selection. Large plans must remain readable when zoomed out.
- Persist original multilingual names and display fonts that cover their glyphs;
  do not translate away labels needed to compare the result with the source.
- Use matching geometry/symbol rules in editor, review, simulation, share views
  and exports. A visually open door must correspond to the compiled opening.

## 8. Blueprint generation without a longer user flow

Keep the current upload/loading/review sequence. Change the Gemini output schema
to propose the complete single-floor structure: spaces, shared walls, openings,
fixed features, names, measurements and uncertain interpretations.

Deterministic post-processing then merges duplicate shared walls, joins nearby
endpoints within a documented tolerance, associates openings, derives spaces,
normalizes units and validates the graph. It must not close an intentional gap or
open a wall merely to make the plan connect.

Retain relevant dimension evidence, especially feet/inches versus metres and
individual-room versus combined-room labels. Conflicting labels become review
notes; estimated dimensions stay labelled through downstream analysis.

The review page shows the generated facility, recognizable space names and short
notes. It has the same primary **Continue to Layout Editor** approval action.
Corrections are available after approval in the editor. Ambiguous doors or
partitions may be editable in a draft; readiness checks prevent an unsupported
simulation or misleading compliance result until required details are resolved.

Generation should preserve architectural structure first. Furniture symbols are
not automatically converted into fixed walls or event assets in this upgrade.

## 9. Auto Arrange and asset behavior

- Let the planner choose an event space or set of spaces using the normal canvas
  selection/inspector. With one active hall, keep the current default behavior.
- Place assets inside the selected space's clear interior; avoid walls, columns,
  door approaches and existing assets using their full rotated footprints.
- Preserve corridors as circulation unless the planner explicitly assigns a
  permitted event use; do not fill a foyer route with tables by default.
- Keep room membership derived from position and geometry, and update it after
  an asset crosses a doorway or a structural edit changes the room.
- Give the existing assistant room names as context, e.g. "arrange 12 tables in
  Hall A", using the same containment rules as manual placement.
- Report assets that no longer fit after a wall/partition edit rather than
  deleting them or moving them to another room without explanation.

## 10. Compliance and simulation must follow the new geometry

### Compliance

Existing single-room checks need an explicit scope: event space, shared route or
selected facility. Occupancy classifications and configured rule factors must
apply to the appropriate spaces, without counting a foyer/group as duplicate
occupancy or treating all support-room area as event capacity.

Use actual wall/obstacle footprints and door apertures for clearance and route
checks. Trace travel through interior doors/corridors to a reviewed final exit,
not merely to the nearest door in the starting hall. Review existing global
diagonal/exit-separation and exit-count assumptions before extending their result
to multiple rooms. Add no new legal thresholds without an applicable configured
rule and an explicit implementation basis.

If a rule cannot yet be evaluated for the selected multi-space configuration,
report it as not evaluated with a reason. A drawing upgrade cannot turn that into
a compliance pass. Outdoor/context areas do not contribute indoor occupant load.

### JuPedSim

Retain JuPedSim. Compile the selected connected indoor floor to a polygon with
wall/fixed-obstruction holes and actual passage gaps. Native routing can then
operate on the real walkable domain, with space-aware activity destinations.

An interior door advances a journey into the next space. Only an explicitly
reviewed final discharge/analysis boundary ends an evacuation journey. Agents
must not disappear when entering a foyer or stepping from Hall A into Hall B.

The selected active simulation domain must be connected. Excluded closed support
rooms remain on the drawing without becoming unreachable crowd targets. If
selected occupied rooms are disconnected, identify them and require correction
or an explicitly separate simulation; do not silently discard a component or
pretend independent components share a valid evacuation result.

Store wall/partition/door availability with the run snapshot. Opening/retracting a
divider updates routes, available area and placement checks for the next run; it
does not rewrite a historical recording or mutate the floor mid-run.

Terraces, outside circulation and multi-level transitions remain outside indoor
movement modeling. Any selected exterior exit is an analysis boundary, not a
claim that a full external safe-dispersal route has been simulated.

## 11. Persistence, compatibility and performance

- Keep the project geometry in its existing project-owned JSON storage, with a
  format/version marker. Add a migration only if schema inspection establishes
  that extra relational storage is necessary; do not create a new management
  subsystem for architectural entities by default.
- Adapt legacy rectangles/format-2 boundaries and partitions to the new structure
  deterministically, with opening orientation and physical dimensions preserved.
  Keep the saved original until an explicit structural save/version transition.
- Extend capture drafts, versions, simulation snapshots, reports and share
  payloads together. Preserve ownership checks and private source images.
- Compute topology, buffered wall bodies and adjacency after structural commits,
  not during every pointer movement. Use a lightweight drag preview and spatial
  indexes for picking/snapping/collision candidates.
- Separate source raster, fixed structure, assets and transient handles into
  render layers. Cache static geometry and only show detail appropriate to zoom.
- Measure representative reference plans and a stress fixture around 1,000 wall
  segments/2,000 assets. Initial target: useful drag feedback within one frame on
  a 60 Hz display, no repeated network writes per pointer event. Profile the
  actual development machine before claiming that performance is achieved.

## 12. Implementation sequence and gates

| Phase | Deliverable | Gate before progressing |
| --- | --- | --- |
| 1. Geometry and compatibility | Wall graph, openings, spaces, compiler and legacy adapter | Shared-wall/opening/area tests pass; old projects retain dimensions and doors. |
| 2. Editor and architectural drawing | Direct structure tools, selection/properties, correct symbols, labels and source underlay | A planner can manually build the three reference layouts' supported structure and edit it without corrupting adjacency. |
| 3. Blueprint and review | Gemini schema/post-processing for full single-floor plans; existing simple review/approval | Upload still needs one image; review does not add setup forms; generated drafts remain unapplied until Continue. |
| 4. Planning and analysis | Space-aware placement, room/corridor routing, scoped checks and JuPedSim destinations | Internal doors are not counted as final exits; agents traverse correct spaces and invalid domains are identified. |
| 5. Parity and hardening | Versioning, share/export parity, regression and performance work | The exact same accepted plan survives save/reload and appears consistently across every consumer. |

Phases are build milestones for this approved package. A detailed-looking editor
alone is not completion; the geometry and analysis gates are part of delivery.

## 13. Acceptance fixtures based on the supplied plans

### Grand Hall A / B

- Preserve the named halls and 14 × 16 m dimension evidence for each; display the
  224 m² labels as source data, not a legal capacity claim.
- Keep pre-function/circulation space distinct from hall interiors.
- Recognize shared dividers, door groups and perimeter columns.
- Test deployed versus retracted divider states. Travel must use an available
  doorway/route and cannot pass through the deployed divider.

### Ballroom / gallery / service corridor

- Convert feet/inches to metres while keeping original dimension labels.
- Preserve lobby recesses and the gallery corridor's changing width.
- Keep kitchen/storage/toilets/support areas visible with explicit event-use
  status; no automatic crowd spawning in those areas.
- Respect walls between the ballroom, stage, corridors and conference room.
- Show stage-access/ramp information without claiming vertical simulation or
  accessibility compliance from the image alone.

### Function rooms A / B / foyer

- Preserve the A/B separation or grouping and derive A+B from its members.
- Test the 10 × 18 m combined-room evidence against the 100/80 m² labels without
  counting the combined label as additional floor area.
- Route from A/B through internal foyer openings before final discharge.
- Preserve recessed walls, double-leaf symbols, structural piers and stage shape.
- Keep Terrace as excluded outdoor context and retain bilingual room names.

### Cross-cutting checks

- No duplicate shared walls, unintentional gaps, overlapping room area or orphaned
  openings after joins/splits/moves/Undo/Redo.
- A solid wall blocks every agent; a real opening permits passage at its actual
  clear width. Thin-wall intersections and wall/column joins cannot leak agents.
- Old rectangles, irregular halls, asset transforms, name toggles and current
  simulation reliability behavior continue to work.
- Editor, solver, compliance, JuPedSim and PNG/PDF/share output agree on a fixed
  fixture's structure, available area and active openings.
- Validate Gemini output against manually annotated geometry for these references;
  record missed features and dimension/area errors separately. Treat estimates
  as estimates, and approve no unmeasured extraction-accuracy claim.
- Maintain source-image privacy and planner ownership. No admin blueprint-upload
  route is added. Mobile remains view-only for geometry authoring.

## 14. Existing module mapping

| Work | Existing module(s) |
| --- | --- |
| Blueprint-to-facility draft | Create New Project with Captured Photos |
| Wall/space/opening editing and rendering | View Floor Plan; Edit Floor Plan; Interactive Canvas Controls |
| Asset dimensions and placement inside spaces | View/Edit Asset Properties; Drag and Drop Assets; Auto Arrange; AI Chat Assistant for Asset Placement |
| Scoped geometry and route checks | Run Real-Time Compliance Auditing; Validate Path Clearances; Trace Egress Travel Distances; Violation Markers & Explanations |
| Connected-space crowd journeys | Configure Simulation; Run Live Simulation; Crowd Density Heatmap; View Crowd Flow Status/Chart |
| Consistent saved/shared/exported plans | Project Statistics and Version History; Share Project Link and Passcode; Generate and Export Project Reports |

## 15. Proposed approval baseline

Approve single-floor, connected indoor MICE floor plans with editable walls,
spaces, internal/exterior openings, fixed features, space-aware placement and
matching analysis/export behavior. Preserve the current simple blueprint import
and one-click review approval. Include all five delivery phases; defer the
multi-level, outdoor and CAD/BIM capabilities listed above.

This is a proposed scope decision. Implementation starts only after the user
approves or revises this plan.
