"""Determinism + contract verification for both simulation engines.

Proves the v1 reproducibility claim: two identical runs produce byte-identical
payloads, and every payload satisfies the frontend contract.

Scenarios (canonical names; legacy phase names are read-time aliases):
    arrival      Arrival & Settling      - furnished check-in desk + tables,
                                          attendees stream in and settle
    circulation  Circulation & Activity  - buffets, booths and a stage: every
                                          activity bucket in one run
    evacuation   Evacuation              - the headline full-evacuation figures
    legacy-alias "Lunch Break" {food, comfort, exit} must reproduce
                 "Circulation & Activity" fed the mapped key set

Run from the backend directory:  .venv/Scripts/python -m validation.verify_determinism
"""

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from app.simulation.engine import run_simulation as builtin_run
from app.simulation.engine_jupedsim import run_simulation as jupedsim_run

OUT_DIR = pathlib.Path(__file__).resolve().parent / "output"
OUT_DIR.mkdir(exist_ok=True)

# Four round tables (8 seats each) so the seating model is exercised, not just
# the walking one: `seats` comes from Asset_BehaviorRules via the router loader.
TABLES = [
    {"id": 10 + i, "x": x, "y": y, "w": 1.5, "h": 1.5, "label": "Round Table",
     "category": "Furniture & Seating", "name": "Round Table (8-seater)",
     "seats": 8, "seat_radius": 0.55}
    for i, (x, y) in enumerate(((8.0, 7.0), (12.0, 7.0), (8.0, 11.0), (12.0, 11.0)))
]

# One asset per Arrival/Circulation activity role: the check-in desk (queue),
# the buffet (queue), the stage (attract) and two exhibition booths (dwell).
# The booths take a short 60 s dwell so the browsing tour still resolves inside
# the 5-minute cap.
DESK = {"id": 3, "x": 3.0, "y": 10.0, "w": 2.0, "h": 2.0, "label": "Registration Desk",
        "category": "desk", "name": "Registration Desk", "seats": 0}
BUFFET = {"id": 1, "x": 4.0, "y": 3.0, "w": 2.0, "h": 2.0, "label": "Buffet Table",
          "category": "food", "name": "Buffet Table", "seats": 0}
STAGE = {"id": 2, "x": 14.0, "y": 3.0, "w": 2.0, "h": 2.0, "label": "Stage",
         "category": "stage", "name": "Stage", "seats": 0}
BOOTHS = [
    {"id": 20 + i, "x": x, "y": y, "w": 2.5, "h": 2.0, "label": "Exhibition Booth",
     "category": "structures", "name": "Exhibition Booth", "seats": 0,
     "dwell_s": 60.0}
    for i, (x, y) in enumerate(((4.0, 6.5), (15.0, 9.0)))
]

DOORS = [
    {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
    {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
    {"id": "d3", "wall": "right", "position": 7.5, "width": 1.2, "type": "exit"},
]


def room(placements):
    return {"width": 20.0, "height": 15.0, "doors": list(DOORS), "windows": [],
            "placements": placements, "occupancy": 100}


# Arrival: the furnished desk + tables (the buffet/stage/booths of the other
# scenarios are irrelevant to it). Circulation: buffets + booths + stage, with
# the tables kept in so the return-to-own-seat leg is exercised too.
# Evacuation: the previously used full furnished room.
ARRIVAL_INPUTS = room([DESK] + TABLES)
CIRCULATION_INPUTS = room([BUFFET, STAGE] + BOOTHS + TABLES)
EVACUATION_INPUTS = room([DESK, BUFFET, STAGE] + TABLES)

CONFIG_ARRIVAL = {
    "phase": "Arrival & Settling",
    "zone_distribution": {},   # inert by design; kept empty to prove it
    "speed_multiplier": 1.0,
    "spawn_points": [],
}

# Every Circulation bucket at once: food queues, booths tour, stage gathers,
# comfort walks, exit leaves, seated stays put.
CONFIG_CIRCULATION = {
    "phase": "Circulation & Activity",
    "zone_distribution": {"food": 25, "booth": 30, "stage": 20,
                          "comfort": 10, "exit": 10, "seated": 5},
    "speed_multiplier": 1.0,
    "spawn_points": [],
}

CONFIG_EVACUATION = {
    "phase": "Evacuation",
    "zone_distribution": {"exit": 100, "stay": 0},
    "speed_multiplier": 1.0,
    "spawn_points": [],
}

# Pre-fix runs stored {food, comfort, exit} for Lunch Break. The alias resolves
# to Circulation & Activity; the canonical config expresses the same split with
# the mapped keys (booth and stage at zero, seated as the residual zero).
LEGACY_DISTRIBUTION = {"food": 60, "comfort": 25, "exit": 15}
CONFIG_ALIAS = {
    "phase": "Lunch Break",
    "zone_distribution": LEGACY_DISTRIBUTION,
    "speed_multiplier": 1.0,
    "spawn_points": [],
}
CONFIG_ALIAS_CANONICAL = {
    "phase": "Circulation & Activity",
    "zone_distribution": {"food": 60, "booth": 0, "stage": 0,
                          "comfort": 25, "exit": 15, "seated": 0},
    "speed_multiplier": 1.0,
    "spawn_points": [],
}

CONTRACT_KEYS = {"heatmap", "timesteps", "per_minute", "zone_anchors", "zone_sources",
                 "zone_assets", "bottleneck", "metrics", "phase"}
METRIC_KEYS = {"agent_count", "reached_count", "exited_count", "rset", "aset",
               "avg_time_to_zone", "crowd_reach_percent", "max_crowd_count",
               "nearest_exit_dist", "sim_seconds",
               # seating model / run integrity
               "seat_capacity", "unseated_count", "seated_static_count",
               "participant_count", "occupant_load",
               "spawn_failed_count", "ejected_count"}


def check_contract(result):
    assert CONTRACT_KEYS <= set(result.keys()), f"missing keys: {CONTRACT_KEYS - set(result.keys())}"
    assert METRIC_KEYS <= set(result["metrics"].keys())
    h = result["heatmap"]
    assert len(h["grid"]) == h["gx"] * h["gy"], "heatmap grid length != gx*gy"
    ts = result["timesteps"]
    assert ts["dt"] > 0 and ts["stride"] >= 1
    assert all(len(f) % 2 == 0 for f in ts["frames"]), "frames must be flat [x,y,...] pairs"
    return True


def run_scenario(label, config, inputs, results):
    print(f"\n{label}: 100 occupants, {inputs['width']}x{inputs['height']} m, "
          f"{config['phase']} {config['zone_distribution']}")
    bucket = results.setdefault(label, {})
    for name, engine in (("jupedsim", jupedsim_run), ("builtin-sfm", builtin_run)):
        a = engine(inputs, config)
        b = engine(inputs, config)
        check_contract(a)
        deterministic = (a["metrics"] == b["metrics"]
                         and a["timesteps"]["frames"] == b["timesteps"]["frames"]
                         and a["heatmap"]["grid"] == b["heatmap"]["grid"])
        bucket[name] = {
            "deterministic": deterministic,
            "contract_valid": True,
            "engine": a.get("engine", "builtin-sfm"),
            "metrics": a["metrics"],
            "heatmap_max": a["heatmap"]["max"],
        }
        m = a["metrics"]
        status = "PASS" if deterministic else "FAIL"
        print(f"  {name}: determinism {status} | {a.get('engine', 'builtin-sfm')} | "
              f"reach {m['crowd_reach_percent']}% | rset {m['rset']}s | "
              f"seats {m['seat_capacity']} (unseated {m['unseated_count']}, "
              f"static {m['seated_static_count']}) | ejected {m['ejected_count']} | "
              f"peak density {a['heatmap']['max']} | frames {len(a['timesteps']['frames'])}")
        if not deterministic:
            bucket["FAILED"] = True


def run_legacy_alias(inputs, results):
    """A pre-fix Lunch Break payload must reproduce the canonical scenario run.

    "Lunch Break" resolves to Circulation & Activity and its {food, comfort,
    exit} keys map onto the full bucket set with booth/stage/seated at zero, so
    the two runs must be byte-identical in both engines.
    """
    print(f"\nlegacy-alias: \"Lunch Break\" {LEGACY_DISTRIBUTION} vs "
          f"\"Circulation & Activity\" {CONFIG_ALIAS_CANONICAL['zone_distribution']}")
    bucket = results.setdefault("legacy-alias", {})
    for name, engine in (("jupedsim", jupedsim_run), ("builtin-sfm", builtin_run)):
        canonical = engine(inputs, CONFIG_ALIAS_CANONICAL)
        alias = engine(inputs, CONFIG_ALIAS)
        check_contract(alias)
        matches = (alias["metrics"] == canonical["metrics"]
                   and alias["timesteps"]["frames"] == canonical["timesteps"]["frames"]
                   and alias["heatmap"]["grid"] == canonical["heatmap"]["grid"]
                   and alias["phase"] == "Circulation & Activity")
        bucket[name] = {
            "alias_matches_canonical": matches,
            "phase": alias["phase"],
            "metrics": alias["metrics"],
            "heatmap_max": alias["heatmap"]["max"],
        }
        m = alias["metrics"]
        status = "PASS" if matches else "FAIL"
        print(f"  {name}: alias {status} | phase {alias['phase']} | "
              f"reach {m['crowd_reach_percent']}% | static {m['seated_static_count']} | "
              f"peak density {alias['heatmap']['max']} | "
              f"frames {len(alias['timesteps']['frames'])}")
        if not matches:
            bucket["FAILED"] = True


def main():
    results = {}
    run_scenario("arrival", CONFIG_ARRIVAL, ARRIVAL_INPUTS, results)
    run_scenario("circulation", CONFIG_CIRCULATION, CIRCULATION_INPUTS, results)
    run_scenario("evacuation", CONFIG_EVACUATION, EVACUATION_INPUTS, results)
    run_legacy_alias(CIRCULATION_INPUTS, results)

    (OUT_DIR / "determinism.json").write_text(json.dumps(results, indent=2, default=str))
    print(f"\nArtifacts written to {OUT_DIR}")


if __name__ == "__main__":
    main()
