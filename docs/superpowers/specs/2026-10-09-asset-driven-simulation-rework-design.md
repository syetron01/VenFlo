# Asset-Driven Simulation Rework — Design

**Date:** 2026-10-09
**Module:** 5 — Flow Analytics & Evacuation Simulation (owner: Flores)
**Status:** Approved design, pending spec review

## Problem

Two symptoms reported by the team:

1. **Registration under JuPedSim loses most agents on a furnished venue** (documented open issue in `SIMULATION-ENGINE.md`: ~90/100 ejected, `crowd_reach_percent` ~10%).
2. **Crowd movement depends on the event phase, not on the assets placed.** Zone destinations resolve by keyword-matching labels / hard-coded geographic fallbacks (`engine.py:_resolve_anchors`), one anchor per zone regardless of how many desks/buffets/stages/booths exist, and `Asset_BehaviorRules` is only partially consumed (seats yes; `dwell_s` parsed but unused; booths are obstacle-only).

Additionally, the four hard-coded phases (Registration, Lunch Break, Keynote Rush, Event Close) are conference-specific and do not map to many MICE events (trade exhibitions, meetings).

## Goals

- Crowd behavior derives from the **placed assets' identity** (`Asset_BehaviorRules` + name fallback): what exists on the floor decides where people go, how many destinations split the crowd, and how long they dwell.
- Replace the four conference phases with **four generic behavior scenarios** that fit conferences, meetings, and exhibitions alike.
- Fix the Arrival/Registration ejection failure with the documented **dispersed holding area** approach in both engines.
- Keep the `run_simulation(inputs, config) -> dict` contract, determinism (no RNG), DB schema, and stored legacy runs intact.

## Non-goals (explicitly out of scope)

- Replacing the placeholder ASET (`60 + 0.6·area`, `aset_model: "placeholder-linear-area"`) with a real fire model.
- Async job queue / live progress UX (runs stay synchronous, worker-thread offload).
- Web Simulation page Export stub, 402 toast fix, occupancy input on web.
- Socket.io realtime.
- Any schema change. `Sim_EventPhase` is VARCHAR(100); `Sim_ZoneDistribution` is TEXT JSON — both already shape-free. (One data-only migration seeds explicit asset roles; no columns change.)

## 1. Scenario model

Four scenarios replace `ALLOWED_PHASES`. Names are stored verbatim in `Sim_EventPhase` and the payload `phase` field (kept for backward compatibility; it now carries a scenario name).

| Scenario | Behavior | Distribution keys |
|---|---|---|
| `Arrival & Settling` | Occupants stream in through entrance door(s), queue at check-in assets (`queue` zone `registration`) when any exist, then take seats. No check-in asset: walk straight to seats. | inert (no sliders) |
| `Circulation & Activity` | Everyone starts seated. The distribution is a destination split among the activities the layout supports: `food` (buffet queue, return to own seat), `booth` (browsing tour with dwell), `stage` (gather), `comfort` (anchor override/fallback), `exit` (leave), `seated` (residual stay). | `{food, booth, stage, comfort, exit, seated}` |
| `Disperse` | Casual end-of-event leaving: the `exit` share walks out normally (no emergency physics, no RSET; people still inside are **not** a safety finding). | `{exit, stay}` |
| `Evacuation` | Emergency egress (today's Event Close): RSET measured, `stay` share reported as did-not-evacuate. | `{exit, stay}` |

### Legacy mapping (API-layer aliases)

The API and engine accept the old names and produce the honest new-semantics equivalent, so shipped mobile clients and old payloads keep working:

| Legacy `Sim_EventPhase` | Maps to | Key mapping |
|---|---|---|
| `Registration` | `Arrival & Settling` | distribution ignored (as today) |
| `Lunch Break` | `Circulation & Activity` | `{food, comfort, exit}` kept; `booth`/`stage` default 0 |
| `Keynote Rush` | `Circulation & Activity` | `{stage, seated}` kept; others default 0 |
| `Event Close` | `Evacuation` | `seated` → `stay`; `exit` kept |
| anything unknown | `Evacuation` | (preserves today's safe default) |

Old stored runs are frozen payloads and render unchanged.

## 2. Asset identity → activity roles

`Asset_BehaviorRules` (TEXT JSON; KB Table 10 "Interaction/proximity rules for the solver") gains explicit role types. No schema change. Parse rules in one shared function (extend `parse_behavior_rules`) used by both engines and the capabilities endpoint:

| Shape | Meaning |
|---|---|
| `{"seats": N, "seat_radius": m}` | seating — unchanged |
| `{"type": "queue", "zone": "registration", "service_s": 10}` | check-in desk; service clock per queue |
| `{"type": "queue", "zone": "food", "service_s": 12}` | buffet service point |
| `{"type": "dwell", "zone": "booth", "dwell_s": 120}` | booth browsing with dwell |
| `{"type": "attract", "zone": "stage"}` | stage gathering (no dwell) |
| `{"type": "barrier"}` | obstacle only — unchanged |

Normalization rules:

- Legacy `{"type": "booth", "dwell_s": …}` → `dwell`/`booth` (dwell_s now consumed).
- `service_s` defaults: registration 10 s, food 12 s (survey-calibrated); clamp 1–120 s.
- `dwell_s` default 120 s; clamp 10–1800 s.
- `zone` required for `queue`/`dwell`/`attract`; if missing, inferred by name keywords.
- **Precedence:** explicit role type wins. When `type` is absent **or** `barrier`, name keywords classify the asset (so the shipped catalog works before migration `022` runs, and a "Stage Platform" barrier still attracts).
- Name keyword tables (extend `ZONE_KEYWORDS`): registration/reception/check-in → registration queue; buffet/food/catering/canteen → food queue; stage/platform → stage attract; booth/exhibit → booth dwell; `N-seater` → seating (unchanged).
- Comfort room is a facility, not an asset: always resolves by planner override → geometric fallback, source `"fallback"`.

Migration `022_asset_simulation_roles.sql` sets explicit roles for the shipped catalog (Registration Desk → registration queue; Buffet Station → food queue; Stage Platform Small/Large → stage attract; Exhibition Booth → booth dwell), guarded so it only rewrites the known legacy seed values and admin edits survive. `002_seed_data.sql` and `007_asset_behavior_rules.sql` are updated for fresh installs. Runtime name-keyword fallback means the engine classifies legacy rows correctly even before the migration runs; the migration exists so admins see the real roles in Asset Management.

## 3. Destination resolution

- Resolver returns **lists** of anchors per activity (`registration`, `food`, `booth`, `stage`, `comfort`), one center per matching placement, in `AsstP_ID` order (deterministic).
- **Multi-asset assignment:** each occupant is assigned to the nearest matching asset **from its origin** (seat/start point); ties break by placement order. Applied uniformly to check-in desks, buffets, stages, and booths.
- Each queue asset gets its own queue geometry (existing `_queue_slots`) and its own service clock.
- **Booth browsing:** a browser's booth sequence starts at its assigned booth, then visits the remaining booths in a deterministic co-prime-stride order (same technique as `seat_order`). It dwells `dwell_s` at each booth, then moves to the next; after the last booth it returns to its seat (or stands, if unseated). Runs end at the existing 5-minute cap; booths not yet visited are simply not visited — reported honestly, not as failure.
- **Reached semantics:** a browser counts as reached when its **first booth dwell completes**; subsequent visits only enrich the heatmap. En-route-at-cap browsers count as not reached (same conservative convention as today).
- **Stage:** gather within the zone arrival radius of the assigned stage; no dwell (as today's Keynote).
- **Planner overrides** (`Sim_SpawnPoints`, `{zone, x, y}`) still win and replace the activity's whole anchor list with the single point.
- Payload additions (additive; old clients unaffected):
  - `zone_sources`: `{activity: "asset" | "override" | "fallback" | "none"}`
  - `zone_assets`: `{activity: [[x, y], …]}` — every asset-derived anchor
  - `zone_anchors` keeps its current single-point shape (primary anchor per activity) plus `exits`.
- **Dynamic primary zone** for `bottleneck` / `max_crowd_count`: the participant activity with the largest bucket, excluding `seated`/`stay` (`food`/`booth`/`stage` after layout gating; `registration` for Arrival; `exit` for Disperse/Evacuation).

### Layout gating

`Circulation & Activity` only offers/consumes activities whose assets are placed (`food`, `booth`, `stage`); `comfort`, `exit`, `seated` are always available. A requested activity with no asset and no override resolves to the geometric fallback with `zone_sources[activity] = "fallback"`, and the completion notification / CSV / caveats say so. The web and mobile UIs build their sliders from a new capabilities endpoint, so modern clients never see an unavailable slider.

## 4. Arrival queue fix (the ejection bug)

Both engines, replacing the 2×2 m packed spawn box and the 10× faster-than-builtin streaming:

- **Builtin-parity arrival rate:** stream arrivals at the builtin engine's calibrated 1.2 s stagger (deterministic) instead of JuPedSim's current 0.12 s; the 10× `STREAM_INTERVAL` mismatch is removed. Arrivals stay faster than the service rate on purpose — queue growth and balking are real survey-calibrated behavior; the holding area, not a slowed arrival stream, prevents the crush.
- **Staging area:** arrivals spawn spread across a staging polygon near the entrance with minimum spacing 0.5 m (seeded packer), scaled to the room and cleared of furniture — never a packed 2×2 m box.
- **Dispersed holding area:** an attendee who cannot join the full line (or is not at its head within the patience window) walks to a deterministic holding position in an open area near the queue, waits, and retries when a queue slot frees. Balking thresholds stay survey-calibrated (90 s approaching / 240 s queued, with per-agent patience spread). The known open issue text ("the real fix is a dispersed holding area") is implemented, not documented around.
- Builtin engine gets the same holding/retry model so both engines keep identical semantics.
- `ejected_count` reporting stays as the safety net; target: furnished-room Arrival reach comparable to builtin (~90%+), asserted by validation with a warning threshold (not a hard pass/fail until tuned).

## 5. API changes

- `POST /simulation/projects/{id}/runs`: validation moves from `ALLOWED_PHASES` + fixed key sets to scenario names + aliases and the scenario's dynamic key set; total-100 (±1) rule unchanged; speed clamp unchanged. `Sim_ZoneDistribution` stays a JSON dict.
- New `GET /simulation/projects/{id}/capabilities` (premium, owner — same guards as create):

```json
{
  "scenarios": [
    {"name": "Circulation & Activity",
     "keys": [
       {"key": "food", "label": "Queue at the buffet", "available": true, "source": "asset",
        "count": 2, "anchors": [[x, y]], "service_s": 12},
       {"key": "booth", "label": "Browse exhibition booths", "available": true, "source": "asset",
        "count": 6, "anchors": [[x, y]], "dwell_s": 120},
       {"key": "stage", "label": "Gather at the stage", "available": true, "source": "asset",
        "count": 1, "anchors": [[x, y]]},
       {"key": "comfort", "label": "Go to the comfort room", "available": true, "source": "fallback",
        "count": 0, "anchors": [[x, y]]},
       {"key": "exit", "label": "Leave the venue", "available": true, "source": "doors",
        "anchors": [[x, y]]},
       {"key": "seated", "label": "Stay seated", "available": true, "residual": true}
     ]}
  ],
  "seat_capacity": 120,
  "occupancy": 250
}
```

Note: `anchors` lists are shown truncated for readability; every matching asset contributes one anchor.
`zone_sources` values mean: `asset` = resolved from placed assets; `override` = planner `Sim_SpawnPoints` point; `fallback` = geometric default (no asset/override); `none` = activity not used by this scenario.

- Capabilities and the engines share one resolver module so anchors can never disagree with what the run does.
- Run payload keeps every existing key; adds `zone_sources` and `zone_assets`; `phase` now returns the scenario name; `per_minute.zones` gains `booth`.
- Completion notification + `flow_export.py`: scenario name, booth zone column, and zone-source caveats ("no buffet asset placed — food zone used the default position").

## 6. Web frontend (`venflo-web`)

- `Simulation.jsx`: phase presets replaced by scenario dropdown (same four names; Circulation defaults 60 food / 15 booth / 10 stage / 10 comfort / 5 exit among available keys with `seated` as the derived remainder; Arrival inert; Disperse and Evacuation 95 exit / 5 stay). Sliders generated from `capabilities` for the selected scenario (only `available` keys, residual auto-computed as today). Anchor markers drawn from capability anchors; click-to-place override per activity retained and still sent as `Sim_SpawnPoints`.
- `FlowAnalytics.jsx` + per-minute chart: add `booth` zone; labels come from payload, so stored legacy runs keep rendering.
- `simulationSlice.js`: fetch capabilities alongside placements/runs; store per project.
- `runCaveats.js`: surface zone-source fallback warnings.
- Playback dot rendering unchanged (frames are positions), zone-marker highlight uses the dynamic primary zone anchors.

## 7. Mobile (`venflo-mobile`)

- `SimulationScreen.tsx` creates runs: scenario chips + sliders built from `capabilities`; payload identical to web; anchor override kept.
- `FlowAnalyticsScreen.tsx` / `FlowTab.tsx`: display new scenario labels; add `booth` to zone toggles; integrity caveats for zone fallbacks.
- `types.ts`: add `zone_sources`, `zone_assets`, capabilities types (`SimulationCapabilities`).
- Mobile is not gated on web changes: legacy aliases keep the shipped build functional until it is updated.

## 8. Testing & validation

- **Unit/integration (pytest):**
  - `test_simulation_seating.py`: scenario-mapped distribution semantics (Arrival inert; Circulation gating; Disperse/Evacuation exit/stay; booth dwell participation), legacy alias mapping.
  - `test_simulation_queue.py`: balk model under Arrival with holding area; builtin-parity arrival stagger.
  - New: behavior-rule parsing (all shapes + precedence + clamps), multi-asset nearest-assignment, booth tour determinism, capabilities endpoint shape/guards, zone-source reporting.
  - `test_reports_flow_export.py`: booth column + scenario labels.
- **Validation scripts (`backend/validation/`):**
  - `verify_seating.py` → extended: per-scenario distribution semantics in **both** engines, layout gating, empty heatmap when no walkers, booth dwell participation, Arrival reach on a furnished room (warns on run-integrity loss).
  - `verify_determinism.py` → scenarios: Arrival, Circulation with booths+stages, Evacuation, plus legacy-payload aliasing; both engines byte-identical.
  - RiMEA 6/12 and Wuppertal rerun unchanged (they drive JuPedSim directly, not `app/simulation/`).
- **Manual:** web + mobile run each scenario on a furnished demo project; verify sliders track placed assets, anchors land on assets, Arrival does not eject, booth heatmap shows aisle traffic.

## 9. Staging

1. **Backend** — shared role resolver; scenario model in both engines; holding-area Arrival fix; router + capabilities; tests + validation scripts; notification/export wording.
2. **Web** — capabilities-driven Simulation screen, FlowAnalytics booth/labels, caveats.
3. **Mobile + docs** — scenario/type parity; SIMULATION-ENGINE.md rewrite; manuscript traceability note.

Each stage is independently shippable; stage 1 keeps legacy names working server-side.

## 10. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Holding-area logic is hard to keep deterministic in JuPedSim | No RNG anywhere; seeded packer + fixed retry cadence; determinism validation extended to Arrival |
| Booth tours length exceeds the 5-min cap at low speeds | Honest "still browsing" reporting; travel share is visible in heatmap; cap stays (documented) |
| Dynamic keys break stored frontend expectations | Payload additive; legacy runs render as-is; alias mapping tested |
| Nearest-assignment produces uneven splits (clustered assets) | Accepted v1 behavior (deterministic, physical); documented; not "shortest-queue" |
| Mobile shipped build vs new server semantics | Legacy aliases map old names/keys to nearest new semantics |

## 11. Determinism guarantee

No RNG is introduced. Booth sequences use the existing co-prime stride technique; holding positions come from the seeded JuPedSim packer / deterministic grid; assignment ties break by `AsstP_ID`. `verify_determinism.py` asserts byte-identical repeated runs per engine.
