"""
Simulation endpoints — create runs (SFM engine), list runs, capabilities,
flow analytics, heatmap data, export.

Prefix: /simulation

The simulation engine is deterministic. POST /projects/{id}/jobs snapshots a
validated configuration and starts an isolated worker; status, cancellation
and recording endpoints support reconnecting without duplicate calculation.
Completed calculations persist a SimulationRun + FlowAnalyticsReport and the
full recording. The original /runs POST waits for the same job for old clients.
"""

import io
import json
import logging
import math
import asyncio
from functools import partial

import anyio
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import get_current_user, require_premium
from app.models import (Asset, AssetPlacement, FireCodeRule, FlowAnalyticsReport,
                        Project, SimulationRun, User, VenueType)
from app.notifications.service import notify_simulation_complete
from app.ownership import get_owned_project, get_owned_run
from app.schemas import SimulationCreate, SimulationRunOut
from app.simulation.engine import (DWELL_DEFAULT, LEGACY_PHASE_ALIASES, MAX_SEATS_PER_ASSET,
                                  SCENARIOS, SCENARIO_BUCKETS, SERVICE_FOOD, V0,
                                  SERVICE_REGISTRATION, build_seats, _obb_corners,
                                  parse_behavior_rules, placement_behavior,
                                  resolve_scenario, resolve_zone_anchors,
                                  run_simulation as run_simulation_builtin)
from app.simulation.flow_canvas import layout_from_inputs
from app.simulation.flow_export import build_flow_csv, build_flow_pdf
from app.simulation.storage import STORAGE_DIR, delete_run_payload, encode_timesteps, load_run_payload
from app.simulation.quality import SimulationGeometryError
from app.simulation.readiness import layout_readiness
from app.simulation.event_config import MAX_SIMULATED_PEOPLE, run_horizon_s
from app.simulation.execution import (ENGINE_NAME, execute, run_simulation_jupedsim)
from app.simulation.jobs import ACTIVE, manager as job_manager, public_job, write_json, read_json
from app.venue_types import resolve_geometry
from app.venue_geometry import structural_placements
from database import get_db, AsyncSessionLocal

logger = logging.getLogger("simulation")

# Activities that only exist in Circulation & Activity when the layout actually
# places an asset for them. The capabilities endpoint hides their sliders and
# the completion notification flags a geometric fallback for them; comfort and
# exit are facilities, and the residual key is a share, not a destination.
ASSET_GATED_ZONES = ("food", "booth", "stage")

# Scenario copy shown verbatim by the run-setup UIs.
SCENARIO_NOTES = {
    "Arrival & Settling": (
        "People enter over the configured period, check in where a desk is placed, then move to a seat or standing position."
    ),
    "Evacuation": (
        "All people are instructed to leave after the assumed pre-movement delay. Full RSET and ASET are not measured."
    ),
}

# Distribution key -> slider/legend label (the `exit` label varies by scenario
# and is supplied when the key is built).
ACTIVITY_LABELS = {
    "checkin": "Check-in desk",
    "food": "Queue at the buffet",
    "booth": "Browse exhibition booths",
    "stage": "Gather at the stage",
    "comfort": "Go to the comfort room",
    "seated": "Stay seated",
    "stay": "Stay inside",
}

router = APIRouter(prefix="/simulation", tags=["simulation"])

# Engine selection: prefer JuPedSim (academically validated SFM, FZ Jülich);
# fall back to the builtin SFM when the wheel is unavailable on this
# interpreter/platform. The engine name is persisted in every run payload.
def _run_engine(inputs, config):
    return execute(inputs, config, preferred=run_simulation_jupedsim, builtin=run_simulation_builtin)

def _parse_json(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default


# ========================================================================
# INPUT LOADER
# ========================================================================
async def _attach_placement_artwork(placements: list[dict], db) -> None:
    """Attach Asset_ArtworkImage once per distinct Asset_ID for export snapshots."""
    if not hasattr(db, "execute") or not placements:
        return
    asset_ids = list({p["asset_id"] for p in placements if p.get("asset_id") is not None})
    if not asset_ids:
        return
    art_rows = await db.execute(
        select(Asset.Asset_ID, Asset.Asset_ArtworkImage).where(
            Asset.Asset_ID.in_(asset_ids),
            Asset.Asset_ArtworkImage.isnot(None),
        )
    )
    artwork_by_asset = {aid: img for aid, img in art_rows.all()}
    for p in placements:
        aid = p.get("asset_id")
        if aid in artwork_by_asset:
            p["artwork_image"] = artwork_by_asset[aid]


async def _load_simulation_inputs(proj_id, db, project=None, include_artwork=False):
    """Load project geometry + placements for the engine.

    Duplicated from app/compliance/router.py `_load_engine_inputs` minus the
    FireCodeRule query — keep the two in sync if the blueprint model changes.
    """
    if project is None:
        project_result = await db.execute(select(Project).where(Project.Proj_ID == proj_id))
        project = project_result.scalar_one_or_none()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

    width, height = 20.0, 15.0
    venue_type = None
    if project.Vntyp_ID:
        vt_result = await db.execute(select(VenueType).where(VenueType.Vntyp_ID == project.Vntyp_ID))
        venue_type = vt_result.scalar_one_or_none()

    # Same resolver as the compliance loader (see the note above): project
    # custom geometry > venue template > default room, so both engines measure
    # the identical room.
    try:
        geometry = resolve_geometry(project, venue_type)
    except (ValueError, TypeError, IndexError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=f"Review the venue structure: {exc}") from exc
    width, height = geometry["width"], geometry["height"]
    doors = geometry["doors"]
    windows = geometry["windows"]

    placements_result = await db.execute(
        select(
            AssetPlacement.AsstP_ID,
            AssetPlacement.Asset_ID,
            AssetPlacement.AsstP_X,
            AssetPlacement.AsstP_Y,
            AssetPlacement.AsstP_Width,
            AssetPlacement.AsstP_Height,
            AssetPlacement.AsstP_Rotation,
            AssetPlacement.AsstP_Label,
            AssetPlacement.AsstP_Config,
            Asset.Asset_Width,
            Asset.Asset_Length,
            Asset.Asset_Category,
            Asset.Asset_Name,
            Asset.Asset_Color,
            Asset.Asset_ArtworkKey,
            Asset.Asset_BehaviorRules,
        )
        .join(Asset, AssetPlacement.Asset_ID == Asset.Asset_ID)
        .where(AssetPlacement.Proj_ID == proj_id)
        # Explicit order: the seating plan is built in placement order, and a
        # deterministic engine cannot be fed rows in whatever order the planner
        # hands back.
        .order_by(AssetPlacement.AsstP_ID)
    )
    rows = placements_result.all()
    artwork_by_asset = {}
    if include_artwork and rows:
        asset_ids = list({row.Asset_ID for row in rows})
        art_rows = await db.execute(
            select(Asset.Asset_ID, Asset.Asset_ArtworkImage).where(
                Asset.Asset_ID.in_(asset_ids),
                Asset.Asset_ArtworkImage.isnot(None),
            )
        )
        artwork_by_asset = {aid: img for aid, img in art_rows.all()}

    placements = []
    for row in rows:
        # Asset_BehaviorRules (KB Table 10) is what turns a placement from a
        # bare obstacle into seating — a 10-seat round table used to be a wall.
        behavior = parse_behavior_rules(row.Asset_BehaviorRules, row.Asset_Name)
        cfg = row.AsstP_Config
        if isinstance(cfg, str):
            try:
                cfg = json.loads(cfg)
            except (TypeError, ValueError):
                cfg = None
        if isinstance(cfg, dict) and "chairs" in cfg:
            try:
                dyn_seats = max(0, min(int(cfg.get("chairs") or 0), MAX_SEATS_PER_ASSET))
            except (TypeError, ValueError):
                dyn_seats = 0
            behavior["seats"] = dyn_seats
            if dyn_seats > 0:
                behavior["type"] = "seating"
                behavior["zone"] = None
            elif behavior["type"] == "seating":
                behavior["type"] = "barrier"
                behavior["zone"] = None
        placements.append({
            "id": row.AsstP_ID,
            "asset_id": row.Asset_ID,
            "x": float(row.AsstP_X),
            "y": float(row.AsstP_Y),
            "w": float(row.AsstP_Width or row.Asset_Width),
            "h": float(row.AsstP_Height or row.Asset_Length),
            # Rotation about the box centre — the shape the canvas draws and
            # the compliance engine measures, so flow and verdicts agree.
            "rotation": float(row.AsstP_Rotation or 0),
            "label": row.AsstP_Label or row.Asset_Name,
            "config": cfg if isinstance(cfg, dict) else None,
            "category": row.Asset_Category,
            "name": row.Asset_Name,
            # Carried for the exported canvas (flow_canvas.py): footprints
            # tint with Asset_Color and artwork resolves exactly like the app.
            "color": row.Asset_Color,
            "artwork_key": row.Asset_ArtworkKey,
            "artwork_image": artwork_by_asset.get(row.Asset_ID) if include_artwork else None,
            "seats": behavior["seats"],
            "seat_radius": behavior["seat_radius"],
            "behavior": behavior["type"],
            "role": behavior["type"],
            "role_zone": behavior["zone"],
            "service_s": behavior["service_s"],
            "dwell_s": behavior["dwell_s"],
        })

    # Structural columns are fixed obstacles in the crowd model. The engines
    # consume placements as barriers, so a column enters as one with no seats.
    placements.extend(structural_placements(geometry))

    return {
        "project": project,
        "width": width,
        "height": height,
        "doors": doors,
        "windows": windows,
        "columns": geometry["columns"],
        "partitions": geometry["partitions"],
        "boundary": geometry["boundary"],
        "floorplan": geometry.get("floorplan"),
        "geometry_source": geometry["geometry_source"],
        "geometry_limitations": geometry["geometry_limitations"],
        "placements": placements,
        "occupancy": int(project.Proj_Occupancy or 0),
        "venue_max_capacity": int(venue_type.Vntyp_MaxCapacity)
        if (venue_type is not None and venue_type.Vntyp_MaxCapacity is not None)
        else None,
        "venue_type_name": venue_type.Vntyp_Name if venue_type is not None else None,
    }


# ========================================================================
# RUN CONFIG VALIDATION + CAPABILITIES
# ========================================================================
def _validate_run_config(phase, dist):
    """Canonical scenario for a run request, or HTTPException(400).

    Pure (no DB, no engine) so the rules are unit-testable: the four canonical
    scenario names and their legacy aliases are accepted; a non-empty
    distribution must total 100 +/- 1 and use only the scenario's bucket keys
    plus the legacy `seated` synonym for the stay share. Returns the canonical
    scenario the caller should store and simulate.
    """
    scenario = resolve_scenario(phase, strict=True)
    if scenario is None:
        raise HTTPException(
            status_code=400,
            detail=(f"Sim_EventPhase must be one of {list(SCENARIOS)} "
                    f"or a legacy phase name {list(LEGACY_PHASE_ALIASES)}"),
        )
    dist = dist or {}
    try:
        values = [float(v) for v in dist.values()]
        if any(not math.isfinite(v) or v < 0 or v > 100 for v in values):
            raise ValueError("invalid percentage")
        total = sum(values)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="Sim_ZoneDistribution values must be finite percentages between 0 and 100",
        ) from None
    if dist and abs(total - 100.0) > 1.0:
        raise HTTPException(
            status_code=400,
            detail="Sim_ZoneDistribution percentages must total 100",
        )
    allowed = set(SCENARIO_BUCKETS[scenario]) | {"seated"}
    keys = {str(k) for k in dist}
    if keys - allowed:
        raise HTTPException(
            status_code=400,
            detail=(f"Sim_ZoneDistribution for '{scenario}' must use the keys "
                    f"{sorted(allowed)}"),
        )
    return scenario


def _asset_effects(placements):
    """Explain the effective, placement-level behavior consumed by the engines.

    These are model inputs, not observed visitor preferences or guaranteed seat
    capacity. Every placement remains a collision obstacle in every scenario.
    """
    effects = []
    for p in placements:
        behavior = placement_behavior(p)
        role, zone = behavior["type"], behavior["zone"]
        scenarios = []
        if role == "seating":
            scenarios = list(SCENARIOS)
            action = f"Declares up to {behavior['seats']} seat(s) around its footprint; overlapping or inaccessible seats may be dropped."
        elif role == "queue" and zone == "registration":
            scenarios = ["Arrival & Settling"]
            action = f"Arriving people use the nearest check-in queue; one person is served every {behavior['service_s']:g} seconds. Overflow waits nearby and may skip service."
        else:
            action = "No visitor destination or seats are added."
        effects.append({
            "id": p.get("id"), "name": p.get("label") or p.get("name") or "Asset",
            "role": role, "zone": zone, "activity_scenarios": scenarios,
            "activity_effect": action,
            "physical_effect": "Its placed footprint blocks walking and can obstruct a doorway.",
        })
    return effects


def _build_capabilities(inputs: dict) -> dict:
    """Scenario/activity model for the run-setup UI (pure: no DB, no RNG).

    Anchors are resolved with the same `resolve_zone_anchors` the engines use,
    so a slider's markers can never disagree with where a run sends people.
    `available` is False only for an asset-gated activity the layout cannot
    serve - the UI hides those sliders instead of offering one the run would
    silently resolve to a geometric fallback.
    """
    width = max(float(inputs.get("width") or 20.0), 5.0)
    height = max(float(inputs.get("height") or 15.0), 5.0)
    doors = list(inputs.get("doors") or [])
    placements = list(inputs.get("placements") or [])
    if not doors:
        # Mirror the engine's default blueprint so capabilities and a run on
        # the same inputs always describe the same room.
        doors = [
            {"id": "d1", "wall": "bottom", "position": width / 2, "width": 1.2,
             "type": "entrance"},
            {"id": "d2", "wall": "top", "position": width * 0.75, "width": 0.91,
             "type": "exit"},
        ]
    resolved = resolve_zone_anchors(width, height, doors, placements,
                                    inputs.get("spawn_points") or [],inputs.get('boundary'))

    def zone_key(key, zone, label, gated=False, **timing):
        """One capability entry, anchored where the run resolver puts the zone."""
        source = resolved["sources"].get(zone, "fallback")
        asset_anchors = resolved["assets"].get(zone) or []
        anchors = asset_anchors or [resolved["zones"][zone]]
        return {
            "key": key,
            "label": label,
            "available": not (gated and source == "fallback"),
            "source": source,
            "count": len(asset_anchors) if source != "fallback" else 0,
            "anchors": [[float(x), float(y)] for x, y in anchors],
            **timing,
        }

    def behavior_value(zone, behavior_type, field, default):
        """The first placed asset's timing for an activity (placement order)."""
        for p in placements:
            behavior = placement_behavior(p)
            if behavior["type"] == behavior_type and behavior["zone"] == zone:
                value = behavior.get(field)
                if value is not None:
                    return value
        return default

    def exit_key(label):
        centers = resolved["exit_centers"]
        return {
            "key": "exit",
            "label": label,
            "available": True,
            "source": "doors",
            "count": len(centers),
            "anchors": [[float(x), float(y)] for x, y in centers],
        }

    scenarios = [
        {
            "name": "Arrival & Settling",
            "note": SCENARIO_NOTES["Arrival & Settling"],
            "keys": [
                zone_key("checkin", "registration", ACTIVITY_LABELS["checkin"],
                         service_s=behavior_value(
                             "registration", "queue", "service_s",
                             SERVICE_REGISTRATION)),
            ],
        },
        {
            "name": "Evacuation",
            "note": SCENARIO_NOTES["Evacuation"],
            "keys": [
                exit_key("Evacuate to the nearest exit"),
                {"key": "stay", "label": ACTIVITY_LABELS["stay"],
                 "available": True, "residual": True},
            ],
        },
    ]

    readiness = layout_readiness(inputs, resolved, _obb_corners)
    critical_violations = inputs.get("critical_violations") or []
    if critical_violations:
        count = len(critical_violations)
        first_desc = (critical_violations[0].get("description") or "").strip()
        msg = (
            f"{count} unresolved critical compliance violation{'s' if count != 1 else ''} must be resolved before running."
            + (f" ({first_desc})" if first_desc else "")
        )
        compliance_blocker = {
            "code": "critical_compliance_violations",
            "title": "Critical compliance violations",
            "message": msg,
            "action": "Open Violation Check and resolve all critical violations before starting a simulation.",
            "asset_ids": [v["placement_id"] for v in critical_violations if v.get("placement_id") is not None],
        }
        for entry in readiness.values():
            entry["blockers"].append(compliance_blocker)
            entry["ready"] = False
    for scenario in scenarios:
        scenario["readiness"] = readiness[scenario["name"]]

    effects = _asset_effects(placements)
    rects = [(float(p["x"]), float(p["y"]), float(p["w"]), float(p["h"]),
              float(p.get("rotation") or 0)) for p in placements]
    venue_max_capacity = inputs.get("venue_max_capacity")
    effective_max = (
        min(MAX_SIMULATED_PEOPLE, int(venue_max_capacity))
        if venue_max_capacity is not None
        else MAX_SIMULATED_PEOPLE
    )
    return {
        "scenarios": scenarios,
        "asset_effects": effects,
        "activity_groups": [],
        "seat_capacity": len(build_seats(placements, width, height, rects)),
        "occupancy": int(inputs.get("occupancy") or 0),
        "max_simulated_people": effective_max,
        "solver_max_simulated_people": MAX_SIMULATED_PEOPLE,
        "venue_max_capacity": int(venue_max_capacity) if venue_max_capacity is not None else None,
        "assumed_speed_mps": V0,
        "base_horizon_s": 300,
    }


# ========================================================================
# RUNS
# ========================================================================
async def _load_unresolved_criticals(proj_id: int, db, sim_inputs: dict | None = None) -> list[dict]:
    """Evaluate live critical compliance violations for the current layout."""
    if not hasattr(db, "execute"):
        return []
    import app.compliance.router as compliance_router

    project = sim_inputs.get("project") if sim_inputs is not None else None
    if (
        sim_inputs is not None
        and isinstance(project, Project)
        and compliance_router.load_engine_inputs.__module__ == "app.compliance.router"
    ):
        rules_result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_IsActive == True))
        occ_class = compliance_router.normalize_occupancy_class(project.Proj_OccupancyClass)
        rules = compliance_router._rules_for_class(rules_result.scalars().all(), occ_class)
        engine_inputs = {
            "project": project,
            "width": sim_inputs["width"],
            "height": sim_inputs["height"],
            "doors": sim_inputs["doors"],
            "windows": sim_inputs["windows"],
            "columns": sim_inputs["columns"],
            "partitions": sim_inputs["partitions"],
            "boundary": sim_inputs["boundary"],
            "floorplan": sim_inputs.get("floorplan"),
            "geometry_source": sim_inputs["geometry_source"],
            "geometry_limitations": sim_inputs["geometry_limitations"],
            "rules": rules,
            "placements": [p for p in sim_inputs["placements"] if p.get("asset_id") is not None],
            "occupancy": project.Proj_Occupancy or 0,
            "occupancy_class": occ_class,
            "occupancy_class_confirmed": bool(getattr(project, "Proj_OccupancyClassConfirmed", False)),
        }
    else:
        engine_inputs = await compliance_router.load_engine_inputs(proj_id, db)

    violations, _summary = await anyio.to_thread.run_sync(compliance_router.evaluate_layout, proj_id, engine_inputs)
    return [
        {
            "id": v.get("Frcode_ID"),
            "description": v.get("Vltn_Description"),
            "placement_id": v.get("placement_id"),
        }
        for v in violations
        if v.get("Vltn_Severity") == "critical"
    ]


async def _prepare_simulation(
    proj_id: int,
    data: SimulationCreate,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Run the deterministic SFM simulation, persist the run + analytics,
    store the playback/heatmap payload, and notify the project owner."""
    # Ownership first: without this, a planner could run a simulation against
    # someone else's project and the completion notification would be
    # delivered to that other person.
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    # One validation path: legacy phase names and their key sets are mapped to
    # the canonical scenario here, and only the canonical name is ever stored,
    # simulated or reported.
    dist = data.Sim_ZoneDistribution or {}
    scenario = _validate_run_config(data.Sim_EventPhase, dist)
    mult = min(3.0, max(0.25, float(data.Sim_SpeedMultiplier or 1.0)))
    if data.Sim_DesiredSpeedMps is not None:
        mult = float(data.Sim_DesiredSpeedMps) / V0

    inputs = await _load_simulation_inputs(proj_id, db)
    await _attach_placement_artwork(inputs["placements"], db)
    inputs["critical_violations"] = await _load_unresolved_criticals(proj_id, db, sim_inputs=inputs)
    project = inputs["project"]
    if any(float(point["x"]) > inputs["width"] or float(point["y"]) > inputs["height"]
           for point in data.Sim_SpawnPoints):
        raise HTTPException(status_code=422, detail="Activity anchors must lie inside the venue dimensions")

    # Per-run attendee count. The engine caps at MAX_AGENTS and reports both
    # requested_occupancy and agent_count, so an over-large value is surfaced
    # rather than silently truncated.
    if data.Sim_Occupancy is not None:
        inputs["occupancy"] = int(data.Sim_Occupancy)
    population = inputs["occupancy"]
    if population < 0:
        raise HTTPException(status_code=422, detail="Simulated population cannot be negative.")
    venue_max_capacity = inputs.get("venue_max_capacity")
    if venue_max_capacity is not None and population > int(venue_max_capacity):
        raise HTTPException(status_code=422, detail=(
            f"Requested population ({population}) exceeds "
            f"{inputs.get('venue_type_name') or 'this venue'}'s maximum capacity of {int(venue_max_capacity)}."))
    if population > MAX_SIMULATED_PEOPLE:
        raise HTTPException(status_code=422, detail=(
            f"This solver can simulate at most {MAX_SIMULATED_PEOPLE} people in one run. "
            "Use a smaller explicitly labelled trial or a higher-capacity solver; results cannot represent the full event."))

    timing_fields = {
        "Sim_ArrivalWindowS": (data.Sim_ArrivalWindowS, "Arrival & Settling"),
        "Sim_PreMovementDelayS": (data.Sim_PreMovementDelayS, "Evacuation"),
    }
    for label, (value, allowed_scenario) in timing_fields.items():
        if value is not None and scenario != allowed_scenario:
            raise HTTPException(status_code=422, detail=f"{label} only applies to {allowed_scenario}.")

    selected = next(s for s in _build_capabilities(inputs)["scenarios"] if s["name"] == scenario)
    if not selected["readiness"]["ready"]:
        raise HTTPException(status_code=422, detail=" ".join(
            f"{issue['message']} {issue['action']}" for issue in selected["readiness"]["blockers"]))

    initial_positions = None
    if scenario == "Evacuation":
        if data.Sim_InitialPositions:
            initial_positions = [
                [float(p[0]), float(p[1])]
                for p in data.Sim_InitialPositions
                if isinstance(p, (list, tuple)) and len(p) >= 2
            ]
        else:
            initial_positions = await _latest_arrival_positions(proj_id, inputs, db)

    config = {
        "phase": scenario,
        "zone_distribution": dist,
        "speed_multiplier": mult,
        "spawn_points": data.Sim_SpawnPoints or [],
        "initial_positions": initial_positions or None,
        "arrival_window_s": data.Sim_ArrivalWindowS,
        "pre_movement_delay_s": data.Sim_PreMovementDelayS,
        "desired_speed_mps": data.Sim_DesiredSpeedMps,
        "seed": data.Sim_Seed,
        "trial_count": data.Sim_TrialCount,
        "speed_std_mps": data.Sim_SpeedStdMps,
        "personal_space_scale": data.Sim_PersonalSpaceScale,
        "calibration_source": data.Sim_CalibrationSource,
        "calibration_notes": data.Sim_CalibrationNotes,
    }
    config["max_duration_s"] = run_horizon_s(config)
    return inputs, config


@router.post("/projects/{proj_id}/runs", status_code=201)
async def create_simulation(
    proj_id: int,
    data: SimulationCreate,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Compatibility endpoint; the web client uses the reconnectable job API."""
    from app.billing.quotas import enforce_monthly_quota, record_quota_event
    from app.moderation.quotas import check_simulation_fair_use

    await enforce_monthly_quota(db, current_user, "simulations")
    await check_simulation_fair_use(db, current_user)
    inputs, config = await _prepare_simulation(proj_id, data, current_user, db)
    await record_quota_event(db, current_user.User_ID, "simulations", commit=True)
    job = await _submit_prepared_job(proj_id, current_user.User_ID, inputs, config)
    # Keep the original response contract for older clients, but execute in
    # the same bounded worker as the job API. Disconnecting this request does
    # not discard or start a second calculation.
    while job["status"] in ACTIVE:
        await asyncio.sleep(1)
        job = await anyio.to_thread.run_sync(lambda: job_manager.store.get(job["id"]))
    if job["status"] != "completed":
        raise HTTPException(status_code=422 if job.get("failure", {}).get("type") == "SimulationGeometryError"
                            else 504 if job["status"] == "timed_out" else 409,
                            detail=job.get("error") or f"Simulation {job['status']}.")
    path = job_manager.store.root / job["id"] / "result.json"
    return await anyio.to_thread.run_sync(lambda: read_json(path))


async def _persist_simulation(proj_id, inputs, config, result, project, db):
    scenario = config["phase"]
    dist = config["zone_distribution"]
    metrics = result["metrics"]

    run = SimulationRun(
        Proj_ID=proj_id,
        Sim_EventPhase=scenario,
        Sim_ZoneDistribution=dist,
        Sim_SpeedMultiplier=config["speed_multiplier"],
        Sim_SpawnPoints=config["spawn_points"],
    )
    db.add(run)
    await db.flush()
    await db.refresh(run)

    far = FlowAnalyticsReport(
        Sim_ID=run.Sim_ID,
        Far_HeatmapURL=f"/simulation/runs/{run.Sim_ID}/heatmap-data",
        Far_AvgTimeToZone=metrics.get("avg_time_to_zone"),
        Far_MaxCrowdCount=metrics.get("max_crowd_count"),
        Far_NearestExitDist=metrics.get("nearest_exit_dist"),
        Far_Rset=metrics.get("rset"),
        Far_Aset=metrics.get("aset"),
        Far_CrowdReachPercent=metrics.get("crowd_reach_percent"),
        Far_Bottleneck=result.get("bottleneck"),
    )
    db.add(far)

    # Integrity caveats travel with the result: a run that lost agents to the
    # geometry, or that simulated fewer people than the venue holds, must say so
    # rather than presenting a bare percentage as a clean outcome.
    ejected = metrics.get("ejected_count") or 0
    spawn_failed = metrics.get("spawn_failed_count") or 0
    requested = metrics.get("requested_occupancy") or 0
    simulated = metrics.get("agent_count") or 0
    unseated = metrics.get("unseated_count") or 0
    still_seated = metrics.get("seated_static_count") or 0
    # Integrity problems mean the run itself is suspect and raise the severity.
    problems = []
    if simulated < requested:
        problems.append(f"only {simulated} of {requested} occupants were simulated")
    if ejected:
        problems.append(f"{ejected} agent(s) lost to geometry and counted as not reached")
    if spawn_failed:
        problems.append(f"{spawn_failed} agent(s) could not be placed")
    # Seating notes describe what was simulated, not a fault in the simulation:
    # a room with more attendees than chairs is an ordinary layout, and a share
    # that stays put is exactly what the planner asked the distribution for.
    notes = []
    if unseated:
        notes.append(
            f"{unseated} occupant(s) had no assigned seat; review the arrival counts for admitted and settled people"
            if result.get("arrival") else
            f"{unseated} occupant(s) had no seat (seating plan holds "
            f"{metrics.get('seat_capacity') or 0}) and were simulated standing")
    if still_seated:
        if scenario == "Evacuation":
            notes.append(f"{still_seated} occupant(s) stayed seated and did not evacuate")
        elif scenario == "Disperse":
            notes.append(f"{still_seated} occupant(s) stayed seated and stayed inside")
        else:
            notes.append(
                f"{still_seated} occupant(s) stayed seated and took no part in this phase")
    # A gated activity running on its geometric default was simulated as asked,
    # but the planner should know the layout has no asset for it: that share
    # did not go where the slider implies.
    zone_sources = result.get("zone_sources") or {}
    for zone in ASSET_GATED_ZONES:
        if zone_sources.get(zone) != "fallback":
            continue
        try:
            share = float(dist.get(zone) or 0)
        except (TypeError, ValueError):
            share = 0.0
        if share > 0:
            notes.append(
                f"no {zone} asset placed — the {zone} zone used the default position")
    quality_warnings = (result.get("quality") or {}).get("warnings", [])
    # Kept as a single de-duplicated list: the payload reports them to the
    # planner's result screen, which is now the only place they are shown.
    caveats = list(dict.fromkeys(problems + notes + quality_warnings))

    # A finished run no longer posts to the bell on its own. Every run is a
    # background job, so an unconditional entry told the planner about results
    # they were still watching on screen, and a planner with two projects
    # running got two identical "Simulation Completed" rows. The bell entry is
    # now opt-in ("Notify me when done"), raised by the job that owns the run
    # once the planner has left the page. The run, analytics and heatmap are
    # unaffected; only the notification moved.
    await db.flush()
    await db.refresh(far)

    # Persist the full payload (heatmap, timesteps, chart series) for later retrieval,
    # and store a durable copy (minus heavy per-frame timesteps) in PostgreSQL so
    # mobile/web never lose layout snapshots or timelines across container restarts.
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    from app.realtime import layout_signature
    project_occupancy = int(project.Proj_Occupancy or 0)
    sig = layout_signature({**inputs, "occupancy": project_occupancy})
    payload = {
        **result,
        "config": config,
        "layout": layout_from_inputs(inputs),
        "layout_signature": sig,
        "layout_signature_version": 2,
    }
    db_payload = {k: v for k, v in payload.items() if k != "timesteps"}
    timesteps_gz = await anyio.to_thread.run_sync(encode_timesteps, payload.get("timesteps"))
    if timesteps_gz is not None:
        db_payload["timesteps_gz"] = timesteps_gz
    far.Far_Payload = db_payload
    await anyio.to_thread.run_sync(lambda: write_json(STORAGE_DIR / f"run_{run.Sim_ID}.json", payload))
    await db.commit()

    current_inputs = await _load_simulation_inputs(proj_id, db)
    stale = sig != layout_signature(current_inputs)

    return {
        "stale": stale,
        "run": _sim_to_response(run),
        "analytics": _far_to_response(far),
        "layout": payload["layout"],
        **result,
    }


async def _persist_job(request, result):
    """Own the DB session; never reuse a session from an expired HTTP request."""
    context = request["context"]
    async with AsyncSessionLocal() as db:
        project = await get_owned_project(context["project_id"], context["owner_id"], db)
        response = await _persist_simulation(context["project_id"], request["inputs"],
                                             request["config"], result, project, db)
        if context.get("notify_on_complete"):
            # "Notify me when done": the planner has probably left the page by
            # now, so the bell is the only way they learn the run is ready.
            await notify_simulation_complete(
                db, context["owner_id"], context["project_id"], project.Proj_Name,
                response["run"]["Sim_ID"], request["config"]["phase"],
                request["inputs"].get("occupancy") or 0,
                result.get("metrics") or {})
            await db.commit()
        return response


@router.post("/projects/{proj_id}/jobs", status_code=202)
async def start_simulation_job(
    proj_id: int, data: SimulationCreate,
    current_user: User = Depends(require_premium), db: AsyncSession = Depends(get_db),
):
    from app.billing.quotas import enforce_monthly_quota, record_quota_event
    from app.moderation.quotas import check_simulation_fair_use

    await enforce_monthly_quota(db, current_user, "simulations")
    await check_simulation_fair_use(db, current_user)
    inputs, config = await _prepare_simulation(proj_id, data, current_user, db)
    job_out = await _submit_prepared_job(proj_id, current_user.User_ID, inputs, config,
                                         notify_on_complete=data.Sim_NotifyOnComplete)
    await record_quota_event(db, current_user.User_ID, "simulations", commit=True)
    return job_out


async def _submit_prepared_job(proj_id, owner_id, inputs, config, notify_on_complete=False):
    snapshot = {key: value for key, value in inputs.items() if key != "project"}
    try:
        return await job_manager.submit(proj_id, owner_id, snapshot, config,
            {"project_id": proj_id, "owner_id": owner_id,
             "notify_on_complete": bool(notify_on_complete)}, _persist_job)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


async def _owned_job(proj_id, job_id, current_user, db):
    await get_owned_project(proj_id, current_user.User_ID, db)
    job = await anyio.to_thread.run_sync(lambda: job_manager.store.get(job_id))
    if job is None or job["project_id"] != proj_id or job["owner_id"] != current_user.User_ID:
        raise HTTPException(status_code=404, detail="Simulation job not found")
    return job


@router.get("/projects/{proj_id}/jobs/latest")
async def latest_simulation_job(
    proj_id: int, current_user: User = Depends(require_premium), db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    job = await anyio.to_thread.run_sync(
        lambda: job_manager.store.latest(proj_id, current_user.User_ID))
    return public_job(job) if job else None


@router.get("/projects/{proj_id}/jobs/{job_id}")
async def simulation_job_status(
    proj_id: int, job_id: str, current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    return public_job(await _owned_job(proj_id, job_id, current_user, db))


class NotifyPreference(BaseModel):
    notify_on_complete: bool


@router.patch("/projects/{proj_id}/jobs/{job_id}/notify")
async def set_simulation_notify(
    proj_id: int, job_id: str, body: NotifyPreference,
    current_user: User = Depends(require_premium), db: AsyncSession = Depends(get_db),
):
    """Turn "notify me when done" on or off for a run that is already going.

    The checkbox lives on the loading screen, so the planner sees it after the
    run has started; it must be settable then, and it must survive leaving the
    page. Stored on the job, which the completion path reads.
    """
    job = await _owned_job(proj_id, job_id, current_user, db)
    if job["status"] in ACTIVE:
        job = await anyio.to_thread.run_sync(lambda: job_manager.store.update(
            job_id, notify_on_complete=bool(body.notify_on_complete)))
    return public_job(job)


@router.post("/projects/{proj_id}/jobs/{job_id}/cancel")
async def cancel_simulation_job(
    proj_id: int, job_id: str, current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    job = await _owned_job(proj_id, job_id, current_user, db)
    if job["status"] == "saving":
        raise HTTPException(status_code=409, detail="The recording is being saved. It will be ready shortly.")
    if job["status"] in ACTIVE:
        job = await anyio.to_thread.run_sync(lambda: job_manager.store.update(
            job_id, status="cancelled" if job["status"] == "queued" else "cancelling"))
        if job["status"] == "saving":
            raise HTTPException(status_code=409, detail="The recording is being saved. It will be ready shortly.")
    return public_job(job)


@router.get("/projects/{proj_id}/jobs/{job_id}/result")
async def simulation_job_result(
    proj_id: int, job_id: str, current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    job = await _owned_job(proj_id, job_id, current_user, db)
    if job["status"] != "completed":
        raise HTTPException(status_code=409, detail="The simulation recording is not ready.")
    path = job_manager.store.root / job["id"] / "result.json"
    return await anyio.to_thread.run_sync(lambda: read_json(path))


@router.get("/projects/{proj_id}/capabilities")
async def get_capabilities(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Scenario/activity model for the run-setup UI (premium, owner only)."""
    await get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await _load_simulation_inputs(proj_id, db)
    inputs["critical_violations"] = await _load_unresolved_criticals(proj_id, db, sim_inputs=inputs)
    return await anyio.to_thread.run_sync(_build_capabilities, inputs)


@router.get("/projects/{proj_id}/runs", response_model=list[SimulationRunOut])
async def list_simulations(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(SimulationRun).where(SimulationRun.Proj_ID == proj_id).order_by(SimulationRun.Sim_RunAt.desc())
    )
    runs = result.scalars().all()
    complete_ids = set()
    if runs:
        far_rows = await db.execute(
            select(FlowAnalyticsReport.Sim_ID).where(
                FlowAnalyticsReport.Sim_ID.in_([r.Sim_ID for r in runs])
            )
        )
        complete_ids = {row[0] for row in far_rows.all()}
    return [{**_sim_to_response(r), "has_analytics": r.Sim_ID in complete_ids} for r in runs]


@router.delete("/runs/{run_id}", status_code=204)
async def delete_simulation_run(
    run_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a saved simulation run and its cached playback recording."""
    run = await get_owned_run(run_id, current_user.User_ID, db)
    await db.delete(run)
    await db.commit()
    await anyio.to_thread.run_sync(delete_run_payload, run_id)


# ========================================================================
# FLOW ANALYTICS
# ========================================================================
async def _get_far(run_id, db, user_id):
    """Flow analytics for a run the caller owns (via the run's parent project)."""
    owned_run = await get_owned_run(run_id, user_id, db)
    result = await db.execute(
        select(FlowAnalyticsReport).where(FlowAnalyticsReport.Sim_ID == run_id)
    )
    far = result.scalar_one_or_none()
    if not far:
        raise HTTPException(status_code=404, detail="Flow analytics not found for this run")
    far._owned_run = owned_run
    return far


def _load_payload(run_id, fallback=None, *, include_timesteps=True):
    """Load the stored engine payload for a run (or DB fallback)."""
    return load_run_payload(run_id, fallback=fallback, include_timesteps=include_timesteps)


async def _latest_arrival_positions(proj_id: int, inputs: dict, db):
    """Return final [x, y] coordinates from the latest non-stale Arrival & Settling run."""
    if not hasattr(db, "execute"):
        return None
    try:
        res = await db.execute(
            select(SimulationRun, FlowAnalyticsReport)
            .join(FlowAnalyticsReport, FlowAnalyticsReport.Sim_ID == SimulationRun.Sim_ID)
            .where(
                SimulationRun.Proj_ID == proj_id,
                SimulationRun.Sim_EventPhase == "Arrival & Settling",
            )
            .order_by(SimulationRun.Sim_RunAt.desc(), SimulationRun.Sim_ID.desc())
            .limit(1)
        )
        row = res.first()
        if not row:
            return None
        sim_run, far = row
        payload = await anyio.to_thread.run_sync(_load_payload_for_far, sim_run.Sim_ID, far, True)
        if not payload or _is_run_stale(payload, inputs):
            return None
        frames = (payload.get("timesteps") or {}).get("frames") or []
        if not frames or len(frames[-1]) < 2:
            return None
        last = frames[-1]
        return [[float(last[i]), float(last[i + 1])] for i in range(0, len(last) - 1, 2)]
    except Exception:
        return None


def _load_payload_for_far(run_id, far, include_timesteps=True):
    fallback = getattr(far, "Far_Payload", None)
    if fallback is not None:
        try:
            return _load_payload(run_id, fallback, include_timesteps=include_timesteps)
        except TypeError:
            try:
                return _load_payload(run_id, fallback)
            except TypeError:
                return _load_payload(run_id)
    return _load_payload(run_id)


def _is_run_stale(payload: dict, current_inputs: dict) -> bool:
    """Compare stored run signature against current project layout + Proj_Occupancy."""
    from app.realtime import layout_signature
    stored_signature = payload.get("layout_signature")
    if stored_signature is None:
        return False
    current_sig = layout_signature(current_inputs)
    if stored_signature == current_sig:
        return False
    if payload.get("layout_signature_version", 1) < 2:
        run_occ = (payload.get("metrics") or {}).get("requested_occupancy")
        if run_occ is not None:
            legacy_sig = layout_signature({**current_inputs, "occupancy": int(run_occ)})
            return stored_signature != legacy_sig
    return True


@router.get("/runs/{run_id}/analytics")
async def get_flow_analytics(
    run_id: int,
    include_timesteps: bool = False,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """FlowAnalyticsReport + heatmap + chart series (+ timesteps for replay)."""
    far = await _get_far(run_id, db, current_user.User_ID)
    payload = await anyio.to_thread.run_sync(_load_payload_for_far, run_id, far, include_timesteps)
    metrics = payload.get("metrics", {})
    response = _far_to_response(far)
    owned_run = getattr(far, "_owned_run", None)
    if owned_run is None and db is not None:
        owned_run = await get_owned_run(run_id, current_user.User_ID, db)
    if owned_run is not None:
        current_inputs = await _load_simulation_inputs(owned_run.Proj_ID, db)
        response["stale"] = _is_run_stale(payload, current_inputs)
    else:
        response["stale"] = False
    response.update({
        # Historical DB rows may contain the old travel-time alias and area
        # placeholder. Neither is a measured RSET/ASET, even on legacy runs.
        "Far_Rset": None,
        "Far_Aset": None,
        "evacuation_travel_time": metrics.get("evacuation_travel_time"),
        "evacuation_complete": metrics.get("evacuation_complete"),
        "not_evacuated_count": metrics.get("not_evacuated_count"),
        "last_exit_time": metrics.get("last_exit_time"),
        "engine": payload.get("engine"),
        "layout": payload.get("layout"),
        "engine_fallback": payload.get("engine_fallback"),
        "blocked_exits": payload.get("blocked_exits", []),
        "usable_exit_count": payload.get("usable_exit_count"),
        "quality": payload.get("quality"),
        "reproducibility": payload.get("reproducibility"),
        "trials": payload.get("trials"),
        "arrival": payload.get("arrival"),
        "heatmap": payload.get("heatmap"),
        "per_minute": payload.get("per_minute", []),
        "zone_anchors": payload.get("zone_anchors"),
        # Zone provenance travels with the analytics so web/mobile can show
        # "default position used" caveats when a reopened run is viewed.
        "zone_sources": payload.get("zone_sources", {}),
        "zone_assets": payload.get("zone_assets", {}),
        "zone_shares": payload.get("zone_shares", {}),
        "circulation_share_pct": payload.get("circulation_share_pct", 0.0),
        "share_basis": payload.get("share_basis"),
        "sampled_ticks": payload.get("sampled_ticks", 0),
        "bottleneck": payload.get("bottleneck") or getattr(far, "Far_Bottleneck", None),
        "agent_count": metrics.get("agent_count"),
        # Run-integrity fields — the UI must be able to qualify the headline
        # percentage rather than presenting it as an unconditional result.
        "requested_occupancy": metrics.get("requested_occupancy"),
        "spawn_failed_count": metrics.get("spawn_failed_count"),
        "ejected_count": metrics.get("ejected_count"),
        "seat_capacity": metrics.get("seat_capacity"),
        "unseated_count": metrics.get("unseated_count"),
        "seated_static_count": metrics.get("seated_static_count"),
        "participant_count": metrics.get("participant_count"),
        "reached_count": metrics.get("reached_count"),
        "reach_denominator": metrics.get("reach_denominator"),
        "occupant_load": metrics.get("occupant_load"),
        "aset_model": metrics.get("aset_model"),
        "phase": payload.get("phase"),
    })
    if include_timesteps:
        response["timesteps"] = payload.get("timesteps")
    return response


@router.get("/runs/{run_id}/heatmap-data")
async def get_heatmap_data(
    run_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """The heatmap grid referenced by Far_HeatmapURL."""
    far = await _get_far(run_id, db, current_user.User_ID)  # 404 if the run has no report
    payload = await anyio.to_thread.run_sync(_load_payload_for_far, run_id, far)
    if not payload.get("heatmap"):
        raise HTTPException(status_code=404, detail="Heatmap data not found for this run")
    return payload["heatmap"]


# ========================================================================
# EXPORT
# ========================================================================
@router.get("/runs/{run_id}/export")
async def export_simulation(
    run_id: int,
    format: str = "csv",
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """CSV raw data or the formatted PDF report for a completed run."""
    if format not in ("csv", "pdf"):
        raise HTTPException(status_code=400, detail="format must be 'csv' or 'pdf'")

    far = await _get_far(run_id, db, current_user.User_ID)  # 404 if the run has no report
    payload = await anyio.to_thread.run_sync(_load_payload_for_far, run_id, far)

    if format == "pdf":
        run = getattr(far, "_owned_run", None) or await get_owned_run(run_id, current_user.User_ID, db)
        project = await db.get(Project, run.Proj_ID)
        # A historic heatmap must never be overlaid on the current edited plan.
        layout = payload.get("layout")
        pdf_bytes = await anyio.to_thread.run_sync(
            partial(build_flow_pdf, payload, run, project, layout=layout))
        return StreamingResponse(
            io.BytesIO(pdf_bytes),
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=heat-map-run-{run_id}.pdf"},
        )

    csv_bytes = build_flow_csv(payload, run_id)
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=heat-map-run-{run_id}.csv"},
    )


# ========================================================================
# RESPONSE SHAPING
# ========================================================================
def _sim_to_response(r: SimulationRun) -> dict:
    return {
        "Sim_ID": r.Sim_ID,
        "Proj_ID": r.Proj_ID,
        "Sim_EventPhase": r.Sim_EventPhase,
        "Sim_ZoneDistribution": _parse_json(r.Sim_ZoneDistribution, {}),
        "Sim_SpeedMultiplier": r.Sim_SpeedMultiplier,
        "Sim_SpawnPoints": _parse_json(r.Sim_SpawnPoints, []),
        "Sim_RunAt": r.Sim_RunAt.isoformat() if r.Sim_RunAt else None,
    }


def _far_to_response(f: FlowAnalyticsReport) -> dict:
    return {
        "Far_ID": f.Far_ID,
        "Sim_ID": f.Sim_ID,
        "Far_HeatmapURL": f.Far_HeatmapURL,
        "Far_AvgTimeToZone": f.Far_AvgTimeToZone,
        "Far_MaxCrowdCount": f.Far_MaxCrowdCount,
        "Far_NearestExitDist": f.Far_NearestExitDist,
        "Far_GeneratedAt": f.Far_GeneratedAt.isoformat() if f.Far_GeneratedAt else None,
        "Far_Rset": None,
        "Far_Aset": None,
        "Far_CrowdReachPercent": f.Far_CrowdReachPercent,
        "Far_Bottleneck": f.Far_Bottleneck,
    }
