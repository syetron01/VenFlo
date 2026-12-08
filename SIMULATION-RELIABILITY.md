# Simulation reliability and the SimulateItNow review

Reviewed 27 October 2026. This describes implemented safeguards and the work
still needed before making an accuracy claim about a real venue.

## What was observed

[SimulateItNow's free counter-flow demo](https://simulateitnow.com/sim/counterFlow?play=1)
exposes corridor/door/pillar layouts, inflow, directional share and walking pace.
Its published methodology describes per-person motion, anticipatory collision
avoidance, contact forces, lane following, frustration feedback, and measured
crossing throughput. The home page describes its Crowd Dynamics Lab as using
Dijkstra navigation, social forces and bottleneck heatmaps. That lab requires
an unlock; its source, numerical accuracy and validation were not verified.
These observations support using explicit model inputs and measurable outputs;
they do not establish the site's suitability for safety engineering.

## Applied to VenFlo

VenFlo already runs agent-based crowd models through JuPedSim 1.4.2:
CollisionFreeSpeedModelV2 for Arrival & Settling and the Social Force Model
for Evacuation. Replacing it with an educational animation would not establish
accuracy.
The implementation now makes the existing model's limitations assessable:

- Both engines return `quality.status`, warnings and limitations. A completed
  model run is distinct from an empirically validated venue (`venue_validated`
  remains false).
- `evacuation_travel_time` is populated only when all requested occupants exit
  and the geometry/accounting checks permit a complete result. `last_exit_time`
  retains the last observed exit for diagnostic use. Stay shares, a time cap,
  unplaced/ejected agents and the 600-agent cap cannot masquerade as full egress.
- `rset` and `aset` are null. The floor-area ASET placeholder is removed.
  Full RSET requires detection, alarm, pre-movement and travel terms; ASET needs
  a defensible fire/smoke/tenability model. No PASS is inferred from movement.
- Old stored payloads are qualified on read, without rewriting the original
  evidence. Their old RSET/ASET values are not presented as measured values.
- Solver failure explicitly records fallback reason and the actual solver.
  The builtin model is labelled exploratory. Geometry errors do not cause a
  retry with a different solver.
- Invalid or disconnected obstacle geometry is rejected. The JuPedSim adapter
  no longer discards disconnected room components or removes obstacles to run.
- Inputs, configuration, solver version, model revision, timestep, saved seed
  and selected parameters are retained. A SHA256 fingerprint identifies the
  physical input/configuration snapshot. Reproduction requires the same model
  revision and dependency environment; the hash alone does not prove accuracy.
- The run saves its floor plan. Analytics and new PDF exports use that plan
  instead of drawing an old heatmap over a later edited layout. Legacy PDFs
  without a saved plan use the heat grid alone; mobile labels the missing plan.
- Percentages, walking-speed multipliers and activity anchor coordinates are
  checked before simulation. Reports expose integrity status and limitations.
- Scenario setup now includes **Layout checks** before the run starts.
  Blocked entrances identify the doorway and blocking placement, explain why
  Arrival cannot start, and disable that scenario's Run button. Other usable
  scenarios remain available with reduced-exit warnings. Partly obstructed
  doorways and disconnected walkable areas also produce explicit findings.
  Affected placed assets are outlined on the plan. Review floor plan and Check
  again let the planner make and verify their own changes; checks never move
  saved placements. Mobile refreshes checks when returning to the screen, and
  the server checks the layout again on every run request.
- Admin-created assets now declare their behavior explicitly. Obstacle-only is
  the default; name-based activity inference is reserved for older assets.
  Service desks, buffets, booths, stages and seating have different effects in
  the relevant scenarios. Simulation setup lists the effective behavior of
  every placed asset, while the admin editor explains each role and reminds
  editors that all footprints block walking. Role and zone mismatches are
  rejected at save time. Catalog edits affect future runs in every project
  using that asset; saved runs retain their input snapshot.

## Establishing accuracy

1. **Measure the venue.** Verify metres, door clear widths and positions,
   obstacle footprints, rotations, columns, accessible routes and usable exits.
   JuPedSim now uses the actual polygon outline, circular/rectangular columns
   and fixed partitions with openings. Disconnected floor components block the
   run. These structures require JuPedSim; the builtin fallback is restricted to
   supported rectangular layouts. Default geometry cannot support a complete
   evacuation-time claim.
2. **Measure behaviour.** Record walking times over a known distance, observed
   arrivals per minute, service times per desk, dwell-time distributions and
   exit counts at regular time intervals. Include relevant mobility needs and
   groups. The configured walking-speed distribution and survey-informed service defaults are
   assumptions, not independently calibrated per-person measurements.
3. **Calibrate, then hold out data.** Fit walking, service and arrival parameters
   using one set of observations. Evaluate a different event or drill without
   retuning. Compare cumulative exit counts over time, throughput, completion
   time, queue length and hotspot position. Report error and measurement
   uncertainty; agree acceptance limits before evaluating the held-out data.
4. **Validate the production adapter.** Existing RiMEA and Wuppertal scripts
   exercise JuPedSim directly. Their results do not validate VenFlo's spawning,
   seating, queueing, door stages or reporting. Add those production behaviours
   to the empirical comparison. Keep normal flow and dense evacuation results
   separate because queue scenarios soften contact forces.
5. **Test sensitivity and numerics.** Sweep measured ranges for occupancy,
   walking pace, service rate, exit availability and reaction delays. Test
   timestep convergence with the same initial conditions. Repeat trials across
   controlled initial conditions/seeds; repeating identical
   deterministic inputs does not estimate uncertainty. Publish incomplete or
   invalid cases alongside completed trials, with sample counts and ranges.

## Calibration and repeat trials (29 October 2026)

The web Simulation screen's **Advanced calibration** controls now save:

- A 32-bit seed (default 42) and 1, 3 or 5 trials. A batch uses consecutive
  seeds, wrapping after 4294967295, against the same immutable input snapshot.
- Desired walking-speed centre and standard deviation. New web runs use an
  explicitly assumed 0.15 m/s spread around 1.3 m/s. Per-person normal samples
  are clipped to 0.3–2.2 m/s; clipping can shift the realised mean near a bound.
  API requests that omit spread retain uniform walking speeds for compatibility.
- Personal-space response (0.5–2, default 1). This scales the Arrival CFM
  time gap (`time_gap`), SFM pedestrian repulsion (`agent_scale`), and `A_P`
  in the builtin model. It is not body radius, a clearance distance, or a
  promise of a particular spacing.
- Planning assumptions or venue observations, with a required source note for
  observations. These are provenance records, never a venue-validation flag.
  Arrival/departure periods and evacuation pre-movement delay remain scenario
  controls; queue service and dwell times remain asset settings. Exit throughput
  is produced by the opening geometry and solver rather than an extra arbitrary
  people-per-second cap.

Both solvers use a local seeded walking-speed sampler; JuPedSim also uses the
seed in its placement sampler. No global random state or mutable solver constants
are changed. The model revision is `venflo-sfm-9`. Identical seeds, inputs,
configuration and dependency versions reproduce a run. Uniform-speed builtin
trials can be identical across seeds because its initial positions are deterministic.

A batch retains trial 1's recording, heatmap and headline metrics. Simulation,
Flow Analytics, and report previews identify that choice. Every trial retains
its seed, solver/fallback, integrity status, warnings, metrics and fingerprint.
Summaries report sample count, minimum, maximum, mean and descriptive sample p95
for complete trials only; all incomplete/invalid records remain visible. Trials
using different solvers are never pooled. These small samples measure model
sensitivity and do not provide empirical accuracy or statistical confidence
bounds. CSV/PDF exports carry the settings and trial outcomes. The existing
600-second worker deadline and cancellation cover the entire batch; a worker
failure or timeout fails the job rather than publishing a silently truncated batch.

Known model limits include static seated people that do not obstruct walkers,
nearest-anchor rather than crowd-aware destination assignment, a single connected
2D hall, a five-minute movement horizon (extended for configured release schedules
  up to a 30-minute total limit), and forced completion of some activity/disperse
journeys after prolonged jams. Reach percentage is therefore not independently
measured throughput. Predictive accuracy requires addressing or bounding these
   limits for the intended use; animation realism does not do that.

## Arrival overflow and accounting (29 October 2026)

Arrival & Settling assigns each attendee a seat or a distinct standing destination.
Both solvers use a seeded 1 m grid on the body-clear floor component connected to
the entrance. Destinations stay 3 m from each door's inside anchor and 0.8 m from
seat centres. These spacings are planning assumptions, not permitted-capacity rules.
If separate standing space runs out, the remaining guests stay outside and are
reported; destinations are never recycled or projected across an impassable gap.
Registration service/balking still precedes the assigned destination when a desk
exists. Without a desk, guests walk directly to their seat or standing spot.

Arrivals try alternate clear entry positions before deferring to a later tick.
Completed standing guests remain present in the pedestrian model and heatmap.
Arrival journeys cannot be force-completed after a jam: only a physical arrival
counts. Arrival reach percentage uses the entire requested population, including
people who could not enter. Activity/disperse completion semantics are unchanged.

Saved results, web playback summaries, analytics, CSV and PDF report end-of-run
admitted, seated, standing-at-destination, still-settling, waiting-to-enter and lost
counts. Five-second snapshots retain those states; CSV includes their time series.
Worker progress shows live arrival counts. Repeat-trial evidence retains each
trial's arrival summary. Older saved runs keep their original evidence and should
be rerun to use the revised arrival flow.

The Run 58 debug report lacks full asset behavior rules, so its geometry and seat
declarations are reconstructed in a regression test without assuming an exact
historical seat count. The 201-person geometry now admits all 201 without losses;
unfinished movement remains explicitly incomplete. This is a regression check,
not venue validation.

## Repeatable checks

From `backend/`:

```powershell
.venv/Scripts/python -m validation.verify_production
.venv/Scripts/python -m pytest tests/test_simulation_quality.py -q
```

The production verifier checks repeatability, population accounting, complete
versus partial evacuation, and the single-walker response to walking pace. It
writes `backend/validation/output/production_integrity.json` and exits nonzero
when a check fails. Missing JuPedSim is reported as skipped. These are software
and model-behaviour checks, not an empirical accuracy certificate.

Primary references: [JuPedSim 1.4.2 models](https://www.jupedsim.org/v1.4.2/pedestrian_models/index.html),
[JuPedSim bottleneck parameter/model sweeps](https://scenarios.jupedsim.org/notebooks/bottleneck_tutorial.html),
and [NIST's evacuation timeline](https://escape.nist.gov/implementation1).
