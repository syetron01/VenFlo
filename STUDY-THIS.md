# STUDY-THIS.md

> **What this file is.** An append-only study guide for VenFlo's runtime systems. Part 1 explains the four
> pipelines that do the actual work — layout, violation check, simulation, heatmap — and the engines behind
> each one. Later topics get appended as Part 2, Part 3, and so on; existing parts are not rewritten.
>
> **Part 1 status.** Verified against the working tree on **2026-12-10** (commit `7a4aa88` plus local
> modifications to `compliance/router.py`, `canvas/solver.py`, and `compliance/autoresolve.py`).
> File and function names are stable; avoid memorizing line numbers.
>
> **Precedence when documents disagree.** Code first, then `COMPLIANCE-ENGINE.md` and `SIMULATION-ENGINE.md`,
> then older workflow documents. Section 1.9 lists every known disagreement.

## Additions log

| Date | Part | Topic | Primary code |
|---|---|---|---|
| 2026-12-10 | 1 | Layout, violation check, simulation, heatmap + engines | `canvas/`, `compliance/`, `simulation/`, `features/flow/` |
| 2026-12-10 | 2 | AI surfaces: Layout Assistant, compliance chatbot, AI-Assisted creation, AI capture | `assistant/`, `compliance/router.py`, `capture/` |

## How to use this file

| If you need to… | Read |
|---|---|
| Explain the whole system in two minutes | 1.1, then the diagram in 1.2 |
| Answer "how does the checker actually decide?" | 1.4.3 – 1.4.6 |
| Answer "how does the simulation work?" | 1.5.5 – 1.5.8 |
| Answer "what does the heatmap mean?" | 1.6.1 – 1.6.5 |
| Answer "how does the AI chatbot work?" | 2.3 and 2.4 |
| Answer "how does AI-Assisted work?" | 2.5 (creation) and 2.6 (capture) |
| Survive rapid-fire panel questions | 1.10 and 2.9 |
| Check whether a number in an old doc is right | 1.9 |

---

# Part 1 — Workflows & Engines

## 1.1 The four pipelines in 60 seconds

VenFlo has four runtime pipelines. They are chained, not independent: each one consumes the artifact the
previous one produced.

| Workflow | Question it answers | Engine | Input | Output | Entry point |
|---|---|---|---|---|---|
| **Layout** | "Can this room be arranged, and can it be improved?" | Heuristic constraint solver + optional Gemini assistant | Venue geometry, asset catalog, occupancy, live rules | `AssetPlacement` rows (x, y, rotation) + solver notes | `canvas/router.py`, `canvas/solver.py`, `assistant/executor.py` |
| **Violation check** | "Does this arrangement breach RA 9514?" | Deterministic rule engine | Geometry, placements, occupancy classification, active `FireCodeRule` rows | Violations with coordinates + severity + citation, per-check statuses, score | `compliance/router.py` → `_evaluate` |
| **Simulation** | "What happens when people actually use it?" | JuPedSim (primary) or builtin SFM-lite (fallback) | The checked layout + a scenario configuration | Playback frames, heatmap grid, per-5-second series, metrics, integrity report | `simulation/router.py` → job → `run_simulation` |
| **Heatmap & analytics** | "Where did the crowd spend time or bunch up?" | Aggregation over recorded walker positions | The simulation recording | 1 m² density grid, charts, bottleneck, zone shares, exports | `engine.py` accumulation + `features/flow/` |

**The three handoffs that matter**

1. **Geometry → every pipeline.** One resolver decides the room. Layout, compliance, and simulation all
   measure the same polygon, openings, columns, and partitions.
2. **Placements → compliance → simulation.** The checker evaluates the same placement list the simulator
   will walk around. The simulator re-runs the compliance verdict at run time and refuses to start while a
   critical violation stands.
3. **Recording → analytics.** The heatmap is not a second simulation; it is an average over the frames the
   engine already recorded.

> **Panel line:** "One geometry, one placement list, one rule set. Each stage reuses the previous stage's
> artifact instead of re-deriving its own version of the room."

## 1.2 System map

```mermaid
flowchart LR
    A["Venue capture / admin template / manual venue"] --> B["Floorplan compiler<br/>format-3 graph"]
    B --> C["Shared geometry<br/>floor polygon · openings · columns · partitions"]

    C --> D["LAYOUT<br/>manual placement · generator · auto-arrange"]
    R[("FireCodeRule<br/>versioned rules")] --> E
    D --> E["VIOLATION CHECK<br/>deterministic rule engine"]
    C --> E

    E -->|"critical findings"| F{"Simulation gate"}
    D --> F
    C --> F
    F -->|"clear"| G["SIMULATION<br/>JuPedSim / builtin SFM"]
    C --> G
    D --> G

    G --> H["Recording<br/>frames + 5 s snapshots + metrics"]
    H --> I["HEATMAP & ANALYTICS<br/>1 m² density · charts · bottleneck"]
    H --> J["CSV / PDF export"]
    E --> K["Preliminary RA 9514 PDF"]
    E --> L["Auto-Resolve"]
    L --> D
```

### 1.2.1 Shared geometry resolution

All three engines call one resolver, `resolve_geometry` in `app/venue_types.py`. Priority:

1. **Project custom geometry** — `Proj_CustomDimensions` (the planner edited this venue).
2. **Venue template** — `Vntyp_StructuralData` (admin-authored reusable template).
3. **Default** — a 20 m × 15 m room with two doors.

The chosen source travels with every verdict as `geometry_source` (`project` / `template` / `default`).
A defaulted room is never presented as verified: the compliance summary carries geometry limitations, and a
simulation run on defaulted geometry is marked invalid by `quality.py`.

### 1.2.2 The floorplan graph and what the compiler produces

Structural format 3 stores an authoritative graph: shared nodes, thick walls, wall-attached openings,
named spaces, fixed features, and groups. The compiler (`app/floorplan.py`) derives:

- the **public architectural drawing** (what the canvas and PDF draw),
- the **indoor walkable mesh** (what the simulator routes through),
- the **event-space placement mask** (where furniture may land),
- **adjacency** between spaces,
- **exterior openings** (doors/windows that leave the building).

Two areas matter and they are not the same:

| Area | Meaning | Used by |
|---|---|---|
| Bounding rectangle `W × H` | Canvas extent; fallback diagonal when no floor polygon exists | `d2` fallback, default geometry |
| `floor.area` | Usable floor polygon after columns/partitions are subtracted | `fr4` occupant load, space syntax, travel grid |

### 1.2.3 Openings

A door is a segment on a wall with a clear aperture width, a type, and optional swing/hinge metadata.

| Attribute | Effect |
|---|---|
| `type: entrance` / `exit` | Counts as egress. Travel distance is measured to these only. |
| `type: standard` or internal opening | Checked for width and approach clearance, but **not** counted as an exit or used for exit separation. |
| `width` | Clear aperture. Drives `fr1`, `d4`, and the fr3 landing requirement. |
| `swing: inward/outward` | Drives `d5`. Missing swing → "requires verification". |
| `segment` | Exact endpoints after wall placement; used by all distance math. |

Doors are split into wall segments so the walkable mesh has real gaps at openings. A wall is not a hole
because a door is drawn on it; the compiler produces the gap.

### 1.2.4 What counts as an obstacle

Only three categories block walking and form aisles **for compliance**:

```
Furniture & Seating · Structures · Dynamic Assets
```

`Signage & Safety` is excluded from aisle and travel-distance calculations. Fire extinguishers are a special
case: they are signage, but `fr6` separately checks whether they sit in a doorway or its approach.

The **simulation** is stricter: it subtracts every placement footprint from the walkable floor, including
wall-mounted items. A sign placed across a doorway can therefore create a blocked-exit readiness finding even
though it never counted as an aisle obstruction in the checker.

Rotated placements are measured as rotated footprints (oriented bounding boxes), not as if they were still
axis-aligned. This is why a turned table cannot be "slipped through" by the travel grid.

### 1.2.5 Asset behaviour roles

The simulator reads `Asset_BehaviorRules` (JSON text on `Asset`) through `parse_behavior_rules`:

| Stored value | Normalized role | Meaning |
|---|---|---|
| `{"seats": 10, "seat_radius": 0.55}` | `seating` | 10 seat points ringing the footprint, 0.55 m outside it |
| `{"type": "queue", "zone": "registration", "service_s": 10}` | `queue` | A service point people line up at |
| `{"type": "dwell", "zone": "booth", "dwell_s": 120}` | `dwell` | A browsing booth; visitors hold `dwell_s` per stop |
| `{"type": "attract", "zone": "stage"}` | `attract` | A gathering focal point |
| `{"type": "barrier"}` | `barrier` | Obstacle only |
| legacy `{"type": "booth"}` | `dwell`, zone `booth` | Pre-migration spelling |

Rules of the parser:

- **An explicit role wins** over the asset's name. An admin who marks a table as a barrier gets a barrier.
- A role paired with a zone it cannot serve (`queue` → registration/food, `dwell` → booth, `attract` → stage)
  is discarded and the asset re-classifies by name, so a placement never carries an unusable role.
- **Name-keyword fallback** only applies when no explicit type exists: `registration|reception|check-in`,
  `buffet|food|catering|canteen`, `stage|platform`, `booth|exhibit`.
- Seats declared on an asset are not consumed by a queue/dwell/attract role.
- Clamps: `service_s` 1–120 s, `dwell_s` 10–1800 s, `seat_radius` 0.2–2.0 m, max 40 seats per asset.

### 1.2.6 Rules are data, not code

Thresholds live in `FireCodeRule`. Each row carries a metric name, value, unit, compliance level
(`mandatory` / `recommended`), statutory section, occupancy class, and an active flag. Admins edit and
version them with commit/rollback.

Consequences worth remembering:

- Changing a threshold changes the verdict without a deployment.
- A rule can be occupancy-class specific; the rule matching the project's class wins over the general row.
- A disabled built-in rule is reported in the summary as "not evaluated", not silently treated as a pass.
- If a rule row is missing entirely, most checks fall back to `warn` ("requires verification") rather than a
  fabricated pass.

## 1.3 Layout workflow

### 1.3.1 Four ways a layout appears

| Path | What it does | Adds/removes assets? | Tier |
|---|---|---|---|
| **Manual** | Planner drags from the catalog, rotates, edits properties | Yes | Free |
| **Generator** (`auto-arrange?generate=true`) | Synthesizes a starting layout from headcount | Yes — replaces the canvas | Premium |
| **Auto-Arrange** (`auto-arrange`) | Repairs the planner's existing layout with minimal moves | Never | Premium |
| **AI assistant** | Turns a sentence into solver commands on existing library assets | Only what the planner approves | Premium |

The generator and Auto-Arrange call the same `canvas/solver.py`, but they are different functions with
different contracts.

### 1.3.2 Manual editing, autosave, and live sync

- Valid edits autosave through the project update path. Invalid structural edits remain visible and editable,
  with errors and Undo/Redo, but are not persisted as valid geometry.
- Asset and structural **drag previews** go over `/projects/{id}/events` at most 20 messages per second.
  The phone replaces its local positions with the newest event.
- After 1.5 s without a preview, mobile requests the saved snapshot to recover a cancelled or failed edit.
- Successful mutations broadcast a saved snapshot with editor attribution. Monotonic revisions prevent
  out-of-order application.
- Simulation payloads store a geometry/occupancy signature. If the project changes afterwards, the old
  recording is marked **stale**: playback is disabled and heat overlays are hidden, but historic metrics
  remain visible with a warning.

### 1.3.3 Generation: `solve_layout`

The generator produces a compliant *starting* layout from a headcount. It is deterministic: same inputs, same
placement order.

**Step 1 — Resolve thresholds.** `_thresholds(rules)` reads aisle minimum (1.12 m), door clearance (rule
value, 0.71 m), extinguisher strict target (10 m), and extinguisher outer ceiling (15 m) from the live rules.

**Step 2 — Fix the immovable.** Columns and partitions become fixed obstacle polygons. Nothing may overlap
them or come closer than the aisle minimum.

**Step 3 — Place the wall fixtures.** Stage, buffet, and registration are assigned to walls:

- Stage goes on the wall carrying the **least door width** — effectively the clearest wall.
- Buffet goes on a **perpendicular** wall (right if the stage is top/bottom, otherwise top).
- Registration goes on the entrance wall, offset along it.

The preferred coordinate is only a starting point; the legal position search below decides where the fixture
actually lands.

Each preferred spot is passed through `_place_near`, which searches outward on a **0.25 m lattice** and
returns the nearest position that satisfies the full legality predicate (`_fits`):

- inside the floor with a 0.1 m wall margin,
- clear of egress doors by the clearance threshold,
- legal aisle gap to every existing placement,
- no overlap with fixed structure,
- inside an irregular boundary if one exists.

If no legal spot exists, the fixture is skipped and the reason is recorded in `notes.skipped`.

**Step 4 — Generate seating.** This is the part with the most math:

```
tables_needed  = min(60, ceil(occupancy / 6))          # 6-seater default
pitch_x        = table_width  + aisle_min + 0.05
pitch_y        = table_height + aisle_min + 0.05
```

Because the pitch already contains the legal aisle, two neighbouring tables are compliant **by construction** —
the layout never needs a repair pass. The solver then sweeps the grid origin across one full pitch
(`best_grid`, four offsets per axis) and keeps the origin that seats the most tables. That sweep is the
"maximizing space utilization" heuristic: a single centred grid wastes seats whenever fixtures and door
clearance zones knock out the cells they happen to cover. Finally, tables are filled top-left first so the
plan reads as ordered, and the remainder is reported as `seating_shortfall` rather than hidden.

**Step 5 — Place extinguishers.** Candidate wall spots are ranked by walkable coverage seeded from every
egress door. A spot is rejected if it is inside a door opening (0.35 m depth), inside a door approach (1.0 m
depth), on another asset, out of walking reach, or inside an inward door swing. Generation stops once the
strict 10 m target is met; if the room cannot meet the 15 m outer ceiling with safe wall space, the
limitation is written into `notes.limitations`.

**Step 6 — Place exit signs.** One sign per egress door, on the wall beside the opening.

**Step 7 — Score it.** The generated canvas is passed to the real compliance engine
(`run_layout_calculation("score", ...)`), not to a guessed score. The response includes the placements, the
engine's score, and the solver's notes.

> **Exam note:** the generator never fabricates a missing library asset. If an admin deleted
> "Buffet Station", the step is skipped and reported.

### 1.3.4 Auto-Arrange: the repair loop

Auto-Arrange is a different algorithm: it **cannot add or remove assets**. It moves what is already on the
canvas, as little as possible.

**The predicate.** `eval_placement_violations` reports, per placement:

- outside the boundary or overlapping fixed structure,
- overlapping another placement,
- too close to a door,
- aisle gap below the minimum,
- extinguisher inside a doorway/approach, unreachable, or leaving a coverage gap.

**The loop.**

```
if no placement violates the predicate:
    return "no useful changes"          # touches nothing
repeat up to 2 × N times:
    for each violating placement (stable ID order):
        find the nearest legal 0.25 m lattice position
        hypothesize that single move
        count how many violating placements remain
    apply the move with (largest violation reduction, then shortest distance)
    stop when no single move reduces the count
```

This is a greedy hill-climb with a strict improvement rule, which is why it cannot loop forever and why it
reports `unresolved` items instead of thrashing. Rotations are preserved. Deliberately placed fixtures are
kept unless they are themselves offenders.

**Preview / apply / undo.**

- `preview=true` computes the proposed layout, the diff, stats, and **before/after verdicts from the real
  engine** — never an estimate.
- `apply=true` commits after verifying the layout has not changed since the preview.
- `undo` restores the prior placement set.

**One nuance worth knowing.** The repair predicate clears a door by the rule value (0.71 m). `fr3` warns
when an asset is closer than the door's own width (the landing requirement). So Auto-Arrange can legally
clear the *statutory obstruction* while `fr3` still reports a *landing warning*. The preview shows the real
engine's verdict for exactly this reason — the mover targets the predicate, the checker owns the truth.

### 1.3.5 The layout worker

Generation and Auto-Arrange run in a short-lived subprocess (`canvas/arrange_worker.py`), keeping the FastAPI
event loop responsive:

- hard time limit **30 s** per calculation,
- worker is torn down after **30 s idle**,
- ORM rows are snapshotted into plain dicts before crossing the process boundary,
- on Windows the worker is killed if it exceeds the limit; partial results are not published.

### 1.3.6 The AI assistant's role

The assistant does not freehand coordinates. It parses intent into **solver commands** ("place a stage on the
top wall", "add 80 banquet seats"), then the executor (`assistant/executor.py`) uses the same legality tests
and the same library assets. A proposal is a preview guarded by a **layout fingerprint**; if the layout
changed since the proposal, applying it is rejected rather than silently overwriting newer work.

This is the "Balanced Integration" philosophy in code: AI proposes, the engine validates, the planner applies.

### 1.3.7 What the layout engine does not do

- It does not invent assets that are absent from the catalog.
- It does not move walls, doors, columns, or partitions. That is the Venue editor.
- Auto-Arrange does not fix venue-level defects (a door narrower than 0.71 m cannot be repaired by moving a
  table). Those are reported as `venue_issues`.
- It does not certify anything. It produces a layout that is *more likely* to pass.

## 1.4 Violation check workflow

### 1.4.1 Trigger and persistence

| Trigger | Behavior |
|---|---|
| `POST /compliance/projects/{id}/check` | Full evaluation, replaces the stored violation set |
| Real-time auditor | Debounced **650 ms** after an edit settles; on by default, persisted per user |
| Auto-Resolve apply | Runs the engine on the proposed placements before committing |
| Report export | Runs a fresh evaluation so the PDF cannot be stale |
| Manual "Mark as resolved" | Hides the pin and recalculates the stored score; does **not** change geometry, so the next full check re-evaluates it |

Concurrency: the project row is locked for the transaction. The verdict is written **delete-then-insert**.
Without the lock, two checks fired by the editor on mount could interleave and one would delete the other's
rows. A version snapshot is recorded whenever the score or layout changes.

### 1.4.2 Inputs

`_load_engine_inputs` assembles one dictionary:

| Input | Source |
|---|---|
| Width, height, doors, windows, columns, partitions, boundary, floorplan | `resolve_geometry` |
| Geometry provenance | `geometry_source`, `geometry_limitations` |
| Placements | `AssetPlacement` joined to `Asset` (x, y, w, h, rotation, category, label, config) |
| Occupancy | `Proj_Occupancy` |
| Classification | `Proj_OccupancyClass` (nullable), `Proj_OccupancyClassConfirmed` |
| Active rules | `FireCodeRule` where `Frcode_IsActive`, filtered per occupancy class |
| Custom rules | Active rows whose metric is in the custom registry |
| Disabled built-ins | Inactive rows whose metric is a built-in — reported, not evaluated |

### 1.4.3 Evaluation order

```
geometry check (footprint + fixed structure)
  → fr1 Exit Width
  → fr2 Aisle Width
  → fr3 Exit Clearance
  → fr4 Occupant Load
  → fr5 Travel Distance
  → fr6 Extinguisher Placement
  → fr7 Dead-End Corridor
  → d1 Number of Exits
  → d2 Exit Separation
  → d3 Seating Row Spacing
  → d4 Egress Capacity & Distribution
  → d5 Exit Door Swing
  → custom admin rules
  → score + status + space syntax
```

`_evaluate` is **pure**: it takes loaded inputs and touches no database. That is what lets Auto-Resolve score
a hypothetical layout with the same engine, and what makes the verdict reproducible.

### 1.4.4 The checks, one by one

#### Geometry — venue footprint and fixed structure

- **Measures:** every placement footprint against the usable floor and fixed structure.
- **Method:** `floor.covers(placement_polygon(p))`; rotated footprints included.
- **Outcome:** any asset outside the floor or overlapping a column/partition → **critical** at the asset's
  centre. Status `fail`.

#### fr1 — Exit Width

- **Measures:** clear opening width of every egress door and usable internal opening.
- **Thresholds:**

| Width | Result |
|---|---|
| `< 0.71 m` | **Critical** — below statutory clear minimum |
| `0.71 – 0.91 m` | **Warning** — meets statute, below VenFlo's recommended egress width |
| `0.91 – 1.22 m` | Pass |
| `> 1.22 m` | **Warning** — single leaf above statutory maximum; verify multi-leaf configuration |

- **Citation:** §10.2.5.3 paras E.1–E.2; §10.2.5.2 para F.
- **Note:** the 0.91 m design threshold is read from the rule row (`Frcode_Value`), so an admin can change it.

#### fr2 — Aisle Width

- **Measures:** the walkable gap between every pair of blocking placements in the same room.
- **Method:**
  - diagonal neighbours (separated on both axes) form no passage and are skipped,
  - overlapping footprints get gap 0.0,
  - axis-aligned pairs use their separation on the open axis,
  - rotated pairs use the exact minimum distance between the rotated footprints.
- **Required width:**

```
if 0 < occupancy < 50:  required = min(rule_value, 0.915)
else:                   required = rule_value            # 1.12 m
```

- **Outcome:** any gap below the required width → **critical** at the midpoint between the two items.
  No furniture placed → `warn` ("cannot evaluate physical aisles"). No pair below → pass.
- **Citation:** §10.2.8.2 para D; §10.2.5.2 para F.

#### fr3 — Exit Clearance

- **Measures:** minimum distance from each blocking placement's rotated footprint to the **full opening
  segment** of every egress door (and usable internal opening), not just the door centre.
- **Required:** `max(0.71, door_width)` — a 0.9 m door must keep a 0.9 m landing clear, because the landing
  must be at least as deep as the widest leaf.
- **Outcome:**
  - `distance < 0.71 m` → **critical** (physical obstruction of exit access),
  - `0.71 m ≤ distance < required` → **warning** (intrudes into the doorway landing),
  - otherwise pass.
- **Citation:** Rule 10 Div. 2 para 4; §10.2.5.2 para H.1; §10.2.5.3 para E.3.

#### fr4 — Occupant Load

- **Formula:** `max_capacity = floor(usable_floor_area ÷ load_factor)`.
- **Factors:** `0.65 m²/person` (concentrated assembly, no fixed seats) or `1.40 m²/person`
  (less concentrated assembly).
- **Branch order — the order matters:**

| Condition | Status |
|---|---|
| Multi-space layout | `not_evaluated` — one facility-wide factor cannot establish room capacity |
| No occupancy class | `not_evaluated` — "Not assessed — select an occupancy classification" |
| Class inherited but not confirmed | `warn` — requires confirmation |
| Headcount ≤ 0 | `warn` |
| Headcount > max capacity | **Critical** (`fail`) — emitted at room centre |
| Within capacity | Pass |

- **Citation:** §10.2.8.1 paras 1–3.

#### fr5 — Walkable Travel Distance

- **Measures:** the true walking distance from every walkable point to the nearest egress door, around
  furniture, columns, and partitions.
- **Method:**
  1. Rasterize the floor into a **0.25 m × 0.25 m** grid.
  2. Mark a cell impassable if it is outside the floor polygon, inside a column/partition, or under a
     blocking placement (rotated footprints tested accurately).
  3. Run an **8-direction Dijkstra** outward from all egress door segments, forbidding diagonal corner cuts.
  4. Scan cells: unreachable cells are a **critical** finding (sealed-off area, reported in m²); the farthest
     reachable cell seeds a downhill path.
  5. Smooth the path with line-of-sight checks, append the door point, and measure its polyline length.
  6. Sample the narrowest clear cross-section along the route for pinch-point review.
- **Thresholds:**

| Distance | Result |
|---|---|
| `> 46.0 m` | **Critical** — exceeds unsprinklered statutory limit |
| `> 30.0 m` and `≤ 46.0 m` | **Warning** — within statute, above the conservative benchmark; verify sprinkler coverage |
| `≤ 30.0 m` | Pass |

- **Payload:** `travel_trace` carries the smoothed path, distance, destination exit, egress door count,
  excluded standard doors, unreachable area, and `route_width`.
- **Citation:** §10.2.8.2 para E; §10.2.5.2 para J.

#### fr6 — Fire Extinguisher Placement

- **Measures:** doorway obstruction, walking reachability, and floor coverage of every placed extinguisher.
- **Method and outcomes:**
  1. **Zero units placed** → critical.
  2. **Inside a door opening** (0.35 m depth) → critical.
  3. **Inside a door's walking approach** (1.0 m depth) → critical.
  4. **No walkable route to the unit** → critical (the unit is sealed off).
  5. **Coverage:** Dijkstra from all extinguishers; any floor point beyond **15.0 m** walking distance or
     unreachable → critical.
  6. **Otherwise** → `warn`, never a flat pass. Hazard class, UL rating (2-A/3-A/4-A, 5-B/10-B/40-B),
     area-per-unit limits, and mounting height are not recorded, so they require field verification.
- **Extra:** doors missing swing/hinge data are named in the detail so the landing check is known-incomplete.
- **Citation:** §10.2.6.9 para G.2 (Tables 7–8) and para E.9.

#### fr7 — Dead-End Corridor

- **Measures:** nothing geometrically. The engine records the limit and refuses to claim a pass.
- **Outcome:** `warn` in a single-room open plan; `not_evaluated` in a multi-space layout.
- **Detail:** max 6.0 m corridor (§10.2.5.2 para I), max 6.1 m assembly aisle (§10.2.8.2 para H.2.d),
  requiring on-site verification of partitions.
- **Why no computation:** a dead end is a route property that needs verified corridor boundaries; a 2D
  asset layout cannot establish them honestly.

#### d1 — Number of Exits

- Counts **exterior** exit/entrance doors only. Internal doors are excluded.
- **Required:** 2 (≤ 500 occupants), 3 (501–1,000), 4 (> 1,000).
- **Outcome:** fewer than required → **critical**. Headcount ≤ 0 → `warn`. Multi-space → `not_evaluated`.
- **Citation:** §10.2.8.2 para B; §10.2.5.2 para G.

#### d2 — Exit Separation

- **Measures:** straight-line distance between the **nearest edges** of the best-separated pair of exit
  openings, compared with the served floor's overall diagonal (the longest span between two convex-hull
  vertices, falling back to the `W × H` diagonal).
- **Thresholds:**

| Separation | Result |
|---|---|
| `< 1/3 diagonal` | **Critical** |
| `1/3 – < 1/2 diagonal` | **Warning** — meets sprinklered building requirement; verify suppression |
| `≥ 1/2 diagonal` | Pass |

- **Note:** using the best-separated pair automatically satisfies "for 3+ exits, at least two must comply".
- **Citation:** §10.2.5.2 para H.4 (b–e).

#### d3 — Seating Row Spacing

- **Applies to:** axis-aligned `chair`, `seat`, `bench`, or `pew` items. Banquet tables are excluded.
- **Method:** group seats into rows when their `y` positions differ by ≤ 0.5 m (within the same room),
  sort rows top-to-bottom, measure the clear front-to-back gap between one row's bottom edge and the next
  row's top edge.
- **Threshold:** any positive gap `< 0.305 m` → **warning** at the row midpoint.
- **Citation:** §10.2.8.2 para H.1.a.
- **Accuracy note:** the engine applies the flat 305 mm base. The rule text's "+7.6 mm per seat over 14" is
  not computed — the seat count needed for that increment is not modelled per row.

#### d4 — Egress Capacity and Exit Distribution

- **Combined capacity:** `total_clear_width ≥ occupancy × 5.0 mm`.
- **Main exit:** the widest door must carry `≥ 1/2` of the occupant load
  (`occupancy × 0.5 × 5.0 mm`).
- **Other exits:** the remaining doors combined must carry `≥ 2/3` of the load
  (`occupancy × 2/3 × 5.0 mm`).
- **Outcome:** each shortfall is a separate **critical** finding. No exits → fail. Headcount 0 → `warn`.
  Multi-space → `not_evaluated`.
- **Citation:** §10.2.5.2 para C Table 1; §10.2.8.2 paras C.1–C.2.

#### d5 — Exit Door Swing Direction

- **Rule:** doors serving ≥ 50 persons must swing in the direction of egress.
- **Method:** inspect each egress door's `swing`.
- **Outcome:**
  - `inward` and occupancy ≥ 50 (or unknown) → **critical**,
  - missing swing metadata → `warn`,
  - all outward → pass.
- **Citation:** §10.2.5.3 para B.1.

#### Removed: d6 MEP triggers

The FDAS / sprinkler / wet-standpipe trigger check was removed for Event Planners, who arrange layouts inside
existing venues rather than designing the building's fire-protection systems. `triggered_systems` is now
always an empty list. Older documents still describe d6; see 1.9.

### 1.4.5 Custom admin rules

Beyond the 12 built-in rules, admins can define rules from a registry of measurables:

| Metric | Meaning | Default |
|---|---|---|
| `Min_Wall_Clearance` | Furniture-to-wall clearance | ≥ 0.5 m |
| `Min_Exit_Count` | Minimum exterior exits | ≥ 2 |
| `Total_Exit_Width_Min` | Combined clear exit width | ≥ 2.4 m |
| `Max_Floor_Coverage_Pct` | Floor area covered by assets | ≤ 60% |
| `Min_Stage_Exit_Distance` | Stage-to-nearest-exit distance | ≥ 3.0 m |
| `Max_Asset_Count` | Maximum placements | ≤ 100 |
| `Advisory_Checklist` | Non-geometric statutory item | Info only |

A custom rule is evaluated by the same `_evaluate` pass and emits normal violations with its own section
citation. It cannot override a built-in; it adds to the verdict.

### 1.4.6 Score and status

```
score = max(0, 100 − (critical_count × 15 + warning_count × 5))
```

- If any check is `not_evaluated`, the **score is withheld** (`null`) until the missing prerequisite exists.
  A number would imply the engine assessed something it did not.
- **Status** is derived after persistence:

| Condition | Status |
|---|---|
| Any critical violation | `violation` |
| Any violation or an incomplete assessment | `warning` |
| Nothing found and everything assessed | `safe` |

Worked example: 2 critical + 3 warnings → `100 − 30 − 15 = 55`, status `violation`.

> **Panel line:** "Severity is about legal weight, not visual size. A 0.70 m door is critical; an 0.85 m door
> is a warning because it meets the statute but misses the 0.91 m recommendation."

### 1.4.7 Space Syntax (advisory metrics)

Computed by `space_syntax.py` on a coarse grid whose cell is `max(0.5, max(W, H) / 40)` metres. For a
20 m × 15 m room that is 0.5 m cells.

| Metric | Definition | How it is computed |
|---|---|---|
| **Exit sightline visibility** | % of walkable cells with an unobstructed straight line to at least one exit | Ray from each cell centre to a point just inside each exit; blocked by occluders or a floor-boundary crossing |
| **Spatial integration** | How topologically close the space is to exits, penalizing pinched corridors | 8-connected BFS depth from exits; closeness `1 / (1 + 0.08 × depth × cell)`, weighted by local neighbour degree / 8 |
| **Isolated pockets** | % of walkable cells that are unreachable or have ≤ 2 open neighbours | Degree count per cell; `≤ 2` counts as pinched |

These are **advisory**. They never create statutory violations and never change the score. They answer a
different question: "can people see and reach the exits comfortably?" rather than "is the width legal?"

### 1.4.8 Auto-Resolve (AI Auto-Fix)

Three tiers, deliberately ordered by how much the system is allowed to change:

| Tier | Default | Actions |
|---|---|---|
| **1 — Layout changes** | Checked | Move offending furniture/structures on a 0.25 m grid, worst offenders first, up to 3 passes; prefer positions outside exit sightlines. Relocate obstructing extinguishers; add units at safe wall spots if coverage fails |
| **2 — Venue changes** | Unchecked | Widen a narrow door, add an exit on the longest clear wall, slide an exit along its wall. This asserts the real building has those features |
| **3 — Event changes** | Unchecked | Reduce expected headcount to the code maximum |

Every toggle re-runs the **real rule engine** on the hypothetical layout and shows the exact resulting score.
Applying returns an **inverse action list** — moves, removals, occupancy changes, restored doors — and Undo
replays those inverse actions, then re-runs the engine so the stored verdict matches the restored layout.

### 1.4.9 Preliminary RA 9514 report (PDF)

`GET /compliance/projects/{id}/audit` runs a fresh evaluation and renders:

1. A pre-inspection advisory: this is a digital layout check, **not** a BFP inspection, FSIC, or FSEC.
2. Evaluated scope and measured values (dimensions, travel distance, door widths, exit separation).
3. Statutory findings separated from design recommendations.
4. Per-exit width table with PASS / WARN / FAIL.
5. Rule-by-rule table and itemised findings with coordinates and citations.
6. Baseline assumptions (single-storey indoor venue, dry conditions, clear overhead).
7. Items requiring physical BFP inspection: FDAS audibility, sprinkler hydraulics, egress lighting and EXIT
   signs, door swing and panic hardware, interior finish ratings, extinguisher ratings and mounting heights.

The report is a deliverable of the *preliminary* check. It never claims legal compliance.

### 1.4.10 Fire Code Q&A assistant

The assistant answers questions grounded in the live layout and the active rules:

- It retrieves relevant fire-code reference articles and cites them.
- It quotes **measured** values from the current evaluation, not invented ones.
- Numeric claims are checked against the allowed numbers for the project (grounding check).
- It refuses to claim official BFP approval or certification.
- If retrieval fails, it falls back to a deterministic rule-grounded answer rather than hallucinating.

### 1.4.11 What the checker does not do

- It does not evaluate building MEP systems (d6 removed).
- It does not model smoke, fire spread, tenability, or ASET.
- It does not certify, approve, or file anything with the BFP.
- It does not invent missing inputs; it withholds the score or reports "requires verification".
- It does not measure dead-end corridors, extinguisher ratings, or mounting heights from 2D geometry.

## 1.5 Simulation workflow

### 1.5.1 Gates (in order)

A run must clear three gates before a single agent moves:

1. **Tier** — the simulation endpoints require a Premium account.
2. **Layout readiness** — `readiness.py` blocks a scenario when:
   - an exit has no usable stage region (door blocked or too narrow for a 0.5 m body),
   - an entrance is obstructed for Arrival,
   - the walkable area has no body-clear route to a usable exit (`trapped_walkable_area`),
   - the geometry itself is invalid (`invalid_walkable_area`).
3. **Compliance gate** — the router re-evaluates the **live** layout (not the stored violation rows) and
   refuses to start while any critical violation stands. The error names the count, the first finding, and
   the action: "Open Violation Check and resolve all critical violations."

Readiness findings describe the planner's own placements; the checker never moves an asset to make a run
possible.

### 1.5.2 Capabilities and destinations

`GET /simulation/projects/{id}/capabilities` returns the scenarios, their config keys, readiness, and the
zone anchors the run will actually use. Same resolver as the run, so the markers on the setup screen cannot
disagree with where people are sent.

**Anchor resolution priority** (`resolve_zone_anchors`):

1. **Placed assets** with the matching role — each placement contributes its centre, in placement order.
   Several buffets therefore produce several food anchors.
2. **Planner override** — a `Sim_SpawnPoints` entry `{"zone", "x", "y"}` replaces that zone's whole anchor
   list with one point (`zone_sources = override`).
3. **Geometric fallback** — only when neither exists:

| Zone | Fallback |
|---|---|
| `registration` | entrance door centre |
| `food` | (0.8 W, 0.2 H) |
| `stage` | (0.5 W, 0.25 H) |
| `comfort` | (0.2 W, 0.85 H) |
| `booth` | (0.5 W, 0.5 H) |

Exits are every door typed `exit` **or** `entrance` — most people leave the way they came in — falling back
to all doors if neither exists.

The payload carries provenance: `zone_anchors`, `zone_sources` (`asset` / `override` / `fallback` / `none`),
and `zone_assets` (layout information, not a participation claim). Asset-gated zones (`food`, `booth`,
`stage`) are unavailable in the UI when their source is `fallback`; a run that still assigns them a share
gets a caveat in the completion notification and the export.

The capabilities payload also lists `asset_effects`: each placed asset's effective role, which scenarios can
use it, and its physical and activity effects. Every placement footprint obstructs walking in every
scenario, even when its activity is irrelevant.

### 1.5.3 Shipped scenarios

Only two scenarios are exposed by the current product:

| Scenario | What happens | Inputs |
|---|---|---|
| **Arrival & Settling** | Attendees stream in through the entrance, join the shortest check-in line (if a desk exists), and take their own seat; overflow waits in a dispersed holding area | People, arrival period (1–25 min) |
| **Evacuation** | Everyone waits for the assumed pre-movement delay, then evacuates past the nearest door; `stay` occupants are reported as not evacuated | People, pre-movement delay (0–900 s) |

Legacy names are read-time aliases only, so old runs keep resolving: `Registration` → Arrival & Settling and
`Event Close` → Evacuation. Anything else is rejected by the strict run validator. Older documents also list
`Lunch Break`, `Keynote Rush`, and `Disperse`; the current tree does not accept them (see 1.9).

**Population and timing:**

- 1–600 people per run. Above 600 is rejected, not silently truncated.
- Desired walking speed 0.3–2.2 m/s (default 1.3). Playback speed does not affect physics.
- Seed 0 – 4,294,967,295; trials 1, 3, or 5; speed spread 0–0.5 m/s; personal-space scale 0.5–2.0.
- Horizon: at least **300 s**, extended to 300 s after the latest scheduled arrival or release,
  capped at **1,800 s** (30 min).
- A user-supplied evacuation delay is an *assumed* delay, not observed detection or alarm time.

### 1.5.4 Job lifecycle

The web client does not hold an HTTP request open for a long calculation.

```
POST /simulation/projects/{id}/jobs          → 202 + job reference
  ├─ SQLite ledger admits exactly one active job per project
  ├─ dedicated Python worker process calculates
  ├─ status file reports stage, sim seconds, counts, engine/fallback info
  ├─ GET  .../jobs/latest                    → reconnect after refresh
  ├─ GET  .../jobs/{id}                      → progress + diagnostics
  ├─ POST .../jobs/{id}/cancel               → kill worker, no partial publish
  └─ GET  .../jobs/{id}/result               → full payload after persistence
```

Details that make it reliable:

- One active job per project is enforced by a **partial unique index** in SQLite, so two API processes cannot
  both admit a run.
- A duplicate submission returns the existing job (with its original scenario and population).
- Wall-clock limit **600 s**, separate from the simulated horizon. Timeout or cancel kills and waits for the
  process; partial calculations are never published as analytics.
- Saving a finished recording is a brief non-cancellable stage, so the run, analytics, and completion
  notification commit together.
- A 60 s API lease plus worker watchdog marks orphaned work `interrupted` after a crash; a refresh explains
  that a new run is required.
- Legacy `POST /projects/{id}/runs` waits for the same bounded job and keeps its 201 response shape.

### 1.5.5 Engine selection

`router.py`:

```
if jupedsim imports:
    try JuPedSim
    on solver failure → builtin fallback
else:
    builtin
```

The distinction that matters: **geometry errors do not fall back.** If the room cannot be simulated
faithfully (no usable exit, disconnected floor, polygon unsupported by the builtin), the run is rejected
instead of silently producing a rectangular-room answer.

Both engines are **pure** (`run_simulation(inputs, config) -> dict`), single-threaded, and deterministic.
The router runs them in a worker thread (`anyio.to_thread`), so the event loop stays free.

### 1.5.6 Builtin SFM-lite engine

A simplified Helbing & Molnár (1995) social force model with unit-mass agents. Three forces per tick:

```
F_des = (V0 · ê − v) / TAU                      motive force toward the current waypoint
F_obs = Σ A_W · exp(−d / B_W) · n̂               wall/placement repulsion
F_ped = Σ A_P · exp(−d_ij / B_P) · n̂_ij         pedestrian repulsion

v ← v + (F_des + F_obs + F_ped) · DT ;  |v| ≤ V_MAX ;  x ← x + v · DT
```

Walls are solid except at door gaps. Placement rectangles get **hard collision projection** in addition to
soft repulsion (rotation included), so a table cannot be walked through. Neighbour lookup uses a **1 m
spatial hash** (3 × 3 buckets).

**Constants:**

| Constant | Value | Meaning |
|---|---|---|
| `DT` | 0.1 s | Tick |
| `MAX_STEPS` | 3,000 | Legacy 5-minute baseline; timing can extend the horizon |
| `RECORD_STRIDE` | 2 ticks | Playback frame every **0.2 s** of simulated time |
| `RECORD_BUDGET` | 400,000 numbers | Stride doubles past this so a stuck run cannot blow up the payload |
| `CELL` | 1.0 m | Heatmap cell |
| `V0` | 1.3 m/s | Desired walking speed |
| `TAU` | 0.5 s | Relaxation time |
| `V_MAX_FACTOR` | 1.6 | Speed clamp = `V0 × 1.6` |
| `A_W, B_W, R_W` | 8.0 / 0.25 / 0.45 m | Wall repulsion strength / falloff / range |
| `A_P, B_P, R_P` | 4.0 / 0.35 / 1.20 m | Pedestrian repulsion strength / falloff / range |
| `ZONE_RADIUS` | 3.0 m | Base waypoint arrival radius |
| `ZONE_CROWD_RADIUS` | 6.0 m | Crowd footprint: arrival-radius cap, crowd-join gate, metric radius |
| `ARRIVAL_GROWTH` | 0.015 m/tick | Radius grows 3 → 6 m over 20 s of waiting |
| `FORCED_AFTER` | 150 s | Jammed non-evacuation agents are force-completed |
| `MAX_AGENTS` | 600 | Hard cap |
| `MIN_PEDESTRIAN_DIST` | 0.50 m | Centre-to-centre body minimum |

**Anti-jam rules (documented for the defense):**

- **Crowd-join:** arriving within 1.2 m of someone already settled in the same zone counts as arriving. Dense
  gatherings do this in reality; without it, the last arrivals stall outside the repulsion equilibrium.
- **Growing arrival radius:** 3 → 6 m over 20 s, for the same reason.
- **Forced completion:** agents jammed for 150+ s in a non-evacuation phase complete their journey. Evacuation
  is exempt — exit doors must be physically crossed. Queue members and booth dwellers are also exempt, because
  waiting is their assigned behavior.

**Seating:**

- Seats come from `Asset_BehaviorRules` or an `N-seater` name.
- `_seat_ring` spaces N seat points evenly around the rect perimeter, offset outward by `seat_radius`
  (default 0.55 m). Zero RNG.
- Seats closer than 0.5 m to an existing seat are dropped, so an over-wide radius honestly *reduces capacity*.
- Seats inside neighbouring furniture are projected to the nearest walkable point.
- Occupants are matched to seats through a co-prime-stride permutation, spreading buckets across the plan.
- An occupant walks to its own seat with a fixed 0.8 m arrival radius, then **snaps** and becomes static:
  no repulsion, no density, but still drawn and still counted in the occupant load.
- Surplus occupants stand, projected clear of furniture, and are reported as `unseated_count`.

**Queues (Arrival check-in, Circulation food):**

| Parameter | Value | Source |
|---|---|---|
| Registration service | 10 s/person | Attendee survey Q7 |
| Buffet service | 12 s/person | Attendee survey Q9 |
| Visible line | 15 slots × 0.8 m | Spacing exceeds the SFM repulsion equilibrium |
| Balking (approaching) | 90 s | Survey Q15 (67.4% avoid long queues) |
| Balking (in line) | 240 s | Survey Q15 |
| Patience spread | ±40% per person | Deterministic `√5` fractional sequence, no RNG |
| Holding band | 1.5–4.0 m around the desk, 0.5 m spacing | Overflow waits beside the desk it chose |
| Queue clearance | 1.2 m from doorways | A line across an entrance blocks the people it serves |

Arrival builds one queue per registration anchor; attendees join the **shortest line**, nearest tail breaking
ties, so two desks share the crowd. Overflow waits in a dispersed holding area and retries when a slot frees;
it never oscillates. When the registration source is `fallback`, there is no queue at all — the design says
walk straight to seats.

### 1.5.7 JuPedSim adapter

JuPedSim (Forschungszentrum Jülich, LGPLv3) sits behind the same contract.

| Aspect | Behavior |
|---|---|
| **Arrival model** | `CollisionFreeSpeedModelV2` — collision-aware velocity model that preserves personal space in queues |
| **Evacuation model** | `SocialForceModel` (Helbing & Molnár 1995), the model cited by the manuscript and its validation |
| **Internal time step** | 0.02 s (CFM) / 0.01 s (SFM) |
| **Playback stride** | A frame every 0.2 s of simulated time, matching the builtin |
| **Exit stages** | 0.3 m-deep boxes just inside each door opening; jupedsim requires exits fully inside walkable space |
| **Door segments** | Segments narrower than the 0.5 m body diameter are excluded; blocked doors are reported and other exits used |
| **Zone anchors** | Projected to the nearest walkable point for routing; the output `zone_anchors` stays unprojected for frontend marker parity |
| **Seated occupants** | Never handed to the C++ core; appended to every frame as fixed points |
| **Queueing** | Native `QueueStage` with a holding-area retry and an admission gate (< 15 targeting) to prevent a mass switch a full queue cannot absorb |
| **Booth dwell** | Adapter tracker enforces `dwell_s`, because jupedsim has no per-stage dwell clock |
| **Streaming** | Occupant `i` enters at tick `int(i × 1.2)` — at 0.1 s/tick that is **0.12 s per attendee**, not 1.2 s |
| **Ejection** | A soft-wall failure is a run failure: the agent is marked `ejected`, removed, excluded from success metrics, and counted as not reached |
| **Packing** | Seeded, vectorized GEOS candidate evaluation; same seed, retry budget, and constraints as the pinned jupedsim sampler |

The adapter imports the queue constants from `engine.py` rather than restating them, so the two engines cannot
drift into simulating different crowds from the same inputs.

### 1.5.8 Metrics and integrity

Every payload carries the run's caveats:

| Field | Meaning |
|---|---|
| `requested_occupancy` | Occupants the project asked to simulate |
| `agent_count` | Occupants actually in the room (walking + seated) |
| `occupant_load` | Same head count, named for the RA 9514 reading — seated occupants count here |
| `seat_capacity` | Seats declared by placed assets, after the 0.5 m min-spacing filter |
| `unseated_count` | Occupants standing because there was no seat — a finding, not an error |
| `seated_static_count` | Occupants that took no part (for Evacuation: did not evacuate) |
| `participant_count` | Occupants that took part — the denominator of crowd reach |
| `spawn_failed_count` | Agents never placed (usually a full entrance/standing area) |
| `ejected_count` | Agents lost through the geometry — simulation failures, never counted as reached |

**Metrics:**

| Metric | Definition |
|---|---|
| Complete evacuation travel | Last exit time, only when all requested occupants exit and integrity permits. Otherwise `null`; `last_exit_time` keeps the partial observation |
| RSET | `null` — detection, alarm, and pre-movement are not modelled |
| ASET | `null`, `aset_model: "not-modelled"` — no fire/smoke/tenability model |
| Average time to zone | Mean completion time of agents that finished their journey; includes queue waiting |
| Crowd reach % | `100 × finished / participants`; seated-out occupants are neither success nor failure; ejected agents are not reached |
| Max crowd count | Peak **walking** agents within 6 m of the primary zone's anchors |
| Nearest exit distance | Mean straight-line spawn-to-nearest-exit distance |
| Bottleneck | `{cell, count, zone, step}` — highest simultaneous 1 m² occupancy of walkers |

**Quality status** (`quality.py`): `complete` / `incomplete` / `invalid` / `empty`.

The result is marked `invalid` when, among other things:

- occupant accounting is inconsistent,
- fewer than requested occupants were simulated (unless they are honestly still queued at the entrance),
- agents were ejected or could not be spawned,
- the solver aborted,
- doors were assumed, or the room defaulted/enlarged,
- a polygon outline was not confirmed by the solver.

A high `ejected_count` means the scenario is not physically simulable at those parameters and the result
should not be trusted. The payload also carries a fixed `limitations` list and `venue_validated: false`.

### 1.5.9 Determinism and validation evidence

- Same inputs, same seed, same engine → byte-identical metrics, frames, and heatmap. `validation/verify_determinism.py`
  runs four cases twice per engine and compares them.
- RiMEA Test 6 (corner): 20/20 agents exit, exit times 10.08–24.56 s.
- RiMEA Test 12 (double bottleneck): 150/150 exit; the jam forms at the first bottleneck only.
- Wuppertal 2018 bottleneck: simulated evacuation 69.04 s vs experiment 66.24 s (4.2% deviation), N-t flow
  RMSE 2.27 pedestrians.
- Seating/scenario semantics: 12 canonical distribution cases match their UI promise in both engines; a pure
  booth tour reaches only after its first `dwell_s` completes (62.06 s jupedsim / 63.64 s builtin against a
  60 s dwell); the 80-seat plan is deterministic with 0.821 m minimum seat spacing.
- Arrival integrity: on the furnished validation room (100 occupants) both engines complete with 0 ejected
  and 99.0% (JuPedSim) / 98.0% (builtin) crowd reach.

These are **engineering validation** results. They do not make the venue validated, and the payload says so.

## 1.6 Heatmap and analytics

### 1.6.1 How the density grid is accumulated

The heatmap is a time average of the recorded walking crowd. It is computed during the run in `engine.py`:

```
for each recorded sample (every 0.2 s of simulated time):
    sample_weight = ticks since the previous sample
    sampled_ticks += sample_weight

    for each WALKING agent:
        cell = (floor(x), floor(y))            # 1 m × 1 m grid
        heatmap_acc[cell] += sample_weight

grid[cell] = heatmap_acc[cell] / sampled_ticks
max        = max(grid)
```

Because the weight is the interval the sample represents, the result is **time-weighted**, not a naive
average of samples. If the recording stride doubles on a long run to stay inside the 400,000-number budget,
the density average stays honest instead of over-weighting the earlier, denser samples.

Interpretation: `grid[cell]` is the **average number of walking people inside that 1 m² cell across the run**.
Since the cell is 1 m², that is also an average areal density in persons/m².

**Seated occupants are excluded.** They are drawn in playback, and they count toward `occupant_load`, but
they contribute no density. A seated crowd is an occupant load, not congestion; including them would light up
every table on the floor and say nothing about flow.

### 1.6.2 Normalization and rendering

The backend sends `{grid, gx, gy, cell, max}`. The frontend normalizes by `max`:

```
v = grid[cell] / max          # 0..1
```

`heatColorRgba(v)` then maps `v` through fixed stops:

| v | Colour | RGB |
|---|---|---|
| ≤ 0.2 | blue | 34, 85, 199 |
| 0.4 | light blue | 79, 168, 232 |
| 0.6 | amber | 224, 168, 46 |
| 0.8 | orange | 232, 114, 44 |
| 1.0 | red | 211, 59, 59 |

Alpha rules:

- `v ≤ 0.004` → fully transparent (empty cells never smear),
- fade-in = `min(1, v / 0.12)`,
- alpha = `fade × (70 + 105 × v)`.

The renderer samples a 2–8× sub-grid per cell and interpolates, so the map reads as a thermal field rather
than a tile grid. It is clipped to the compiled floor polygon in the venue-aware views, and stale recordings
have their overlays hidden entirely.

### 1.6.3 Playback versus heatmap

| | Playback frames | Heatmap |
|---|---|---|
| What is stored | Flat `[x1,y1,x2,y2,…]` per frame | One averaged scalar per 1 m² cell |
| Who is drawn | Walkers **and** seated occupants | Walkers only |
| Time basis | Every 0.2 s | Time-weighted average over the whole run |
| Purpose | Watch the run | Compare layouts |

A frame can therefore look crowded while the heatmap shows low density (everyone sitting), and vice versa
(a brief bottleneck that dominates the average).

### 1.6.4 Series, zones, and bottleneck

- **Snapshots** every **5 s** of simulated time (`per_minute`) carry `active` walkers, `seated` count, and
  per-zone walker counts.
- **Zone membership** is proximity (≤ 6 m) to any anchor of that zone, so several buffets are one `food` zone.
  An occupant counts in the first activity zone it matches, in the fixed order `food, comfort, registration,
  stage, booth`; exits are counted separately.
- **Zone shares** are walker-time shares (`walker count × sampled ticks`) with largest-remainder rounding, so
  the visible percentages sum to 100. The residual is labelled "circulation / in transit".
- **Bottleneck** is the highest simultaneous 1 m² occupancy of walkers, checked every tick, reported with the
  nearest zone label and the simulated second it occurred.
- **Charts** consume the same data: crowd-over-time, zone-over-time, and zone bars.

### 1.6.5 How to read the heatmap

- **Red is not "danger".** It is "this cell held the most walking people on average, relative to the busiest
  cell in this run." Every run has a red cell, even an uncrowded one.
- **Compare only like with like.** Same scenario, same population, same settings, same engine. A 100-person
  Arrival run and a 500-person Evacuation run are not comparable.
- **Blue is not "safe".** It is low time-averaged occupancy. A sealed-off area may be blue because nobody can
  reach it.
- **The denominator is `max`, not a code threshold.** The ramp is relative to the run's own peak. Absolute
  density lives in the zone counts and the maximum-crowd metric.
- **Seated areas should stay cool.** If tables glow, the question is "why are people walking through the
  seating?", not "is the seating crowded?"
- **Use it for comparison, then read the numbers.** The heatmap finds the hot spot; `Far_Bottleneck`,
  `crowd_reach_percent`, and `avg_time_to_zone` tell you whether the layout actually works.

### 1.6.6 Export

`GET /simulation/runs/{run_id}/export?format=csv|pdf` loads the stored payload:

- **CSV** — raw series, metrics, integrity fields.
- **PDF** — formatted report with the caveats, limitations, and provenance.
- Both include `zone_sources` and run warnings, so a fallback destination or an incomplete evacuation cannot
  look like a clean result. The exported numbers are the stored recording, not a re-simulation.

## 1.7 End-to-end trace (illustrative)

The numbers below are a worked example, not a recorded run.

**The venue.** 20 m × 15 m room, 300 m² bounding area, one entrance on the bottom wall, one exit on the top
wall, two columns. Compiled usable floor after columns: ~296 m².

**Layout.** Planner asks for 120 guests. Generator computes `ceil(120 / 6) = 20` tables. Pitch is
`1.8 m + 1.12 m + 0.05 m = 2.97 m` in each axis, so the grid has room for the 20 tables, the stage, buffet,
registration desk, and extinguishers. It scores the result with the engine.

**Violation check.** Occupancy class A-1 (0.65 m²/person): `floor(296 / 0.65) = 455` max. 120 is within
capacity. Travel distance measured on the 0.25 m grid: farthest cell 18.4 m from the exit → pass. Exit
separation: nearest edges 14.2 m; diagonal 25 m; 1/2 diagonal 12.5 m → pass. Aisle gaps all ≥ 1.12 m →
pass. One critical remains: an extinguisher coverage corner at 15.6 m from the nearest unit. Auto-Resolve
moves a unit to a safe wall spot that brings the worst walk to 14.3 m. Score `100 − 15 = 85` becomes `100`.

**Simulation.** 120 occupants, Arrival, 10-minute arrival period. 120 seats declared (20 × 6), so nobody
stands. Check-in: one desk, 10 s/person, 15-slot line. Horizon = 300 s after the last arrival ≈ 900 s,
capped at 1,800 s. The run records a frame every 0.2 s, a snapshot every 5 s, and accumulates the heatmap.

**Heatmap.** The hottest cell averages 2.4 walkers/m² and sits at the check-in line, not at the tables. The
tables stay blue because seated occupants contribute no density. The bottleneck reports `{cell, count: 9,
zone: "registration", step}` — nine walkers in one 1 m² cell at the peak — which points at the desk, not the
exit.

**What a planner should conclude.** The layout is compliant and the seating is adequate, but check-in is the
congestion source. Add a second desk, or move the existing one off the entrance sightline, and re-run the same
scenario to compare.

## 1.8 Numbers to memorize

| Number | Meaning |
|---|---|
| **0.71 m** | Statutory clear door width; also the critical exit-clearance distance |
| **0.91 m** | VenFlo recommended egress width |
| **1.22 m** | Maximum single door leaf |
| **1.12 m** | Aisle minimum for ≥ 50 occupants |
| **0.915 m** | Aisle minimum for < 50 occupants |
| **0.65 / 1.40 m²** | Occupant-load factor per person (A-1 / A-2) |
| **46 m / 30 m** | Statutory unsprinklered travel max / conservative benchmark |
| **15 m / 10 m** | Extinguisher outer ceiling / strict high-hazard target |
| **6.0 m / 6.1 m** | Dead-end corridor / assembly aisle limit |
| **2 / 3 / 4 exits** | Required at ≤ 500 / 501–1,000 / > 1,000 occupants |
| **1/2, 1/3 diagonal** | Exit separation, unsprinklered / sprinklered |
| **0.305 m** | Seating row clear accessway |
| **5.0 mm/person** | Egress capacity |
| **50 persons** | Door-swing threshold |
| **0.25 m** | Compliance travel grid; layout solver step |
| **15 / 5 points** | Score deduction per critical / warning |
| **100 − 15c − 5w** | Score formula |
| **1 m², 1.0 m** | Heatmap cell area / edge |
| **0.2 s** | Playback frame interval |
| **5 s** | Chart snapshot interval |
| **600** | Maximum simulated people |
| **300 s / 1,800 s** | Minimum / maximum simulation horizon |
| **600 s** | Job wall-clock limit |
| **0.12 s** | Arrival stream interval per attendee |
| **10 s / 12 s** | Registration / buffet service time |
| **15 × 0.8 m** | Visible queue |
| **90 s / 240 s** | Balk thresholds |
| **0.5 m** | Minimum body diameter; minimum seat spacing |
| **6 m** | Zone counting radius |

## 1.9 Document drift (read this before quoting an old doc)

| Document | It says | The code does | Verdict |
|---|---|---|---|
| `VIOLATION-CHECK-LOGIC.md` | Step 13: d6 MEP triggers (FDAS, sprinklers, standpipes) | Removed for planners; `triggered_systems` is always empty | Code wins — do not claim d6 |
| `VIOLATION-CHECK-LOGIC.md` | "11 checks" | 12 built-in rules (fr1–fr7, d1–d5) + the geometry check + custom rules | Code wins |
| `VIOLATION-CHECK-LOGIC.md` | fr3 warning starts at 1.5 m | Warning starts at `max(0.71, door_width)` | Code wins; 1.5 m survives only as the solver's *fallback* when no rule row exists |
| `COMPLIANCE-ENGINE.md` §5.10 | d3 back-to-back spacing 0.83 m | 0.305 m clear accessway between rows (Admin `seating` behavior classifies rows; tables stay on fr2) | Resolved — the doc now states 305 mm |
| `COMPLIANCE-ENGINE.md` | fr2 is always 1.12 m | 0.915 m for < 50 occupants; seat-to-seat pairs are d3, not fr2 | Code wins |
| `docs/SIMULATION_LOGIC.md` | Four scenarios | Two shipped; only `Registration` and `Event Close` are accepted aliases | Code wins |
| `SIMULATION-ENGINE.md` | `Lunch Break`, `Keynote Rush` → Circulation; `Disperse` supported | The current alias map has only two entries; the run validator rejects the rest | Code wins |
| `SIMULATION-ENGINE.md` | Playback every 0.5 s | Every 0.2 s (`RECORD_STRIDE 2 × DT 0.1`) | Code wins |
| `SIMULATION-ENGINE.md` | "5-minute cap" | 300 s baseline, extended to 1,800 s by configured timing | Both true — baseline vs horizon |
| `VENUE-GEOMETRY.md` | Multi-room score limitations | Implemented as `not_evaluated` for fr4/d1/d2/d4 and fr7 | Consistent |
| `COMPLIANCE-ENGINE.md` | fr7 "requires verification" in open-plan rooms | fr7 now measures dead-end pocket depth on the walkable grid (`pass`/`fail`; `not_evaluated` only for multi-room) | Code wins |
| `DEMO-FLOW.md` | "Clear critical violations before Simulation" | Enforced live at run admission | Consistent |

Also note: `engine_jupedsim.py` contains a stale comment that frames are written every 0.5 s. The actual
stride is `RECORD_STRIDE × iters_per_tick`, which is 0.2 s for both CFM and SFM.

## 1.10 Defense Q&A

**Q1. What is VenFlo's compliance engine?**
A deterministic rule engine over RA 9514 RIRR 2019. It reads the venue geometry, placements, occupancy
classification, and active rule rows, and emits findings with coordinates, severity, measured value,
threshold, and citation. No machine learning decides compliance.

**Q2. Is "AI compliance" a trained model?**
No. "AI" in VenFlo refers to the assistant and the rule-grounded Q&A, not a model scoring layouts. The
verdict is rule-based, so it is explainable and reproducible.

**Q3. Why 15 points for critical and 5 for warning?**
The weights express legal weight: a statutory breach is three times a design recommendation. The score is a
communication aid, not a legal instrument. A `not_evaluated` check withholds the score entirely.

**Q4. Why can the score be blank?**
Because a prerequisite is missing (no occupancy classification, multi-room layout, unconfirmed inherited
class). A number would claim an assessment the engine did not perform.

**Q5. How is travel distance measured?**
On a 0.25 m grid, 8-direction Dijkstra from all egress door segments, around rotated furniture, columns, and
partitions, then smoothed with line-of-sight and measured as a polyline. Unreachable floor is reported as a
critical finding in square metres.

**Q6. Why is a 0.70 m door critical but an 0.85 m door only a warning?**
0.71 m is the statutory clear minimum. 0.91 m is VenFlo's recommendation, not statute. A door between 0.71
and 0.91 meets the law but fails the design target; a 0.95 m door passes.

**Q7. Why is exit separation measured to the nearest edges?**
Because the code measures the clear opening, not the door centre. Two wide doors whose centres are far apart
can still be close at their edges, and the escape routes are what matter.

**Q8. Why does the checker say "requires verification" instead of pass?**
Because some requirements cannot be established from 2D geometry: extinguisher ratings, mounting heights,
sprinkler coverage, dead-end corridors behind partitions. A flat pass would be a false assurance.

**Q9. How does Auto-Resolve work?**
A three-tier planner. Tier 1 moves furniture on a 0.25 m grid, worst offenders first, up to three passes,
and relocates or adds extinguishers. Tiers 2 and 3 are unchecked by default because they change the venue or
the event. Every toggle re-runs the real engine; applying returns inverse actions that Undo replays.

**Q10. How does the layout generator guarantee legal aisles?**
It places tables on a lattice whose pitch is `table + aisle + 0.05 m`. Neighbours are a legal aisle apart by
construction, so the layout never depends on a repair pass.

**Q11. Why is the simulator deterministic?**
Both engines avoid RNG in the physics path: jitter uses √2/√3 fractional sequences, seat assignment and booth
tours use co-prime permutations, percentage splits use largest-remainder rounding, and the jupedsim packer is
seeded. Same inputs → same frames.

**Q12. Which engine actually runs?**
JuPedSim when installed, builtin SFM-lite as fallback. Geometry errors reject the run instead of falling back,
because a rectangular approximation of a polygon hall would be a false result.

**Q13. Why two models inside JuPedSim?**
Arrival uses `CollisionFreeSpeedModelV2` because packed queues need personal space and the collision-free
model does not allow the soft body overlap the old SFM allowed. Evacuation keeps the Social Force Model
because pushing at doors is the phenomenon the manuscript and its validation describe.

**Q14. What does the heatmap actually measure?**
Time-averaged walking occupancy per 1 m² cell. `grid[cell] = accumulated sample weights / total sampled
ticks`. Seated occupants are excluded because they are load, not congestion.

**Q15. Why is the heatmap relative?**
It is normalized by the run's own maximum so the ramp is readable. The absolute numbers are in the zone
counts, max-crowd metric, and bottleneck count.

**Q16. Does the simulation measure RSET or ASET?**
No. RSET is `null` because detection/alarm/pre-movement are not modelled. ASET is `null` because no
fire/smoke/tenability model is connected. The report says so explicitly.

**Q17. What does "ejected" mean?**
An agent pushed through the geometry during a jupedsim run. It is a solver failure, not an outcome: the agent
is removed, excluded from success metrics, and counted as not reached.

**Q18. Why does the simulator refuse to run after a critical violation?**
Because simulating a layout that is legally unsafe would produce a polished result for a plan that should not
be built. The gate re-evaluates the live layout, not the stored rows.

**Q19. What is Space Syntax contributing?**
Three advisory metrics — exit sightline visibility, spatial integration, isolated pockets. They describe
comfort and legibility of the layout, not legality. They never change the score.

**Q20. What can VenFlo not do?**
It cannot certify compliance, replace a BFP inspection, model fire or smoke, verify extinguisher ratings or
mounting heights, or measure full RSET. Every one of those limits is stated in the output.

## 1.11 Glossary and file map

| Term | Meaning |
|---|---|
| **Heuristic constraint engine** | The deterministic placement solver (generator + repair), not an optimizer and not ML |
| **Placement** | One `AssetPlacement` row: asset reference, x, y, w, h, rotation, label |
| **Egress door** | Door typed `entrance` or `exit`; the only destinations travel distance measures to |
| **Critical** | Statutory breach; −15 points |
| **Warning** | Design recommendation or unverified condition; −5 points |
| **Not assessed** | Prerequisite missing; withholds the score |
| **Zone anchor** | Resolved destination point for food, booth, stage, comfort, registration |
| **Zone source** | `asset`, `override`, `fallback`, `none` — provenance of that anchor |
| **Readiness** | Geometry-level blockers checked before a run |
| **Integrity / quality** | Whether the run's own accounting is trustworthy (`complete` … `invalid`) |
| **RSET / ASET** | Required / available safe egress time; both unmeasured in v1 |
| **Bottleneck** | Highest simultaneous 1 m² walker occupancy, with zone and time |
| **Stale recording** | A run whose stored geometry/occupancy signature no longer matches the project |

**Where the code lives**

| Concern | File |
|---|---|
| Geometry resolution | `backend/app/venue_types.py`, `backend/app/venue_geometry.py` |
| Floorplan compiler | `backend/app/floorplan.py` |
| Layout solver | `backend/app/canvas/solver.py` |
| Layout endpoints and generator | `backend/app/canvas/router.py` |
| Solver worker | `backend/app/canvas/arrange_worker.py` |
| AI layout commands | `backend/app/assistant/executor.py`, `intent.py` |
| Compliance engine | `backend/app/compliance/router.py` |
| Auto-Resolve | `backend/app/compliance/autoresolve.py` |
| Custom rules | `backend/app/compliance/custom_rules.py` |
| Space Syntax | `backend/app/compliance/space_syntax.py` |
| Audit data / PDF | `backend/app/compliance/audit.py`, `audit_pdf.py` |
| Simulation API / jobs | `backend/app/simulation/router.py`, `jobs.py`, `worker.py` |
| Builtin engine | `backend/app/simulation/engine.py` |
| JuPedSim adapter | `backend/app/simulation/engine_jupedsim.py` |
| Geometry for simulation | `backend/app/simulation/geometry.py`, `readiness.py` |
| Integrity / reproducibility | `backend/app/simulation/quality.py`, `event_config.py` |
| Heatmap rendering | `venflo-web/src/features/flow/heat.js`, `FlowSnapshotCanvas.jsx` |
| Compliance UI | `venflo-web/src/features/compliance/ConstraintAnalysis.jsx` |
| Simulation UI | `venflo-web/src/features/planner/Simulation.jsx`, `features/flow/` |

**Related documents**

| Document | Use |
|---|---|
| `COMPLIANCE-ENGINE.md` | Rule-by-rule statutory reference (watch §5.10 and fr2) |
| `VIOLATION-CHECK-LOGIC.md` | Narrative workflow (watch d6 and the 1.5 m clearance claim) |
| `SIMULATION-ENGINE.md` | Deep engine reference (watch the 0.5 s frame claim) |
| `VENUE-GEOMETRY.md` | Structural editing and compiled geometry |
| `REALTIME.md` | WebSocket sync and stale recordings |
| `docs/SIMULATION_LOGIC.md` | Planner-facing explanation (four-scenario version is historical) |
| `DEMO-FLOW.md` | End-to-end demo script |

---

# Part 2 — AI Surfaces

> **Scope.** The Layout Assistant, the compliance chatbot, the AI-Assisted project flow, and the vision
> capture pipeline behind "AI venue capture". Verified against the same working tree as Part 1.

## 2.1 There is no single "AI"

VenFlo has four AI-facing surfaces, and they are deliberately different products with different powers:

| Surface | Where it appears | What it may do | Can it change the layout? | Endpoint |
|---|---|---|---|---|
| **Layout Assistant** | Floating panel in the Layout Editor; right pane of Review & Refine | Parse commands, call solver-backed tools, answer layout questions | **Yes**, after preview + approval | `POST /assistant/projects/{id}/chat` |
| **Compliance Chatbot** | "Ask AI" / Fire Code assistant in Violation Check | Explain findings, cite RA 9514, report measured values | **No** — read-only | `POST /compliance/projects/{id}/nlp-query` |
| **AI-Assisted creation** | Dashboard → Create project → AI-assisted | Turn a brief into a starter layout | **Yes**, commits immediately with undo | `POST /assistant/projects/{id}/generate-from-brief` |
| **AI Venue Capture** | Mobile capture; web photos / blueprint | Classify and segment images; measure geometry | Writes room geometry only after review | `/capture/...` |

The first three are language-model surfaces. The fourth is a vision pipeline. They share one rule.

## 2.2 The architectural rule: AI proposes, engines decide

This is the single most important thing to understand — and the most likely panel question.

| The model **is** allowed to | The model is **not** allowed to |
|---|---|
| Interpret the planner's words into an action | Choose an asset's x/y coordinate |
| Pick which library asset the planner meant | Invent a room dimension the planner did not give |
| Read a multi-paragraph brief and order the work | Decide whether a layout complies with RA 9514 |
| Phrase an explanation from supplied facts | Estimate an evacuation time or a crowd figure |
| Segment a wall plane in a photo | Report a wall length in metres |

Why this split exists, in the project's own words: a measurement can be wrong and be *shown* to be wrong; a
guess cannot. Every number that reaches a compliance verdict, an occupant-load calculation, or a simulation
must be traceable to geometry, a rule row, or the solver.

So the division of labour is:

```
Gemini        → language, intent, classification, segmentation
Solver        → where things go (0.25 m grid, RA 9514 predicates)
Rule engine   → whether the result complies
OpenCV        → pixel measurements
Arithmetic    → metres (scale × pixel span)
Planner       → approval, confirmation of real-world scale
```

**Model configuration.** `GEMINI_MODEL`, default `gemini-3.7-flash`, pinned rather than a floating `-latest`
alias so a saved audit cannot silently change model. `llm.available()` returns false when the key is missing
or looks like a placeholder — the language surfaces then fall back to their deterministic paths instead of
pretending. Blueprint generation has no manual twin, so without a key it reports unavailability; four-wall
capture still works because the planner can calibrate and trace by hand.

**Cost control.** Every Gemini-calling endpoint enforces the Premium monthly AI-token quota and the admin's
daily fair-use limit before calling the model. Premium monthly limits: **1,000,000 AI tokens**, **10 venue
captures**, **5 blueprint generations**, **100 heuristic auto-fix runs**. Admin accounts bypass quotas.

## 2.3 Layout Assistant

### 2.3.1 Where it lives

- **Layout Editor** — floating panel (`AssetPlacementChat` → `LayoutAssistant`), full-height in the inspector.
- **Review & Refine** — right-hand pane of the post-creation screen, so the first thing a planner can do with
  a generated layout is argue with it.

Both use the same component and the same API. The panel loads `GET /assistant/projects/{id}/context`, which
returns the geometry the *compliance engine* uses, the current verdict, seating, starter prompts, and a
`layout_fingerprint`. If the room is not defined yet, the context withholds the score rather than scoring the
engine's 20 × 15 m placeholder.

### 2.3.2 One turn, four layers

Every message tries the cheapest reliable path first. This is why the assistant still works with no API key
and why it does not burn a model call on "hello".

```mermaid
flowchart TD
    A["Planner message"] --> B{"Fast path?<br/>greeting · approve · reject · Apply button"}
    B -->|yes| Z["Deterministic reply"]
    B -->|no| C["Gemini tool agent<br/>6 tools · max 4 steps · 22 s"]
    C -->|success| D["Validated command"]
    C -->|timeout or failure| E["interpret_turn + parse_intent<br/>6 s each, in parallel"]
    E --> F["Regex parser<br/>English / Filipino / Taglish"]
    F --> G["Coerce + validate"]
    D --> G
    G --> H["Executor: plan solver-backed ops"]
    H --> I{"Preview requested?"}
    I -->|yes| J["Write · evaluate · roll back<br/>proposal + layout fingerprint"]
    I -->|no| K["Write · evaluate · persist"]
    J --> L["Reply + diff + before/after score + undo"]
    K --> L
    Z --> L
```

### 2.3.3 Layer 1 — fast paths

Before any model call, the router checks:

- greeting → deterministic greeting, no LLM,
- approval of a pending proposal → replay the stored commands,
- rejection → discard the proposal,
- UI **Apply** button → same as approval, matched by `proposal_id` or the original message.

This saves latency and tokens, and it makes approval work even if the model is down.

### 2.3.4 Layer 2 — the Gemini tool agent

The primary path is a single-loop function-calling agent (`run_assistant_agent`):

| Property | Value |
|---|---|
| Max steps | 4 (up to 3 tool rounds, final step returns text) |
| Timeout | 22 s for the whole turn |
| Temperature | 0.15 |
| History | last 6 turns, each truncated |
| Context | live room + verdict, bounded to 7,000 chars |
| Tools | 6 |

**The six tools:**

| Tool | What it does | Guardrail |
|---|---|---|
| `get_layout_state` | Room, placements, seats, checks, violations, score | Runs the real engine fresh |
| `search_asset_library` | Search exact asset names/sizes/seats | Live catalog only |
| `set_or_edit_room` | Create or edit room, doors, windows | Room 5–60 m, door 0.6–3.0 m |
| `place_assets` | Place assets via the constraint solver | Asset must exist; count ≤ 24/turn |
| `modify_assets` | Move, rotate, resize, rename, configure, duplicate, replace | Same validation |
| `organize_layout` | Rearrange, generate, fix violations, clear | Solver-owned placement |

The tool executor does not trust the model's arguments. Every call goes through `coerce()` and
`executor.plan_command()` before anything is written.

### 2.3.5 Layer 3 — structured interpreter and parser

If the agent fails, the router runs two narrower calls in parallel, each with a 6 s timeout:

- `interpret_turn` — classifies the turn (command, question, approve, reject, small talk) using session state.
- `parse_intent` — converts the message into a list of commands.

Both are still model calls. If they fail, the deterministic regex parser takes over.

### 2.3.6 Layer 4 — the deterministic parser

`parse_requests` is a bilingual command parser (English + Filipino/Taglish) that recognises 17 actions:

```
add · remove · move · rotate · resize · rename · duplicate · replace
configure · clear · rearrange · generate · set_room · edit_room
fix_violations · ask · unknown
```

It handles compass directions (`north = top`, `south = bottom`), regions, walls, doors, and constraints per
turn. This is the "no key, no guess" fallback: less flexible than the model, but it never invents an asset.

### 2.3.7 The validation layer

`coerce()` is where model output becomes something the solver can safely accept:

| Field | Rule |
|---|---|
| Asset | Must resolve to an exact name in the live library, else the command is rejected |
| Room dimensions | 5.0 – 60.0 m |
| Door width | 0.6 – 3.0 m |
| Count per turn | 1 – 24 |
| Guests | 1 – 5,000 |
| Chairs | 0 – 20 |
| Item width/height | 0.2 – 30.0 m |
| Relative offset | ±40 m per axis |
| Label length | ≤ 120 characters |
| Commands per turn | 6 (15 for a creation brief) |

An unknown action or unmatched asset returns a plain answer — "that action or asset could not be matched in
the library" — rather than a fabricated placement.

### 2.3.8 The executor

`plan_command` turns a validated intent into operations, then `_apply` writes them:

| Action | How the position is decided |
|---|---|
| `add` | Solver places the asset legally; supports count, guests, chairs, wall/region/door/near/point targets |
| `move` | Nearest legal 0.25 m cell to the requested target, preserving rotation |
| `remove` | Removes the matched placements |
| `rotate` | Sets the angle, then checks the footprint still fits |
| `resize` | Clamps to 0.2–30 m, then re-validates |
| `duplicate` | Copies with new labels and legal positions |
| `replace` | Swaps the library asset, then re-validates |
| `configure` | Chair count / head chairs on a Dynamic Asset |
| `set_room` | Defines size, doors, windows; everything else waits for this |
| `edit_room` | Add/widen/remove doors or windows; resize the room |
| `rearrange` | Re-runs the placement solver over existing assets |
| `generate` | Produces a standard compliant layout |
| `fix_violations` | Targets active findings (doors, clearances, aisles, safety gear) |
| `clear` | Empties the canvas |

A key ordering rule: **`set_room` always executes before placements**. If the room is not defined, the
assistant asks for dimensions and doors instead of placing furniture in a placeholder room.

### 2.3.9 Preview, approval, staleness, undo

Layout-changing turns are shown as a **preview** by default in the UI:

1. The server writes the proposed operations inside the transaction.
2. It runs the real compliance engine on the proposed layout.
3. It captures the diff and the before/after score.
4. It **rolls back** and stores a `pending_proposal` with a `proposal_id` and the layout fingerprint it was
   built against.
5. The planner reviews the plan, the score change, and the failing checks, then clicks **Apply** or says
   "apply".

If the layout changed between proposal and approval, the fingerprint no longer matches. The assistant does
**not** overwrite the newer layout: it regenerates the preview against the current plan and says so.

**Undo** is an inverse-operation list (move back, re-add, restore doors), not a screenshot restore. It is
guarded by the editor's layout revision so an undo cannot silently clobber a newer edit.

### 2.3.10 Question answering

When the turn is a question, two answers exist:

- **Deterministic** (`executor.answer_question`) — keyword-to-metric answers from a `facts` block: room size,
  seats, inventory, exits, occupant load, thresholds, score, failing checks, latest simulation.
- **Phrased** — Gemini rewrites the same facts into natural language.

The deterministic answer is always computed first and is the fallback. The facts block is built from the
engine's own verdict, so the assistant cannot state a threshold the rule table does not contain. Simulation
questions answer only from the latest stored run; if there is no run, it says so plainly — it never estimates
an evacuation time.

### 2.3.11 What the panel exposes

The response carries more than text:

| Field | Meaning |
|---|---|
| `changed` / `preview` / `committed` | What actually happened |
| `placements`, `summary`, `failing_checks` | The plan and the verdict after the turn |
| `diff` | What moved, added, or disappeared |
| `undo` | The inverse actions |
| `needs` | e.g. `room_size` when the assistant is blocked |
| `understood_by` | `gemini` or `keywords` — an honest label, not a marketing one |
| `follow_ups` | Screen-aware next prompts |
| `suggestions` | Starter prompts from the context endpoint |

The UI shows `understood_by` deliberately. A keyword match dressed up as AI would be a lie about how the
answer was reached.

## 2.4 Compliance chatbot

### 2.4.1 What it is for

The Fire Code assistant in Violation Check answers **questions** about RA 9514 and the current layout. It
cannot edit the plan. Its job is explanation: why a pin is red, what the threshold is, where the citation
comes from, what is still unverified.

### 2.4.2 Pipeline

```mermaid
flowchart TD
    Q["Planner question"] --> R["Load project + rules for its occupancy class"]
    R --> M{"Rule metric detected?"}
    M -->|yes| V["Load matching violations + FireCodeArticles"]
    M -->|no| S["Broad / layout question"]
    V --> E["Fresh engine evaluation"]
    S --> E
    E --> D["Deterministic rule-grounded reply"]
    D --> G{"Gemini available?"}
    G -->|no| O["Return the rules answer"]
    G -->|yes| P["Compose from the facts block"]
    P --> N{"Every number grounded?<br/>No unsafe claim?"}
    N -->|yes| O2["Return phrased answer + citations"]
    N -->|no| O
```

Note the direction: the deterministic answer is built **first**, and Gemini is only allowed to replace it if
it passes a gate. This is the opposite of "ask the model and hope".

### 2.4.3 Metric detection and retrieval

`rule_query_topic` maps question vocabulary (English and Filipino) to a rule metric — aisle width, exit
clearance, extinguisher coverage, travel distance, dead ends, exit width. Follow-ups such as "what about that
one?" are resolved against the last four user turns.

For a detected metric, the router loads:

- matching unresolved `ComplianceViolation` rows for this project,
- up to 3 `FireCodeArticle` rows by metric or rule id.

For broad questions it retrieves articles by bilingual keyword expansion and synonyms, ranks them (metric
match, title match, body match, pinned), and caps the result at **8 articles**.

### 2.4.4 The facts block

The model receives a bounded, structured context — not the database:

| Section | Contents | Bound |
|---|---|---|
| `project` | Name, venue, occupancy class, expected occupancy | 1 |
| `layout` | Dimensions, floor area, geometry source/limitations, boundary, doors, windows, columns | 30 openings; 30 columns |
| `layout.placements` | Label, asset, category, x, y, w, h, rotation, dynamic chair config | 50 (omissions counted) |
| `current_compliance` | Score, checks, travel trace, active violations with severity and coordinates | 30 checks; 40 violations (omissions counted) |
| `applicable_fire_code_rules` | Threshold, unit, operator, section, description, compliance level | 40 |
| `fire_code_knowledge_base` | Title, section, plain text, why, how checked, verification, source URL | 8 |

The block also carries the fresh evaluation, so "the evaluation is missing" is never a valid excuse for the
model.

### 2.4.5 The grounding gate

Before a Gemini answer is accepted, two checks run:

1. **Number grounding.** Every numeric token in the answer must appear in the facts block or in a set of
   derived counts: number of doors, exits, entrances, windows, columns, placements, violations by severity,
   checks by status, asset-type counts, chair counts. The law's own numbers (`9514`, `2019`) are allowed.
   Numbered-list prefixes are stripped first so "1." is not treated as a claim.
2. **Unsafe-claim rejection.** The answer must not contain "BFP approved", "certified by the BFP", or a
   claim to have moved/changed/fixed the layout.

If either check fails, the deterministic answer is returned instead. The response records `answer_source`
as `gemini` or `rules`, so the UI can label it.

### 2.4.6 The deterministic fallback

`_fallback_compliance_reply` answers from rules, current violations, the live summary, and geometry facts.
It is intentionally narrower than the model: threshold questions, "what is failing", "why is this red",
"which exit", "how many people". `layout_fact_reply` adds directly measured layout facts. This is what runs
with no API key, and what remains after a failed grounding check.

### 2.4.7 Citations and measurements

The response carries:

- `citations` — rule/article citations with section, title, verification status, and source URL,
- `checked_measurements` — up to 4 concrete measured facts the answer relied on (e.g. "Farthest point is
  18.4 m of walking distance…"),
- `follow_ups` — suggested next questions.

That is the design goal: a planner can click from a sentence to the rule and to the measurement that produced
it.

### 2.4.8 What it will not do

- It will not change the layout, even if asked. It may suggest a change; the planner must edit and re-check.
- It will not certify, approve, or guarantee BFP compliance.
- It will not cite NFPA as an independent legal authority.
- It will not estimate a missing measurement; it names the missing input.
- It will not pass an unverifiable requirement; it says "requires on-site verification".

### 2.4.9 Why two chatbots instead of one

| | Layout Assistant | Compliance Chat |
|---|---|---|
| Authority | Can write to the plan (through the solver) | Read-only |
| Knowledge | Layout facts, rules, latest simulation | Fire-code articles, violations, measured geometry |
| Failure mode | Falls back to a keyword parser | Falls back to a rules-only answer |
| Risk it guards against | A wrong edit | A wrong claim |

Keeping them separate means the explanation surface can never accidentally repair a layout, and the editing
surface never becomes the legal authority.

## 2.5 AI-Assisted project creation

### 2.5.1 Entry point and form

Dashboard → **Create new project** → **AI-assisted** (Premium). The planner supplies:

- project name (required),
- expected guests (required, integer, capped by the selected venue type),
- venue name (optional),
- event date (optional),
- **event and venue description** (required for this mode).

That description is the brief. The Dashboard creates the project first, then navigates to
`/planner/projects/{id}/review` with `mode: 'assist'` and the brief in navigation state.

### 2.5.2 The flow

```mermaid
flowchart TD
    A["Assist form"] --> B["Create project"]
    B --> C["Review & Refine page"]
    C --> D["POST generate-from-brief"]
    D --> E["Gemini plans commands<br/>20 s"]
    E -->|fail| F["Deterministic brief parser"]
    E --> G["Coerce + validate ≤ 15 commands"]
    F --> G
    G --> H{"Room, doors, event type known?"}
    H -->|no| I["Ask for the missing details<br/>save pending brief"]
    I --> J["Next message resumes the brief"]
    J --> D
    H -->|yes| K["Execute: set_room first, then placements"]
    K --> L["Evaluate with the real engine · persist"]
    L --> M["Walkthrough summary + undo"]
```

### 2.5.3 The Gemini brief plan

`plan_project_brief` receives the brief, the form metadata, the **live asset catalog** (exact names, sizes,
seat counts, dynamic capabilities), and the **active RA 9514 rules**. It returns JSON only:

- an optional `set_room` first,
- an ordered list of `add` / `generate` commands,
- `unavailable_requests` for anything the planner asked for that is not in the library.

The prompt forbids inventing coordinates and asset names. It tells the model to compute table counts from
guests, keep doors off wall ends, put buffets away from exits, registration near the entrance, and include
extinguishers/exit signs when the library has them.

### 2.5.4 Deterministic fallback and validation

If Gemini is unavailable or returns nothing usable, `parse_requests` reads the brief directly. Either way,
every command passes `coerce_all`:

- exact library asset names only,
- room 5–60 m,
- doors 0.6–3.0 m,
- count ≤ 24 per command,
- at most 15 commands.

Crucially, the code does **not** pair Gemini commands with regex-split clauses by index. Clause order and
model order differ; an index mismatch would replace a skipped command with an unrelated fallback. It uses
Gemini's list when valid, the regex list otherwise.

### 2.5.5 The missing-details gate

The generator refuses to guess a venue. It requires:

1. room dimensions (from the brief, from the form, or from a `set_room` command),
2. door/exit information (positions or at least a count),
3. an event type.

If something is missing, it does not generate. It stores the brief as `pending_brief`, asks for the specific
missing items in plain language, and resumes the same brief when the planner replies. That is why an
AI-Assisted project can open with a question instead of a layout.

### 2.5.6 Execution order and the room-first rule

Commands are sorted so `set_room` runs first. Every later command re-loads the engine inputs, so placements
are solved against the room that actually exists, not the one the model imagined. A command that needs a room
before one exists is skipped with a `needs: "room_size"` flag.

When the project was created without a venue, the engine still loads a 20 × 15 m placeholder so it has
something to measure. The assistant is forbidden from reporting any number derived from that placeholder
until a real room is defined.

### 2.5.7 Scoring and the walkthrough summary

After execution, the engine evaluates the layout and the violation set is persisted — exactly the same
`_persist_check` path as a manual check. The reply is then composed from live facts (20 s timeout), with a
templated fallback that states:

- the room size,
- assets placed and seats provided versus expected guests,
- the preliminary score,
- failing checks,
- any requested asset that was unavailable,
- any partial-placement note.

The response includes the undo list. Unlike a chat turn, generation **commits directly**; there is no
preview-approval step before the plan appears. The Review & Refine screen is the review.

### 2.5.8 What it guarantees

| Guarantee | Mechanism |
|---|---|
| No invented assets | Only exact catalog names; missing requests reported |
| No invented coordinates | Solver places everything |
| No guessed room | Missing-details gate |
| No silent partial success | `partial_notes`, `unavailable_requests`, `needs` |
| No untraceable score | Real engine evaluation, persisted |
| Reversible | `undo` inverse operations |

## 2.6 AI venue capture

### 2.6.1 Two modes

| Mode | Input | What Gemini does | What measures |
|---|---|---|---|
| **Four walls** | 4 corner photos: Front-Left, Front-Right, Back-Right, Back-Left | Validates photo, classifies room type, detects a known-size reference, segments wall planes | OpenCV pixel spans; deterministic scale arithmetic |
| **Blueprint** | One image, JPEG/PNG/WebP, ≤ 12 MB, ≤ 24 MP | Extracts the interior outline, openings, columns, partitions as a format-3 graph | Validation by the floorplan compiler |

### 2.6.2 The division of labour

This is the cleanest statement of VenFlo's AI philosophy in the codebase:

> Gemini classifies and segments. OpenCV extracts measurable geometry. The metre arithmetic is deterministic.
> **No model is ever asked for a length.**

Why: a model's guess at a dimension is unfalsifiable, and that number would flow straight into occupant load,
travel distance, and every compliance verdict downstream. A measurement can be wrong and be shown to be
wrong.

### 2.6.3 Four-wall pipeline

```
POST /capture/projects/{id}/session              start or reset
POST /capture/projects/{id}/photos/{corner}      upload + quality check
POST /capture/projects/{id}/calibration/detect   Gemini finds a known-size object; OpenCV measures pixels
PUT  /capture/projects/{id}/calibration          planner confirms the real length
POST /capture/projects/{id}/generate             segment → measure → derive dimensions (no project write)
PUT  /capture/projects/{id}/walls/{corner}       manual trace fallback
POST /capture/projects/{id}/apply                write dimensions onto the project
```

Rules that matter:

- **Calibration before dimensions.** Photographs give shape, not size. Generate refuses without a confirmed
  reference length.
- **Balanced Integration.** Gemini suggests the reference object; the planner confirms its real-world length.
- **Every AI step has a manual twin.** With no key, the planner taps the two ends of a known object and
  traces wall corners. The measurement pipeline consumes polygons and does not care who drew them.
- **Generate is separate from apply.** Nothing writes `Proj_CustomDimensions` until the planner approves the
  outline.
- **Premium + quota.** Generate requires Premium and consumes the monthly `venue_captures` allowance.

### 2.6.4 Blueprint pipeline

```
POST /capture/projects/{id}/blueprint/image      upload
POST /capture/projects/{id}/blueprint/analyze    Gemini extracts the format-3 graph
PUT  /capture/projects/{id}/blueprint/draft      planner edits the draft
POST /capture/projects/{id}/blueprint/apply      validate + apply atomically
```

- The compiler validates the proposal; one bounded Gemini correction is attempted for invalid topology.
- Printed dimensions are read where available; estimated dimensions are **labelled** and persist as geometry
  limitations into downstream analysis.
- The source image stays private; shared/export layouts contain geometry, not image URLs.
- Generation does not replace the active floor plan. Review → Continue applies the saved revision.
- Revision checks prevent a stale completion from replacing a newer image or edit.

### 2.6.5 What capture does not do

PDF/CAD/BIM import, multiple sheets, true curved walls, 3D, multiple floors, and automatic furniture
recognition are out of scope. A live synthetic test produced a valid 12 × 8 m draft; that checks service
integration, not real-world extraction accuracy. Representative measured drawings are still needed before
claiming accuracy.

## 2.7 Cross-cutting guardrails

| Risk | Control |
|---|---|
| Model invents coordinates | Solver owns every position |
| Model invents a threshold | Facts block is built from `FireCodeRule` |
| Model invents a measurement | Compliance answers pass a number-grounding gate |
| Model claims BFP approval | Unsafe-claim regex rejects the answer |
| Model edits a newer layout | Proposal fingerprint; stale proposals are regenerated, not applied |
| No API key / API outage | Deterministic parser, rules-only answer, manual capture path |
| Runaway cost | Monthly AI-token quota + daily fair-use limit + strike on abuse |
| Free-tier use | `require_premium` on all AI endpoints |
| Ambiguous asset name | Exact library resolution or rejection; never a fabricated asset |
| Partial plan presented as complete | `partial_notes`, `needs`, `unavailable_requests`, failing checks |

## 2.8 AI numbers to memorize

| Number | Meaning |
|---|---|
| **6** | Layout Assistant tools |
| **4** | Agent steps (3 tool rounds + final text) |
| **22 s / 20 s / 6 s** | Agent timeout / brief planning & summary / intent calls |
| **6 / 15** | Max commands per chat turn / per creation brief |
| **24** | Max assets per `add` command |
| **5–60 m** | Room dimension clamp |
| **0.6–3.0 m** | Door width clamp |
| **1–5,000** | Guest-count clamp in the command layer |
| **8 articles / 50 placements / 40 violations / 40 rules** | Compliance facts caps |
| **4** | Max `checked_measurements` returned |
| **0.25 m** | Solver grid the model may never bypass |
| **1,000,000 / 10 / 5 / 100** | Premium monthly AI tokens / captures / blueprint generations / auto-fix runs |
| **12 MB / 24 MP** | Blueprint upload limits |
| **1** | Bounded Gemini correction for invalid blueprint topology |

## 2.9 Defense Q&A — AI

**Q1. Is the chatbot deciding compliance?**
No. The rule engine decides. The chatbot explains the engine's verdict, citing the rule and the measured
value. Its answer is rejected if it contains an ungrounded number or claims BFP approval.

**Q2. Does the AI place the furniture?**
No. The model chooses *what* to place and *roughly where* ("near the stage", "on the north wall"). The
constraint solver chooses the exact legal coordinate on a 0.25 m grid.

**Q3. What happens when Gemini is down?**
The Layout Assistant falls back to a bilingual keyword parser; the compliance chatbot falls back to a
rules-only answer; four-wall capture falls back to manual calibration and wall tracing. Blueprint generation
has no manual twin, so it reports unavailability. No surface fabricates a result.

**Q4. How do you stop the chatbot hallucinating a number?**
Two mechanisms: it only receives a bounded facts block built from the engine, and every numeric token in a
compliance answer must appear in that block or in a derived count. A failure returns the deterministic answer.

**Q5. Why does the layout assistant show a preview?**
Because the validation board found planners want AI output they can refine, not accept blind. The preview
runs the real engine, shows the score change and failing checks, and applies only on approval.

**Q6. What if the plan changes while a preview is open?**
The proposal stores a layout fingerprint. If the current layout no longer matches, the assistant regenerates
the preview against the new plan instead of overwriting it.

**Q7. Can the assistant change the venue structure?**
It can set or edit the room's dimensions, doors, and windows through validated tools. It cannot draw arbitrary
polygons or move shared structural walls; that stays in the Venue editor.

**Q8. How does AI-Assisted creation avoid guessing the venue?**
It requires room dimensions, door/exit information, and an event type. If any is missing, it asks and stores
the brief, then resumes when the planner answers.

**Q9. Why does generation not ask for approval first?**
The Review & Refine screen *is* the review. Generation commits, then the planner refines conversationally
with the same assistant and can undo.

**Q10. How does AI capture get real dimensions?**
Gemini segments; OpenCV measures pixel spans; the planner confirms one known reference length; metres are
scale × pixels. No model is asked for a length. With no key, the planner traces manually.

**Q11. What is the "Balanced Integration" principle in one sentence?**
The AI suggests, the deterministic engine validates, and the planner confirms — every AI output is
reviewable and adjustable.

**Q12. What can the AI surfaces never do?**
Certify compliance, replace a BFP inspection, invent a measurement, change the layout from the compliance
chat, or produce a number that the engine or simulation did not produce.

## 2.10 AI file map

| Concern | File |
|---|---|
| Assistant endpoints, agent loop, brief flow | `backend/app/assistant/router.py` |
| Prompt templates, Gemini calls, tool declarations | `backend/app/assistant/llm.py` |
| Command parser, bilingual vocabulary, clamps | `backend/app/assistant/intent.py` |
| Executor: plan operations and deterministic answers | `backend/app/assistant/executor.py` |
| Session, proposals, fingerprints | `backend/app/assistant/conversation.py` |
| Compliance Q&A, retrieval, grounding gate | `backend/app/compliance/router.py` (`nlp_query`) |
| Compliance chat UI | `venflo-web/src/features/compliance/ComplianceChat.jsx` |
| Layout Assistant UI | `venflo-web/src/features/planner/LayoutAssistant.jsx`, `features/canvas/AssetPlacementChat.jsx` |
| AI-assisted creation UI | `venflo-web/src/features/planner/Dashboard.jsx`, `ReviewConfirm.jsx` |
| Capture endpoints | `backend/app/capture/router.py`, `blueprint_router.py` |
| Vision / Gemini / measurement | `backend/app/capture/gemini.py`, `vision.py`, `measure.py`, `blueprint.py` |
| Quotas | `backend/app/billing/plans.py`, `billing/quotas.py`, `moderation/quotas.py` |

---

# Part 3 — reserved

Ask for the next topic and it will be appended here. Suggested candidates: AI venue capture in full detail,
account and tier enforcement, admin rule versioning, notifications, sharing and QR posters, reports, or the
mobile sync model.
