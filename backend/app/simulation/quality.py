"""Execution integrity and reproducibility; these are not empirical validation."""

import hashlib
import json

MODEL_REVISION = "venflo-sfm-9"
LIMITATIONS = [
    "Planning estimate; this venue and its crowd have not been empirically validated.",
    "RSET is not measured: detection and alarm delays are not modelled; configured pre-movement delay is an assumption.",
    "ASET is not measured: no fire, smoke or tenability model is connected.",
    "Walking pace and queue service defaults require calibration with observed event data.",
    "Arrival timing is a configured schedule, not an observed flow rate.",
    "Seated occupants count toward occupancy and act as stationary obstacles where placed.",
    "People waiting for pre-movement delay are shown in playback until released.",
    "Arrival and evacuation require occupants to reach their destinations or exits.",
]


class SimulationGeometryError(ValueError):
    """Geometry cannot be simulated faithfully; do not retry with another engine."""


def qualify_result(result, inputs, config, *, engine, parameters):
    """Attach the same conservative contract to both production engines.

    Keep the last observed exit distinct from a completed evacuation. Full
    RSET/ASET remain null because neither engine models all required terms.
    """
    metrics = result["metrics"]
    requested = metrics["requested_occupancy"]
    simulated = metrics["agent_count"]
    exited = metrics["exited_count"]
    remaining = max(0, requested - exited)
    warnings = list(result.get("geometry_warnings") or [])
    invalid = False
    participants = metrics.get("participant_count", simulated)
    reached = metrics.get("reached_count", 0)
    if (exited > reached or reached > participants or participants > simulated
            or ("seated_static_count" in metrics
                and participants + metrics["seated_static_count"] != simulated)):
        warnings.append("Occupant accounting is inconsistent; this result cannot establish completion.")
        invalid = True
    arrival = result.get("arrival")
    waiting_case = bool(
        arrival
        and arrival.get("waiting_to_enter") == requested - simulated
        and not arrival.get("without_standing_target")
        and not metrics.get("run_aborted")
        and not metrics.get("ejected_count")
    )
    if simulated < requested:
        if waiting_case:
            # A physical queue that did not clear by the horizon is an
            # incomplete arrival, not a solver failure. The arrival block
            # below emits the actionable "still waiting to enter" warning.
            pass
        else:
            warnings.append(f"Only {simulated} of {requested} occupants were simulated.")
            invalid = True
    for key, message in (
        ("spawn_failed_count", "occupants could not be placed"),
        ("ejected_count", "agents were lost through the geometry"),
    ):
        if metrics.get(key):
            if key == "spawn_failed_count" and waiting_case:
                continue
            warnings.append(f"{metrics[key]} {message}.")
            invalid = True
    if metrics.get("run_aborted"):
        # The solver stopped itself. Report the cause explicitly instead of
        # presenting every unstreamed occupant as an ordinary placement
        # failure (the run-249 confusing "98 could not be placed" message).
        warnings.append(
            f"The solver stopped at {metrics.get('sim_seconds')}s before the run completed: "
            f"{metrics.get('abort_reason') or 'unknown solver error'}. "
            "This run is not a valid result."
        )
        invalid = True
    if not inputs.get("doors"):
        warnings.append("Door locations were assumed; specify the venue's actual doors.")
        invalid = True
    if any(not inputs.get(k) or float(inputs[k]) < 5 for k in ("width", "height")):
        warnings.append("Room dimensions were defaulted or enlarged to the engine's 5 m minimum.")
        invalid = True
    if inputs.get("geometry_source") == "default":
        warnings.append("Default venue geometry was used; confirm dimensions and door locations.")
        invalid = True
    geometry_limitations = inputs.get("geometry_limitations") or []
    warnings.extend(geometry_limitations)
    if engine == "builtin-sfm":
        warnings.append("Builtin SFM is an exploratory fallback; it is not equivalent to the JuPedSim solver.")
    if ((inputs.get("boundary") or {}).get("kind") == "polygon"
            and result.get("geometry_model") != "venue-floor-v2"):
        warnings.append("The solver did not confirm use of the actual polygon outline; this result cannot establish completion.")
        invalid = True
    if arrival:
        if (arrival["admitted"] + arrival["waiting_to_enter"] != requested
                or arrival["admitted"] != sum(arrival[k] for k in ("seated", "standing", "settling", "lost"))):
            warnings.append("Arrival counts are inconsistent; review this run.")
            invalid = True
        if arrival["waiting_to_enter"]:
            warnings.append(
                f"{arrival['waiting_to_enter']} people were still waiting to enter at the end of the run; "
                "the entrance queue did not clear within the configured horizon.")
        if arrival["without_standing_target"]:
            warnings.append(f"No separate body-clear standing destination was available for {arrival['without_standing_target']} people; they were not admitted.")
        if arrival["settling"]:
            warnings.append(f"{arrival['settling']} admitted people had not reached their seat or standing destination.")
    distribution = config.get("zone_distribution") or {}
    for zone in ("food", "booth", "stage"):
        if (result.get("zone_sources", {}).get(zone) == "fallback"
                and float(distribution.get(zone) or 0) > 0):
            warnings.append(f"No {zone} asset placed; its destination was assumed.")
    evacuation = result["phase"] == "Evacuation"
    complete = evacuation and requested > 0 and remaining == 0 and not invalid
    last_exit = metrics.get("rset")
    delay = float(config.get("pre_movement_delay_s") or 0) if evacuation else 0.0
    metrics.update({
        "last_exit_time": last_exit if evacuation else None,
        "evacuation_travel_time": round(max(0.0, last_exit - delay), 2) if complete else None,
        "evacuation_elapsed_time": last_exit if complete else None,
        "evacuation_complete": bool(complete) if evacuation else None,
        "not_evacuated_count": remaining if evacuation else None,
        "rset": None,
        "aset": None,
        "aset_model": "not-modelled",
    })
    if evacuation and requested and not complete:
        warnings.append(f"Evacuation incomplete or invalid: {remaining} of {requested} occupants not confirmed outside.")
    unfinished = (metrics.get("reached_count", 0) < metrics.get("participant_count", 0)
                  or bool(arrival and arrival.get("waiting_to_enter"))
                  or bool(arrival and arrival.get("settling")))
    status = ("empty" if requested == 0 else "invalid" if invalid else
              "incomplete" if (evacuation and not complete) or unfinished else "complete")
    result["quality"] = {
        "status": status,
        "warnings": warnings,
        "limitations": list(LIMITATIONS),
        "venue_validated": False,
    }
    # Exclude the ORM project and display-only fields. Array order is retained:
    # placement order determines seat assignment and nearest-anchor tie breaks.
    snapshot = {k: inputs[k] for k in (
        "width", "height", "occupancy", "doors", "placements", "boundary",
        "geometry_source", "geometry_limitations", "columns", "partitions",
    ) if k in inputs}
    if "placements" in snapshot:
        snapshot["placements"] = [
            {k: v for k, v in p.items() if k not in ("artwork_image", "artwork_key", "color")}
            for p in snapshot["placements"]
        ]
    encoded = json.dumps({"inputs": snapshot, "config": config}, sort_keys=True,
                         separators=(",", ":"), allow_nan=False)
    decoded = json.loads(encoded)
    result["reproducibility"] = {
        "model_revision": MODEL_REVISION,
        "input_sha256": hashlib.sha256(encoded.encode("utf-8")).hexdigest(),
        "inputs": decoded["inputs"],
        "config": decoded["config"],
        "parameters": parameters,
    }
    result["engine"] = engine
    return result


def qualify_legacy_payload(payload):
    """Remove obsolete safety metrics on read without rewriting stored evidence."""
    if not payload.get("metrics") or payload.get("quality"):
        return payload
    payload = {**payload, "metrics": {**payload["metrics"]}}
    metrics = payload["metrics"]
    metrics["last_exit_time"] = metrics.get("rset") if payload.get("phase") in ("Evacuation", "Event Close") else None
    metrics.update(rset=None, aset=None, aset_model="not-modelled",
                   evacuation_travel_time=None, evacuation_complete=None)
    payload["quality"] = {
        "status": "unverified", "venue_validated": False,
        "warnings": ["This run predates integrity checks; re-run it to assess completion."],
        "limitations": list(LIMITATIONS),
    }
    return payload
