"""
Simulation endpoints — create runs (SFM engine), list runs, flow analytics,
heatmap data, export.

Prefix: /simulation

The simulation engine (app/simulation/engine.py) is deterministic: every run
with the same inputs produces the same outputs. POST /projects/{id}/runs runs
the engine synchronously (≈1-8 s for 200-600 agents), persists a SimulationRun
+ FlowAnalyticsReport, stores the full payload (heatmap, timesteps, chart
series) as JSON under backend/storage/simulation/, and notifies the owner.
"""

import csv
import io
import json
import logging
from pathlib import Path

import anyio
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import get_current_user, require_premium
from app.models import (Asset, AssetPlacement, FlowAnalyticsReport, Notification,
                        Project, SimulationRun, User, VenueType)
from app.ownership import get_owned_project, get_owned_run
from app.schemas import SimulationCreate, SimulationRunOut
from app.simulation.engine import (ALLOWED_PHASES, PHASE_BUCKETS, parse_behavior_rules,
                                  run_simulation as run_simulation_builtin)
from app.simulation.hazard import SCENARIOS, cover_assessment, parse_hazard
from database import get_db

logger = logging.getLogger("simulation")

# Runs stored before the distribution became phase-specific used these three
# keys for every phase; the engine still reads them (see `phase_buckets`).
LEGACY_DISTRIBUTION_KEYS = {"food", "comfort", "exit"}

router = APIRouter(prefix="/simulation", tags=["simulation"])

# Engine selection: prefer JuPedSim (academically validated SFM, FZ Jülich);
# fall back to the builtin SFM when the wheel is unavailable on this
# interpreter/platform. The engine name is persisted in every run payload.
try:
    from app.simulation.engine_jupedsim import run_simulation as run_simulation_jupedsim
    ENGINE_NAME = "jupedsim"
except ImportError:
    run_simulation_jupedsim = None
    ENGINE_NAME = "builtin-sfm"
    logger.warning("jupedsim not available — using the builtin SFM engine")


def _run_engine(inputs, config):
    """Run the selected engine, falling back to the builtin on any failure."""
    if run_simulation_jupedsim is not None:
        try:
            return run_simulation_jupedsim(inputs, config)
        except Exception:
            logger.warning("jupedsim engine failed — falling back to builtin SFM", exc_info=True)
    result = run_simulation_builtin(inputs, config)
    result.setdefault("engine", "builtin-sfm")
    result.setdefault("engine_model", "social-force-model")
    return result

STORAGE_DIR = Path(__file__).resolve().parent.parent.parent / "storage" / "simulation"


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
async def _load_simulation_inputs(proj_id, db):
    """Load project geometry + placements for the engine.

    Duplicated from app/compliance/router.py `_load_engine_inputs` minus the
    FireCodeRule query — keep the two in sync if the blueprint model changes.
    """
    project_result = await db.execute(select(Project).where(Project.Proj_ID == proj_id))
    project = project_result.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    width, height = 20.0, 15.0
    if project.Vntyp_ID:
        vt_result = await db.execute(select(VenueType).where(VenueType.Vntyp_ID == project.Vntyp_ID))
        vt = vt_result.scalar_one_or_none()
        if vt:
            dims = _parse_json(vt.Vntyp_Dimensions, {})
            width = float(dims.get("width", 20.0) or 20.0)
            height = float(dims.get("height", 15.0) or 15.0)
    custom = _parse_json(project.Proj_CustomDimensions, {})
    if custom:
        if custom.get("width"):
            width = float(custom["width"])
        if custom.get("height"):
            height = float(custom["height"])

    doors = custom.get("doors", [])
    windows = custom.get("windows", [])
    if not doors and not windows:
        # Default blueprint (matches the editor defaults)
        doors = [
            {"id": "d1", "wall": "bottom", "position": width / 2, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "top", "position": width * 0.75, "width": 0.91, "type": "exit"},
        ]
        windows = [
            {"id": "w1", "wall": "left", "position": height * 0.25, "width": 1.5},
            {"id": "w2", "wall": "left", "position": height * 0.75, "width": 1.5},
            {"id": "w3", "wall": "right", "position": height * 0.25, "width": 1.5},
            {"id": "w4", "wall": "right", "position": height * 0.75, "width": 1.5},
        ]

    placements_result = await db.execute(
        select(AssetPlacement, Asset)
        .join(Asset, AssetPlacement.Asset_ID == Asset.Asset_ID)
        .where(AssetPlacement.Proj_ID == proj_id)
        # Explicit order: the seating plan is built in placement order, and a
        # deterministic engine cannot be fed rows in whatever order the planner
        # hands back.
        .order_by(AssetPlacement.AsstP_ID)
    )
    placements = []
    for p, a in placements_result.all():
        # Asset_BehaviorRules (KB Table 10) is what turns a placement from a
        # bare obstacle into seating — a 10-seat round table used to be a wall.
        behavior = parse_behavior_rules(a.Asset_BehaviorRules, a.Asset_Name)
        placements.append({
            "id": p.AsstP_ID,
            "x": float(p.AsstP_X),
            "y": float(p.AsstP_Y),
            "w": float(p.AsstP_Width or a.Asset_Width),
            "h": float(p.AsstP_Height or a.Asset_Length),
            "label": p.AsstP_Label or a.Asset_Name,
            "category": a.Asset_Category,
            "name": a.Asset_Name,
            "seats": behavior["seats"],
            "seat_radius": behavior["seat_radius"],
            "behavior": behavior["type"],
        })

    return {
        "project": project,
        "width": width,
        "height": height,
        "doors": doors,
        "windows": windows,
        "placements": placements,
        "occupancy": int(project.Proj_Occupancy or 0),
    }


# ========================================================================
# HAZARD SCENARIOS
# ========================================================================
@router.get("/scenarios")
async def list_scenarios(current_user: User = Depends(get_current_user)):
    """Hazard scenarios the UI can offer, with their default parameters."""
    return [{"value": key, **cfg} for key, cfg in SCENARIOS.items()]


@router.get("/projects/{proj_id}/shelter-coverage")
async def get_shelter_coverage(
    proj_id: int,
    reach_m: float = 2.0,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Earthquake shelter-in-place coverage for a layout.

    During shaking the correct behaviour is Drop, Cover, Hold On, not
    evacuation — so the useful question is whether occupants can reach sturdy
    cover, which is a geometric check rather than a crowd-flow simulation.

    Advisory only: RA 9514 is the Fire Code and specifies no seismic cover
    requirement, so this must not sit alongside cited fire-code findings as
    though it carried the same authority.
    """
    await get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await _load_simulation_inputs(proj_id, db)
    reach = max(0.5, min(10.0, float(reach_m)))
    return cover_assessment(inputs["width"], inputs["height"], inputs["placements"], reach)


# ========================================================================
# RUNS
# ========================================================================
@router.post("/projects/{proj_id}/runs", status_code=201)
async def create_simulation(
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
    await get_owned_project(proj_id, current_user.User_ID, db)
    phase = data.Sim_EventPhase
    if phase not in ALLOWED_PHASES:
        raise HTTPException(
            status_code=400,
            detail=f"Sim_EventPhase must be one of {list(ALLOWED_PHASES)}",
        )
    dist = data.Sim_ZoneDistribution or {}
    total = sum(float(v or 0) for v in dist.values())
    if total and abs(total - 100.0) > 1.0:
        raise HTTPException(
            status_code=400,
            detail="Sim_ZoneDistribution percentages must total 100",
        )
    # The distribution means something different in each phase, so its keys are
    # phase-specific. Reject a mismatched key set instead of accepting it and
    # quietly simulating something the planner never asked for.
    allowed = set(PHASE_BUCKETS[phase])
    keys = {str(k) for k in dist}
    if keys and not (keys <= allowed or keys <= LEGACY_DISTRIBUTION_KEYS):
        raise HTTPException(
            status_code=400,
            detail=(f"Sim_ZoneDistribution for '{phase}' must use the keys "
                    f"{sorted(allowed)}"),
        )
    mult = min(3.0, max(0.25, float(data.Sim_SpeedMultiplier or 1.0)))

    inputs = await _load_simulation_inputs(proj_id, db)
    project = inputs["project"]

    # Per-run attendee count. The engine caps at MAX_AGENTS and reports both
    # requested_occupancy and agent_count, so an over-large value is surfaced
    # rather than silently truncated.
    if data.Sim_Occupancy is not None:
        inputs["occupancy"] = max(0, min(int(data.Sim_Occupancy), 5000))

    hazard = parse_hazard(data.Sim_Hazard)
    config = {
        "phase": phase,
        "zone_distribution": dist,
        "speed_multiplier": mult,
        "spawn_points": data.Sim_SpawnPoints or [],
        "hazard": hazard.to_dict(),
    }
    # Offload to a worker thread: both engines are CPU-bound and must not
    # block the asyncio event loop.
    result = await anyio.to_thread.run_sync(_run_engine, inputs, config)
    metrics = result["metrics"]

    run = SimulationRun(
        Proj_ID=proj_id,
        Sim_EventPhase=phase,
        Sim_ZoneDistribution=dist,
        Sim_SpeedMultiplier=mult,
        Sim_SpawnPoints=data.Sim_SpawnPoints or [],
        Sim_Hazard=hazard.to_dict() if hazard.is_active else None,
    )
    db.add(run)
    await db.commit()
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
            f"{unseated} occupant(s) had no seat (seating plan holds "
            f"{metrics.get('seat_capacity') or 0}) and were simulated standing")
    if still_seated:
        notes.append(
            f"{still_seated} occupant(s) stayed seated and did not evacuate"
            if phase == "Event Close"
            else f"{still_seated} occupant(s) stayed seated and took no part in this phase")
    caveats = problems + notes
    caveat_text = f" Note: {'; '.join(caveats)}." if caveats else ""

    notif = Notification(
        User_ID=project.Owner_ID,
        Notif_Title="Simulation Completed",
        Notif_Type="simulation",
        Notif_Severity="warning" if problems else "info",
        Notif_Message=(
            f"{project.Proj_Name}: {phase} flow simulation complete — "
            f"{round(metrics.get('crowd_reach_percent') or 0, 1)}% of the crowd reached their zone. "
            f"(engine: {ENGINE_NAME}){caveat_text}"
        ),
        Notif_Action="View Report",
        Notif_ActionLink=f"/planner/projects/{proj_id}/flow-analytics",
    )
    db.add(notif)
    await db.commit()
    await db.refresh(far)

    # Persist the full payload (heatmap, timesteps, chart series) for later retrieval
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    payload = {**result, "config": config}
    (STORAGE_DIR / f"run_{run.Sim_ID}.json").write_text(
        json.dumps(payload), encoding="utf-8"
    )

    return {
        "run": _sim_to_response(run),
        "analytics": _far_to_response(far),
        **result,
    }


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
    return [_sim_to_response(r) for r in result.scalars().all()]


# ========================================================================
# FLOW ANALYTICS
# ========================================================================
async def _get_far(run_id, db, user_id):
    """Flow analytics for a run the caller owns (via the run's parent project)."""
    await get_owned_run(run_id, user_id, db)
    result = await db.execute(
        select(FlowAnalyticsReport).where(FlowAnalyticsReport.Sim_ID == run_id)
    )
    far = result.scalar_one_or_none()
    if not far:
        raise HTTPException(status_code=404, detail="Flow analytics not found for this run")
    return far


def _load_payload(run_id):
    """Load the stored engine payload for a run ({} if the file is missing)."""
    path = STORAGE_DIR / f"run_{run_id}.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


@router.get("/runs/{run_id}/analytics")
async def get_flow_analytics(
    run_id: int,
    include_timesteps: bool = False,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """FlowAnalyticsReport + heatmap + chart series (+ timesteps for replay)."""
    far = await _get_far(run_id, db, current_user.User_ID)
    payload = _load_payload(run_id)
    metrics = payload.get("metrics", {})
    response = _far_to_response(far)
    response.update({
        "heatmap": payload.get("heatmap"),
        "per_minute": payload.get("per_minute", []),
        "zone_anchors": payload.get("zone_anchors"),
        "bottleneck": payload.get("bottleneck"),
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
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """The heatmap grid referenced by Far_HeatmapURL."""
    await _get_far(run_id, db, current_user.User_ID)  # 404 if the run has no report
    payload = _load_payload(run_id)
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
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """CSV export of the flow analytics report; PDF is scheduled for the
    reporting phase (mirrors the BFP audit export stub)."""
    if format == "pdf":
        raise HTTPException(
            status_code=501,
            detail="PDF report export is scheduled for the reporting phase.",
        )
    if format != "csv":
        raise HTTPException(status_code=400, detail="format must be 'csv' or 'pdf'")

    await _get_far(run_id, db, current_user.User_ID)  # 404 if the run has no report
    payload = _load_payload(run_id)
    metrics = payload.get("metrics", {})
    config = payload.get("config", {})

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["VenFlo Flow Analytics Report"])
    writer.writerow(["Run ID", run_id])
    writer.writerow(["Event Phase", payload.get("phase", "")])
    writer.writerow(["Speed Multiplier", config.get("speed_multiplier", "")])
    writer.writerow([])
    writer.writerow(["Metric", "Value"])
    writer.writerow(["Venue Occupancy (requested)", metrics.get("requested_occupancy", "")])
    writer.writerow(["Agents Simulated", metrics.get("agent_count", 0)])
    writer.writerow(["Occupant Load (seated + walking)", metrics.get("occupant_load", "")])
    writer.writerow(["Seat Capacity (placed assets)", metrics.get("seat_capacity", "")])
    writer.writerow(["Occupants Without a Seat", metrics.get("unseated_count", 0)])
    writer.writerow(["Occupants Who Stayed Seated", metrics.get("seated_static_count", 0)])
    writer.writerow(["Occupants Taking Part in the Phase", metrics.get("participant_count", "")])
    writer.writerow(["Agents Not Placed", metrics.get("spawn_failed_count", 0)])
    writer.writerow(["Agents Lost to Geometry", metrics.get("ejected_count", 0)])
    writer.writerow(["Crowd Reached Zone (%) — of participants",
                     metrics.get("crowd_reach_percent", "")])
    writer.writerow(["Average Time to Zone (s)", metrics.get("avg_time_to_zone", "")])
    writer.writerow(["Max Crowd Count in Zone", metrics.get("max_crowd_count", 0)])
    writer.writerow(["Average Distance to Nearest Exit (m)", metrics.get("nearest_exit_dist", "")])
    writer.writerow(["RSET (s)", metrics.get("rset", "")])
    writer.writerow(["ASET (s)", metrics.get("aset", "")])
    writer.writerow(["ASET Model", metrics.get("aset_model", "")])
    writer.writerow(["Simulation Duration (s)", metrics.get("sim_seconds", "")])
    if payload.get("bottleneck"):
        b = payload["bottleneck"]
        writer.writerow([
            "Peak Bottleneck",
            f"{b['count']} agents at ({b['cell'][0]}, {b['cell'][1]}) near {b['zone']} zone",
        ])
    writer.writerow([])
    writer.writerow(["Time (s)", "Walking Crowd", "Seated",
                     "Food", "Comfort", "Registration", "Stage", "Exit"])
    for row in payload.get("per_minute", []):
        z = row.get("zones", {})
        writer.writerow([
            row.get("t", ""), row.get("active", ""), row.get("seated", 0),
            z.get("food", 0), z.get("comfort", 0), z.get("registration", 0),
            z.get("stage", 0), z.get("exit", 0),
        ])
    writer.writerow([])
    writer.writerow(["Zone Distribution (%)", "Value"])
    for k, v in (config.get("zone_distribution") or {}).items():
        writer.writerow([k, v])

    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=flow-analytics-run-{run_id}.csv"},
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
        # Without the hazard a stored RSET cannot be interpreted: 94 s means
        # nothing unless you know an exit was blocked and a 60 s pre-movement
        # delay was applied.
        "Sim_Hazard": _parse_json(r.Sim_Hazard, None),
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
        "Far_Rset": f.Far_Rset,
        "Far_Aset": f.Far_Aset,
        "Far_CrowdReachPercent": f.Far_CrowdReachPercent,
        "Far_Bottleneck": f.Far_Bottleneck,
    }
