"""Repeatable production-adapter checks, not a claim of empirical accuracy.

Run from backend: .venv/Scripts/python -m validation.verify_production
No network or database is required. An installed solver must pass; an absent
JuPedSim wheel is recorded as skipped and cannot count as validated.
"""

import json
from pathlib import Path

from app.simulation import engine


def main():
    solvers = [("builtin-sfm", engine.run_simulation)]
    skipped = []
    try:
        from app.simulation.engine_jupedsim import run_simulation
    except ImportError:
        skipped.append("jupedsim: wheel unavailable")
    else:
        solvers.append(("jupedsim", run_simulation))

    inputs = {
        "width": 20.0, "height": 15.0, "occupancy": 10, "placements": [],
        "doors": [{"wall": "right", "position": 7.5, "width": 2.0, "type": "exit"}],
    }
    trials = []
    for name, solver in solvers:
        pace_times = []
        for occupancy, speed, stay in ((1, 0.75, 0), (1, 1, 0), (1, 1.25, 0),
                                       (10, 1, 0), (10, 1, 50)):
            request = {**inputs, "occupancy": occupancy}
            config = {"phase": "Evacuation", "speed_multiplier": speed,
                      "zone_distribution": {"exit": 100 - stay, "stay": stay}, "spawn_points": []}
            first, second = solver(request, config), solver(request, config)
            m = first["metrics"]
            complete = m["evacuation_complete"]
            checks = {
                "deterministic": first == second,
                "crowd_accounted_for": m["exited_count"] + m["not_evacuated_count"] == occupancy,
                "no_agent_loss": m["spawn_failed_count"] == m["ejected_count"] == 0,
                "completion_honest": complete == (stay == 0),
                "no_fire_safety_claim": m["rset"] is None and m["aset"] is None,
            }
            if occupancy == 1:
                pace_times.append(m["evacuation_travel_time"])
            trials.append({"solver": name, "occupancy": occupancy,
                           "speed_multiplier": speed, "stay_percent": stay,
                           "checks": checks, "metrics": m,
                           "engine": first["engine"],
                           "reproducibility": first["reproducibility"]})
        assert all(t is not None for t in pace_times), f"{name}: single walker failed to exit"
        assert pace_times[0] > pace_times[1] > pace_times[2], f"{name}: free-walk pace response failed"

    passed = all(all(trial["checks"].values()) for trial in trials)
    output = {"passed": passed, "venue_validated": False, "skipped": skipped,
              "scope": "Production adapter verification and free-walk pace sensitivity; no empirical error estimate.",
              "trials": trials}
    directory = Path(__file__).resolve().parent / "output"
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "production_integrity.json").write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(f"{'PASS' if passed else 'FAIL'}: {len(trials)} production-adapter trials; "
          f"{len(skipped)} solver(s) skipped. Venue accuracy is not established.")
    for trial in trials:
        m = trial["metrics"]
        print(f"  {trial['solver']}: N={trial['occupancy']}, speed={trial['speed_multiplier']}, "
              f"stay={trial['stay_percent']}%: exited={m['exited_count']}, "
              f"travel={m['evacuation_travel_time']}, complete={m['evacuation_complete']}")
    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
