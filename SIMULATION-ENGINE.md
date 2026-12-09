# VenFlo Simulation Engine (Module 5 — Flow Analytics & Simulation)

Deterministic, rule-based crowd simulation. The builtin model uses no RNG;
JuPedSim uses a fixed seed for initial placement. Identical inputs in the same
dependency environment produce repeatable outputs, so runs are explainable
(consistent with the project's "Balanced Integration" and rule-based-engine philosophy).

The production integrity contract is `venflo-sfm-9`. See
[SIMULATION-RELIABILITY.md](SIMULATION-RELIABILITY.md) for the SimulateItNow
review, implemented safeguards, and the empirical calibration still required.

> **Shipped scenarios (2026-12-08):** the product exposes Arrival & Settling and
> Evacuation. JuPedSim runs Arrival with its collision-free speed model V2
> (personal space in queues) and Evacuation with the Social Force Model. The
> Circulation & Activity / Disperse sections later in this document describe the
> earlier four-scenario design and are historical, not current behaviour.

**Engines** (auto-selected by `backend/app/simulation/router.py`):

| Engine | File | Notes |
|---|---|---|
| **JuPedSim** (primary) | `engine_jupedsim.py` | From FZ Jülich — LGPLv3, pip-installable. Approaching/queueing uses `CollisionFreeSpeedModelV2`; evacuation uses the Social Force Model (Helbing & Molnár 1995, DOI 10.1038/35035023). `"engine": "jupedsim-1.4.2"` in every payload (version as installed). |
| **Builtin SFM-lite** (fallback) | `engine.py` | Hand-rolled SFM-lite (below), hard-walled, deterministic, with a hard pedestrian body-spacing projection. Used when the JuPedSim wheel is unavailable or a jupedsim run raises; `"engine": "builtin-sfm"`. |

Both engines implement the identical `run_simulation(inputs, config) -> dict`
contract. `engine_model` is `collision-free-speed-v2` for Arrival and
`social-force-model` for Evacuation in JuPedSim; the builtin reports
`social-force-model`. Engine runs are offloaded to a worker thread
(`anyio.to_thread`) so the FastAPI event loop stays free.

## Scenario model (Sim_EventPhase)

`Sim_EventPhase` stores one of four canonical scenarios verbatim.
`Sim_ZoneDistribution` is **always** a destination/participation split of the
occupants, never an origin split — origins come from the seating plan (Arrival is
the exception: everyone streams in through the entrance).

| Scenario | Distribution keys | Behavior |
|---|---|---|
| `Arrival & Settling` | not consumed (`queue` accepted; empty allowed) | Attendees stream in through the entrance one at a time (0.12 s per attendee - see Engines), join the shortest check-in line (nearest desk on a tie), and take **their own seat** once served. When a line is full the overflow waits in a **dispersed holding area around the desk it chose** and retries as slots free instead of pressing in. With no check-in asset in the layout, nobody queues: the unseated step aside to the post point and stand it out. |
| `Circulation & Activity` | `{food, booth, stage, comfort, exit, seated}` | Occupants start seated; each share does exactly one thing. `food` queues at the nearest buffet and returns to its own seat; `booth` tours the exhibition (nearest booth first, then a co-prime stride, holding `dwell_s` at every stop) and returns to its own seat; `stage` gathers at the nearest stage; `comfort` walks to the comfort room; `exit` leaves through the nearest door (a casual leaving, no RSET); `seated` sits the transition out. |
| `Disperse` | `{exit, stay}` | Casual end-of-event leaving: the `exit` share walks out through the nearest door; `stay` sits it out. No RSET — nothing was evacuated under threat. |
| `Evacuation` | `{exit, stay}` | The `exit` share evacuates past the nearest door; `stay` sits it out and is reported as `seated_static_count`. Complete evacuation travel time is populated only if all requested occupants exit and the run passes integrity checks. Full RSET is not measured. |

### Event Config (new runs)

The web and mobile forms ask for a population of 1–600 people and the inputs that
affect the selected scenario. Runs above 600 people are rejected rather than
silently truncated. The project occupancy is shown as an estimate; a smaller
trial must be identified as such and does not represent the full event.

| Scenario | Basic inputs | Engine interpretation |
| --- | --- | --- |
| Arrival & Settling | People; arrival period | People enter evenly over the period, then visit check-in or seats. |
| Circulation & Activity | People; a visitor count for each group of placed destination assets | Service and gathering visitors go to the nearest point in their group; browsing visitors tour the group's stops. The remainder stays at a seat or standing position. |
| Disperse | People; count leaving; departure period | Departures begin evenly over the period. Zero means a simultaneous start. |
| Evacuation | People; assumed pre-movement delay | All people are instructed to leave. No stay share is inserted by default. |

Advanced calibration accepts desired walking speed in m/s (default 1.3, range
0.3–2.2); playback speed does not affect physics. The run time limit is at least
five minutes and extends to 300 seconds after the latest scheduled arrival,
departure, or movement release, up to 30 minutes. A user-supplied evacuation
delay is a uniform assumed delay, not observed detection or alarm time. The
reported `last_exit_time` includes that delay; complete
`evacuation_travel_time` excludes it. Full RSET and ASET remain unmeasured.
Legacy API requests, distributions, multipliers, and anchor overrides remain
readable, and the full effective config is included in run provenance.

Web playback starts with an empty crowd. Run prepares the recording and a
separate `prepared_frame` of starting positions, then waits for Play. Arrival's
prepared view shows planned entrance positions; attendees enter over the
configured period during playback. `frame_times` stores each recorded sample's
actual simulated time, including adaptive sampling intervals. Short stationary
runs still return a frame. The preparation bar is indeterminate; an unresponsive
web request ends with a timeout message after three minutes.

For browser diagnostics, open the simulation page and use the Console filter
`[VenFlo Simulation]`. The page records setup, request errors and timing,
solver and quality information, frame summaries, canvas measurements, and
playback events. `window.VenFloSimulationDebug.report()` returns a JSON report
with up to 500 recent events; `window.VenFloSimulationDebug.fullRecording()`
returns the current run's full playback data when a detailed trajectory is
needed. These are kept in the browser session and do not record authorization
headers or tokens. The report can contain project layout and asset details.

The run-request router accepts only a scenario's own keys plus the legacy `seated`
synonym of `stay`; a non-empty distribution must total 100 ± 1. An unknown phase
name is rejected with a 400. Direct engine calls resolve unknown/blank phases to
`Evacuation` (the safe default) and ignore any distribution keys the scenario does
not consume.

**Legacy aliases.** Rework runs and old clients used conference phase names. They
are read-time aliases, so old runs keep resolving to the scenario that replaced
them; only the canonical name is ever stored or reported:

| Stored/legacy phase | Resolves to |
|---|---|
| `Registration` | `Arrival & Settling` |
| `Lunch Break` | `Circulation & Activity` |
| `Keynote Rush` | `Circulation & Activity` |
| `Event Close` | `Evacuation` |

Pre-rework runs stored `{food, comfort, exit}` for every phase. In the exit
scenarios those keys encoded *origins*, so they route through the canonical
buckets with 100% participation — the honest reproduction of what those runs
actually simulated. The legacy `seated` key reads as `stay` wherever `stay` is
the canonical stay-put key (`Lunch Break`/`Keynote Rush` runs keep `seated` as
their real residual key because `Circulation & Activity` declares it).

## Asset identity → activity roles (Asset_BehaviorRules)

`Asset_BehaviorRules` (KB Table 10, TEXT holding JSON) is normalized by
`parse_behavior_rules` into the engine's role model:

| Value | Normalized to | Meaning |
|---|---|---|
| `{"seats": 10, "seat_radius": 0.55}` | `seating` | 10 seat points ringing the asset footprint, 0.55 m outside it |
| `{"type": "queue", "zone": "registration", "service_s": 10}` | role `queue` | a service point occupants line up at; `zone` is `registration` or `food` |
| `{"type": "dwell", "zone": "booth", "dwell_s": 120}` | role `dwell` | a browsing booth; visitors hold `dwell_s` at each stop; `zone` is `booth` |
| `{"type": "attract", "zone": "stage"}` | role `attract` | a gathering point; `zone` is `stage` |
| `{"type": "barrier"}` | `barrier` | obstacle only |
| `{"type": "booth", "dwell_s": 120}` (legacy) | role `dwell`, zone `booth` | the pre-022 spelling of a browsing booth |

Parsing rules:

- **An explicit role type wins.** An admin who marks a table as a barrier keeps it
  a barrier. A `queue`/`dwell`/`attract` role paired with a zone it cannot claim
  (`queue` → registration|food, `dwell` → booth, `attract` → stage) is discarded
  and the asset re-classifies by name, so a placement can never carry a role no
  anchor could serve. A role rule with no zone is classified by name too.
- **Name-keyword fallback.** Only an unrecognized type or no explicit type
  falls back to keywords matched case-insensitively against the asset name.
  An explicit `barrier` always remains an obstacle, even when its name matches
  an activity. The shipped catalog has explicit activity roles after migration
  022; older unconfigured rows keep the legacy inference:
  `registration|reception|check-in` → queue/registration;
  `buffet|food|catering|canteen` → queue/food;
  `stage|platform` → attract/stage; `booth|exhibit` → dwell/booth.
- **Seating.** Declared `seats` (capped at 40 per asset) or an `N-seater` name
  (e.g. `Round Table (10-seater)`) makes the asset `seating` — exactly as the
  module behaved before it grew a role concept. A role consumes the asset's
  identity, so declared seats are not consumed by a queue/dwell/attract asset.
- **Admin validation.** New assets default to explicit `barrier`. The admin
  editor offers seating, service queue, browsing, stage gathering, and a legacy
  name-based option. The API rejects unknown explicit types, invalid role/zone
  pairs, seating without seats, and obstacles that also declare seats. Existing
  unconfigured assets can still be read through the legacy inference.
- **Clamps.** `service_s` 1–120 s (defaults: registration 10 s, food 12 s);
  `dwell_s` 10–1800 s (default 120 s); `seat_radius` 0.2–2.0 m.

**Migration 022** (`backend/migrations/022_asset_simulation_roles.sql`) gives the
shipped catalog explicit roles, guarded on the exact legacy seed value so admin
edits are never overwritten:

| Catalog asset | New value |
|---|---|
| Registration Desk | `{"type": "queue", "zone": "registration", "service_s": 10}` |
| Buffet Station | `{"type": "queue", "zone": "food", "service_s": 12}` |
| Stage Platform (Small/Large) | `{"type": "attract", "zone": "stage"}` |
| Exhibition Booth (3x3m) | `{"type": "dwell", "zone": "booth", "dwell_s": 120}` |

**Multiple activity assets split the crowd deterministically.** Food, stage and
booth destinations use the nearest anchor measured from the occupant's origin
(spawn point, or seat for booth tours), with ties on the earliest placement.
Registration is load-balanced: each attendee joins the check-in line with the
fewest already assigned guests, and the nearest tail breaks a tie, so two desks
share the crowd instead of sending everyone to the first desk. Holding spots are
per desk, so overflow waits beside the desk it chose. Booth tours start at the
nearest booth and stride through the hall with a step co-prime to the booth count
(7, increased until co-prime), so every booth is visited exactly once and
consecutive visitors spread across the exhibition.

## Destination resolution (anchors, overrides, provenance)

`resolve_zone_anchors` resolves every activity zone through the same priority
chain in both engines:

1. **Placed assets** — each matching placement contributes one anchor at its
   centre, in placement order. Several buffets therefore yield several food
   anchors (the zone is the union of them). Zones: `food`, `registration`,
   `stage`, `booth` from roles; `comfort` is a facility and never an asset.
2. **Planner override** — a `Sim_SpawnPoints` entry
   `{"zone": "...", "x": ..., "y": ...}` replaces the zone's **whole anchor list**
   with that single point (`zone_sources` reports `override`).
3. **Geometric fallback** — used only when neither asset nor override exists:
   `registration` = entrance door centre, `food` = (0.8·W, 0.2·H),
   `stage` = (0.5·W, 0.25·H), `comfort` = (0.2·W, 0.85·H),
   `booth` = (0.5·W, 0.5·H).

Exit doors are every door typed `exit` **or** `entrance` (most people leave the
way they came in); a venue with neither falls back to all doors. Exit anchors are
door centre coordinates.

The run payload carries the resolver's provenance so the UI can qualify a result:

- `zone_anchors` — the primary point per zone plus every exit centre.
- `zone_sources` — per zone: `asset`, `override`, `fallback`, or `none` for
  activities the scenario never consumes (even when assets for them are placed).
- `zone_assets` — every asset-derived anchor per zone. This is layout
  information, not a participation claim.

The capabilities endpoint (`GET /simulation/projects/{id}/capabilities`) uses the
same resolver, so the run-setup UI's markers can never disagree with where a run
sends people. It also returns `asset_effects`: each placed asset's effective
role, the scenarios that can use its activity, and a plain-language description
of its physical and activity effects. Every placement footprint obstructs
walking in every scenario, even when its activity is irrelevant to that phase.
The scenario setup displays this per-placement list. Asset-gated activities (`food`, `booth`, `stage`) are unavailable
when their source is `fallback`; a run that still gives such a zone a non-zero
share gets a caveat in the completion notification and the export ("no booth
asset placed — the booth zone used the default position"). Reopened analytics
carry `zone_sources`/`zone_assets` too, so the caveat survives a page reload.

**Dynamic primary zone.** The bottleneck and peak-crowd metrics watch one zone
per scenario: `registration` for Arrival, `exit` for Disperse/Evacuation. For
`Circulation & Activity` there is no single destination, so the largest
participant bucket leads — checked in the fixed order `booth`, `stage`, `food`,
`comfort`, ties to the earlier key — and with no activity bucket active (everyone
seated) the exits are the fallback watch zone.

**Booth tours count as reached at the first dwell completion.** A visitor holds
`dwell_s` inside a booth's arrival radius before moving on; the moment its first
dwell completes the visitor is "reached" (`arrived_at`), even when the remaining
stops are cut off by the 5-minute cap. The later stops only enrich the heatmap.

## Occupant state: seated vs. walking

Every occupant is either **seated** or **walking**, and the two are counted
differently:

| | Seated occupant | Walking occupant |
|---|---|---|
| Physics | excluded (builtin: dropped from the spatial hash; jupedsim: never added to / removed from the C++ core) | full SFM |
| Heatmap + bottleneck + `Far_MaxCrowdCount` | **not counted** | counted |
| Playback frames | drawn, clustered at the tables | drawn |
| Occupant load (RA 9514) | **counted** | counted |
| `crowd_reach_percent` / `Far_AvgTimeToZone` | excluded when it took no part (`seated_static_count`) | counted |

**Where seats come from.** Seats are declared in `Asset_BehaviorRules` (see the
role table above) or by an `N-seater` asset name. `_seat_ring()` spaces N seat
points evenly around the rect perimeter, offset outward by `seat_radius`. Zero
RNG: the ring's starting offset is a fraction of the perimeter derived from the
rect origin through the same SQ2/SQ3 fractional sequence the spawn jitter uses,
and a rotated table turns its ring with it. Seats closer than
`SEAT_MIN_SPACING` (0.5 m) to an already-emitted seat are dropped, so an
over-wide `seat_radius` or shoulder-to-shoulder tables honestly *reduce
capacity* instead of producing a plan nobody can sit in. Seats landing inside
neighbouring furniture are projected to the nearest walkable point. Occupants
are matched to seats through a co-prime-stride permutation so buckets spread
across the whole seating plan instead of filling the first table.

An occupant walks to its own seat with a fixed 0.8 m arrival radius (a chair is
one specific point, not a zone — no growing radius, no crowd-join shortcut) and
snaps onto it; from then on it is static: it does not repel walkers and
accumulates no density, but it is drawn and counted in the occupant load.
Modelling seated people as static rather than as slow agents is a v1
simplification; both engines do it the same way, which is what keeps the shared
contract honest — jupedsim cannot hold a crowd motionless on its chairs without
SFM shoving them off.

**Overflow (standing occupants).** When occupancy exceeds seat capacity the
surplus stands. In the builtin engine the surplus takes the deterministic grid,
projected clear of the furniture (they used to spawn *inside* tables and get
shoved out on tick 1 — an artifact, not congestion). In the jupedsim adapter
the surplus comes from the seeded jupedsim packer with candidates that would
land on a seated occupant rejected, and a 0.35 m clearance from the geometry so
SFM's soft walls do not eject them. The surplus is reported as
`unseated_count`, a non-fatal finding in the same family as
`spawn_failed_count` and `ejected_count`.

## Arrival queue model (survey-informed defaults)

Service parameters are informed by the project's own **Event Attendees
Survey** (n = 46, KB appendix 32), which the manuscript cites as the source of
SFM behavioral parameters:

| Parameter | Value | Survey source |
|---|---|---|
| Registration service | 10 s/person | Q7 — dominant 5–15 min dwell in the registration area |
| Buffet service | 12 s/person | Q9 — dominant 5–15 min dwell at the food area |
| Queue length | 15 slots × 0.8 m | visible line; spacing exceeds the SFM repulsion equilibrium so the line doesn't jam |
| Balking | leave after 90 s approaching without joining, or 240 s waiting in line | Q15 — 67.4% *avoid long queues and take another route / come back later* |

- **Per-desk queues.** Arrival builds one queue per registration anchor, in
  placement order, each with its own service clock (the asset's `service_s`, or
  the 10 s survey default for an override/fallback anchor). An attendee joins
  the shortest line from where it activates, using the nearest tail only to
  break a tie. Circulation builds one queue per food
  anchor the same way. When the registration source is `fallback` (no check-in
  asset placed) there is no queue at all — the design says walk straight to
  seats, and the unseated step aside to the post point.
- **Queue geometry.** The line extends from the asset front along the cardinal
  axis with the longest clear run (so a desk against a wall queues along the
  wall, never into it). Served and balked attendees walk to **their own seat**;
  occupants with no seat step aside to the post point (2.5 m perpendicular to
  the line) and stay standing. Circulation's served/balked diners return to
  their own seat, and unseated diners go to the comfort room.
- **Staging spread.** Builtin attendees spawn jittered (spread 0.6 m) around the
  entrance and stream in on the 0.12 s-per-attendee activation (below). The
  jupedsim adapter stages up to 12 entry points in a 2×2 m box 1.6 m inside the
  entrance door and recycles them; an add-time proximity failure defers that
  attendee deterministically to a later tick.
- **Dispersed holding area.** Overflow that cannot take a queue slot waits at its
  own holding spot in a 1.5–4 m band around the desk whose line it is waiting for
  (0.5 m minimum spacing, rings packed nearest-first). When the band is full or blocked the scan
  continues on a fixed grid over the whole venue; a room too cramped even for the
  grid reuses the packed spots in order rather than crashing the run. A holding
  attendee retries the line once it has settled at its
  spot and a slot has freed; it never oscillates (a still-walking attendee keeps
  its place). The jupedsim adapter models the same behavior with a per-attendee
  holding waypoint and an admission gate: it switches the attendee into the
  native `QueueStage` only when that queue's targeting count is below 15, which
  prevents the mass switch a full queue cannot bounce back that used to crush the
  line against the desk.
- **Balking.** The 90 s / 240 s thresholds are per-attendee, spread ±40% by a
  deterministic multiplier derived from the occupant index (√5 fractional
  sequence, no RNG), so a crowd that starts waiting together stops waiting
  gradually instead of abandoning in one synchronized stampede. A balked
  attendee walks to its seat or post point; served times include the queue wait,
  so `Far_AvgTimeToZone` reflects realistic waiting. Attendees still in line when
  the 5-minute window closes are reported honestly as unfinished. Q14 (41.3%
  feel crowded once they "weave around people") is the cited basis for the Flow
  Analytics density-warning threshold.

**Fix result (the old "Registration open issue" is resolved).** The dispersed
holding area plus the admission gate removed the geometry ejections: on the
furnished validation room (registration desk + tables, 100 occupants) Arrival now
reaches **99.0% (jupedsim) / 98.0% (builtin)** with **0 ejected** in both
engines. Before the rework the same jupedsim run lost ~90 of 100 attendees
through the soft walls at ~10% reach.

## Engines

### Shared contract and selection

`router.py` prefers JuPedSim when the wheel imports, falls back to the builtin
when it does not, and also falls back on an operational solver failure.
Geometry errors reject the run instead of switching solvers. Both engines are
pure (plain dicts in/out, no DB or async I/O) and single-threaded:
spawn jitter uses √2/√3 fractional sequences, seat assignment and booth tours
use co-prime permutations, percentage splits use largest-remainder rounding, and
the jupedsim packer is seeded.

### Builtin SFM-lite engine (fallback)

Simplified Helbing & Molnár 1995 social force model, unit-mass agents
integrating three forces per tick:

```
F_des = (V0 · ê − v) / TAU                      motive force toward current waypoint
F_obs = Σ A_W · exp(−d / B_W) · n̂               wall/placement repulsion (d < R_W)
F_ped = Σ A_P · exp(−d_ij / B_P) · n̂_ij         pedestrian repulsion (d_ij < R_P)
v ← v + (F_des + F_obs + F_ped) · DT ;  |v| ≤ V_MAX ;  x ← x + v · DT
```

Walls are solid except at door openings (segments split at door spans); placement
rects get hard collision projection in addition to soft repulsion (rotation
included). Neighbor lookup uses a 1 m spatial hash (3×3 buckets).

| Parameter | Value | Meaning |
|---|---|---|
| `DT` | 0.1 s | tick |
| `MAX_STEPS` | 3000 | 5-min cap — evacuations: agents left inside are reported as "did not evacuate" (safety finding, not a bug) |
| `V0` | 1.3 m/s | desired walking speed (× user speed multiplier, clamped 0.25–3.0) |
| `TAU` | 0.5 s | relaxation time |
| `V_MAX_FACTOR` | 1.6 | speed clamp multiplier |
| `A_W, B_W, R_W` | 8.0 / 0.25 / 0.45 m | obstacle repulsion strength / falloff / range |
| `A_P, B_P, R_P` | 4.0 / 0.35 / 1.2 m | pedestrian repulsion strength / falloff / range |
| `ZONE_RADIUS` | 3.0 m | base arrival radius |
| `ZONE_CROWD_RADIUS` | 6.0 m | crowd footprint: arrival-radius cap, crowd-join gate, and metric counting radius |
| `CELL` | 1.0 m | heatmap cell |
| `RECORD_STRIDE` | 5 ticks | playback frame every 0.5 s of sim time |
| `MAX_AGENTS` | 600 | hard cap derived from `Proj_Occupancy` |

**Anti-jam rules (documented for the defense):**

- **Crowd-join**: arriving within 1.2 m of someone already settled in the same
  zone (within 6 m of the zone's anchors) counts as arriving — realistic for
  dense gatherings.
- **Growing arrival radius**: 3 m → 6 m over 20 s of waiting (`ARRIVAL_GROWTH`
  0.015 m/tick) — packed zones jam at a repulsion equilibrium just outside the
  zone edge, so a fixed radius would stall the last arrivals indefinitely.
- **Forced completion**: non-evacuation phases force-complete agents jammed for
  150+ s (people do reach the buffet). *Evacuation is exempt* — exit doors must
  be physically crossed so RSET stays honest. Joined queue agents are exempt too
  (waiting in line is their purpose; the balk clocks own them), and so is an
  agent holding a booth dwell (it is doing exactly what it was told).

### JuPedSim adapter

Wraps JuPedSim (Forschungszentrum Jülich) behind the same contract:

- **Per-phase models inside JuPedSim.** Arrival & Settling uses
  `CollisionFreeSpeedModelV2`, a collision-aware velocity model with per-agent
  radius/time-gap and repulsion parameters; it preserves personal space in
  queues. Evacuation uses `SocialForceModel` (Helbing &
  Molnár 1995), matching the paper's evacuation model and its direct-driver
  validation. Both remain the same JuPedSim engine.
- **Internal dt** 0.02 s for the Arrival CFM and 0.01 s for Evacuation SFM;
  frames are emitted every 0.2 s of sim time, the same playback stride as the
  builtin.
- **No softened SFM body force on Arrival.** The previous Arrival SFM used
  `body_force=8000` to survive packed queues; that soft contact allowed visible
  body overlap. The collision-free model replaces it for Arrival. Evacuation
  keeps the published SFM defaults so its results stay comparable with earlier
  runs and the direct-driver validation suite.
- **Archived Stored data caveat:** the run payload records the phase model in
  `engine_model` and `reproducibility.parameters.agent_model`; a run is not
  comparable across models even when the layout and population are identical.
- **Exit stages** are 0.3 m-deep boxes floating just inside each door opening
  (jupedsim requires exits fully inside the walkable area — flush or straddling
  stages fail).
  Obstacles between a stage and the physical doorway restrict its usable
  segments. Segments below the model's 0.5 m body diameter are excluded; blocked
  doors are reported and other usable exits are selected. No usable exit, or
  an obstructed entrance in an Arrival run, produces a layout error instead of
  a solver fallback. JuPedSim's native stage removal confirms exits; the former
  one-metre proximity shortcut is removed.
- **Zone anchors** are projected to the nearest walkable point for waypoint
  routing, but the output `zone_anchors` stays unprojected for frontend-marker
  parity with the builtin engine.
- **Seating parity**: seated occupants are never handed to the C++ core (and are
  removed the moment they sit back down); their fixed positions are appended to
  every recorded frame so playback shows them while physics/density see walkers
  only.
- **Native `QueueStage`** for Arrival and Circulation food queues, with the
  holding-area retry and admission gate described above. Booth dwell is enforced
  by the adapter's tracker (jupedsim has no per-stage dwell clock); tour stages
  are added with no transitions and the tracker switches the agent to the next
  stop.
- **Streaming parity**: Arrival streams occupant `i` at tick `int(i * 1.2)` —
  the builtin's literal formula, in both engines. At `DT = 0.1 s` that is
  **0.12 s per attendee** (~8.3 attendees/s): read `int(i * 1.2)` as a *tick
  count*, not seconds (it is emphatically **not** a 1.2 s stagger).
- **Ejection handling**: SFM's walls are soft; under extreme crowd pressure
  jupedsim can push an agent through the geometry boundary and raise. That is a
  **failure of the run**, not an outcome: the agent is marked `ejected`, removed,
  excluded from every success metric, and counted as not reached. If no agent
  can be recovered the run ends at the cap-equivalent tick. `spawn_failed_count`
  reports intended participants the model never placed.

## Metrics and run integrity (FlowAnalyticsReport)

### Run integrity

Ejected agents used to be marked as having *arrived*, which fed straight into
`crowd_reach_percent` — historically 37 of 49 stored runs reported exactly
**100.0%** crowd reach, including a 250-agent run in which 168 agents were
ejected in the first seconds and `avg_time_to_zone` came out at 2.42 s, a
physically impossible figure for crossing a 20 m room. Ejected agents are now
tracked separately and counted as *not reached* (the conservative reading for a
safety tool).

Every payload carries the run's own caveats:

| Field | Meaning |
|---|---|
| `requested_occupancy` | occupants the project asked to simulate |
| `agent_count` | occupants actually in the room (walking + seated) |
| `occupant_load` | same head count, named for the RA 9514 / occupancy reading: seated occupants count here even though they never count toward density |
| `seat_capacity` | seats the placed assets declare, after the min-spacing filter |
| `unseated_count` | occupants with no seat — simulated standing, not an error |
| `seated_static_count` | occupants that took no part in this phase (for Evacuation: did not evacuate) |
| `participant_count` | occupants that took part — the denominator of `crowd_reach_percent` |
| `spawn_failed_count` | agents never placed (minimum-spacing constraint, or never streamed in before the cap); structurally 0 in the builtin engine |
| `ejected_count` | agents lost through the geometry — simulation failures, excluded from success metrics and counted as not reached; structurally 0 in the builtin engine |

A run where these are non-zero is reported as such in the completion
notification (warning severity for true run problems, an informational note for
ordinary seating/fallback findings) and in the CSV/PDF export rather than
presented as a clean result. A high `ejected_count` means the scenario is not
physically simulable at those parameters and the result should not be trusted.

### Metrics

| Metric | Column | Definition |
|---|---|---|
| Complete evacuation travel | payload `evacuation_travel_time` | last exit time only when all requested occupants exit and run integrity permits a complete result. Otherwise NULL; `last_exit_time` retains the partial observation. |
| RSET | `Far_Rset` | NULL: detection, alarm and pre-movement are not modelled. Travel alone is not full RSET. |
| ASET | `Far_Aset` | NULL, `aset_model: "not-modelled"`. The old floor-area placeholder has been removed. No fire/smoke/tenability model is connected. |
| Avg time to zone | `Far_AvgTimeToZone` | mean completion time (`arrived_at`) of agents that finished their assigned journey; includes queue waiting |
| Crowd reach % | `Far_CrowdReachPercent` | `100 · finished / participants`, where *finished* = completed the destination the distribution assigned (arrival, exit crossing, or first booth dwell). Occupants that sat the phase out are neither successes nor failures (`seated_static_count`); ejected agents count as not reached. |
| Max crowd count | `Far_MaxCrowdCount` | peak **walking** agents within 6 m of the primary zone's anchors (any exit centre when the primary zone is `exit`), checked every tick |
| Nearest exit dist | `Far_NearestExitDist` | mean straight-line spawn→nearest-exit distance |
| Bottleneck | `Far_Bottleneck` | `{cell, count, zone, step}` — highest simultaneous 1 m² cell occupancy (walkers) |

### Charts, heatmap and per-minute zones

- **Per-minute series** = crowd snapshots every 5 s of sim time carrying the
  walking crowd (`active`), the seated head count (`seated`), and per-zone counts
  of walkers only for `food`, `comfort`, `registration`, `stage`, `booth` and
  `exit`. Zones are inclusive of the rework: `booth` is a first-class series (the
  web charts and the CSV export label it explicitly). Membership is proximity
  (≤ 6 m) to **any** anchor of the zone — several buffets are one `food` zone —
  falling back to the primary anchor when no asset anchors it; an occupant counts
  in the first activity zone it matches (fixed `ACTIVITY_ZONES` order: food,
  comfort, registration, stage, booth) and exits are counted separately.
- **Heatmap** = time-averaged density per 1 m² cell over **walking** agents
  only, normalized for the frontend ramp.
- **Playback** = flat `[x1,y1,x2,y2,...]` frames every 0.5 s; seated occupants
  are drawn (appended at the tail of each frame), walkers accumulate density.
  The record stride doubles automatically past a 400,000-number budget so a
  stuck run cannot blow up the payload.

**Zone-fallback caveats.** Asset-gated zones (`food`, `booth`, `stage`) can run
on their geometric fallback when the layout places no asset for them. The
capabilities endpoint marks such sliders unavailable; a run that still assigns
them a non-zero share carries `zone_sources: {zone: "fallback"}` and a caveat in
the completion notification and export, so the fraction that "went to the
buffet" is never silently read as asset-driven.

## Validation (defense evidence — `backend/validation/`)

*Results are committed under `backend/validation/output/` (`*.json` / `*.md`) so
the figures below can be checked against the repo. The multi-megabyte trajectory
`.sqlite` files stay untracked — re-run the scripts to regenerate them.
`run_rimea.py` and `run_wuppertal.py` drive jupedsim directly and never touch
`app/simulation/`, so their results are unchanged by the asset-driven rework
(Disperse/Evacuation keep the published SFM defaults on purpose).*

- **RiMEA Test 6 (corner)**: 20/20 agents exit a 90° corner (exit times
  10.08–24.56 s, median 17.82 s) — PASS.
- **RiMEA Test 12 (double bottleneck)**: 150/150 exit; the jam forms at the
  FIRST bottleneck only (mean density 0.999 vs 0.723 pedestrians/m²) — PASS.
- **Wuppertal 2018 bottleneck (DOI 10.34735/ped.2018.1)**: simulation
  evacuation time **69.04 s vs experiment 66.24 s** (4.2% deviation), N-t flow
  curve RMSE 2.27 pedestrians.
- **Determinism**: `validation/verify_determinism.py` runs four scenarios —
  `Arrival & Settling` (furnished desk + tables), `Circulation & Activity`
  (buffets + booths + stage), `Evacuation`, and a `legacy-alias` run where a
  pre-fix `Lunch Break` `{food, comfort, exit}` payload must reproduce
  `Circulation & Activity` fed the mapped keys — twice per engine. Both engines
  are byte-identical across repeats (metrics, playback frames, heatmap) and the
  alias matches its canonical run in both. Committed: `output/determinism.json`.
- **Seating / scenario semantics**: `validation/verify_seating.py` — all 12
  canonical distribution cases match their UI promise in **both** engines
  (participation and destination counts; Arrival's distribution is inert), layout
  gating reports `asset` vs `fallback` sources, a scenario with no walkers
  produces an empty heatmap, seated occupants still hold the occupant load, a
  pure-booth tour reaches only after its first `dwell_s` completes (**62.06 s
  jupedsim / 63.64 s builtin** against a 60 s dwell), and the 80-seat plan is
  deterministic with 0.821 m minimum seat spacing and no seat inside furniture.
  Committed: `output/seating_model.json`.
- **Arrival run integrity (the old open issue, now fixed)**: on the furnished
  room that used to eject ~90 of 100 attendees under JuPedSim at ~10% reach,
  both engines complete with **0 ejected** and **99.0% (JuPedSim) / 98.0%
  (builtin)** crowd reach.

**Full RSET and ASET are not measured.** New runs expose movement time
separately. Historic placeholder values are suppressed on read and no
RSET-versus-ASET verdict is issued by the web UI or new exports.

## Performance

The web client submits `POST /simulation/projects/{id}/jobs` and receives a
job reference immediately (HTTP 202). A separate Python process calculates the
recording; the web page polls status, displays the measured stage and movement
counts, then downloads the recording and leaves playback paused at the prepared
positions. There is no three-minute limit on a single recording request.

Owner-only job endpoints:

| Endpoint | Purpose |
|---|---|
| `GET /projects/{id}/jobs/latest` | Reconnect to the latest job after navigation/refresh |
| `GET /projects/{id}/jobs/{job}` | Status, progress, diagnostics and saved run ID |
| `POST /projects/{id}/jobs/{job}/cancel` | Request termination; queued jobs cancel immediately |
| `GET /projects/{id}/jobs/{job}/result` | Full response after the recording has been persisted |

All paths have the `/simulation` prefix. Project ownership and the job's
submitting owner are checked on every status/result/cancel request. One active
job per project is admitted atomically through a local SQLite ledger. Duplicate
submissions return that job, including its original scenario and population.
Each API process runs at most one calculation at a time; further projects queue.
The legacy `POST /projects/{id}/runs` waits for this same bounded job and retains
its original HTTP 201 response format for existing clients.

The calculation has a 600-second **wall-clock** limit, separate from the configured
simulation horizon. Cancel/timeout kills and waits for the dedicated process;
partial calculations are not published as analytics. Saving a finished recording
is a brief non-cancellable stage to avoid ambiguous database commits. The run,
analytics and completion notification commit together. Worker shutdown marks
jobs interrupted; a 60-second API lease and worker watchdog bound orphaned work
after an abrupt API crash. A refresh reconnects to active work; an interrupted
job explains that a new run is required. Transient polling failures retry without
submitting another calculation.

Progress includes setup stages, engine/fallback information, simulation seconds,
the configured horizon, active/pending/exited/ejected counts, stage timing and
failures. The progress bar measures simulation time against its horizon, **not**
an estimated completion time; the run can finish earlier. The console export
`copy(window.VenFloSimulationDebug.report())` now includes this backend evidence.
Completed payloads also retain an `execution` section. Worker files and logs live
under `backend/storage/simulation/jobs/{job}/`; the SQLite ledger and job files
must share a persistent **local disk on one host**. This is not a distributed
queue: multiple hosts require a shared transactional queue/worker service.
Runtime job artifacts currently have no automatic retention policy.

Profiling the saved project-2/run-44 input (500 occupants, 58 seats, 30 placements)
identified startup packing as the main delay. JuPedSim 1.4.2's Python sampler
checks every obstacle ring for every candidate and retries at tighter spacing.
The adapter now evaluates the same seeded candidate stream and boundary-distance
constraints in vectorized GEOS operations with a local spatial hash. The seed,
retry budget, spacing sequence and physics parameters remain the same. Tests
compare candidate coordinates directly with the pinned JuPedSim sampler.

Measured locally on 2026-10-28:

- Standing placement alone: **158.913 s → 3.600 s** for the same 442 people.
- Whole stationary run: **4.202 s**, versus **136.336 s** in the supplied browser
  report (different runs/machine conditions; timings are observations, not an SLA).
- All **1,000 prepared coordinates exactly match** the saved 500-person recording.
- Evacuation replay: **27.596 s**, 588 frames, 152 exits, 339 geometry ejections,
  9 still inside at the simulated 300 s horizon. Quality is **invalid**, complete
  evacuation is false and complete evacuation travel time remains null. Faster
  calculation has not resolved this layout/model's numerical integrity problem.

Replay without database writes or notifications:

```powershell
cd backend
.\.venv\Scripts\python.exe validation/profile_simulation.py storage/simulation/run_44.json --placement-only
.\.venv\Scripts\python.exe validation/profile_simulation.py storage/simulation/run_44.json --verify-prepared
.\.venv\Scripts\python.exe validation/profile_simulation.py storage/simulation/run_44.json --scenario Evacuation
```

Add `--cprofile` for Python call timings. The saved input must exist locally;
runtime recordings are intentionally not committed. The direct-JuPedSim RiMEA
and Wuppertal drivers remain separate from this production adapter and these
runtime changes do not establish venue validation.
