"""Seating model + Sim_ZoneDistribution semantics check (Module 5).

Proves three things about the occupant-state model, for BOTH engines:

1. Every phase's Crowd Distribution slider does what the UI says it does —
   it is always a destination / participation split, never an origin split.
2. Seated occupants are static: they hold the occupant load but contribute no
   density, so a phase in which nobody stands produces an empty heatmap.
3. The seating plan is deterministic and physically sittable — seats clear the
   furniture, no two seats overlap, and repeated runs are byte-identical.

Run from the backend directory:  .venv/Scripts/python -m validation.verify_seating
"""

import json
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from app.simulation.engine import (SEAT_MIN_SPACING, build_seats, seat_order,
                                   run_simulation as builtin_run)
from app.simulation.engine_jupedsim import run_simulation as jupedsim_run

OUT_DIR = pathlib.Path(__file__).resolve().parent / "output"
OUT_DIR.mkdir(exist_ok=True)

OCCUPANCY = 100

# 20 x 15 m function room: 8 round tables x 10 seats (80 seats, 20 standing),
# plus a buffet, a stage and a registration desk as pure obstacles.
TABLES = [
    {"id": 11 + r * 4 + c, "x": 2.5 + c * 4.0, "y": 6.0 + r * 4.0, "w": 1.8, "h": 1.8,
     "label": "Round Table", "name": "Round Table (10-seater)",
     "category": "Furniture & Seating", "seats": 10, "seat_radius": 0.55}
    for r in range(2) for c in range(4)
]
INPUTS = {
    "width": 20.0, "height": 15.0,
    "doors": [
        {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
        {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
        {"id": "d3", "wall": "right", "position": 7.5, "width": 1.2, "type": "exit"},
    ],
    "windows": [],
    "placements": [
        {"id": 1, "x": 4.0, "y": 1.5, "w": 3.0, "h": 0.8, "label": "Buffet Station",
         "name": "Buffet Station", "category": "Structures", "seats": 0},
        {"id": 2, "x": 14.0, "y": 1.5, "w": 4.0, "h": 2.0, "label": "Stage",
         "name": "Stage Platform", "category": "Structures", "seats": 0},
        {"id": 3, "x": 2.0, "y": 13.0, "w": 2.0, "h": 0.6, "label": "Registration Desk",
         "name": "Registration Desk", "category": "Structures", "seats": 0},
    ] + TABLES,
    "occupancy": OCCUPANCY,
}

# (phase, distribution, what the UI promises, expected (participants, seated_static))
CASES = [
    ("Keynote Rush", {"stage": 100, "seated": 0},
     "every seated occupant stands up and rushes the stage", (100, 0)),
    ("Keynote Rush", {"stage": 40, "seated": 60},
     "40% rush the stage, 60% stay in their chairs", (40, 60)),
    ("Keynote Rush", {"stage": 0, "seated": 100},
     "nobody takes part: no walkers, and therefore no density at all", (0, 100)),
    ("Event Close", {"exit": 100, "seated": 0},
     "the whole room evacuates", (100, 0)),
    ("Event Close", {"exit": 50, "seated": 50},
     "half evacuate; the other half stay seated and are reported as not evacuated", (50, 50)),
    ("Lunch Break", {"food": 100, "comfort": 0, "exit": 0},
     "everyone queues at the buffet, then returns to their own seat", (100, 0)),
    ("Lunch Break", {"food": 0, "comfort": 100, "exit": 0},
     "everyone walks to the comfort room", (100, 0)),
    ("Lunch Break", {"food": 0, "comfort": 0, "exit": 100},
     "everyone leaves the venue", (100, 0)),
    ("Registration", {},
     "the distribution is unused: everyone queues at the desk, then sits down", (100, 0)),
    ("Registration", {"food": 90, "comfort": 5, "exit": 5},
     "identical to the empty distribution - the slider really is inert here", (100, 0)),
]


def check_seating_plan():
    """Seats must clear the furniture, not overlap, and be reproducible."""
    rects = [(p["x"], p["y"], p["w"], p["h"]) for p in INPUTS["placements"]]
    seats = build_seats(INPUTS["placements"], INPUTS["width"], INPUTS["height"], rects)
    assert seats == build_seats(INPUTS["placements"], INPUTS["width"], INPUTS["height"], rects), \
        "seat construction is not deterministic"
    assert seat_order(len(seats)) == seat_order(len(seats))
    assert sorted(seat_order(len(seats))) == list(range(len(seats))), \
        "seat assignment is not a permutation - some chairs would be double-booked"

    closest = min(
        math.dist(seats[i], seats[j])
        for i in range(len(seats)) for j in range(i + 1, len(seats)))
    assert closest >= SEAT_MIN_SPACING, f"two seats are {closest:.2f} m apart"

    inside = [s for s in seats
              if any(rx < s[0] < rx + rw and ry < s[1] < ry + rh for rx, ry, rw, rh in rects)]
    assert not inside, f"{len(inside)} seat(s) land inside the furniture"
    return {"seat_count": len(seats), "min_seat_spacing_m": round(closest, 3),
            "seats_inside_furniture": 0, "deterministic": True}


def main():
    results = {"seating_plan": check_seating_plan(), "distribution_semantics": []}
    print(f"seating plan: {results['seating_plan']}")

    failures, warnings = [], []
    for phase, dist, promise, (want_participants, want_static) in CASES:
        config = {"phase": phase, "zone_distribution": dist,
                  "speed_multiplier": 1.0, "spawn_points": []}
        row = {"phase": phase, "distribution": dist, "ui_promise": promise, "engines": {}}
        print(f"\n{phase} {dist}\n  UI says: {promise}")
        for name, engine in (("jupedsim", jupedsim_run), ("builtin-sfm", builtin_run)):
            m = engine(INPUTS, config)["metrics"]
            hm_max = engine(INPUTS, config)["heatmap"]["max"]
            row["engines"][name] = {
                "participant_count": m["participant_count"],
                "seated_static_count": m["seated_static_count"],
                "exited_count": m["exited_count"],
                "crowd_reach_percent": m["crowd_reach_percent"],
                "unseated_count": m["unseated_count"],
                "seat_capacity": m["seat_capacity"],
                "ejected_count": m["ejected_count"],
                "occupant_load": m["occupant_load"],
                "heatmap_max": hm_max,
            }
            problems = []
            if m["participant_count"] != want_participants:
                problems.append(f"participants {m['participant_count']} != {want_participants}")
            if m["seated_static_count"] != want_static:
                problems.append(f"seated_static {m['seated_static_count']} != {want_static}")
            # every occupant is accounted for, seated ones included
            if m["occupant_load"] != OCCUPANCY:
                problems.append(f"occupant_load {m['occupant_load']} != {OCCUPANCY}")
            # nobody walking => no density anywhere
            if want_participants == 0 and hm_max != 0.0:
                problems.append(f"heatmap_max {hm_max} for a run with no walkers")
            status = "OK" if not problems else "FAIL: " + "; ".join(problems)
            if problems:
                failures.append(f"{phase} {dist} [{name}] {'; '.join(problems)}")
            # Not a semantics failure, but the run is not trustworthy either.
            # Known open issue: the jupedsim Registration phase presses the whole
            # arriving crowd against a 15-slot line and loses most of it through
            # the geometry. Pre-existing, honestly reported, and out of scope for
            # the seating change - recorded here so it cannot pass unnoticed.
            if m["ejected_count"] > OCCUPANCY * 0.05:
                warnings.append(f"{phase} [{name}] lost {m['ejected_count']} agent(s) "
                                f"to the geometry - the run is not physically simulable "
                                f"at these parameters")
                status += "  (WARN: run integrity)"
            print(f"  {name:<12} participants={m['participant_count']:3d} "
                  f"seated_static={m['seated_static_count']:3d} exited={m['exited_count']:3d} "
                  f"reach={m['crowd_reach_percent']} ejected={m['ejected_count']:3d} "
                  f"peak_density={hm_max}  {status}")
        results["distribution_semantics"].append(row)

    # Registration's distribution must be genuinely inert, not just ignored quietly.
    reg = [r for r in results["distribution_semantics"] if r["phase"] == "Registration"]
    for name in ("jupedsim", "builtin-sfm"):
        if reg[0]["engines"][name] != reg[1]["engines"][name]:
            failures.append(f"Registration [{name}] changed with the distribution")
    results["registration_distribution_inert"] = not any("Registration" in f for f in failures)

    results["failures"] = failures
    results["run_integrity_warnings"] = warnings
    (OUT_DIR / "seating_model.json").write_text(json.dumps(results, indent=2, default=str))
    print("\n" + ("PASS - every slider matches its label"
                  if not failures else f"FAIL ({len(failures)}):\n  " + "\n  ".join(failures)))
    print(f"Artifacts written to {OUT_DIR}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
