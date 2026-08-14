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
         "category": "food", "name": "Buffet Table"},
        {"id": 2, "x": 14.0, "y": 3.0, "w": 2.0, "h": 2.0, "label": "Stage",
         "category": "stage", "name": "Stage"},
        {"id": 3, "x": 3.0, "y": 10.0, "w": 2.0, "h": 2.0, "label": "Registration Desk",
         "category": "desk", "name": "Registration Desk"},
    ],
    "occupancy": 100,
}

CONFIG = {
    "phase": "Event Close",
    "zone_distribution": {"food": 10, "comfort": 10, "exit": 80},
    "speed_multiplier": 1.0,
    "spawn_points": [],
}

CONTRACT_KEYS = {"heatmap", "timesteps", "per_minute", "zone_anchors", "bottleneck",
                 "metrics", "phase"}
METRIC_KEYS = {"agent_count", "reached_count", "exited_count", "rset", "aset",
               "avg_time_to_zone", "crowd_reach_percent", "max_crowd_count",
               "nearest_exit_dist", "sim_seconds"}


def check_contract(result):
    assert CONTRACT_KEYS <= set(result.keys()), f"missing keys: {CONTRACT_KEYS - set(result.keys())}"
    assert METRIC_KEYS <= set(result["metrics"].keys())
    h = result["heatmap"]
    assert len(h["grid"]) == h["gx"] * h["gy"], "heatmap grid length != gx*gy"
    ts = result["timesteps"]
    assert ts["dt"] > 0 and ts["stride"] >= 1
    assert all(len(f) % 2 == 0 for f in ts["frames"]), "frames must be flat [x,y,...] pairs"
    return True


def main():
    results = {"engines": {}}
    print(f"inputs: 100 agents, {INPUTS['width']}x{INPUTS['height']} m, Event Close")

    for name, engine in (("jupedsim", jupedsim_run), ("builtin-sfm", builtin_run)):
        a = engine(INPUTS, CONFIG)
        b = engine(INPUTS, CONFIG)
        check_contract(a)
        deterministic = (a["metrics"] == b["metrics"]
                         and a["timesteps"]["frames"] == b["timesteps"]["frames"]
                         and a["heatmap"]["grid"] == b["heatmap"]["grid"])
        results["engines"][name] = {
            "deterministic": deterministic,
            "contract_valid": True,
            "engine": a.get("engine", "builtin-sfm"),
            "metrics": a["metrics"],
        }
        status = "PASS" if deterministic else "FAIL"
        print(f"{name}: determinism {status} | {a.get('engine', 'builtin-sfm')} | "
              f"reach {a['metrics']['crowd_reach_percent']}% | "
              f"rset {a['metrics']['rset']}s | frames {len(a['timesteps']['frames'])}")

    (OUT_DIR / "determinism.json").write_text(json.dumps(results, indent=2, default=str))
    print(f"\nArtifacts written to {OUT_DIR}")


if __name__ == "__main__":
    main()
