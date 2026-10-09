# Asset-Driven Simulation Rework — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the crowd simulation asset-driven (placed assets decide destinations, splits, and dwell) under four generic scenarios, and fix the Arrival/Registration agent-ejection failure with a dispersed holding area.

**Architecture:** The canonical scenario vocabulary (Arrival & Settling, Circulation & Activity, Disperse, Evacuation), role parsing, and anchor resolution live in `backend/app/simulation/engine.py` and are shared by the JuPedSim adapter, the router, and a new `GET /simulation/projects/{id}/capabilities` endpoint. Both engines keep the `run_simulation(inputs, config) -> dict` contract; the DB schema is untouched (one data-only migration seeds asset roles). Web and mobile build scenario sliders and anchor markers from the capabilities endpoint.

**Tech Stack:** FastAPI + SQLAlchemy async (backend), pure-Python SFM builtin engine + JuPedSim 1.4.2 adapter, pytest; React + Redux Toolkit + Konva (web, vitest + oxlint); Expo SDK 57 / React Native + Redux Toolkit (mobile, tsc + expo export).

## Global Constraints

- **KB is authoritative.** Do not modify `venflo_knowledge_base/`. Naming follows `08-…definition-of-terms.md` ("flow analytics", not "traffic analysis").
- **Determinism:** no RNG anywhere in the simulation path. Repeated runs with identical inputs must be byte-identical (`backend/validation/verify_determinism.py`).
- **Both engines share one contract and one set of semantics.** The JuPedSim adapter imports shared helpers from `engine.py`; never restate queue/bucket/scenario logic.
- **Legacy compatibility:** old phase names (`Registration`, `Lunch Break`, `Keynote Rush`, `Event Close`) and the legacy `{food, comfort, exit}` / `{stage, seated}` / `{exit, seated}` distribution keys must keep working via aliases.
- **ASET stays a placeholder** (`aset_model: "placeholder-linear-area"`); never present RSET-vs-ASET as fire engineering.
- **No schema changes.** `Sim_EventPhase` VARCHAR(100), `Sim_ZoneDistribution` TEXT JSON.
- Scenario names are stored verbatim: `"Arrival & Settling"`, `"Circulation & Activity"`, `"Disperse"`, `"Evacuation"`.
- Backend test command (from `backend/`): `.venv/Scripts/python.exe -m pytest tests/ -v`
- Web verify (from `venflo-web/`): `npm test` and `npm run lint`
- Mobile verify (from `venflo-mobile/`): `npx tsc --noEmit --noUnusedLocals` and `npx expo export --platform android`
- Mobile: read the versioned Expo docs at https://docs.expo.dev/versions/v57.0.0/ before touching mobile code (per `venflo-mobile/AGENTS.md`).
- No emoji. Match the simulation module's explanatory-comment style (it documents why, not what).
- **Commits:** each task ends with commits on the `feat/simulation-rework` branch only (user-approved 2026-10-09). Never commit to `main`, never push. Stage boundaries (Backend → Web → Mobile) are deploy boundaries; tasks within Stage 1 ship together.

---

## File Structure

**Backend**
- `backend/app/simulation/engine.py` — scenario vocabulary, role parsing, resolver, builtin engine (primary source of truth)
- `backend/app/simulation/engine_jupedsim.py` — JuPedSim adapter (same semantics)
- `backend/app/simulation/router.py` — validation, aliases, capabilities endpoint, notification
- `backend/app/simulation/flow_export.py` — CSV/PDF zone labels + caveats
- `backend/migrations/022_asset_simulation_roles.sql` — data-only role seed; `002`/`007` updated for fresh installs
- `backend/tests/test_simulation_roles.py` — new: vocabulary, role parsing, resolver, capabilities
- `backend/tests/test_simulation_seating.py`, `test_simulation_queue.py`, `test_reports_flow_export.py` — updated
- `backend/validation/verify_seating.py`, `verify_determinism.py` — updated

**Web**
- `venflo-web/src/api/endpoints.js` — `simulationApi.capabilities`
- `venflo-web/src/store/simulationSlice.js` — capabilities state + new payload fields
- `venflo-web/src/features/planner/Simulation.jsx` — scenarios/sliders/anchors
- `venflo-web/src/features/flow/ZoneBars.jsx`, `heat.js`, `venflo-web/src/features/planner/FlowAnalytics.jsx`, `venflo-web/src/utils/runCaveats.js`

**Mobile**
- `venflo-mobile/src/api/types.ts`, `src/api/endpoints.ts`, `src/store/simulationSlice.ts`
- `venflo-mobile/src/screens/simulation/SimulationScreen.tsx`, `FlowAnalyticsScreen.tsx`, `src/screens/reports/FlowTab.tsx`

**Docs**
- `SIMULATION-ENGINE.md`

---

## Stage 1 — Backend

### Task 1: Scenario vocabulary + asset-role parsing

**Files:**
- Modify: `backend/app/simulation/engine.py:100-144` (constants), `engine.py:292-346` (`parse_behavior_rules`), `engine.py:237-289` (`phase_buckets`)
- Create: `backend/tests/test_simulation_roles.py`

**Interfaces:**
- Consumes: nothing new.
- Produces (used by Tasks 2–5, 7–8):
  - `SCENARIOS: tuple[str, ...]` — the four canonical names.
  - `LEGACY_PHASE_ALIASES: dict[str, str]` — `{"Registration": "Arrival & Settling", "Lunch Break": "Circulation & Activity", "Keynote Rush": "Circulation & Activity", "Event Close": "Evacuation"}`.
  - `DEFAULT_SCENARIO = "Evacuation"`.
  - `resolve_scenario(name: str | None, strict: bool = False) -> str | None` — canonical name for an alias/scenario; `strict=True` returns `None` for unknown (router 400s); `strict=False` returns `DEFAULT_SCENARIO`.
  - `SCENARIO_BUCKETS: dict[str, tuple[str, ...]]` — `{"Arrival & Settling": ("queue",), "Circulation & Activity": ("food", "booth", "stage", "comfort", "exit", "seated"), "Disperse": ("exit", "stay"), "Evacuation": ("exit", "stay")}`.
  - `phase_buckets(scenario: str, dist: dict, n: int) -> dict` — updated, maps legacy `seated` → `stay` and accepts legacy key subsets.
  - `parse_behavior_rules(raw, asset_name="") -> dict` — now returns `{"seats", "seat_radius", "type", "zone", "service_s", "dwell_s"}` where `type ∈ {"seating", "queue", "dwell", "attract", "barrier"}` (legacy `"booth"` normalizes to `"dwell"`).
  - Constants: `ROLE_SERVICE_DEFAULTS = {"registration": 10.0, "food": 12.0}`, `DWELL_DEFAULT = 120.0`, `SERVICE_CLAMP = (1.0, 120.0)`, `DWELL_CLAMP = (10.0, 1800.0)`, `BOOTH_ZONE_FALLBACK = (0.5, 0.5)` (fraction of w/h, used in Task 2).
- Compatibility shims kept for the JuPedSim import until Task 7: `ALLOWED_PHASES = SCENARIOS`, `PHASE_BUCKETS = SCENARIO_BUCKETS` (alias names), `PRIMARY_ZONE` stays for `registration`/`exit`; Circulation primary computed in Task 4.
- The old `ZONE_KEYWORDS` dict is replaced by `ROLE_KEYWORDS: dict[str, tuple[str, ...]] = {"registration": ("registration", "reception", "check-in"), "food": ("buffet", "food", "catering", "canteen"), "stage": ("stage", "platform"), "booth": ("booth", "exhibit")}` plus `ROLE_FOR_ZONE = {"registration": "queue", "food": "queue", "stage": "attract", "booth": "dwell"}`.

- [ ] **Step 1: Write the failing tests** — create `backend/tests/test_simulation_roles.py`:

```python
"""Scenario vocabulary + asset-role parsing (Module 5 — asset-driven rework).

Run with:  .venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import (  # noqa: E402
    DEFAULT_SCENARIO, LEGACY_PHASE_ALIASES, SCENARIOS, parse_behavior_rules,
    phase_buckets, resolve_scenario,
)


def test_scenarios_are_the_four_generic_names():
    assert SCENARIOS == ("Arrival & Settling", "Circulation & Activity",
                         "Disperse", "Evacuation")


def test_resolve_scenario_maps_legacy_names():
    assert resolve_scenario("Registration") == "Arrival & Settling"
    assert resolve_scenario("Lunch Break") == "Circulation & Activity"
    assert resolve_scenario("Keynote Rush") == "Circulation & Activity"
    assert resolve_scenario("Event Close") == "Evacuation"
    assert set(LEGACY_PHASE_ALIASES) == {"Registration", "Lunch Break",
                                         "Keynote Rush", "Event Close"}


def test_resolve_scenario_strict_only_accepts_known_names():
    assert resolve_scenario("Evacuation", strict=True) == "Evacuation"
    assert resolve_scenario("Registration", strict=True) == "Arrival & Settling"
    assert resolve_scenario("Nonsense", strict=True) is None
    assert resolve_scenario(None, strict=False) == DEFAULT_SCENARIO


def test_queue_and_dwell_roles_parse_explicitly():
    desk = parse_behavior_rules('{"type": "queue", "zone": "registration", "service_s": 8}')
    assert (desk["type"], desk["zone"], desk["service_s"]) == ("queue", "registration", 8.0)
    buffet = parse_behavior_rules('{"type": "queue", "zone": "food"}')
    assert buffet["service_s"] == 12.0          # survey-calibrated default
    booth = parse_behavior_rules('{"type": "dwell", "zone": "booth", "dwell_s": 90}')
    assert (booth["type"], booth["zone"], booth["dwell_s"]) == ("dwell", "booth", 90.0)
    stage = parse_behavior_rules('{"type": "attract", "zone": "stage"}')
    assert (stage["type"], stage["zone"]) == ("attract", "stage")


def test_legacy_booth_rules_become_dwell():
    booth = parse_behavior_rules('{"type": "booth", "dwell_s": 120}')
    assert booth["type"] == "dwell"
    assert booth["zone"] == "booth"
    assert booth["dwell_s"] == 120.0


def test_barrier_and_missing_rules_fall_back_to_name_keywords():
    # Shipped catalog rows authored before migration 022 are plain barriers:
    # their identity must still classify them.
    desk = parse_behavior_rules('{"type": "barrier"}', "Registration Desk")
    assert (desk["type"], desk["zone"]) == ("queue", "registration")
    buffet = parse_behavior_rules(None, "Buffet Station")
    assert (buffet["type"], buffet["zone"]) == ("queue", "food")
    stage = parse_behavior_rules('{"type": "barrier"}', "Stage Platform (Large)")
    assert (stage["type"], stage["zone"]) == ("attract", "stage")
    ext = parse_behavior_rules('{"type": "barrier"}', "Fire Extinguisher Station")
    assert ext["type"] == "barrier"


def test_explicit_role_wins_over_name():
    # An admin who marks a table as a barrier keeps it a barrier.
    table = parse_behavior_rules('{"type": "barrier"}', "Round Table (6-seater)")
    assert table["type"] == "barrier" and table["seats"] == 0


def test_seating_rules_still_win_and_clamp():
    rules = parse_behavior_rules('{"seats": 10, "seat_radius": 0.6}')
    assert rules["seats"] == 10 and rules["type"] == "seating"
    assert rules["zone"] is None


def test_service_and_dwell_clamps():
    assert parse_behavior_rules('{"type": "queue", "zone": "food", "service_s": 999}')["service_s"] == 120.0
    assert parse_behavior_rules('{"type": "queue", "zone": "food", "service_s": 0}')["service_s"] == 1.0
    assert parse_behavior_rules('{"type": "dwell", "zone": "booth", "dwell_s": 1}')["dwell_s"] == 10.0
    assert parse_behavior_rules('{"type": "dwell", "zone": "booth", "dwell_s": 99999}')["dwell_s"] == 1800.0


def test_phase_buckets_circulation_and_legacy_keys():
    assert phase_buckets("Arrival & Settling", {}, 10) == {"queue": 10}
    # Legacy Lunch payload distributes food/comfort/exit; booth+stage stay 0.
    counts = phase_buckets("Circulation & Activity",
                           {"food": 60, "comfort": 25, "exit": 15}, 100)
    assert counts == {"food": 60, "booth": 0, "stage": 0,
                      "comfort": 25, "exit": 15, "seated": 0}
    # Legacy Keynote payload maps onto stage + seated.
    counts = phase_buckets("Circulation & Activity",
                           {"stage": 90, "seated": 10}, 100)
    assert counts == {"food": 0, "booth": 0, "stage": 90,
                      "comfort": 0, "exit": 0, "seated": 10}


def test_phase_buckets_evacuation_maps_legacy_seated_to_stay():
    assert phase_buckets("Evacuation", {"exit": 95, "seated": 5}, 100) == \
        {"exit": 95, "stay": 5}
    assert phase_buckets("Disperse", {"exit": 100}, 100) == {"exit": 100, "stay": 0}
```

- [ ] **Step 2: Run tests to verify they fail**

Run (from `backend/`): `.venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py -v`
Expected: collection error — `resolve_scenario`, `SCENARIOS`, etc. do not exist.

- [ ] **Step 3: Implement the vocabulary and parsing in `engine.py`**

Replace the `ALLOWED_PHASES`/`ZONE_KEYWORDS`/`PRIMARY_ZONE`/`PHASE_BUCKETS` block at `engine.py:100-125` and rewrite `parse_behavior_rules` (`engine.py:292-346`) and `phase_buckets` (`engine.py:271-289`). Key logic:

```python
SCENARIOS = ("Arrival & Settling", "Circulation & Activity", "Disperse", "Evacuation")
LEGACY_PHASE_ALIASES = {
    "Registration": "Arrival & Settling",
    "Lunch Break": "Circulation & Activity",
    "Keynote Rush": "Circulation & Activity",
    "Event Close": "Evacuation",
}
DEFAULT_SCENARIO = "Evacuation"

def resolve_scenario(name, strict=False):
    """Canonical scenario for a stored/legacy phase name.

    strict=True returns None for anything unknown (the router turns that into a
    400); strict=False keeps the historical safe default, Event Close ->
    Evacuation, for direct engine calls.
    """
    if not isinstance(name, str) or not name.strip():
        return None if strict else DEFAULT_SCENARIO
    text = name.strip()
    if text in SCENARIOS:
        return text
    if text in LEGACY_PHASE_ALIASES:
        return LEGACY_PHASE_ALIASES[text]
    return None if strict else DEFAULT_SCENARIO

SCENARIO_BUCKETS = {
    "Arrival & Settling": ("queue",),
    "Circulation & Activity": ("food", "booth", "stage", "comfort", "exit", "seated"),
    "Disperse": ("exit", "stay"),
    "Evacuation": ("exit", "stay"),
}

# Compatibility aliases during the staged rollout (JuPedSim imports these).
ALLOWED_PHASES = SCENARIOS
PHASE_BUCKETS = SCENARIO_BUCKETS

PRIMARY_ZONE = {"Arrival & Settling": "registration", "Disperse": "exit", "Evacuation": "exit"}
```

`phase_buckets` keeps the inert Arrival case (`{"queue": n}`), maps legacy `seated` → `stay` when the order is the 2-key exit/stay order, and otherwise calls `_largest_remainder(dist, n, order)` with the scenario's order.

`parse_behavior_rules` gains role fields. Precedence: explicit seating rule → explicit role (`queue|dwell|attract`) → barrier/absent falls to `ROLE_KEYWORDS` name match. Normalize `"booth"` type to `"dwell"` with `zone="booth"`. Clamp `service_s` (default from `ROLE_SERVICE_DEFAULTS`) and `dwell_s` (default `DWELL_DEFAULT`). Return `zone=None` for seating/barrier.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py -v`
Expected: 10 passed.

- [ ] **Step 5: Run the existing simulation tests to see the expected breakage**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_seating.py tests/test_simulation_queue.py -v`
Expected: failures in old phase-name tests — they are rewritten in Tasks 3–4. Do not fix them yet beyond what Task 1 changed (old `PRIMARY_ZONE`/`PHASE_BUCKETS` import compatibility must hold).

---

### Task 2: Asset-driven anchor resolver + payload fields

**Files:**
- Modify: `backend/app/simulation/engine.py:431-466` (`_resolve_anchors` → new `resolve_zone_anchors`, keep `_resolve_anchors` as a wrapper), `engine.py:823-844` (`_empty_result`), `engine.py:1198-1237` (metrics/payload)
- Modify: `backend/app/simulation/router.py:117-155` (placement dict gains role fields)
- Test: `backend/tests/test_simulation_roles.py` (append)

**Interfaces:**
- Consumes: `parse_behavior_rules` output (Task 1).
- Produces (used by Tasks 3–5, 7):
  - `resolve_zone_anchors(width, height, doors, placements, spawn_points) -> dict` with keys:
    - `"zones"`: `{zone: (x, y)}` primary anchor for `registration|food|booth|stage|comfort`
    - `"assets"`: `{zone: [(x, y), ...]}` — each matching placement's center, `AsstP_ID` order
    - `"sources"`: `{zone: "asset"|"override"|"fallback"}`
    - `"exit_doors"`, `"exit_centers"`, `"entrance_center"` (same shapes as `_resolve_anchors`)
  - `placement_behavior(p: dict) -> dict` — normalized role for a placement whether it came from the router (`role`/`role_zone`/`service_s`/`dwell_s` fields present) or a direct engine caller (`behavior`/`name`/`seats` only). Router-fed placements take the explicit role; direct-call placements re-derive through `parse_behavior_rules` on `{type: behavior, seats, seat_radius, dwell_s, service_s}` + `name`/`label`. This is what lets existing tests and legacy callers keep passing name-only placements.
  - `_resolve_anchors(...)` kept as a compatibility wrapper returning
    `(zones, exit_doors, exit_centers, entrance_center)` so the JuPedSim adapter
    (`engine_jupedsim.py:391`) keeps importing until Task 7.
  - Payload additions: `zone_sources`, `zone_assets`; `zone_anchors` unchanged in shape (primary points + `exits`).
- Placement dict consumed from the router now includes `role` (string type), `role_zone`, `service_s`, `dwell_s` in addition to `seats`/`seat_radius`/`behavior`.

- [ ] **Step 1: Write the failing tests** — append to `backend/tests/test_simulation_roles.py`:

```python
from app.simulation.engine import resolve_zone_anchors  # noqa: E402


W, H = 20.0, 15.0
DOORS = [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
         {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"}]


def _placement(pid, x, y, w, h, role="barrier", zone=None, **kw):
    return {"id": pid, "x": x, "y": y, "w": w, "h": h, "rotation": 0,
            "label": "", "name": "", "seats": 0, "seat_radius": 0.55,
            "behavior": role, "role": role, "role_zone": zone,
            "service_s": kw.get("service_s"), "dwell_s": kw.get("dwell_s")}


def test_multiple_buffets_produce_multiple_anchors_in_id_order():
    placements = [
        _placement(1, 2.0, 2.0, 3.0, 0.8, role="queue", zone="food"),
        _placement(2, 12.0, 11.0, 3.0, 0.8, role="queue", zone="food"),
    ]
    r = resolve_zone_anchors(W, H, DOORS, placements, [])
    assert r["assets"]["food"] == [(3.5, 2.4), (13.5, 11.4)]
    assert r["zones"]["food"] == (3.5, 2.4)         # primary = first in id order
    assert r["sources"]["food"] == "asset"
    assert r["assets"]["booth"] == [] and r["sources"]["booth"] == "fallback"


def test_override_replaces_the_whole_anchor_list():
    placements = [_placement(1, 2.0, 2.0, 3.0, 0.8, role="queue", zone="food")]
    r = resolve_zone_anchors(W, H, DOORS, placements,
                             [{"zone": "food", "x": 7.0, "y": 7.0}])
    assert r["assets"]["food"] == [(7.0, 7.0)]
    assert r["zones"]["food"] == (7.0, 7.0)
    assert r["sources"]["food"] == "override"


def test_missing_zone_falls_back_to_the_geometric_default():
    r = resolve_zone_anchors(W, H, DOORS, [], [])
    assert r["sources"]["food"] == "fallback"
    assert r["zones"]["food"] == (W * 0.8, H * 0.2)
    assert r["zones"]["comfort"] == (W * 0.2, H * 0.85)
    assert r["zones"]["booth"] == (W * 0.5, H * 0.5)


def test_exit_doors_include_entrances():
    r = resolve_zone_anchors(W, H, DOORS, [], [])
    assert len(r["exit_centers"]) == 2
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py -v`
Expected: New resolver tests FAIL with `ImportError: cannot import name 'resolve_zone_anchors'`.

- [ ] **Step 3: Implement `resolve_zone_anchors` in `engine.py`**

Role-driven anchor collection: for each placement, dispatch on `placement_behavior(p)`: `queue`+`zone=="registration"` → `registration`; `queue`+`"food"` → `food`; `dwell`+`"booth"` → `booth`; `attract`+`"stage"` → `stage`; `seating`/`barrier` contribute no anchors. Keep the existing door/exit/entrance block unchanged. Fallbacks: registration=entrance center, food=(0.8w, 0.2h), stage=(0.5w, 0.25h), comfort=(0.2w, 0.85h), booth=(0.5w, 0.5h). Sources: `override` if a spawn point matches, `asset` if any placement matched, else `fallback`. Rewrite `_resolve_anchors` as the wrapper.

- [ ] **Step 4: Update the router placement dict** (`router.py:118-155`)

After `behavior = parse_behavior_rules(...)`:
```python
"behavior": behavior["type"],
"role": behavior["type"],
"role_zone": behavior["zone"],
"service_s": behavior["service_s"],
"dwell_s": behavior["dwell_s"],
```
Structural columns keep `"role": "barrier"`, `"role_zone": None`.

- [ ] **Step 5: Add `zone_sources` + `zone_assets` to the result payloads**

In `engine.py` `run_simulation` and `_empty_result`, compute with `resolve_zone_anchors`, include:
```python
"zone_sources": {z: sources[z] for z in ("food", "comfort", "registration", "stage", "booth")},
"zone_assets": {z: assets[z] for z in ("food", "comfort", "registration", "stage", "booth")},
```
Zones unused by the scenario read `"none"` (set after bucket computation). Build `zone_anchors` from `zones` exactly as today.

- [ ] **Step 6: Run tests to verify they pass and nothing else broke**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py tests/test_simulation_storage.py -v`
Expected: all pass. (`test_simulation_storage` guards payload loading.)

---

### Task 3: Builtin engine — Arrival & Settling with the dispersed holding area

**Files:**
- Modify: `backend/app/simulation/engine.py:846-1010` (`run_simulation` setup), queue loop `1023-1114`, forced completion `1045-1055`
- Test: `backend/tests/test_simulation_queue.py` (rewrite), `backend/tests/test_simulation_seating.py` (Arrival sections)

**Interfaces:**
- Consumes: `resolve_zone_anchors`, `phase_buckets`, `resolve_scenario` (Tasks 1–2).
- Produces:
  - `holding_positions(anchor, w, h, rects, count) -> list[tuple[float, float]]` — `anchor` is the first registration anchor `(x, y)`; deterministic, min-spacing 0.5 m, clear of furniture, in a band 1.5–4 m around it, projected inside the room; grid fallback when the band cannot hold everyone.
  - `assign_nearest(origin, anchors) -> int` — index of the nearest anchor, ties by index (deterministic). Used by Arrival (queue choice) and by Task 4 (buffet/stage/booth choice).
  - Scenario key in the returned payload: `phase` = canonical name.
  - New `Arrival & Settling` semantics: staged spawn (existing 1.2 s stagger), queue assigned to the **nearest registration anchor** from the spawn point, holding + retry when the line is full.
  - New integrity field consumed by the router notification: `zone_sources` (already in payload from Task 2).

- [ ] **Step 1: Write the failing tests** — replace the body of `backend/tests/test_simulation_queue.py` with scenario-based tests:

```python
"""Arrival queue model: balking + dispersed holding (Module 5).

Run with:  .venv/Scripts/python.exe -m pytest tests/test_simulation_queue.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.engine import run_simulation  # noqa: E402

INPUTS = {
    "width": 20.0, "height": 15.0, "occupancy": 100,
    "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
              {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"}],
    "placements": [
        {"id": 1, "x": 9.0, "y": 11.0, "w": 2.0, "h": 0.6, "rotation": 0,
         "label": "Registration Desk", "name": "Registration Desk", "seats": 0,
         "seat_radius": 0.55, "behavior": "queue", "role": "queue",
         "role_zone": "registration", "service_s": 10.0, "dwell_s": None},
    ],
}
CONFIG = {"phase": "Arrival & Settling", "zone_distribution": {},
          "speed_multiplier": 1.0, "spawn_points": []}


def test_arrival_simulation_is_deterministic():
    a, b = run_simulation(INPUTS, CONFIG), run_simulation(INPUTS, CONFIG)
    assert a["timesteps"]["frames"] == b["timesteps"]["frames"]
    assert a["metrics"] == b["metrics"]


def test_arrival_nobody_is_lost_to_the_geometry():
    m = run_simulation(INPUTS, CONFIG)["metrics"]
    assert m["ejected_count"] == 0


def test_arrival_simulates_every_requested_occupant():
    m = run_simulation(INPUTS, CONFIG)["metrics"]
    assert m["agent_count"] == 100
    assert m["requested_occupancy"] == 100


def test_arrival_is_not_dependent_on_the_distribution():
    a = run_simulation(INPUTS, {**CONFIG, "zone_distribution": {"food": 90}})
    b = run_simulation(INPUTS, {**CONFIG, "zone_distribution": {}})
    assert a["metrics"]["participant_count"] == b["metrics"]["participant_count"]


def test_holding_area_keeps_the_arrival_flow_moving():
    # The old model packed 100 arrivals against a 15-slot line; with the
    # holding area the run completes the flow instead of jamming. Builtin
    # Arrival reached ~94% before the rework (old Registration notes), so the
    # regression bar sits well below that but far above a jam.
    result = run_simulation(INPUTS, CONFIG)
    m = result["metrics"]
    assert m["ejected_count"] == 0
    assert m["spawn_failed_count"] == 0
    assert (m["crowd_reach_percent"] or 0) >= 80.0
```

- [ ] **Step 2: Run to verify failures**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_queue.py -v`
Expected: FAIL — the engine treats `"Arrival & Settling"` as unknown and coerces to Event Close (no queue, participants evacuate).

- [ ] **Step 3: Implement**

In `run_simulation`: resolve with `scenario = resolve_scenario(config.get("phase"))`, then
```python
resolved = resolve_zone_anchors(w, h, doors, placements, spawn_points)
anchors, assets, sources = resolved["zones"], resolved["assets"], resolved["sources"]
exit_doors, exit_centers, entrance = (resolved["exit_doors"], resolved["exit_centers"],
                                      resolved["entrance_center"])
```
Implement the Arrival branch:
- Build one `queue` per registration anchor (`_queue_slots` per anchor) with `service_s` from the placement (fallback `SERVICE_REGISTRATION`).
- Assign each streamed occupant to the nearest queue from its spawn point (`min` over queue slot-0 squared distance; ties by anchor order).
- Add `holding_positions(...)`; an occupant whose queue is full (`len(queue_list) >= QUEUE_SLOTS`) retargets to the assigned holding spot instead of pressing the line. Each tick, a holding occupant within `ZONE_RADIUS` of its spot that finds a free slot retargets to the queue tail.
- Preserve `BALK_AFTER` (90 s approaching) and `BALK_QUEUED_AFTER` (240 s in-line) balking; balked/served occupants still walk to their own seat, else the post point.
- Register `pending` at `int(i * 1.2)` ticks as today.

- [ ] **Step 4: Run to verify pass**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_queue.py -v`
Expected: 5 passed.

- [ ] **Step 5: Re-run determinism validation for the builtin engine**

Run (from `backend/`): `.venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py tests/test_simulation_queue.py -v`
Expected: all pass; no RNG introduced (grep the diff for `random`).

---

### Task 4: Builtin engine — Circulation (booth tours), Disperse, Evacuation

**Files:**
- Modify: `backend/app/simulation/engine.py` — scenario branches in `run_simulation` (old Lunch/Keynote/Event Close at `932-988`), primary-zone computation `990-992`, booth dwell handling in the main loop (completion logic ~`1045-1114`), `_empty_result`
- Test: `backend/tests/test_simulation_seating.py` (rewrite phases → scenarios, add booth tour tests), `backend/tests/test_simulation_queue.py` (Lunch → Circulation food queue)

**Interfaces:**
- Consumes: `resolve_zone_anchors`, `phase_buckets`, `assign_nearest`, `placement_behavior` (Tasks 1–3).
- Produces:
  - `booth_sequence(start_index, count) -> list[int]` — co-prime stride permutation starting at `start_index` (same technique as `seat_order`); for `count == 1` returns `[0]`.
  - Builtin semantics:
    - `Circulation & Activity`: buckets `food|booth|stage|comfort|exit|seated`; food goes to the nearest buffet queue and returns to its own seat; booth gets the dwell tour (waypoint per booth, `dwell_s` hold at each, own seat after the last); stage gathers; comfort walks to the comfort anchor; exit leaves via nearest exit; seated is passive.
    - Primary zone = largest participant bucket in order `booth, stage, food, comfort` (ties to the earlier key; `exit` when none).
    - `Disperse`: exit share physically crosses the nearest exit door; `rset` stays `None`; `stay` is passive and reported only as `seated_static_count` (no did-not-evacuate wording — router Task 5).
    - `Evacuation`: today's Event Close physics with the `stay` key; RSET measured.
  - `per_minute` snapshots + heatmap count zone membership within 6 m of **any** anchor of the zone (`assets[zone]`), adding `booth`.

- [ ] **Step 1: Rewrite the scenario tests** in `backend/tests/test_simulation_seating.py` against the file's existing `_inputs`/`_run` fixtures (`test_simulation_seating.py:207-234`)

Changes, all in this file:

1. **`test_phase_buckets` parametrization (`:184-192`)** — new expectations (the Circulation dict now carries all six keys):

```python
@pytest.mark.parametrize("scenario,dist,expected", [
    ("Arrival & Settling", {"food": 90, "comfort": 5, "exit": 5}, {"queue": 100}),
    ("Circulation & Activity", {"food": 60, "comfort": 25, "exit": 15},
     {"food": 60, "booth": 0, "stage": 0, "comfort": 25, "exit": 15, "seated": 0}),
    ("Circulation & Activity", {"stage": 90, "seated": 10},
     {"food": 0, "booth": 0, "stage": 90, "comfort": 0, "exit": 0, "seated": 10}),
    ("Evacuation", {"exit": 95, "seated": 5}, {"exit": 95, "stay": 5}),
])
def test_phase_buckets(scenario, dist, expected):
    assert phase_buckets(scenario, dist, 100) == expected


@pytest.mark.parametrize("scenario,expected", [
    ("Circulation & Activity", {"food": 10, "booth": 0, "stage": 0,
                                "comfort": 10, "exit": 80, "seated": 0}),
    ("Evacuation", {"exit": 100, "stay": 0}),
])
def test_legacy_payloads_reroute_to_the_new_keys(scenario, expected):
    # Pre-fix runs stored {food, comfort, exit} for every phase; for Evacuation
    # those keys did not encode a destination split, so they route 100% to the
    # exit — the honest reproduction of what those runs simulated.
    assert phase_buckets(scenario, {"food": 10, "comfort": 10, "exit": 80}, 100) == expected
```

2. **Engine outcome tests (`:237-298`)** — rename phases/keys only:
   - `"Keynote Rush"` → `"Circulation & Activity"` (distributions already use `stage`/`seated`).
   - `"Lunch Break"` → `"Circulation & Activity"` (distributions already use `food`/`comfort`/`exit`).
   - `"Event Close"` → `"Evacuation"` (rename the test to `test_occupants_who_stay_do_not_evacuate`).
   - `"Registration"` → `"Arrival & Settling"` in `test_registration_ignores_the_distribution`.
   - `test_runs_are_byte_identical` uses `"Circulation & Activity"`.

3. **Add booth + zone-source tests** (new helpers + cases):

```python
def _booth(pid, x, y, dwell_s=60.0):
    return {"id": pid, "x": x, "y": y, "w": 3.0, "h": 3.0,
            "label": "Exhibition Booth", "name": "Exhibition Booth",
            "category": "Structures", "seats": 0, "seat_radius": 0.55,
            "behavior": "dwell", "role": "dwell", "role_zone": "booth",
            "service_s": None, "dwell_s": dwell_s}


def _run_with(placements, scenario, dist, occupancy=40):
    inputs = _inputs(occupancy)
    # keep the two non-table placements, then append the scenario's own assets
    inputs["placements"] = inputs["placements"][:2] + placements
    return run_simulation(inputs, {"phase": scenario, "zone_distribution": dist,
                                   "speed_multiplier": 1.0, "spawn_points": []})


def test_booth_tour_honours_dwell_and_moves():
    booths = [_booth(20, 4.0, 10.5), _booth(21, 10.0, 10.5), _booth(22, 16.0, 10.5)]
    result = _run_with(booths, "Circulation & Activity", {"booth": 100}, occupancy=40)
    m = result["metrics"]
    assert m["participant_count"] > 0
    assert m["avg_time_to_zone"] >= 60.0, "reached only after the first dwell completes"
    assert len(result["timesteps"]["frames"]) > 5, "a tour is movement, not a single hop"


def test_zone_sources_report_asset_vs_fallback():
    result = _run("Circulation & Activity", {"stage": 100})
    assert result["zone_sources"]["stage"] == "asset"       # _inputs has a Stage placement
    assert result["zone_sources"]["booth"] == "fallback"    # no booths placed


def test_zone_sources_override_wins():
    inputs = _inputs()
    inputs["placements"] = inputs["placements"][2:]          # tables only
    result = run_simulation(inputs, {
        "phase": "Circulation & Activity", "zone_distribution": {"stage": 100},
        "speed_multiplier": 1.0,
        "spawn_points": [{"zone": "stage", "x": 3.0, "y": 3.0}]})
    assert result["zone_sources"]["stage"] == "override"
    assert result["zone_anchors"]["stage"] == (3.0, 3.0)
```

Keep the existing seating/heatmap/determinism assertions; change every old phase name to its scenario.

- [ ] **Step 2: Run to verify failures**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_seating.py -v`
Expected: FAIL — Circulation routes booth/stage buckets through old Lunch/Keynote branches; booth tours absent; `zone_sources` not asserted.

- [ ] **Step 3: Implement the scenario branches**

Rewrite the `else` branch (`engine.py:932-988`) as `scenario_buckets`-driven:

```python
elif scenario == "Circulation & Activity":
    # queues: one per food anchor; occupants assigned to the nearest from their seat
elif scenario == "Disperse":      # exit door crossing, no RSET
elif scenario == "Evacuation":    # today's Event Close
```

Booth tour: build `waypoints = [(bx, by, None, "booth"), ...]` in `booth_sequence(assign_nearest(seat, assets["booth"]), len(assets["booth"]))` order; set `ag.wp_hold = dwell_s` so the existing arrival check requires the agent to remain within the arrival radius for `dwell_s` before advancing (`wp_since` comparison in the completion logic). After the last booth, `wps.append(own seat waypoint)` or the current standing point. Mark reached at the first completed booth dwell. Primary zone via the new helper. `Disperse` reuses the Event Close branch with `rset_enabled=False` and `stay` passive.

- [ ] **Step 4: Update `test_simulation_queue.py` food-queue test**

Rename `CONFIG` phase `"Lunch Break"` → `"Circulation & Activity"` with `zone_distribution={"food": 100}`; assert the balk model still applies (no one stays forever; `unseated_count` semantics preserved).

- [ ] **Step 5: Run the full backend simulation test set**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py tests/test_simulation_seating.py tests/test_simulation_queue.py tests/test_simulation_storage.py -v`
Expected: all pass.

---

### Task 5: Router — aliases, canonical storage, capabilities endpoint, caveats

**Files:**
- Modify: `backend/app/simulation/router.py` — validation `188-211`, config build `223-228`, persistence `234-240`, notification `258-308`; new endpoint after `create_simulation`
- Modify: `backend/app/schemas.py:294-302` — `SimulationCreate` docstring only (no field changes)
- Test: `backend/tests/test_simulation_roles.py` (capabilities unit), new `backend/tests/test_simulation_capabilities.py`

**Interfaces:**
- Consumes: `resolve_scenario`, `SCENARIO_BUCKETS`, `resolve_zone_anchors`, `placement_behavior`, `build_seats` (Tasks 1–2), `_load_simulation_inputs` (router).
- Produces:
  - `_validate_run_config(phase: str, dist: dict) -> str` — pure helper returning the canonical scenario or raising `HTTPException(400)`. `POST` uses it so the rules are unit-testable without a DB.
  - `_build_capabilities(inputs: dict) -> dict` — pure helper (testable with a synthetic `inputs` dict) returning the response documented below; the endpoint is a 3-line wrapper.
  - `POST /simulation/projects/{id}/runs` accepts canonical names and legacy aliases; **stores the canonical scenario** in `Sim_EventPhase` and `config["phase"]`.
  - Distribution validation: `keys <= set(SCENARIO_BUCKETS[scenario]) | {"seated"}` (legacy synonym) — reject others.
  - `GET /simulation/projects/{proj_id}/capabilities` — premium + owner; response:
    ```json
    {
      "scenarios": [
        {"name": "Arrival & Settling",
         "note": "Everyone enters, checks in at a desk when one is placed, then takes a seat.",
         "keys": [
           {"key": "checkin", "label": "Check-in desk", "available": true,
            "source": "asset", "count": 1, "anchors": [[x, y]], "service_s": 10.0}]},
        {"name": "Circulation & Activity",
         "note": "Where each seated occupant goes: only activities with placed assets are offered.",
         "keys": [
           {"key": "food", "label": "Queue at the buffet", "available": true, "source": "asset",
            "count": 2, "anchors": [[x, y]], "service_s": 12.0},
           {"key": "booth", "label": "Browse exhibition booths", "available": true, "source": "asset",
            "count": 6, "anchors": [[x, y]], "dwell_s": 120.0},
           {"key": "stage", "label": "Gather at the stage", "available": true, "source": "asset",
            "count": 1, "anchors": [[x, y]]},
           {"key": "comfort", "label": "Go to the comfort room", "available": true,
            "source": "fallback|override", "count": 0, "anchors": [[x, y]]},
           {"key": "exit", "label": "Leave the venue", "available": true, "source": "doors",
            "count": 2, "anchors": [[x, y]]},
           {"key": "seated", "label": "Stay seated", "available": true, "residual": true}]},
        {"name": "Disperse",
         "note": "Casual end-of-event leaving. No RSET; people still inside are not a safety finding.",
         "keys": [
           {"key": "exit", "label": "Leave the venue", "available": true, "source": "doors",
            "count": 2, "anchors": [[x, y]]},
           {"key": "stay", "label": "Stay inside", "available": true, "residual": true}]},
        {"name": "Evacuation",
         "note": "Emergency egress. RSET is measured; the stay share is reported as not evacuated.",
         "keys": [
           {"key": "exit", "label": "Evacuate to the nearest exit", "available": true,
            "source": "doors", "count": 2, "anchors": [[x, y]]},
           {"key": "stay", "label": "Stay inside", "available": true, "residual": true}]}
      ],
      "seat_capacity": 0, "occupancy": 250
    }
    ```
    `available` is `false` for `food|booth|stage` with `source == "fallback"`; anchors are the asset-derived list (or the single fallback point). `seat_capacity` = `len(build_seats(placements, w, h, rects))`.
  - `GET /simulation/runs/{run_id}/analytics` passes through `zone_sources`, `zone_assets`, and the canonical `phase` (already stored) from the run payload so web/mobile caveats work on reopened runs.
  - Notification wording: scenario name; `stay` note for Evacuation reads "did not evacuate"; for Disperse "stayed inside"; zone-fallback caveat appended when any of `food|booth|stage` is `"fallback"` and has a non-zero share.

- [ ] **Step 1: Write the failing tests** — create `backend/tests/test_simulation_capabilities.py` in the repo's fake/pure style (`test_reports_access.py` shows the pattern; backend tests do not use a live DB). Cover:

```python
"""Capabilities + scenario validation for the asset-driven rework.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_simulation_capabilities.py -v
"""

import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.router import _build_capabilities, _validate_run_config  # noqa: E402


INPUTS = {
    "width": 20.0, "height": 15.0, "occupancy": 120,
    "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
              {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"}],
    "placements": [
        {"id": 1, "x": 4.0, "y": 1.5, "w": 3.0, "h": 0.8, "rotation": 0,
         "label": "Buffet Station", "name": "Buffet Station", "seats": 0,
         "seat_radius": 0.55, "behavior": "queue", "role": "queue",
         "role_zone": "food", "service_s": 12.0, "dwell_s": None},
        {"id": 2, "x": 4.0, "y": 10.5, "w": 3.0, "h": 3.0, "rotation": 0,
         "label": "Exhibition Booth", "name": "Exhibition Booth", "seats": 0,
         "seat_radius": 0.55, "behavior": "dwell", "role": "dwell",
         "role_zone": "booth", "service_s": None, "dwell_s": 120.0},
        {"id": 3, "x": 10.0, "y": 10.5, "w": 3.0, "h": 3.0, "rotation": 0,
         "label": "Exhibition Booth", "name": "Exhibition Booth", "seats": 0,
         "seat_radius": 0.55, "behavior": "dwell", "role": "dwell",
         "role_zone": "booth", "service_s": None, "dwell_s": 120.0},
        {"id": 4, "x": 4.0, "y": 6.0, "w": 1.5, "h": 1.5, "rotation": 0,
         "label": "Round Table", "name": "Round Table (6-seater)", "seats": 6,
         "seat_radius": 0.55, "behavior": "seating", "role": "seating",
         "role_zone": None, "service_s": None, "dwell_s": None},
    ],
}


def test_capabilities_reports_asset_counts_and_gating():
    caps = _build_capabilities(INPUTS)
    circ = next(s for s in caps["scenarios"] if s["name"] == "Circulation & Activity")
    keys = {k["key"]: k for k in circ["keys"]}
    assert keys["food"]["count"] == 1 and keys["food"]["available"] is True
    assert keys["booth"]["count"] == 2 and keys["booth"]["dwell_s"] == 120.0
    assert keys["stage"]["available"] is False and keys["stage"]["source"] == "fallback"
    assert keys["exit"]["source"] == "doors"


def test_capabilities_arrival_and_disperse_keys():
    caps = _build_capabilities(INPUTS)
    assert [s["name"] for s in caps["scenarios"]] == [
        "Arrival & Settling", "Circulation & Activity", "Disperse", "Evacuation"]
    arrive = next(s for s in caps["scenarios"] if s["name"] == "Arrival & Settling")
    assert arrive["keys"][0]["key"] == "checkin"
    disp = next(s for s in caps["scenarios"] if s["name"] == "Disperse")
    assert [k["key"] for k in disp["keys"]] == ["exit", "stay"]


def test_validate_run_config_accepts_canonical_and_aliases():
    assert _validate_run_config("Lunch Break", {"food": 100}) == "Circulation & Activity"
    assert _validate_run_config("Evacuation", {"exit": 95, "stay": 5}) == "Evacuation"
    assert _validate_run_config("Registration", {}) == "Arrival & Settling"


def test_validate_run_config_rejects_unknown_and_bad_keys():
    with pytest.raises(HTTPException) as exc:
        _validate_run_config("Nonsense", {})
    assert exc.value.status_code == 400
    with pytest.raises(HTTPException) as exc:
        _validate_run_config("Evacuation", {"food": 100})
    assert exc.value.status_code == 400
```

- [ ] **Step 2: Run to verify failures**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_capabilities.py -v`
Expected: FAIL — endpoint absent, validation rejects canonical names.

- [ ] **Step 3: Implement the helpers + endpoint**

Add `_validate_run_config(phase, dist)` and `_build_capabilities(inputs)` to `router.py`. The endpoint:

```python
@router.get("/projects/{proj_id}/capabilities")
async def get_capabilities(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await _load_simulation_inputs(proj_id, db)
    return _build_capabilities(inputs)
```

`create_simulation` replaces its inline phase/key validation with:
```python
scenario = _validate_run_config(data.Sim_EventPhase, dist)
```
and builds `config = {"phase": scenario, ...}`; `SimulationRun(Sim_EventPhase=scenario, ...)`.

- [ ] **Step 4: Run to verify pass**

Run: `.venv/Scripts/python.exe -m pytest tests/test_simulation_capabilities.py tests/test_reports_flow_export.py -v`
Expected: capabilities tests pass; export test fails only where it asserts old phase strings (fixed next).

- [ ] **Step 5: Update analytics passthrough, notification, and flow export**

`get_flow_analytics` (`router.py:368-401`): add `"zone_sources": payload.get("zone_sources", {})` and `"zone_assets": payload.get("zone_assets", {})` to the response dict.

`router.py:286`: `phase == "Event Close"` → `scenario == "Evacuation"`; add the Disperse branch and zone-fallback caveat. `flow_export.py:98`: zone header list becomes `["Food", "Booth", "Stage", "Comfort", "Registration", "Exit"]`; update `build_flow_csv`/`build_flow_pdf` zone iteration and the limitations note. Update `backend/tests/test_reports_flow_export.py` fixtures to `"Circulation & Activity"` / `"Evacuation"`.

Run: `.venv/Scripts/python.exe -m pytest tests/test_reports_flow_export.py tests/test_simulation_capabilities.py -v`
Expected: pass.

---

### Task 6: Migration 022 + seed role updates

**Files:**
- Create: `backend/migrations/022_asset_simulation_roles.sql`
- Modify: `backend/migrations/002_seed_data.sql:43-65`, `backend/migrations/007_asset_behavior_rules.sql:21-45`

**Interfaces:**
- Consumes: the role JSON shapes from Task 1.
- Produces: shipped catalog declares `queue`/`dwell`/`attract` roles.

- [ ] **Step 1: Write the migration** (guarded so admin edits survive):

```sql
-- 022_asset_simulation_roles.sql
-- Asset-driven simulation: the shipped catalog declares explicit activity roles
-- consumed by the crowd model (KB Table 10 Asset_BehaviorRules).
-- Guarded on the exact legacy seed values so admin edits are never overwritten.

UPDATE Asset SET Asset_BehaviorRules = '{"type": "queue", "zone": "registration", "service_s": 10}'
WHERE Asset_Name = 'Registration Desk'
  AND Asset_BehaviorRules IN ('{"type": "barrier"}', '{"type": "barrier", "zone": null}');

UPDATE Asset SET Asset_BehaviorRules = '{"type": "queue", "zone": "food", "service_s": 12}'
WHERE Asset_Name = 'Buffet Station'
  AND Asset_BehaviorRules IN ('{"type": "barrier"}', '{"type": "barrier", "zone": null}');

UPDATE Asset SET Asset_BehaviorRules = '{"type": "attract", "zone": "stage"}'
WHERE Asset_Name IN ('Stage Platform (Small)', 'Stage Platform (Large)')
  AND Asset_BehaviorRules IN ('{"type": "barrier"}', '{"type": "barrier", "zone": null}');

UPDATE Asset SET Asset_BehaviorRules = '{"type": "dwell", "zone": "booth", "dwell_s": 120}'
WHERE Asset_Name = 'Exhibition Booth (3x3m)'
  AND Asset_BehaviorRules IN ('{"type": "booth", "dwell_s": 120}', '{"type": "barrier"}');
```

Update `002_seed_data.sql` and `007_asset_behavior_rules.sql` inserts to the same JSON so fresh installs skip the migration diff.

- [ ] **Step 2: Apply and verify**

Run (from `backend/`): `.venv/Scripts/python.exe init_db.py`
Expected: `022_asset_simulation_roles.sql` applies (or is already recorded in `schema_migrations` on re-run).

Create a throwaway `backend/check_roles_tmp.py`, run it, then delete it:

```python
import os
import psycopg2
from dotenv import load_dotenv

load_dotenv()
conn = psycopg2.connect(os.environ["DATABASE_URL"])
cur = conn.cursor()
cur.execute("""SELECT Asset_Name, Asset_BehaviorRules FROM Asset
               WHERE Asset_Name = ANY(%s)""",
            (["Registration Desk", "Buffet Station", "Stage Platform (Small)",
              "Stage Platform (Large)", "Exhibition Booth (3x3m)"],))
for name, rules in cur.fetchall():
    print(name, "->", rules)
```

Expected: the four role JSON shapes from Step 1. Then run `.venv/Scripts/python.exe -m pytest tests/ -v` — the full suite stays green (Task 5 already updated anything affected).

---

### Task 7: JuPedSim adapter parity

**Files:**
- Modify: `backend/app/simulation/engine_jupedsim.py` — import list `48-60`, scenario setup `381-415, 493-638`, streaming `666-688`, queues `727-778`, ejection `690-713`, metrics `805-957`

**Interfaces:**
- Consumes: `resolve_scenario`, `SCENARIO_BUCKETS`, `resolve_zone_anchors`, `assign_nearest`, `booth_sequence`, `holding_positions` (Tasks 1–4).
- Produces: identical semantics per scenario; delete `STREAM_INTERVAL` (0.12) and use the builtin stagger (`0.1 * 12` ticks = 1.2 s) so streaming matches; holding area modeled as a waypoint stage + journey switch on free slots; booth tours as per-agent journeys with a waypoint stage per booth and dwell enforced by the tracker's `wp_since` check; `zone_sources`/`zone_assets` from the shared resolver; `per_minute` gains `booth`.

- [ ] **Step 1: Update imports and constants**

Import the Task 1–4 names; remove `ALLOWED_PHASES`, `PHASE_BUCKETS`, `PRIMARY_ZONE`, `_resolve_anchors` imports (their replacements are now shared). Replace `STREAM_INTERVAL` usage with the builtin parity constant.

- [ ] **Step 2: Scenario setup parity**

- Arrival: one `QueueStage` per registration anchor; nearest-queue assignment; holding waypoint stage + tracker retry (switch journey into the queue journey when `count_enqueued() < QUEUE_SLOTS` and the agent is at its holding spot); seat journeys unchanged.
- Circulation: per-anchor food queues; booth journeys per browser (sequence of booth waypoint stages + seat); stage/comfort/exit journeys; passive `stay`.
- Disperse: exit journeys, `is_evac=False` but door-crossing completion via exit stages (same as Evacuation); RSET suppressed at metric assembly.
- Evacuation: today's Event Close.

- [ ] **Step 3: Tracker/metrics parity**

Reuse `resolve_scenario`; `primary_centers` uses `zone_assets[primary]`; `_snapshot` zone membership checks all anchors; `zone_sources`/`zone_assets` added to the returned dict; RSET only for Evacuation.

- [ ] **Step 4: Verify against the builtin engine**

Run (from `backend/`): `.venv/Scripts/python.exe -m pytest tests/test_simulation_roles.py -v`
Then run a direct parity smoke using the Task 3 test fixture:

```bash
.venv/Scripts/python.exe -c "import sys; sys.path.insert(0, '.'); sys.path.insert(0, 'tests'); import importlib.util as u; s=u.spec_from_file_location('tq','tests/test_simulation_queue.py'); m=u.module_from_spec(s); s.loader.exec_module(m); from app.simulation.engine import run_simulation as b; from app.simulation.engine_jupedsim import run_simulation as j; rb=b(m.INPUTS, m.CONFIG); rj=j(m.INPUTS, m.CONFIG); print('builtin', rb['metrics']['participant_count'], rb['metrics']['ejected_count']); print('jupedsim', rj['metrics']['participant_count'], rj['metrics']['ejected_count'])"
```

Expected: both engines run; `participant_count` equal; jupedsim `ejected_count` is a small fraction of 100 (not ~90 as before the fix).
Implementation note: if the JuPedSim wheel is unavailable on this machine, Tasks 7–8 verification is blocked; record the blocker instead of guessing.

---

### Task 8: Validation scripts + full backend gate

**Files:**
- Modify: `backend/validation/verify_determinism.py:40-90` (scenarios + legacy alias scenario), `backend/validation/verify_seating.py:50-170` (scenario semantics, booth dwell, Arrival reach warning)
- Test: run the full backend suite

**Interfaces:**
- Consumes: everything in Stage 1.
- Produces: committed validation output under `backend/validation/output/` reflecting the new scenarios.

- [ ] **Step 1: Update `verify_determinism.py`**

Scenarios: `Arrival & Settling` (furnished desk + tables), `Circulation & Activity` (buffets + booths + stage), `Evacuation`, and a `legacy-alias` scenario that feeds `Lunch Break` with `{food, comfort, exit}` and asserts it equals `Circulation & Activity` with the mapped keys. Both engines byte-identical per scenario.

- [ ] **Step 2: Update `verify_seating.py`**

Assert per scenario, both engines: distribution semantics (participation/destination counts match the promise), layout gating (`booth` with no booths → `zone_sources == "fallback"`), empty heatmap with no walkers, seated occupants hold the occupant load, booth dwell (`avg_time_to_zone >= dwell_s` for a pure booth run), and the Arrival reach on the furnished room (record `crowd_reach_percent`; warn when `ejected_count > 10%` of agents — the old "known open issue" warning line `verify_seating.py:144` is replaced by the assertion target).

- [ ] **Step 3: Run validation + full suite**

Run (from `backend/`):
```bash
.venv/Scripts/python.exe validation/verify_determinism.py
.venv/Scripts/python.exe validation/verify_seating.py
.venv/Scripts/python.exe -m pytest tests/ -v
```
Expected: determinism byte-identical per engine; seating checks pass; full suite green. RiMEA/Wuppertal scripts are untouched (they drive JuPedSim directly) and must not be re-run as part of this plan.

---

## Stage 2 — Web

### Task 9: Web API + slice — capabilities and payload fields

**Files:**
- Modify: `venflo-web/src/api/endpoints.js:279-288`, `venflo-web/src/store/simulationSlice.js`

**Interfaces:**
- Produces:
  - `simulationApi.capabilities(projId) -> Promise<Capabilities>` (`GET /simulation/projects/{id}/capabilities`).
  - Slice state adds `capabilities: {}` (keyed by project id), thunk `fetchCapabilitiesAsync(projId)`, and `payloadToAnalytics` adds `zoneSources: data.zone_sources || {}` and `zoneAssets: data.zone_assets || {}` (POST reads `data.zone_sources`; GET top-level — mirror the existing `data.metrics` fallback pattern).
  - `Capabilities` shape: `{scenarios: [{name, note, keys: [{key, label, available, source, count, anchors, service_s?, dwell_s?, residual?}]}], seat_capacity, occupancy}`.

- [ ] **Step 1: Add endpoint + thunk + state**

Follow the existing thunk style (`rejectWithValue(err.message)`); add `fetchCapabilitiesAsync.fulfilled` reducer storing `state.capabilities[projId] = data`.

- [ ] **Step 2: Verify**

Run (from `venflo-web/`): `npm run lint`
Expected: clean.

---

### Task 10: Web Simulation screen — scenarios, dynamic sliders, asset anchors

**Files:**
- Modify: `venflo-web/src/features/planner/Simulation.jsx:23-125` (presets), `164-181` (mount fetches), `201-257` (run/anchor handling), `262-280` (primary-zone highlight), `497-606` (slider/anchor/run UI)
- Test: `venflo-web/src/features/flow/flowComponents.test.jsx` (only if component contracts change)

**Interfaces:**
- Consumes: `capabilities` from the slice (Task 9), run payload `zoneSources`/`zoneAssets`.
- Produces: scenario dropdown driven by capabilities; sliders only for `available` keys with defaults `{food: 60, booth: 15, stage: 10, comfort: 10, exit: 5, seated: residual, stay: residual}`; anchor markers from `zoneAssets`/`zoneAnchors`; click-to-place override per activity sent as `Sim_SpawnPoints`; primary-zone highlight derived from the selected run's `zoneSources`/distribution (largest non-residual participant bucket; `registration` for Arrival, `exit` for Disperse/Evacuation).

- [ ] **Step 1: Replace the phase presets**

Delete the `phases` constant; render scenario options from `capabilities.scenarios`. Each scenario shows its `note`; Arrival renders the informational `checkin` row (no slider).

- [ ] **Step 2: Build sliders from capability keys**

`available: false` keys are hidden for Circulation (layout gating); `residual: true` keys are read-only derived (existing `derived` logic).

- [ ] **Step 3: Anchor markers + overrides**

Draw all `anchors` per key on the canvas (small dots + label); keep the override list UI. Overrides continue to be sent as `Sim_SpawnPoints: [{zone, x, y}]`.

- [ ] **Step 4: Highlight + caveats**

Primary-zone highlight uses `run.zoneAssets[primary]` when present, else `run.zoneAnchors[primary]`. Extend `venflo-web/src/utils/runCaveats.js`:
```js
const fallbackZones = Object.entries(run?.zoneSources || {})
  .filter(([zone, source]) => source === 'fallback' && ['food', 'booth', 'stage'].includes(zone))
  .map(([zone]) => zone);
fallbackZones.length
  ? `No ${fallbackZones.join('/')} asset placed — the run used a default position for that zone`
  : null,
```
and change the `'Event Close'` check to `'Evacuation'`.

- [ ] **Step 5: Verify**

Run: `npm run lint; npm test`
Expected: lint clean; existing tests pass (update `Reports.test.jsx` fixture `Sim_ZoneDistribution` and `Sim_EventPhase` to canonical names if it asserts labels).

---

### Task 11: Web Flow Analytics — booth zone + labels

**Files:**
- Modify: `venflo-web/src/features/flow/heat.js:25-26`, `venflo-web/src/features/flow/ZoneBars.jsx:10-19`, `venflo-web/src/features/planner/FlowAnalytics.jsx:107`
- Test: `venflo-web/src/features/flow/flowComponents.test.jsx:74`

**Interfaces:**
- Consumes: per-minute zone objects now containing `booth`.
- Produces: `zoneLabel` includes `booth: 'Exhibition Booths'`, `stage: 'Stage'`, `registration: 'Registration'`; `ZoneBars` renders keys present in `zoneDist` (not a hardcoded triple) with stable colors (`food` accent, `comfort` blue, `booth` violet, `stage` amber, `registration` green, `exit` red); FlowAnalytics `zoneDist` default `{food: 0, comfort: 0, exit: 0}` is replaced by the run's actual distribution.

- [ ] **Step 1: Implement + update the test**

Update `flowComponents.test.jsx` to pass `{food: 60, booth: 20, exit: 20}` and assert all three labels render.

- [ ] **Step 2: Verify**

Run: `npm test; npm run lint`
Expected: pass.

---

## Stage 3 — Mobile + Docs

Read https://docs.expo.dev/versions/v57.0.0/ before starting this stage (per `venflo-mobile/AGENTS.md`).

### Task 12: Mobile types, endpoint, slice

**Files:**
- Modify: `venflo-mobile/src/api/types.ts` (simulation section ~`250-340`), `venflo-mobile/src/api/endpoints.ts:127-137`, `venflo-mobile/src/store/simulationSlice.ts`

**Interfaces:**
- Produces: `SimulationCapabilities`, `SimulationScenarioCaps`, `SimulationCapabilityKey` types; `simulationApi.capabilities(projId)`; `capabilitiesByProject: Record<number, SimulationCapabilities>` in the slice + `fetchCapabilities` thunk; `SimulationAnalytics` gains `zone_sources?: Record<string, string>` and `zone_assets?: Record<string, number[][]>`.

- [ ] **Step 1: Implement types/endpoint/slice following the existing patterns.** Store `zone_sources`/`zone_assets` in the `createRun.fulfilled` merge (`simulationSlice.ts:89-98`) and in `fetchAnalytics` results so caveats work on reopened runs.
- [ ] **Step 2: Verify:** `npx tsc --noEmit --noUnusedLocals` — silent.

---

### Task 13: Mobile SimulationScreen — scenario presets from capabilities

**Files:**
- Modify: `venflo-mobile/src/screens/simulation/SimulationScreen.tsx:53-98` (presets/anchors), `~130-300` (state + run), `~390-560` (config UI)

**Interfaces:**
- Consumes: `capabilitiesByProject` (Task 12).
- Produces: scenario chips from capabilities; sliders for `available` keys with the same defaults as web; informational check-in row for Arrival; anchors drawn from capability anchors; override placement unchanged; run payload identical to web (canonical scenario name + keys).

- [ ] **Step 1: Replace presets and slider generation.**
- [ ] **Step 2: Verify:** `npx tsc --noEmit --noUnusedLocals` — silent; `npx expo export --platform android` — bundle succeeds.

---

### Task 14: Mobile Flow Analytics + Reports — booth zone and labels

**Files:**
- Modify: `venflo-mobile/src/screens/simulation/FlowAnalyticsScreen.tsx`, `venflo-mobile/src/screens/reports/FlowTab.tsx`

**Interfaces:**
- Produces: zone toggles/series include `booth`; scenario labels render verbatim (stored canonical names); integrity notes include zone-fallback warnings from `zone_sources`; `Evacuation` replaces `Event Close` in RSET/verdict copy (`FlowTab.tsx:210`).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify:** `npx tsc --noEmit --noUnusedLocals`; `npx expo export --platform android`.

---

### Task 15: Documentation + cross-check

**Files:**
- Modify: `SIMULATION-ENGINE.md` (full rewrite of Sections "Event phases", "Sim_ZoneDistribution", "Registration open issue", metrics/validation notes)

**Interfaces:**
- Produces: engine docs describe scenarios, role schema, anchor resolution, holding area, and updated validation commands/results.

- [ ] **Step 1: Rewrite the doc sections** to match Tasks 1–8 behavior exactly (no aspirational claims; mark ASET placeholder unchanged; document nearest-assignment and not-shortest-queue).
- [ ] **Step 2: Cross-check** every claim against a quick grep of the engine constants and payload keys; update `backend/validation/README.md` script descriptions.
- [ ] **Step 3: Final gates**

Run:
```bash
cd backend && .venv/Scripts/python.exe -m pytest tests/ -v
cd venflo-web && npm test && npm run lint
cd venflo-mobile && npx tsc --noEmit --noUnusedLocals
```
Expected: all green.

---

## Self-review notes

- Scenario vocabulary, aliases, and keys appear identically in Tasks 1, 5, 9, 12 (canonical names and key sets copied verbatim).
- The JuPedSim import compatibility is explicitly maintained through Tasks 1–6 and removed in Task 7.
- Stage 1 is an atomic deploy boundary (Tasks 1–8); Stage 2 (9–11) and Stage 3 (12–15) are independently shippable.
- Out-of-scope items from the spec are not referenced by any task: ASET model, async progress, Export stub, 402 toast, web occupancy input, Socket.io.
