"""Declarative custom Fire Code rule registry and deterministic evaluators.

Admins can create new RA 9514 rules backed by measurable 2D floor-plan facts
already computed by the Compliance Engine (or as Advisory/Checklist items for
non-2D physical requirements). Core built-in rules remain protected from deletion.
"""

from __future__ import annotations

import math
from typing import Any

from app.venue_geometry import placement_polygon

BUILTIN_METRICS = frozenset({
    "Exit_Width_Min",
    "Aisle_Width_Min",
    "Exit_Clearance_Min",
    "Occupant_Load_Factor",
    "Extinguisher_Spacing_Max",
    "Extinguisher_Travel_Strict_Max",
    "Travel_Dist_Max",
    "DeadEnd_Corridor_Max",
    "Seating_Row_Clearance_Min",
    "Egress_Capacity_Per_Person",
    "Exit_Door_Swing_Min_Occ",
    "FDAS_Auto_Occupancy_Max",
    "Sprinkler_Assembly_Occupancy_Max",
    "Sprinkler_Exhibit_Area_Max",
    "Standpipe_Assembly_Occupancy_Max",
})

CUSTOM_METRIC_REGISTRY: list[dict[str, Any]] = [
    {
        "metric": "Min_Wall_Clearance",
        "label": "Minimum Asset-to-Wall Clearance",
        "unit": "meters",
        "operator": ">=",
        "default_value": 0.5,
        "description": "Minimum clear distance from placed furniture/structures to room perimeter walls.",
    },
    {
        "metric": "Min_Exit_Count",
        "label": "Minimum Number of Exits",
        "unit": "count",
        "operator": ">=",
        "default_value": 2,
        "description": "Minimum number of exterior exit doors required in the venue layout.",
    },
    {
        "metric": "Total_Exit_Width_Min",
        "label": "Minimum Combined Exit Width",
        "unit": "meters",
        "operator": ">=",
        "default_value": 2.4,
        "description": "Minimum total clear width across all exterior exit doors.",
    },
    {
        "metric": "Max_Floor_Coverage_Pct",
        "label": "Maximum Floor Coverage",
        "unit": "%",
        "operator": "<=",
        "default_value": 60,
        "description": "Maximum percentage of usable floor area occupied by placed assets.",
    },
    {
        "metric": "Min_Stage_Exit_Distance",
        "label": "Minimum Stage-to-Exit Distance",
        "unit": "meters",
        "operator": ">=",
        "default_value": 3.0,
        "description": "Minimum clearance between any placed Stage and the nearest exit door.",
    },
    {
        "metric": "Max_Asset_Count",
        "label": "Maximum Placed Assets",
        "unit": "count",
        "operator": "<=",
        "default_value": 100,
        "description": "Maximum total number of placed assets allowed in the floor plan.",
    },
    {
        "metric": "Advisory_Checklist",
        "label": "Advisory / Manual Checklist (Non-2D)",
        "unit": "checklist",
        "operator": "info",
        "default_value": 1,
        "description": "Non-geometric statutory requirement displayed for manual inspection (not auto-flagged).",
    },
]

CUSTOM_METRIC_MAP: dict[str, dict[str, Any]] = {
    entry["metric"]: entry for entry in CUSTOM_METRIC_REGISTRY
}
CUSTOM_METRIC_KEYS = frozenset(CUSTOM_METRIC_MAP.keys())


def _door_xy(door: dict, w: float, h: float) -> tuple[float, float]:
    if "x" in door and "y" in door:
        return float(door["x"]), float(door["y"])
    wall = door.get("wall", "south")
    pos = float(door.get("pos", 0.5))
    if wall == "north":
        return pos * w, 0.0
    if wall == "south":
        return pos * w, h
    if wall == "west":
        return 0.0, pos * h
    return w, pos * h


def evaluate_custom_rules(
    custom_rules: list[Any],
    *,
    floor: Any,
    placements: list[dict],
    exit_doors: list[dict],
    width: float,
    height: float,
    emit: Any,
    checks: list[dict],
) -> None:
    """Evaluate active custom rules deterministically and emit violations/checks."""
    for rule in custom_rules:
        metric = getattr(rule, "Frcode_Metric", None)
        if metric not in CUSTOM_METRIC_MAP:
            continue

        threshold = float(rule.Frcode_Value)
        severity = "critical" if getattr(rule, "Frcode_ComplianceLevel", "mandatory") == "mandatory" else "warning"
        section = getattr(rule, "Frcode_Section", None) or "RA 9514"
        title = getattr(rule, "Frcode_Title", metric)
        rule_id = f"custom_{getattr(rule, 'Frcode_ID', metric)}"

        if metric == "Min_Wall_Clearance":
            fails = 0
            if floor is not None and not floor.is_empty:
                boundary = floor.exterior
                for p in placements:
                    poly = placement_polygon(p)
                    dist = poly.distance(boundary)
                    if dist < threshold:
                        fails += 1
                        cx, cy = p["x"] + p["w"] / 2, p["y"] + p["h"] / 2
                        emit(
                            rule,
                            severity,
                            cx,
                            cy,
                            f"'{p['label']}' is {dist:.2f}m from a perimeter wall — below the {threshold:.2f}m minimum ({section}).",
                        )
            checks.append({
                "rule_id": rule_id,
                "metric": metric,
                "title": title,
                "status": ("fail" if severity == "critical" else "warn") if fails else "pass",
                "detail": f"{fails} asset(s) below {threshold:.2f}m wall clearance." if fails else "All assets meet wall clearance.",
            })

        elif metric == "Min_Exit_Count":
            count = len(exit_doors)
            passed = count >= threshold
            if not passed:
                emit(
                    rule,
                    severity,
                    width / 2,
                    height / 2,
                    f"Venue has {count} exit door(s) — below the required minimum of {int(threshold)} ({section}).",
                )
            checks.append({
                "rule_id": rule_id,
                "metric": metric,
                "title": title,
                "status": "pass" if passed else ("fail" if severity == "critical" else "warn"),
                "detail": f"{count} of {int(threshold)} minimum exit(s) present.",
            })

        elif metric == "Total_Exit_Width_Min":
            total_w = sum(float(d.get("width", 0.0)) for d in exit_doors)
            passed = total_w >= threshold
            if not passed:
                emit(
                    rule,
                    severity,
                    width / 2,
                    height / 2,
                    f"Combined exit width is {total_w:.2f}m — below the {threshold:.2f}m minimum ({section}).",
                )
            checks.append({
                "rule_id": rule_id,
                "metric": metric,
                "title": title,
                "status": "pass" if passed else ("fail" if severity == "critical" else "warn"),
                "detail": f"Combined exit width: {total_w:.2f}m (required {threshold:.2f}m).",
            })

        elif metric == "Max_Floor_Coverage_Pct":
            area = float(getattr(floor, "area", 0.0) or (width * height))
            used_area = sum(placement_polygon(p).area for p in placements)
            pct = (used_area / max(area, 1e-6)) * 100.0
            passed = pct <= threshold
            if not passed:
                emit(
                    rule,
                    severity,
                    width / 2,
                    height / 2,
                    f"Floor coverage is {pct:.1f}% — exceeds the {threshold:.1f}% maximum ({section}).",
                )
            checks.append({
                "rule_id": rule_id,
                "metric": metric,
                "title": title,
                "status": "pass" if passed else ("fail" if severity == "critical" else "warn"),
                "detail": f"Floor coverage: {pct:.1f}% (max {threshold:.1f}%).",
            })

        elif metric == "Min_Stage_Exit_Distance":
            fails = 0
            stages = [
                p for p in placements
                if "stage" in f"{p.get('category', '')} {p.get('name', '')} {p.get('label', '')}".lower()
            ]
            door_pts = [_door_xy(d, width, height) for d in exit_doors]
            if stages and door_pts:
                for p in stages:
                    cx, cy = p["x"] + p["w"] / 2, p["y"] + p["h"] / 2
                    min_dist = min(math.hypot(cx - dx, cy - dy) for dx, dy in door_pts)
                    if min_dist < threshold:
                        fails += 1
                        emit(
                            rule,
                            severity,
                            cx,
                            cy,
                            f"'{p['label']}' is {min_dist:.2f}m from the nearest exit — below the {threshold:.2f}m minimum ({section}).",
                        )
            checks.append({
                "rule_id": rule_id,
                "metric": metric,
                "title": title,
                "status": ("fail" if severity == "critical" else "warn") if fails else "pass",
                "detail": f"{fails} stage(s) too close to an exit." if fails else "Stage-to-exit distance meets requirement.",
            })

        elif metric == "Max_Asset_Count":
            count = len(placements)
            passed = count <= threshold
            if not passed:
                emit(
                    rule,
                    severity,
                    width / 2,
                    height / 2,
                    f"Layout has {count} placed asset(s) — exceeds the {int(threshold)} asset limit ({section}).",
                )
            checks.append({
                "rule_id": rule_id,
                "metric": metric,
                "title": title,
                "status": "pass" if passed else ("fail" if severity == "critical" else "warn"),
                "detail": f"{count} of {int(threshold)} max asset(s) placed.",
            })

        elif metric == "Advisory_Checklist":
            checks.append({
                "rule_id": rule_id,
                "metric": metric,
                "title": title,
                "status": "pass",
                "detail": f"Advisory checklist ({section}) — verify manually during inspection.",
            })
