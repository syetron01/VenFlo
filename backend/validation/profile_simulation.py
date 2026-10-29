"""Replay a saved input snapshot without HTTP, DB writes or notifications.

Example: .venv/Scripts/python validation/profile_simulation.py \
    storage/simulation/run_44.json --placement-only
Use --scenario Evacuation to profile the exact saved layout with that scenario.
"""

import argparse
import cProfile
import json
from pathlib import Path
import pstats
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.simulation.progress import reporting


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--placement-only", action="store_true")
    parser.add_argument("--scenario")
    parser.add_argument("--population", type=int)
    parser.add_argument("--cprofile", action="store_true")
    parser.add_argument("--verify-prepared", action="store_true",
                        help="Assert initial coordinates match the saved recording exactly")
    args = parser.parse_args()
    payload = json.loads(args.snapshot.read_text(encoding="utf-8"))
    evidence = payload.get("reproducibility", payload)
    inputs, config = evidence["inputs"], evidence["config"]
    if args.population is not None:
        inputs["occupancy"] = args.population
    if args.scenario:
        config.update(phase=args.scenario, zone_distribution={}, activity_counts=None,
                      pre_movement_delay_s=0 if args.scenario == "Evacuation" else None)
    from app.simulation import engine_jupedsim as adapter

    def calculate():
        if args.placement_only:
            w, h = inputs["width"], inputs["height"]
            walkable, holes = adapter._build_geometry(w, h, inputs["placements"])
            seats = adapter._build_seats(inputs["placements"], walkable, holes, w, h)
            order = adapter.seat_order(len(seats))
            taken = [seats[order[i]] for i in range(min(inputs["occupancy"], len(seats)))]
            result = adapter._standing_positions(walkable, taken, max(0, inputs["occupancy"] - len(seats)))
            print(json.dumps({"seats": len(seats), "standing": len(result or [])}), flush=True)
        else:
            result = adapter.run_simulation(inputs, config)
            if args.verify_prepared:
                assert result["timesteps"]["prepared_frame"] == payload["timesteps"]["prepared_frame"], \
                    "Prepared coordinates changed from the saved recording"
                print("Prepared coordinates exactly match the saved recording.", flush=True)
            print(json.dumps({"engine": result["engine"], "metrics": result["metrics"],
                              "quality": result["quality"],
                              "frames": len(result["timesteps"]["frames"])}), flush=True)

    started = time.perf_counter()
    with reporting(lambda stage, details: print(json.dumps({"stage": stage,
                   "elapsed_s": round(time.perf_counter() - started, 3), **details}), flush=True)):
        if args.cprofile:
            profile = cProfile.Profile()
            profile.runcall(calculate)
            pstats.Stats(profile).sort_stats("cumulative").print_stats(15)
        else:
            calculate()
    print(f"Wall time: {time.perf_counter() - started:.3f}s", flush=True)


if __name__ == "__main__":
    main()
