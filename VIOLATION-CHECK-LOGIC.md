# Violation Check — Complete Logic & Workflow Guide

This document explains **how Violation Check works conceptually**, from start to finish: what inputs it gathers, how every rule is calculated, how the score is determined, and how the supporting tools (path inspection, Auto-Resolve, Q&A assistant, and the preliminary report) operate.

---

## 1. Core Design Philosophy

1. **Single Statutory Authority**: All compliance verdicts are grounded in **Republic Act No. 9514** (Fire Code of the Philippines of 2008) and its **2019 Revised Implementing Rules and Regulations (RIRR)**.
2. **Three Distinct Outcome Categories**:
   - **Critical Breach**: A clear violation of a statutory minimum or maximum (reduces score by **15 points** each).
   - **Advisory Warning / Design Recommendation**: Either a breach of a conservative best-practice target (not a statutory violation) or a condition that passes digitally but requires **on-site physical verification** (reduces score by **5 points** each).
   - **Not Assessed / Incomplete**: A prerequisite input (such as occupancy classification or single-room boundaries) is missing or multi-room, so the overall score cannot be finalized.
3. **Deterministic & Explainable**: Given the exact same layout, rules, and occupancy inputs, the engine always produces the exact same findings, coordinates, and score.
4. **Preliminary Design Aid Only**: Outputs are digital layout checks, never an official Bureau of Fire Protection (BFP) inspection, clearance, or certificate.

---

## 2. Inputs Gathered Before Evaluation

Before running any check, the engine collects four categories of data:

1. **Venue Geometry** (resolved in strict priority order: project custom geometry → venue type template → 20 m × 15 m rectangular default):
   - Room width, height, and usable floor polygon (excluding structural columns and partitions).
   - Exterior doors (classified as exit, entrance, or standard) and windows, along with their wall, position, width, swing direction, and hinge side.
   - Internal doors/openings (for multi-room layouts).
2. **Active Fire Code Rules**:
   - All currently active rule thresholds. When a rule has multiple versions by occupancy classification, the rule matching the project's classification takes precedence over the general rule.
3. **Placed Assets**:
   - Each item's position, width, height, rotation angle (turned around its center), category, and label.
   - Only solid physical items (**Furniture & Seating** and **Structures**) act as walking obstacles and aisle boundaries. Wall-mounted items (**Signage & Safety**) do not block walking paths.
4. **Occupancy Settings**:
   - Selected occupancy classification (`Concentrated assembly, no fixed seats` vs. `Less concentrated assembly`), whether that classification has been confirmed, and the expected headcount.

---

## 3. Step-by-Step Rule Evaluation Logic

The engine evaluates **11 checks** in sequence. Each check produces a status (`Pass`, `Needs Review / Warning`, `Fail`, or `Not Assessed`), a plain-language detail summary, and—when applicable—pinned coordinates on the floor plan.

### Step 0 — Venue Footprint & Fixed Structure
- **What it checks**: Verifies that every placed asset sits completely inside the usable floor polygon and does not overlap fixed structural columns or partitions.
- **Outcome**: Any asset extending outside the boundary or overlapping fixed structure emits a **critical** finding at the asset's center.

### Step 1 — Exit Width
- **What it checks**: Measures the clear opening width of every designated exit/entrance door and usable internal opening.
- **Thresholds**:
  - `< 0.71 m`: **Critical breach** (below RA 9514 statutory clear opening minimum).
  - `0.71 m` to `< 0.91 m` (or configured design threshold): **Advisory warning** (meets statutory minimum, below recommended egress width).
  - `> 1.22 m`: **Advisory warning** (exceeds single-leaf maximum; requires verification of a multi-leaf door configuration).
  - `0.91 m` to `1.22 m`: **Pass**.

### Step 2 — Aisle Width
- **What it checks**: Measures the walkable gap between every pair of blocking items (Furniture & Seating / Structures) within the same room.
- **Seat rows are excluded**: A pair of seats (chair, bench, pew, sofa) is governed by the 305 mm accessway of Step 10 (§10.2.8.2 para H.1.a), not by the 1.12 m aisle minimum. Tables, structures, and seat-to-table pairs are still measured here; seat classification comes from the Admin's Simulation behavior (see Step 10).
- **How pairs are evaluated**:
  - Diagonal neighbors (items separated on both horizontal and vertical axes) do not form a constrained passage and are ignored.
  - Overlapping items have a `0.0 m` gap.
  - Axis-aligned items overlapping on one axis use their separation on the other axis; rotated items use the exact minimum distance between their rotated footprints.
- **Outcome**:
  - If no blocking furniture is placed: **Needs Verification** (cannot evaluate physical aisles).
  - Any aisle gap `< 1.12 m`: **Critical breach** pinned at the midpoint between the two items.
  - All gaps `≥ 1.12 m`: **Pass**.

### Step 3 — Exit Clearance
- **What it checks**: Measures the exact minimum distance from every blocking item's rotated footprint to the **full opening segment** of each exit/entrance and usable internal door (so wide doors are protected across their entire width, not just their center).
- **Thresholds**:
  - `< 0.71 m`: **Critical breach** (physical obstruction of exit access below the statutory minimum clear egress width).
  - `≥ 0.71 m` and `< 1.50 m`: **Advisory warning** (intrudes into the recommended clearance buffer).
  - `≥ 1.50 m`: **Pass**.

### Step 4 — Occupant Load
- **What it checks**: Compares the expected headcount against the maximum capacity permitted by the usable floor area and occupancy classification.
- **Logic**:
  - Multi-room layouts: **Not Assessed** (a single facility-wide factor cannot verify individual rooms).
  - No occupancy classification selected: **Not Assessed**.
  - Inherited default classification not yet confirmed: **Needs Verification**.
  - Otherwise, computes `Maximum Permitted Capacity = floor(Usable Floor Area ÷ Load Factor)`, using `0.65 m²/person` (concentrated assembly) or `1.40 m²/person` (less concentrated assembly).
  - Expected headcount `≤ 0`: **Needs Verification**.
  - Expected headcount `> Maximum Permitted Capacity`: **Critical breach**.
  - Expected headcount within capacity: **Pass**.

### Step 5 — Walkable Travel Distance
- **What it checks**: Measures the true walking distance around furniture, columns, and partitions from every walkable point on the floor to the nearest designated exit/entrance door.
- **How it works**:
  1. Divides the venue into a `0.25 m × 0.25 m` grid and marks any cell outside the floor polygon or overlapping a column, partition, or blocking asset as impassable (rotated items are tested accurately so angled obstacles cannot be slipped through).
  2. Runs an 8-direction shortest-path search outward from all designated exit/entrance doors, forbidding diagonal steps that cut corners through blocked cells.
  3. Scans every walkable cell:
     - **Unreachable cells** (sealed off by placed items): emits a **critical breach** noting the unreachable area in square meters.
     - **Farthest reachable cell**: traces the downhill path back to the nearest exit, smooths unnecessary zig-zags using line-of-sight checks, and samples the narrowest clear cross-section along that route for pinch-point review.
- **Thresholds**:
  - `> 46.0 m`: **Critical breach** (exceeds statutory unsprinklered limit).
  - `> 30.0 m` and `≤ 46.0 m`: **Advisory warning** (within unsprinklered limit, exceeds conservative benchmark; requires verification of sprinkler coverage).
  - `≤ 30.0 m`: **Pass**.

### Step 6 — Fire Extinguisher Placement
- **What it checks**: Evaluates placement, doorway safety, reachability, and floor coverage of all placed fire extinguishers.
- **Logic**:
  1. **Zero units placed**: **Critical breach**.
  2. **Doorway & approach obstruction**: Any extinguisher sitting inside a door opening (`0.35 m` depth) or standing in a door's walking approach (`1.0 m` depth) triggers a **critical breach**.
  3. **Reachability**: Uses the walking-distance field from doors to verify every extinguisher has a clear walking path to it; a sealed-off unit triggers a **critical breach**.
  4. **Floor coverage**: Runs a shortest-path walking search outward from all extinguishers across the walkable grid. Any floor point `> 15.0 m` away or unreachable triggers a **critical breach**.
  5. **Mandatory field verification**: Even when all distances are `≤ 15.0 m`, this check reports **Needs Verification** (never a flat pass) because hazard class, extinguisher UL ratings, and mounting heights cannot be verified digitally. It also flags doors missing swing/hinge data.

### Step 7 — Dead-End Corridor Limit
- **What it checks**: Measures the depth of every dead-end pocket on the walkable floor against the `6.0 m` statutory limit (`§10.2.5.2 para I`; assembly dead-end aisles `6.1 m` under `§10.2.8.2 para H.2.d`).
- **How it works**:
  1. Reuses the walkable grid from Step 5 (floor polygon, columns, partitions, and blocking furniture at `0.25 m`; `0.5 m` for venue footprints larger than `1,600 m²`).
  2. Thins the free floor to a one-cell skeleton; each skeleton endpoint is the tip of a pocket.
  3. A cell counts as an opening when its free half-width exceeds `2.5 m` (it is a room, not a passage) or when it lies within `1.5 m` of a designated exit. One multi-source shortest-path search from all opening cells gives every tip its pocket depth.
  4. Tips in passages narrower than `0.7 m` are ignored (furniture slivers are not walkable routes); findings within `2 m` of each other are one pocket.
- **Outcome**:
  - Any pocket `> 6.0 m` deep: **Critical breach** pinned at the tip (warning if the rule row is configured as recommended).
  - No pocket deeper than the limit: **Pass**.
  - No designated exit door, or the rule is not configured: **Needs Verification**.
  - Multi-room layouts: **Not Assessed** (room-level dead ends need per-space assessment).

### Step 8 — Number of Exits
- **What it checks**: Counts designated exterior exit/entrance doors (internal doors are excluded).
- **Thresholds** (`§10.2.8.2 para B & §10.2.5.2 para G`):
  - `1–500` occupants: requires at least **2** exits.
  - `501–1,000` occupants: requires at least **3** exits.
  - `1,001+` occupants: requires at least **4** exits.
- **Outcome**: Fewer exits than required = **Critical breach**. Headcount `≤ 0` = **Needs Verification**. Multi-room = **Not Assessed**.

### Step 9 — Exit Separation
- **What it checks**: Measures the straight-line distance between the **nearest edges** of the two farthest designated exit openings (`§10.2.5.2 para H.4.b–e`) and compares it against the overall diagonal of the usable floor area.
- **Thresholds**:
  - `< 1/3 diagonal`: **Critical breach**.
  - `1/3 diagonal` to `< 1/2 diagonal`: **Advisory warning** (satisfies sprinklered buildings, requires verification of approved, supervised automatic fire suppression).
  - `≥ 1/2 diagonal`: **Pass**.
  - Fewer than 2 exits: **Needs Verification**. Multi-room: **Not Assessed**.

### Step 10 — Seating Row Spacing
- **What it checks**: Groups seat items in the same room into horizontal rows and measures the clear front-to-back aisle accessway between consecutive rows (`§10.2.8.2 para H.1.a`).
- **Which assets are seats**: The Admin's **Simulation behavior** (`Asset_BehaviorRules`) is authoritative. An asset with the `seating` role, declared `seats`, or no behavior rules but a chair/seat/bench/pew/sofa/couch/armchair/settee/stool name is a seat. An explicit `barrier`, `queue`, `dwell`, or `attract` role is not a seat. Tables that declare seats keep their seats around them and remain on the `1.12 m` aisle rule of Step 2, not the seat-row accessway.
- **Rows**: Footprints are normalised for 0°/90°/180°/270° rotation, then grouped by footprint centre within `0.25 m`. The gap is measured from one row's bottom edge to the next row's top edge.
- **Outcome**: Any positive clear gap `< 0.305 m` (`305 mm`) emits an **advisory warning** pinned at the horizontal midpoint between the two rows. VenFlo evaluates only the 305 mm base dimension; the `+7.6 mm` per seat over 14 (up to 560 mm) is not implemented in v1.

### Step 11 — Egress Capacity & Exit Distribution (`d4`)
- **What it checks**: Verifies combined clear exit width at `5.0 mm/person` (`§10.2.5.2 para C Table 1`), that the widest/main exit accommodates at least `1/2` of the occupant load (`§10.2.8.2 para C.1`), and that remaining exits combined accommodate at least `2/3` (`§10.2.8.2 para C.2`).
- **Outcome**: Any shortfall emits a **critical breach**. Missing headcount (`0`) reports **Needs Verification**.

### Step 12 — Exit Door Swing Direction (`d5`)
- **What it checks**: Inspects each designated exit/entrance door's `swing` attribute (`§10.2.5.3 para B.1`).
- **Outcome**: Any door marked `inward` when serving `≥ 50` persons emits a **critical breach**; doors missing swing metadata report **Needs Verification**.

### Step 13 — Occupancy & Area Fire Protection Triggers (`d6`)
- **What it checks**: Evaluates statutory MEP triggers based on `occupancy` and `floor_area`:
  - `≥ 150` occupants: automatic sprinklers if bar with live entertainment, dance hall, discotheque, or festival seating (`§10.2.8.8 para E.1`).
  - `> 300` occupants: automatic FDAS (`§10.2.8.8 para D.1`) and approved, supervised automatic sprinklers (`§10.2.8.8 para E.2`).
  - `> 1,394 m²`: automatic sprinklers for exhibition/display spaces (`§10.2.8.15 para C`).
  - `> 1,000` occupants: wet standpipes (`§10.2.6.8 para B.1`).
- **Outcome**: Reports **Needs Verification** listing each triggered requirement and surfaces them in the Preliminary RA 9514 Audit PDF.

---

## 4. Space Syntax Analysis (Advisory Metrics)

Alongside the statutory checks, the engine computes spatial visibility and connectivity metrics over the walkable floor:
- **Exit Sightline Visibility (%)**: Percentage of walkable floor area that has an unobstructed straight line of sight to at least one designated exit.
- **Spatial Integration (%)**: How topologically close and well-connected the walkable space is to exits, penalizing tight, pinched corridors.
- **Isolated Pockets (%)**: Percentage of walkable floor that is either unreachable or tightly pinched (two or fewer open neighbors).

---

## 5. Scoring, Persistence & Manual Resolution

1. **Score Formula**:
   - `Score = max(0, 100 − (Critical Count × 15 + Warning Count × 5))`
   - If any check is **Not Assessed** (incomplete), the score is withheld until the missing prerequisite is provided.
2. **Overall Status**:
   - **Violation**: At least one critical breach exists.
   - **Warning**: No critical breaches, but at least one advisory warning or incomplete assessment.
   - **Safe**: Zero breaches, zero warnings, and all checks assessed.
3. **Concurrency & Version History**:
   - Running a check locks the project record so simultaneous checks cannot overwrite each other, replaces the stored violation set, updates the project's safety score, and records a version history snapshot whenever the layout or score changes.
4. **Manual "Mark as Resolved"**:
   - Marking an individual violation as resolved hides its pin/card and immediately recalculates the project's stored safety score from the remaining active violations. However, because the underlying geometry did not change, the next full check will re-evaluate the layout from scratch.

---

## 6. Interactive Inspection & Remediation Tools

1. **Real-Time Auditor**:
   - When enabled (persisted per user account), dragging an asset or door automatically schedules a debounced background re-check after editing settles.
2. **Validate Path Clearances**:
   - Filters the floor plan to highlight only **Exit Width**, **Aisle Width**, and **Exit Clearance** findings and summarizes whether walkways and doorways are clear.
3. **Trace Egress Travel Distance**:
   - Draws the smoothed longest walking path from the farthest floor point to the nearest exit, along with any narrow pinch-point or unreachable-area markers.
4. **Auto-Resolve (3-Tier Planner)**:
   - **Tier 1 — Layout Changes (checked by default)**: Moves offending furniture/structures on a `0.25 m` grid nearest-first (up to 3 passes, worst offenders first) to clear aisles and exit zones while preferring positions outside primary exit sightlines. Also relocates obstructing extinguishers and adds extinguishers at worst-covered safe wall spots (without blocking doorways, approaches, or inward door swings).
   - **Tier 2 — Venue Changes (unchecked by default)**: Proposes widening narrow doors, adding a new exit on the longest clear wall run furthest from existing exits, or sliding an exit along its wall to improve separation. Applying these asserts that the real building has those features.
   - **Tier 3 — Event Changes (unchecked by default)**: Proposes reducing expected headcount to the code maximum.
   - Every toggle re-runs the real rule engine to show the exact resulting score (never an estimate), and applying generates a complete one-click **Undo** sequence.
5. **Fire Code Q&A Assistant**:
   - Evaluates the live layout and rules, retrieves relevant fire code reference articles, and enforces strict guardrails so answers only cite verified measurements and never claim official BFP approval.
6. **Preliminary RA 9514 PDF Report**:
   - Runs a fresh evaluation and exports a structured report containing the pre-inspection disclaimer, project details, score and Space Syntax summary, occupant-load math, per-exit width table (`PASS` / `WARN` / `FAIL`), rule-by-rule table, itemized findings with coordinates and citations, baseline assumptions, and items requiring physical BFP field inspection.
