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

## Queue / line-up behavior (survey-calibrated)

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

- **RiMEA Test 6 (corner)**: 20/20 agents exit a 90° corner — PASS.
- **RiMEA Test 12 (double bottleneck)**: 150/150 exit; the jam forms at the
  FIRST bottleneck only (density 1.00 vs 0.72 p/m²) — PASS.
- **Wuppertal 2018 bottleneck (DOI 10.34735/ped.2018.1)**: simulation
  evacuation time **69.0 s vs experiment 66.2 s (4% deviation)**, N-t flow
  curve RMSE 2.3 pedestrians.
- **Determinism**: both engines byte-identical across repeated runs
  (`validation/verify_determinism.py`).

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
| `Registration` | Attendees stream in through the entrance door (~12/s) toward the registration zone |
| `Lunch Break` | Everyone spawned across the venue at t=0; food → comfort chains, comfort, or nearest exit per zone distribution |
| `Keynote Rush` | Everyone spawned at food/comfort/entrance anchors; rush the stage |
| `Event Close` | Everyone spawned at anchors; evacuate to the nearest exit door → RSET |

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

| Metric | Column | Definition |
|---|---|---|
| RSET | `Far_Rset` | last exit time (evacuation phases; NULL when nobody evacuates) |
| ASET | `Far_Aset` | v1 approximation: `60 + 0.6·(W·H)` s — 60 s detection + linear smoke-fill growth, 3 m ceiling |
| Avg time to zone | `Far_AvgTimeToZone` | mean completion time of agents that reached their destination |
| Crowd reach % | `Far_CrowdReachPercent` | `100 · reached / N` |
| Max crowd count | `Far_MaxCrowdCount` | peak agents within 6 m of the primary zone anchor (any exit center for Event Close) |
| Nearest exit dist | `Far_NearestExitDist` | mean straight-line spawn→nearest-exit distance |
| Bottleneck | `Far_Bottleneck` | `{cell, count, zone, step}` — highest simultaneous 1 m² cell occupancy |

Per-minute chart series = crowd snapshots every 5 s of sim time. Heatmap =
time-averaged density per 1 m² cell, normalized for the frontend ramp.

## Performance

Synchronous engine run: ~0.8 s (Event Close, 300 agents) to ~7 s (dense crowd
phases, 300 agents, 2.5 min of sim time) in CPython — acceptable for a prototype;
the UI shows a "Simulating…" state during the POST. Playback payload (600 recorded
frames × N agents) is stored as JSON under `backend/storage/simulation/`.
