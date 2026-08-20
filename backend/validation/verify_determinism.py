"""Determinism + contract verification for both simulation engines.

Proves the v1 reproducibility claim: two identical runs produce byte-identical
payloads, and every payload satisfies the frontend contract.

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

INPUTS = {
    "width": 20.0,
    "height": 15.0,
    "doors": [
        {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
        {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
        {"id": "d3", "wall": "right", "position": 7.5, "width": 1.2, "type": "exit"},
    ],
    "windows": [],
    "placements": [
        {"id": 1, "x": 4.0, "y": 3.0, "w": 2.0, "h": 2.0, "label": "Buffet Table",
         "category": "food", "name": "Buffet Table", "seats": 0},
        {"id": 2, "x": 14.0, "y": 3.0, "w": 2.0, "h": 2.0, "label": "Stage",
         "category": "stage", "name": "Stage", "seats": 0},
        {"id": 3, "x": 3.0, "y": 10.0, "w": 2.0, "h": 2.0, "label": "Registration Desk",
         "category": "desk", "name": "Registration Desk", "seats": 0},
    ] + TABLES,
    "occupancy": 100,
}

# Headline scenario: a full evacuation, comparable to the pre-seating figures.
CONFIG = {
    "phase": "Event Close",
    "zone_distribution": {"exit": 100, "seated": 0},
    "speed_multiplier": 1.0,
    "spawn_points": [],
}

# Seating scenario: occupants start in their chairs, the buffet share queues and
# comes back to its own seat. Exercises the seat ring, the static-occupant path
# and the walkers-only density accounting.
CONFIG_SEATED = {
    "phase": "Lunch Break",
    "zone_distribution": {"food": 60, "comfort": 25, "exit": 15},
    "speed_multiplier": 1.0,
    "spawn_points": [],
}

# Regression guard: a project whose assets declare no seats at all (no
# Asset_BehaviorRules, no "N-seater" in the name) must still simulate the way it
# always did — every occupant standing — and must accept the legacy
# {food, comfort, exit} distribution that pre-fix runs stored for every phase.
INPUTS_UNSEATED = {**INPUTS, "placements": INPUTS["placements"][:3]}
CONFIG_LEGACY = {
    "phase": "Event Close",
    "zone_distribution": {"food": 10, "comfort": 10, "exit": 80},
    "speed_multiplier": 1.0,
    "spawn_points": [],
}

CONTRACT_KEYS = {"heatmap", "timesteps", "per_minute", "zone_anchors", "bottleneck",
                 "metrics", "phase"}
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


def run_scenario(label, config, results, inputs=INPUTS):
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


def main():
    results = {}
    run_scenario("engines", CONFIG, results)
    run_scenario("seated", CONFIG_SEATED, results)
    run_scenario("unseated-legacy", CONFIG_LEGACY, results, INPUTS_UNSEATED)

    (OUT_DIR / "determinism.json").write_text(json.dumps(results, indent=2, default=str))
    print(f"\nArtifacts written to {OUT_DIR}")


if __name__ == "__main__":
    main()
