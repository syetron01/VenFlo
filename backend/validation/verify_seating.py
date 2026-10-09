"""Seating model + scenario distribution semantics check (Module 5).

Proves, for BOTH engines:

1. Every canonical scenario's Crowd Distribution slider does what the UI says
   it does - a destination / participation split of the occupants, never an
   origin split (Arrival's distribution is inert by design).
2. Layout gating: a Circulation activity with no placed asset (booth here)
   reports the geometric fallback as its source, while a placed one (stage)
   reports the asset.
3. Seated occupants are static: they hold the occupant load but contribute no
   density, so a scenario in which nobody stands produces an empty heatmap.
4. Booth browsing dwells dwell_s at every stop: a pure-booth run reaches only
   after the first stop's dwell completes.
5. Arrival reach on the furnished room is recorded, and a run that ejects more
   than a tenth of the crowd through the geometry is flagged as a run-integrity
   warning - not a slider-semantics failure.
6. The seating plan is deterministic and physically sittable - seats clear the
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

# Three booths in the open top strip of the room. INPUTS deliberately places
# none, so the layout-gating check can watch the booth zone fall back to its
# geometric default; INPUTS_BOOTHS feeds the pure-booth dwell run at a reduced
# occupancy so the tour resolves quickly.
BOOTHS = [
    {"id": 20 + i, "x": x, "y": y, "w": 2.5, "h": 2.5, "label": "Exhibition Booth",
     "name": "Exhibition Booth", "category": "Structures", "seats": 0,
     "seat_radius": 0.55, "dwell_s": 60.0}
    for i, (x, y) in enumerate(((1.0, 1.5), (8.0, 1.5), (17.0, 4.0)))
]
BOOTH_DWELL_S = 60.0
INPUTS_BOOTHS = {**INPUTS, "placements": INPUTS["placements"] + BOOTHS,
                 "occupancy": 40}

# (scenario, distribution, what the UI promises, expected (participants, seated_static))
CASES = [
    ("Arrival & Settling", {},
     "the distribution is unused: everyone queues at the desk, then sits down", (100, 0)),
    ("Arrival & Settling", {"food": 90, "comfort": 5, "exit": 5},
     "identical to the empty distribution - the slider really is inert here", (100, 0)),
    ("Circulation & Activity", {"stage": 100, "seated": 0},
     "every seated occupant stands up and rushes the stage", (100, 0)),
    ("Circulation & Activity", {"stage": 40, "seated": 60},
     "40% rush the stage, 60% stay in their chairs", (40, 60)),
    ("Circulation & Activity", {"stage": 0, "seated": 100},
     "nobody takes part: no walkers, and therefore no density at all", (0, 100)),
    ("Circulation & Activity", {"food": 100, "comfort": 0, "exit": 0},
     "everyone queues at the buffet, then returns to their own seat", (100, 0)),
    ("Circulation & Activity", {"food": 0, "comfort": 100, "exit": 0},
     "everyone walks to the comfort room", (100, 0)),
    ("Circulation & Activity", {"food": 0, "comfort": 0, "exit": 100},
     "everyone leaves the venue", (100, 0)),
    ("Disperse", {"exit": 100, "stay": 0},
     "everyone walks out through the doors as a casual end-of-event leaving", (100, 0)),
    ("Disperse", {"exit": 60, "stay": 40},
     "60% leave; the other 40% stay inside and are not a safety finding", (60, 40)),
    ("Evacuation", {"exit": 100, "stay": 0},
     "the whole room evacuates", (100, 0)),
    ("Evacuation", {"exit": 50, "stay": 50},
     "half evacuate; the other half stay put and are reported as not evacuated", (50, 50)),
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


def check_layout_gating(failures):
    """Circulation consumes what is placed: an asset-backed zone reports
    "asset", while a zone with no matching placement reports the geometric
    "fallback" (the layout gate)."""
    config = {"phase": "Circulation & Activity", "zone_distribution": {"stage": 100},
              "speed_multiplier": 1.0, "spawn_points": []}
    out = {"scenario": "Circulation & Activity",
           "expected": {"stage": "asset", "booth": "fallback"}, "engines": {}}
    for name, engine in (("jupedsim", jupedsim_run), ("builtin-sfm", builtin_run)):
        sources = engine(INPUTS, config)["zone_sources"]
        gate = {"stage": sources.get("stage"), "booth": sources.get("booth")}
        out["engines"][name] = gate
        if gate["stage"] != "asset":
            failures.append(f"layout gating [{name}] stage source {gate['stage']} != asset")
        if gate["booth"] != "fallback":
            failures.append(f"layout gating [{name}] booth source {gate['booth']} != fallback")
    return out


def check_booth_dwell(failures):
    """A pure-booth tour reaches only after the first stop's dwell completes,
    so avg_time_to_zone must be at least dwell_s in both engines."""
    config = {"phase": "Circulation & Activity", "zone_distribution": {"booth": 100},
              "speed_multiplier": 1.0, "spawn_points": []}
    out = {"scenario": "Circulation & Activity", "distribution": {"booth": 100},
           "dwell_s": BOOTH_DWELL_S, "engines": {}}
    for name, engine in (("jupedsim", jupedsim_run), ("builtin-sfm", builtin_run)):
        result = engine(INPUTS_BOOTHS, config)
        m = result["metrics"]
        avg = m["avg_time_to_zone"]
        out["engines"][name] = {
            "participant_count": m["participant_count"],
            "avg_time_to_zone": avg,
            "crowd_reach_percent": m["crowd_reach_percent"],
            "ejected_count": m["ejected_count"],
            "booth_source": result["zone_sources"].get("booth"),
        }
        if result["zone_sources"].get("booth") != "asset":
            failures.append(f"booth dwell [{name}] booth source "
                            f"{result['zone_sources'].get('booth')} != asset")
        if m["participant_count"] <= 0:
            failures.append(f"booth dwell [{name}] no booth participants")
        if avg is None or avg < BOOTH_DWELL_S:
            failures.append(f"booth dwell [{name}] avg_time_to_zone {avg} < "
                            f"{BOOTH_DWELL_S} s dwell")
    return out


def check_arrival_reach(rows, warnings):
    """Arrival on the furnished room: record the reach and warn - do not fail -
    when more than a tenth of the crowd is ejected through the geometry. That
    is a run-integrity finding (the dispersed holding area exists to keep the
    packed line from crushing its approach), not a slider-semantics failure."""
    row = next(r for r in rows if r["scenario"] == "Arrival & Settling"
               and not r["distribution"])
    out = {"scenario": row["scenario"], "distribution": row["distribution"],
           "ui_promise": row["ui_promise"], "warning_ejected_fraction": 0.10,
           "engines": {}}
    for name, data in row["engines"].items():
        load = data["occupant_load"]
        ejected = data["ejected_count"]
        fraction = round(ejected / load, 4) if load else 0.0
        out["engines"][name] = {
            "crowd_reach_percent": data["crowd_reach_percent"],
            "ejected_count": ejected,
            "occupant_load": load,
            "ejected_fraction": fraction,
        }
        if fraction > out["warning_ejected_fraction"]:
            warnings.append(
                f"Arrival & Settling [{name}] ejected {ejected}/{load} agents "
                f"({fraction:.1%}) on the furnished room (reach "
                f"{data['crowd_reach_percent']}%) - the holding area did not keep "
                f"the run physically simulable at these parameters")
    return out


def main():
    results = {"seating_plan": check_seating_plan(), "distribution_semantics": []}
    print(f"seating plan: {results['seating_plan']}")

    failures, warnings = [], []
    for scenario, dist, promise, (want_participants, want_static) in CASES:
        config = {"phase": scenario, "zone_distribution": dist,
                  "speed_multiplier": 1.0, "spawn_points": []}
        row = {"scenario": scenario, "distribution": dist, "ui_promise": promise,
               "engines": {}}
        print(f"\n{scenario} {dist}\n  UI says: {promise}")
        for name, engine in (("jupedsim", jupedsim_run), ("builtin-sfm", builtin_run)):
            result = engine(INPUTS, config)
            m = result["metrics"]
            hm_max = result["heatmap"]["max"]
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
                failures.append(f"{scenario} {dist} [{name}] {'; '.join(problems)}")
            print(f"  {name:<12} participants={m['participant_count']:3d} "
                  f"seated_static={m['seated_static_count']:3d} exited={m['exited_count']:3d} "
                  f"reach={m['crowd_reach_percent']} ejected={m['ejected_count']:3d} "
                  f"peak_density={hm_max}  {status}")
        results["distribution_semantics"].append(row)

    # Arrival's distribution must be genuinely inert, not just ignored quietly.
    arr = [r for r in results["distribution_semantics"] if r["scenario"] == "Arrival & Settling"]
    for name in ("jupedsim", "builtin-sfm"):
        if arr[0]["engines"][name] != arr[1]["engines"][name]:
            failures.append(f"Arrival & Settling [{name}] changed with the distribution")
    results["arrival_distribution_inert"] = not any("Arrival & Settling" in f for f in failures)

    # Scenario-specific checks beyond the slider table: the layout gate, the
    # booth dwell contract, and the Arrival reach record with its run-integrity
    # warning.
    results["layout_gating"] = check_layout_gating(failures)
    results["booth_dwell"] = check_booth_dwell(failures)
    results["arrival_reach"] = check_arrival_reach(results["distribution_semantics"], warnings)

    print(f"\nlayout gating: {results['layout_gating']['engines']}")
    print(f"booth dwell (dwell_s={BOOTH_DWELL_S}): {results['booth_dwell']['engines']}")
    print(f"arrival reach: {results['arrival_reach']['engines']}")

    results["failures"] = failures
    results["run_integrity_warnings"] = warnings
    (OUT_DIR / "seating_model.json").write_text(json.dumps(results, indent=2, default=str))
    print("\n" + ("PASS - every scenario's slider matches its label"
                  if not failures else f"FAIL ({len(failures)}):\n  " + "\n  ".join(failures)))
    if warnings:
        print(f"WARNINGS ({len(warnings)}):\n  " + "\n  ".join(warnings))
    print(f"Artifacts written to {OUT_DIR}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
