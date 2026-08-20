# VenFlo Simulation Engine (Module 5 — Flow Analytics & Evacuation Simulation)

Deterministic, rule-based v1 crowd simulation. **No RNG, no ML** — identical inputs
always produce identical outputs, so every run is reproducible and explainable
(consistent with the project's "Balanced Integration" and rule-based-engine philosophy).

**Engines** (auto-selected by `backend/app/simulation/router.py`):

| Engine | File | Notes |
|---|---|---|
| **JuPedSim** (primary) | `engine_jupedsim.py` | Academically validated SFM (Helbing & Molnár 1995, DOI 10.1038/35035023) from FZ Jülich — LGPLv3, pip-installable. Runs when the wheel is available; `"engine": "jupedsim-1.4.2"` in every payload. |
| **Builtin SFM** (fallback) | `engine.py` | Hand-rolled SFM-lite (below). Used when the JuPedSim wheel is unavailable or the run fails; `"engine": "builtin-sfm"`. |

Both engines implement the identical `run_simulation(inputs, config) -> dict`
contract — the frontend and DB schema never see the difference. Engine runs are
offloaded to a worker thread (`anyio.to_thread`) so the FastAPI event loop
stays free.

**JuPedSim adapter notes:** internal dt 0.01 s (evacuations) / 0.02 s (crowd
phases); exit stages float just inside each door opening (verified requirement);
zone anchors project out of placement holes for waypoint routing; arrival
tracking with a growing radius + forced completion mirrors the builtin semantics;
SFM's soft walls are guarded by an out-of-bounds recovery handler.

## Occupant state: seated vs. walking (added 2026-08-20)

Every occupant is either **seated** or **walking**, and the two are counted
differently. Before this, every occupant was a walking particle for the whole
run and a 10-seat banquet table was a wall — so a 250-person Lunch Break
simulated 250 people walking at once, and every density figure and heatmap
hotspot was inflated by the ~80% of the room that should have been sitting.

**Where seats come from.** `Asset_BehaviorRules` (KB Table 10, TEXT,
*"Interaction/proximity rules for the solver"*) holds JSON:

| Value | Meaning |
|---|---|
| `{"seats": 10, "seat_radius": 0.55}` | seating: 10 seat points ringing the asset, 0.55 m outside its footprint |
| `{"type": "booth", "dwell_s": 120}` | exhibition booth. **v1: obstacle only** — `dwell_s` round-trips but no phase consumes it (the trade-exhibition browsing phase is not built) |
| `{"type": "barrier"}` | stage / desk / signage — obstacle only, as every placement used to be |

No rules? The loader falls back to an explicit `N-seater` in `Asset_Name` (the
shipped catalog names them that way), then to obstacle-only. A project whose
assets declare nothing therefore simulates exactly as it did before — see the
`unseated-legacy` scenario in `validation/verify_determinism.py`.

**Seat geometry.** `_seat_ring()` spaces N points evenly around the rect
perimeter, offset outward by `seat_radius`. Zero RNG: the ring's starting
offset is a fraction of the perimeter derived from the rect origin through the
same SQ2/SQ3 fractional sequence the spawn jitter uses. Seats closer than
`SEAT_MIN_SPACING` (0.5 m) to an already-emitted seat are dropped, so an
over-wide `seat_radius` or shoulder-to-shoulder tables honestly *reduce
capacity* instead of producing a plan nobody can sit in. Occupants are matched
to seats through a co-prime-stride permutation so the distribution's buckets
spread across the whole seating plan rather than filling the first table.

**What "seated" costs and buys.**

| | Seated occupant | Walking occupant |
|---|---|---|
| Physics | excluded (builtin: dropped from the spatial hash; jupedsim: never added to / removed from the C++ core) | full SFM |
| Heatmap + bottleneck + `Far_MaxCrowdCount` | **not counted** | counted |
| Playback frames | drawn, clustered at the tables | drawn |
| Occupant load (RA 9514) | **counted** | counted |
| `crowd_reach_percent` / `Far_AvgTimeToZone` | excluded when it never took part (`seated_static_count`) | counted |

Modelling seated people as static rather than as slow agents is a v1
simplification: they do not repel walkers. Both engines do it the same way,
which is what keeps the identical `run_simulation(inputs, config)` contract
honest — jupedsim cannot hold a crowd of agents motionless on their chairs
without SFM shoving them off.

**Overflow.** When occupancy exceeds seat capacity the surplus stands. In the
builtin engine they take the deterministic grid, projected clear of the
furniture (they used to spawn *inside* tables and get shoved out on tick 1 — an
artifact, not congestion). In the jupedsim adapter they come from the seeded
packer with candidates that would land on a seated occupant rejected; without
that rejection the add-time nudge walks them into the furniture and SFM ejects
them (45 of 100 in a furnished 20x15 m test room). The surplus is reported as
`unseated_count`, a non-fatal finding in the same family as
`spawn_failed_count` and `ejected_count`.

## Sim_ZoneDistribution: a destination/participation split

The distribution is **always** a split of what occupants *do*. It never decides
where anybody starts — origins come from the seating plan. Its keys are
phase-specific, because one set of three sliders previously meant four
different things (ignored in Registration, destinations in Lunch Break,
*origins* in Keynote Rush and Event Close) with nothing in the UI to say so.

| Phase | Keys | Meaning |
|---|---|---|
| `Registration` | — | ignored; everyone queues at the desk, then takes a seat. The UI says so instead of showing a live-looking slider. |
| `Lunch Break` | `{food, comfort, exit}` | where each seated occupant goes. The food share queues at the buffet and returns to **its own seat**. |
| `Keynote Rush` | `{stage, seated}` | share that stands up and rushes the stage; the rest stay in their chairs. |
| `Event Close` | `{exit, seated}` | share that evacuates; the rest stay seated and are reported as **not evacuated** — a safety finding, not a bug. |

Runs stored before this change used `{food, comfort, exit}` for every phase. In
Keynote Rush and Event Close those keys encoded origins and the whole room took
part, so a legacy payload maps to 100% participation — the honest reproduction
of what those runs actually simulated. `Sim_ZoneDistribution` is still a
percentage split in a TEXT column; no schema change (Table 17/18 untouched).

## Hazard scenarios: fire and earthquake (added 2026-08-20)

A hazard is **configuration over this same engine**, never a second model.
Building `fire_engine.py` and `earthquake_engine.py` would double the
validation burden and neither would be as trustworthy as the one engine already
checked against RiMEA Tests 6 and 12 and Wuppertal 2018. `app/simulation/hazard.py`
supplies four levers and nothing else:

| Lever | Effect |
|---|---|
| `blocked_exits` | doors removed from the egress set. The geometry does not change — a fire-blocked door is still a hole in the wall, it just stops being somewhere anyone can leave through. |
| `speed_modifier` | scales the global speed multiplier: debris underfoot after a quake, smoke reducing visibility. |
| `pre_movement_seconds` | delay before anyone starts moving. |
| `shelter_seconds` | a period during which occupants do **not** evacuate. |

**RSET is reported in its parts.** Fire engineering defines RSET as detection +
alarm + pre-movement + travel. This engine measures travel only, so
`rset_travel`, `rset_delay` and their sum `rset` are all three in the payload —
a 60 s pre-movement allowance must never hide inside an 81 s number.

**The last exit cannot be blocked.** A room with no reachable exit produces no
information at all; "there is no way out" is a finding for the compliance
engine, not the crowd model. If a hazard would block every egress door the
blocks are dropped, and `blocked_ignored` records which ones — otherwise a
stored run would claim a scenario it never simulated.

**Earthquake — what this does and does not model.** During shaking the correct
behaviour is Drop, Cover, Hold On, not evacuation. Flowing agents toward doors
while the ground moves would simulate the wrong behaviour and produce a
confident-looking number for something this model cannot represent. So the
shaking period is a delay before egress begins, and the useful question during
it — "does everyone have sturdy cover within reach?" — is answered separately by
`cover_assessment()`, a geometric check in the same deterministic style as the
fire-extinguisher rule. It is **advisory**: RA 9514 is the Fire Code and
contains no clause on seismic cover, so it must never be presented alongside
cited fire-code findings as though it carried the same authority. Falling
debris, ceiling fixtures, structural response and collapse are **not modelled**
and no survivability verdict follows from any of it.

**Composition with the seated occupant model.** The two are orthogonal.
`speed_modifier` scales a multiplier only walkers consume, so seated and
`passive` occupants are untouched. `delay_seconds` is a pre-travel term added at
report time, while the seat model governs travel. `blocked_exits` removes
destinations, not geometry. And `seated_static_count` stays exactly what it was
— for an evacuation it is the "did not evacuate" finding, and a fire scenario
makes that reading matter more, not less.

Covered by `backend/tests/test_simulation_hazard.py` (18 cases). RiMEA and
Wuppertal run with no hazard and their figures are unchanged by any of this.

## Queue / line-up behavior (survey-calibrated)

Served and balked attendees now walk to **their own seat** rather than to a
shared post point (Registration) or to the comfort room (Lunch food share);
occupants with no seat still step aside to the post point and stay standing.

Registration and Lunch food zones form **single-file queues at the placed
asset** (native JuPedSim `QueueStage`; FIFO state machine in the builtin
fallback). Parameters are calibrated from the project's own **Event Attendees
Survey** (n = 46, KB appendix 32), which the manuscript cites as the source of
SFM behavioral parameters:

| Parameter | Value | Survey source |
|---|---|---|
| Registration service | 10 s/person | Q7 — dominant 5–15 min dwell in the registration area |
| Buffet service | 12 s/person | Q9 — dominant 5–15 min dwell at the food area |
| Queue length | 15 slots × 0.8 m | visible line; spacing exceeds the SFM repulsion equilibrium so the line doesn't jam |
| Balking | leave the line after 90 s without joining, or 240 s waiting | Q15 — 67.4% *avoid long queues and take another route / come back later* |

Queue geometry: the line extends from the asset front along the wall-aligned
axis with the longest clear run (so a desk against a wall queues along the
wall, never into it); served/balked agents walk to a post point 2.5 m
perpendicular (Registration) or on to the comfort room (Lunch). Served times
include the queue wait, so `Far_AvgTimeToZone` reflects realistic waiting.
Agents still in line when the 5-minute phase window closes are reported
honestly as unfinished. Q14 (41.3% feel crowded once they "weave around
people") is the cited basis for the Flow Analytics density-warning threshold.

## Validation (defense evidence — `backend/validation/`)

*Results are committed under `backend/validation/output/` (`*.json` / `*.md`)
so the figures below can be checked against the repo. The multi-megabyte
trajectory `.sqlite` files stay untracked — re-run the scripts to regenerate
them. All four results below were re-verified after the run-integrity change
above and are unchanged: that fix only affects runs whose physics actually
failed.*

- **RiMEA Test 6 (corner)**: 20/20 agents exit a 90° corner — PASS.
- **RiMEA Test 12 (double bottleneck)**: 150/150 exit; the jam forms at the
  FIRST bottleneck only (density 1.00 vs 0.72 p/m²) — PASS.
- **Wuppertal 2018 bottleneck (DOI 10.34735/ped.2018.1)**: simulation
  evacuation time **69.0 s vs experiment 66.2 s (4% deviation)**, N-t flow
  curve RMSE 2.3 pedestrians.
- **Seating model / slider semantics**: `validation/verify_seating.py` asserts,
  for both engines, that every phase's distribution does what the UI says
  (participation and destination counts match the promise), that a phase with
  no walkers produces an empty heatmap, that seated occupants still hold the
  occupant load, and that the seating plan is deterministic, non-overlapping
  and clear of the furniture — PASS.
- **Determinism**: both engines byte-identical across repeated runs
  (`validation/verify_determinism.py`), over three scenarios — a full
  evacuation, a seated Lunch Break, and an `unseated-legacy` project with no
  `Asset_BehaviorRules` and a pre-fix `{food, comfort, exit}` payload.

*Re-verified on 2026-08-20 after the seating model landed: RiMEA 6 (20/20,
median 17.82 s), RiMEA 12 (150/150, density 0.999 vs 0.723, jam at the first
bottleneck), and Wuppertal (69.04 s vs 66.24 s, RMSE 2.27) are unchanged to the
last decimal — those scripts drive jupedsim directly and never touch
`app/simulation/`. The jupedsim `unseated-legacy` figures (RSET 17.1 s, 100%
reach) also reproduce the committed baseline exactly. The builtin engine's
Event Close numbers do move (RSET 16.3 s → 19.7 s) because its origins changed
on purpose: occupants no longer start jittered around three anchors chosen by
the distribution, so the farthest occupant is genuinely farther from an exit.*

---

## Builtin SFM-lite engine (fallback)

## Model — Social Force Model (simplified Helbing & Molnár 1995)

Unit-mass agents integrate three forces per tick:

```
F_des = (V0 · ê − v) / TAU                      motive force toward current waypoint
F_obs = Σ A_W · exp(−d / B_W) · n̂               wall/placement repulsion (d < R_W)
F_ped = Σ A_P · exp(−d_ij / B_P) · n̂_ij         pedestrian repulsion (d_ij < R_P)
v ← v + (F_des + F_obs + F_ped) · DT ;  |v| ≤ V_MAX ;  x ← x + v · DT
```

Walls are solid except at door openings (segments split at door spans); placement
rects get hard collision projection in addition to soft repulsion. Neighbor lookup
uses a 1 m spatial hash. Zero RNG: spawn jitter uses √2/√3 fractional sequences and
percentage splits use largest-remainder rounding.

| Parameter | Value | Meaning |
|---|---|---|
| `DT` | 0.1 s | tick |
| `MAX_STEPS` | 3000 | 5-min cap — evacuations: agents left inside are reported as "did not evacuate" (safety finding, not a bug) |
| `V0` | 1.3 m/s | desired walking speed (× user speed multiplier, clamped 0.25–3.0) |
| `TAU` | 0.5 s | relaxation time |
| `A_W, B_W, R_W` | 8.0 / 0.25 / 0.45 m | obstacle repulsion strength / falloff / range |
| `A_P, B_P, R_P` | 4.0 / 0.35 / 1.2 m | pedestrian repulsion strength / falloff / range |
| `ZONE_RADIUS` | 3.0 m | base arrival radius |
| `ZONE_CROWD_RADIUS` | 6.0 m | crowd footprint: arrival-radius cap, crowd-join gate, and metric counting radius (Far_MaxCrowdCount, per-minute zone snapshots) |
| `MAX_AGENTS` | 600 | cap derived from Proj_Occupancy |

## Event phases (Sim_EventPhase)

| Phase | Behavior |
|---|---|
| `Registration` | Attendees stream in through the entrance door (~12/s), queue at the desk, and sit down once served |
| `Lunch Break` | Everyone starts seated; the food share queues at the buffet and returns to its seat, the rest walk to the comfort room or leave, per the distribution |
| `Keynote Rush` | Everyone starts seated; the `stage` share stands up and rushes the platform, the rest stay seated |
| `Event Close` | Everyone starts seated; the `exit` share evacuates to the nearest exit door → RSET, the rest stay seated and are reported as not evacuated |

Zone anchors resolve deterministically: user spawn points → placement label match
(`buffet|food|catering`, `restroom|comfort|toilet`, `registration|reception|check-in`,
`stage|platform`) → geometric fallback. Exit doors = door center coordinates.

### Anti-jam rules (documented for the defense)

- **Crowd-join**: arriving within 1.2 m of someone already settled in the same
  zone (within 6 m of the anchor) counts as arriving — realistic for dense gatherings.
- **Growing arrival radius**: 3 m → 6 m over 20 s of waiting — packed zones jam at
  a repulsion equilibrium just outside the zone edge, so a fixed radius would
  stall the last arrivals indefinitely.
- **Forced completion**: non-evacuation phases force-complete agents jammed for
  150+ s (people do reach the buffet). *Event Close is exempt* — exit doors must
  be physically crossed so RSET stays honest.

## Metrics → FlowAnalyticsReport

### Run integrity (added 2026-08-16)

SFM's walls are soft: under extreme crowd pressure JuPedSim can push an agent
through the geometry boundary and raise a `RuntimeError`. That is a **failure
of the run**, not an outcome for the agent.

The handler previously marked each ejected agent as having *arrived at its
destination*, which fed straight into `crowd_reach_percent`. The effect was
that 37 of 49 stored runs reported exactly **100.0%** crowd reach — including a
250-agent Keynote Rush in which 168 agents were ejected in the first seconds
and `avg_time_to_zone` came out at 2.42 s, a physically impossible figure for
crossing a 20 m room.

Ejected agents are now tracked separately, excluded from every success metric,
and counted as *not reached* (the conservative reading for a safety tool). The
same 250-agent scenario now reports **32.8%** with `ejected_count: 168`.

Every payload therefore carries the run's own caveats:

| Field | Meaning |
|---|---|
| `requested_occupancy` | occupants the project asked to simulate |
| `agent_count` | occupants actually in the room (walking + seated) |
| `occupant_load` | same head count, named for the RA 9514 / occupancy reading: seated occupants count here even though they never count toward density |
| `seat_capacity` | seats the placed assets declare, after the min-spacing filter |
| `unseated_count` | occupants with no seat — simulated standing, not an error |
| `seated_static_count` | occupants that took no part in this phase (for Event Close: did not evacuate) |
| `participant_count` | occupants that took part — the denominator of `crowd_reach_percent` |
| `spawn_failed_count` | agents never placed (minimum-spacing constraint, or never streamed in before the cap) |
| `ejected_count` | agents lost through the geometry — simulation failures, excluded from success metrics |

A run where these are non-zero is reported as such in the completion
notification and the CSV export rather than presented as a clean result. A high
`ejected_count` means the scenario is not physically simulable at those
parameters and the result should not be trusted.

| Metric | Column | Definition |
|---|---|---|
| RSET | `Far_Rset` | last exit time (evacuation phases; NULL when nobody evacuates) |
| ASET | `Far_Aset` | ⚠️ **placeholder, not a fire model.** `60 + 0.6·(W·H)` s — a linear function of floor area with no heat-release rate, ceiling height, or fire-growth coefficient. Reported as `aset_model: "placeholder-linear-area"`. Because it depends only on area, 47 of 49 stored runs share the identical value. **Do not present any RSET-vs-ASET verdict as fire engineering** until a t-squared growth model replaces it. |
| Avg time to zone | `Far_AvgTimeToZone` | mean completion time of agents that reached their destination |
| Crowd reach % | `Far_CrowdReachPercent` | `100 · reached / participants`, where *reached* = completed the destination the distribution assigned it (not arrival at one primary zone — with a per-occupant destination split those differ, and the two engines disagreed 2% vs 100% on the same run because of it). Occupants that sat the phase out are neither successes nor failures; they are reported as `seated_static_count`. |
| Max crowd count | `Far_MaxCrowdCount` | peak **walking** agents within 6 m of the primary zone anchor (any exit center for Event Close) |
| Nearest exit dist | `Far_NearestExitDist` | mean straight-line spawn→nearest-exit distance |
| Bottleneck | `Far_Bottleneck` | `{cell, count, zone, step}` — highest simultaneous 1 m² cell occupancy |

Per-minute chart series = crowd snapshots every 5 s of sim time, carrying the
walking crowd (`active`), the seated head count (`seated`), and per-zone
counts of walkers only. Heatmap = time-averaged density per 1 m² cell over
**walking** agents, normalized for the frontend ramp.

## Known open issue: Registration under the JuPedSim engine

On a furnished room, streaming ~100 attendees at 12/s into a 15-slot line
presses the whole arriving crowd against the desk and SFM's soft walls eject
most of it: 90 of 100 agents lost, `crowd_reach_percent` 10%. The builtin
engine, whose walls are hard, completes the same scenario at 94%.

This predates the seating model — HEAD ejected 93 of 100 on the identical
layout — and it is **reported, not hidden**: `ejected_count` excludes those
agents from every success metric, the completion notification carries the
caveat, and `validation/verify_seating.py` raises a run-integrity warning.
Reducing the streaming spawn to a rotating set of 12 entry points (rather than
packing all N into a 2×2 m box, where the packer gave up and stacked them)
improved an unfurnished room from 20% to 42% reach, but the real fix is a
dispersed holding area for attendees who cannot join the line — a separate
change to the queue model, not to the seating model. **Until then, treat
JuPedSim Registration results on a furnished venue as unusable and read the
builtin figures instead.**

## Performance

Synchronous engine run: ~0.8 s (Event Close, 300 agents) to ~7 s (dense crowd
phases, 300 agents, 2.5 min of sim time) in CPython — acceptable for a prototype;
the UI shows a "Simulating…" state during the POST. Playback payload (600 recorded
frames × N agents) is stored as JSON under `backend/storage/simulation/`.
