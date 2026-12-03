"""Explain layout limitations before a planner starts the crowd model."""

from shapely.geometry import Polygon

from app.simulation.geometry import (body_clear_exit_connectivity,
                                     build_walkable_geometry, door_approach,
                                     exit_stage_regions)
from app.simulation.quality import SimulationGeometryError
from app.venue_geometry import simulation_placements, placement_polygon, enrich_opening, opening_center


def layout_readiness(inputs, resolved, corners):
    """Scenario-specific blockers and warnings from the solver's geometry rules.

    Findings describe user-authored placements; checking never moves an asset
    or changes a doorway. No JuPedSim installation is required for these checks.
    """
    w = max(float(inputs.get("width") or 20), 5)
    h = max(float(inputs.get("height") or 15), 5)
    placements = simulation_placements(inputs)
    doors = [enrich_opening(d, w, h, inputs.get("boundary")) for d in resolved["exit_doors"]]
    scenarios = ("Arrival & Settling", "Circulation & Activity", "Disperse", "Evacuation")
    try:
        walkable, _ = build_walkable_geometry(w, h, placements, corners, inputs.get("boundary"))
        door_states = []
        usable_regions = []
        for door in doors:
            regions, obstructed = exit_stage_regions(door, w, h, walkable)
            approach = door_approach(door, w, h)
            affected = [p for p in placements if placement_polygon(p).intersection(approach).area > 1e-10]
            door_states.append((door, bool(regions), obstructed, affected))
            if regions:
                usable_regions.extend(regions)
        connectivity = body_clear_exit_connectivity(walkable, usable_regions) if usable_regions else None
    except SimulationGeometryError as exc:
        issue = {"code": "invalid_walkable_area", "title": "The walkable area needs attention",
                 "message": str(exc), "action": "Review the obstacles and leave a connected walkable area.",
                 "asset_ids": []}
        return {name: {"ready": False, "blockers": [issue], "warnings": [], "usable_exit_count": 0}
                for name in scenarios}

    entrance = next((d for d in doors if d.get("type") == "entrance"), doors[0] if doors else None)
    usable = sum(1 for _, available, _, _ in door_states if available)
    result = {}
    for scenario in scenarios:
        blockers, warnings = [], []
        for door, available, obstructed, affected in door_states:
            if available and not obstructed:
                continue
            label = str(door.get("id") or door.get("wall"))
            names = list(dict.fromkeys(p.get("label") or p.get("name") or "Placed asset" for p in affected))
            subject = ", ".join(names)
            is_entrance = scenario == "Arrival & Settling" and door == entrance
            if affected:
                message = f"{subject} {'partially blocks' if available else 'blocks'} {'entrance' if is_entrance else 'door'} {label}."
                action = f"Move the blocking placement clear of {label}, or update the doorway to match your intended layout."
            else:
                message = f"Door {label} does not leave enough clear width for this crowd model."
                action = f"Review the width and position of door {label}."
            if not available:
                message += (" Attendees cannot enter for this scenario." if is_entrance else
                            " Attendees will use the other usable exits." if usable else
                            " Attendees have no usable route out.")
            else:
                message += " Only the clear part of its opening will be used."
            issue = {
                "code": "blocked_entrance" if is_entrance and not available else
                        "blocked_exit" if not available else "partially_obstructed_door",
                "title": "Entrance unavailable" if is_entrance and not available else
                         "Exit unavailable" if not available else "Reduced doorway clearance",
                "message": message, "action": action, "door_id": label,
                "asset_ids": [p["id"] for p in affected if "id" in p],
                "location": dict(zip(("x", "y"), opening_center(door, w, h))),
            }
            (blockers if (not available and (is_entrance or not usable)) else warnings).append(issue)
        if connectivity is not None and not connectivity["connected"]:
            connectivity_issue = {
                "code": "trapped_walkable_area",
                "title": "Blocked crowd route to exit",
                "message": (
                    "Narrow obstacle gaps (< 0.50 m) or enclosed obstacles trap part of the layout "
                    "without a body-clear route to a usable exit."
                    if connectivity["reason"] == "trapped_area"
                    else "Obstacles block all body-clear routes to the usable exits."
                    if connectivity["reason"] == "no_reachable_exit"
                    else "The layout does not leave enough body-clear walkable space (>= 0.50 m wide) for agents."
                ),
                "action": "Widen passages between obstacles to at least 0.50 m so attendees can reach an exit.",
                "asset_ids": [],
            }
            if connectivity["location"] is not None:
                connectivity_issue["location"] = connectivity["location"]
            blockers.append(connectivity_issue)
        result[scenario] = {"ready": not blockers, "blockers": blockers,
                            "warnings": warnings, "usable_exit_count": usable}
    return result
