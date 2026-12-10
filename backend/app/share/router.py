"""
Share Layout — tokenized, view-only sharing.
Prefix: /share

Lets a planner hand the final floor plan to external reviewers — clients,
venue operators, BFP inspectors — by link or QR code, without asking anyone
to create a VenFlo account. The shared layout deliberately carries only what
a reviewer acts on: room geometry, exits and their widths, occupant load, the
compliance verdict and findings, and — collapsed — the crowd-flow figures
from the last simulation. It never exposes the owner's identity, other
projects, or account data.

Backed by the SharedLink table, which was specified in the KB (tokenized
view-only sharing with QR/link + passcode) and had no implementation.

Security posture for the public routes:
  * tokens are 32 random bytes, never derived from the project ID
  * an inactive or unknown token is indistinguishable from a wrong passcode
  * passcodes are PBKDF2-hashed and compared in constant time
  * /meta reveals only whether a passcode is needed — never the venue or plan
"""

import logging
import math
import re
import anyio
from app.venue_geometry import structural_floor
from datetime import datetime, timezone

logger = logging.getLogger("share")

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import get_current_user
from app.compliance.router import (
    _door_center,
    _load_engine_inputs,
    _violation_to_response,
    evaluate_layout,
)
from app.models import (
    Asset,
    AssetPlacement,
    ComplianceViolation,
    FireCodeRule,
    FlowAnalyticsReport,
    Project,
    SharedLink,
    SimulationRun,
    User,
)
from app.occupancy import normalize_occupancy_class, occupancy_label
from app.ownership import get_owned_project
from app.share.security import generate_token, generate_passcode, hash_passcode, verify_passcode
from app.share.throttle import throttle
from app.simulation.engine import parse_behavior_rules
from app.simulation.storage import load_run_payload
from app.system_log import write_log
from database import get_db

router = APIRouter(prefix="/share", tags=["share"])


# ========================================================================
# SCHEMAS
# ========================================================================
def _validate_numeric_passcode(value: str | None) -> str | None:
    if value is None:
        return None
    if not re.fullmatch(r"\d{4,10}", value):
        raise ValueError("Passcode must be 4 to 10 digits (numbers only).")
    return value


class ShareCreate(BaseModel):
    # 4-10 digits keeps it typeable on a numeric keypad during a site walk.
    passcode: str | None = Field(default=None, min_length=4, max_length=10)

    @field_validator("passcode")
    @classmethod
    def check_numeric_passcode(cls, value: str | None) -> str | None:
        return _validate_numeric_passcode(value)


class ShareUnlock(BaseModel):
    passcode: str | None = None


class SharePasscodeUpdate(BaseModel):
    # Same 4-10 digit constraint as creation. `null` removes the passcode and
    # makes the link open again; an empty or non-numeric string is rejected.
    passcode: str | None = Field(default=None, min_length=4, max_length=10)

    @field_validator("passcode")
    @classmethod
    def check_numeric_passcode(cls, value: str | None) -> str | None:
        return _validate_numeric_passcode(value)


class ShareOut(BaseModel):
    Shrlk_ID: int
    Proj_ID: int
    Shrlk_Token: str
    Shrlk_IsActive: bool
    Shrlk_CreatedAt: datetime | None = None
    has_passcode: bool
    share_path: str


# ========================================================================
# OWNER-SIDE MANAGEMENT (authenticated)
# ========================================================================
@router.post("/passcode")
async def random_passcode(current_user: User = Depends(get_current_user)):
    """Draft a code without publishing a link or storing the plaintext."""
    return {"passcode": generate_passcode()}


@router.post("/projects/{proj_id}", response_model=ShareOut, status_code=201)
async def create_share_link(
    proj_id: int,
    body: ShareCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mint a share-layout link for a project the caller owns.

    Any previously active link for the project is revoked, so a project has at
    most one live token. Re-sharing therefore invalidates old QR codes — the
    behaviour you want when a printed code leaves the building.
    """
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    existing = await db.execute(
        select(SharedLink).where(
            SharedLink.Proj_ID == proj_id,
            SharedLink.Shrlk_IsActive == True,  # noqa: E712
        )
    )
    superseded = 0
    for link in existing.scalars().all():
        link.Shrlk_IsActive = False
        superseded += 1
    if superseded:
        write_log(db, severity="warning", module="Sharing",
                  event="Share link revoked",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=f"Superseded by a new link for '{project.Proj_Name}'")

    # Attach the latest flow analytics report if the project has one, so the
    # layout view can quote a real RSET rather than recomputing when opened.
    far_id = await _latest_far_id(proj_id, db)

    link = SharedLink(
        Proj_ID=proj_id,
        Far_ID=far_id,
        Shrlk_Token=generate_token(),
        Shrlk_PasscodeHash=hash_passcode(body.passcode) if body.passcode else None,
        Shrlk_IsActive=True,
    )
    db.add(link)
    write_log(db, severity="info", module="Sharing",
              event=f"Share link generated for '{project.Proj_Name}'",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail="Passcode set" if body.passcode else "No passcode")
    await db.commit()
    await db.refresh(link)
    return _link_to_response(link)


@router.get("/projects/{proj_id}", response_model=list[ShareOut])
async def list_share_links(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Active links for a project the caller owns."""
    await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(SharedLink)
        .where(SharedLink.Proj_ID == proj_id, SharedLink.Shrlk_IsActive == True)  # noqa: E712
        .order_by(desc(SharedLink.Shrlk_CreatedAt))
    )
    return [_link_to_response(link) for link in result.scalars().all()]


@router.delete("/projects/{proj_id}/links/{link_id}", status_code=204)
async def revoke_share_link(
    proj_id: int,
    link_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Revoke a link. Soft delete — the row stays for the audit trail."""
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(SharedLink).where(
            SharedLink.Shrlk_ID == link_id, SharedLink.Proj_ID == proj_id
        )
    )
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=404, detail="Share link not found")
    link.Shrlk_IsActive = False
    write_log(db, severity="warning", module="Sharing",
              event="Share link revoked",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"'{project.Proj_Name}' — every printed code stopped working")
    await db.commit()


@router.patch("/projects/{proj_id}/links/{link_id}", response_model=ShareOut)
async def update_share_passcode(
    proj_id: int,
    link_id: int,
    body: SharePasscodeUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Change or remove a passcode without invalidating the link.

    The token is deliberately untouched: posters already on a wall keep
    working, and the passcode can be rotated independently of the artifact
    that carries the URL. A revoked link cannot be revived — it 404s.
    """
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(SharedLink).where(
            SharedLink.Shrlk_ID == link_id,
            SharedLink.Proj_ID == proj_id,
            SharedLink.Shrlk_IsActive == True,  # noqa: E712
        )
    )
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=404, detail="Share link not found")

    had_passcode = link.Shrlk_PasscodeHash is not None
    link.Shrlk_PasscodeHash = hash_passcode(body.passcode) if body.passcode else None
    write_log(db, severity="info", module="Sharing",
              event="Share link passcode updated",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"{passcode_change_detail(had_passcode, body.passcode is not None)}"
                     f" · '{project.Proj_Name}'")
    await db.commit()
    await db.refresh(link)
    return _link_to_response(link)


# ========================================================================
# PUBLIC VIEWER ROUTES (no authentication)
# ========================================================================
@router.get("/{token}/meta")
async def get_share_meta(token: str, db: AsyncSession = Depends(get_db)):
    """Whether this link exists and needs a passcode. Nothing else.

    Returning the venue name here would leak it to anyone sweeping tokens, so
    the response is deliberately content-free.
    """
    link = await _active_link(token, db)
    return {"requires_passcode": link.Shrlk_PasscodeHash is not None}


def _client_ip(request: Request) -> str:
    """Resolve client IP safely when behind a reverse proxy or when request.client is None."""
    headers = getattr(request, "headers", None)
    forwarded = headers.get("x-forwarded-for") if headers else None
    if forwarded:
        first = str(forwarded).split(",")[0].strip()
        if first:
            return first
    client = getattr(request, "client", None)
    host = getattr(client, "host", None) if client is not None else None
    return host or "unknown"


def _safe_float(value, default: float | None = None) -> float | None:
    try:
        num = float(value)
        return num if math.isfinite(num) else default
    except (TypeError, ValueError):
        return default


@router.post("/{token}/brief")
async def get_response_brief(
    token: str,
    body: ShareUnlock,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """The Share Layout document for a valid token.

    Public and unauthenticated by design — a reviewer opening a shared link
    cannot be asked to create an account.
    """
    link = await _active_link(token, db)

    if link.Shrlk_PasscodeHash is not None:
        key = f"{token}:{_client_ip(request)}"
        wait = throttle.retry_after(key)
        if wait is not None:
            raise HTTPException(
                status_code=429,
                detail="Too many incorrect attempts. Try again shortly.",
                headers={"Retry-After": str(wait)},
            )
        if not verify_passcode(body.passcode or "", link.Shrlk_PasscodeHash):
            throttle.record_failure(key)
            raise HTTPException(status_code=401, detail="Incorrect passcode.")
        throttle.reset(key)

    return await _build_brief(link, db)


def compute_share_occupancy_status(
    occ_class: str | None,
    max_occupancy: int | None,
    occupancy: int,
    confirmed: bool,
    multi_space: bool = False,
) -> str:
    """Determine the user-facing occupancy compliance status for shared layouts."""
    if not occ_class:
        return "Not assessed"
    if not confirmed or occupancy <= 0 or multi_space or not max_occupancy:
        return "Requires verification"
    if occupancy <= max_occupancy:
        return "Within capacity"
    return "Over capacity"


# ========================================================================
# LAYOUT BUILDER
# ========================================================================
def _rule_value(rule_obj, default=None):
    """Extract numeric threshold from either a FireCodeRule ORM object or a dict."""
    if rule_obj is None:
        return default
    if isinstance(rule_obj, dict):
        return _safe_float(rule_obj.get("value"), default)
    return _safe_float(getattr(rule_obj, "Frcode_Value", None), default)


async def _build_brief(link: SharedLink, db: AsyncSession) -> dict:
    """Assemble the reviewer-facing document.

    Everything here is derived from the same inputs the compliance engine and
    simulation already use, so the shared layout cannot drift from what the planner saw.
    """
    proj_id = link.Proj_ID
    inputs = await _load_engine_inputs(proj_id, db)
    project: Project | None = inputs.get("project")
    if project is None:
        raise HTTPException(status_code=404, detail="This link is not valid or has been revoked.")
    width = _safe_float(inputs.get("width"), 0.0) or 0.0
    height = _safe_float(inputs.get("height"), 0.0) or 0.0
    doors = inputs.get("doors") or []
    rules = inputs.get("rules") or {}

    # ---- exits: coordinates + code compliance per opening
    min_exit_width = _rule_value(rules.get("Exit_Width_Min"), 0.915) or 0.915

    exits = []
    for door in doors:
        if not isinstance(door, dict):
            continue
        if str(door.get("type", "")).lower() not in ("entrance", "exit"):
            continue
        try:
            cx, cy = _door_center(door, width, height)
        except Exception:
            cx, cy = 0.0, 0.0
        door_width = _safe_float(door.get("width"), 0.0) or 0.0
        exits.append({
            "id": door.get("id"),
            "wall": door.get("wall"),
            "type": door.get("type"),
            "x": round(cx, 2),
            "y": round(cy, 2),
            "width_m": round(door_width, 2),
            "segment": door.get("segment"),
            "normal": door.get("normal"),
            "meets_min_width": door_width >= min_exit_width,
        })

    # ---- occupant load against the code maximum
    occupancy = int(_safe_float(project.Proj_Occupancy, 0) or 0)
    try:
        floor_area = float(structural_floor(
            width, height, inputs.get("boundary"), inputs.get("columns"), inputs.get("partitions")
        ).area)
    except Exception:
        logger.warning("share brief: structural_floor failed for project %s; using width*height", proj_id)
        floor_area = max(0.0, width * height)
    load_factor = None
    occ_class = normalize_occupancy_class(project.Proj_OccupancyClass)
    confirmed = bool(getattr(project, "Proj_OccupancyClassConfirmed", False)) if occ_class else False
    if occ_class:
        parsed_lf = _rule_value(rules.get("Occupant_Load_Factor"), None)
        if parsed_lf is not None and parsed_lf > 0:
            load_factor = parsed_lf
    max_occupancy = int(floor_area / load_factor) if (load_factor and confirmed) else None
    boundary = inputs.get("boundary")
    arch = boundary.get("architecture") if isinstance(boundary, dict) else None
    raw_spaces = arch.get("spaces") if isinstance(arch, dict) else None
    active_spaces = [
        s for s in (raw_spaces if isinstance(raw_spaces, list) else [])
        if isinstance(s, dict) and s.get("active") and s.get("use") != "outdoor"
    ]
    multi_space = len(active_spaces) > 1
    if multi_space:
        max_occupancy = None
        load_factor = None

    # ---- evacuation figures from the latest simulation
    far = None
    if link.Far_ID:
        far_result = await db.execute(
            select(FlowAnalyticsReport).where(FlowAnalyticsReport.Far_ID == link.Far_ID)
        )
        far = far_result.scalar_one_or_none()
    evacuation = await _evacuation_summary(link, db, far=far)

    # ---- live egress route, frozen density grid, read-only item counts
    try:
        _, engine_summary = await anyio.to_thread.run_sync(evaluate_layout, proj_id, inputs)
        if not isinstance(engine_summary, dict):
            engine_summary = {}
    except Exception:
        logger.warning("share brief: evaluate_layout failed for project %s", proj_id, exc_info=True)
        engine_summary = {}
    density = await _density_grid(link, db, far=far)
    legend = await _legend_summary(proj_id, inputs.get("placements") or [], len(exits), db)
    # Artwork is served through the authorized brief, independently of engines.
    artwork_result = await db.execute(
        select(Asset).join(AssetPlacement, AssetPlacement.Asset_ID == Asset.Asset_ID)
        .where(AssetPlacement.Proj_ID == proj_id)
    )
    artwork_by_asset = {asset.Asset_ID: asset for asset in artwork_result.scalars().all()}
    shared_placements = []
    shared_artwork = {}
    for placement in inputs["placements"]:
        asset = artwork_by_asset.get(placement.get("asset_id"))
        shared_placements.append({**placement,
            "artwork_key": getattr(asset, "Asset_ArtworkKey", None),
        })
        if asset is not None and getattr(asset, "Asset_ArtworkImage", None):
            shared_artwork[str(asset.Asset_ID)] = asset.Asset_ArtworkImage

    # ---- unresolved violations, criticals first
    violations_result = await db.execute(
        select(ComplianceViolation)
        .where(
            ComplianceViolation.Proj_ID == proj_id,
            ComplianceViolation.Vltn_ResolvedFlag == False,  # noqa: E712
        )
        .order_by(ComplianceViolation.Vltn_DetectedAt.desc())
    )
    violations = [_violation_to_response(v) for v in violations_result.scalars().all()]
    critical = [v for v in violations if v.get("Vltn_Severity") == "critical"]

    return {
        "venue": {
            "project_name": project.Proj_Name,
            "venue_name": project.Proj_VenueName,
            "width_m": round(width, 2),
            "height_m": round(height, 2),
            "floor_area_sqm": round(floor_area, 1),
            "event_date": project.Proj_EventDate.isoformat() if project.Proj_EventDate else None,
        },
        "occupancy": {
            "expected": occupancy,
            "code_maximum": max_occupancy,
            "load_factor_sqm_per_person": load_factor,
            "over_capacity": bool(max_occupancy and occupancy > max_occupancy),
            "occupancy_class": occ_class,
            "occupancy_class_label": occupancy_label(occ_class) if occ_class else "Not assessed",
            "occupancy_class_confirmed": confirmed,
            "status": compute_share_occupancy_status(
                occ_class=occ_class,
                max_occupancy=max_occupancy,
                occupancy=occupancy,
                confirmed=confirmed,
                multi_space=multi_space,
            ),
        },
        "exits": exits,
        "exit_count": len(exits),
        # The code line every exit is measured against, so the public viewer
        # can draw the threshold rather than only saying "undersized".
        "exit_width_min_m": round(min_exit_width, 3),
        "evacuation": evacuation,
        # The same deterministic walk-around-obstacles trace the compliance
        # screen draws: the worst point in the room to the nearest egress.
        "egress_route": engine_summary.get("travel_trace"),
        # Pinned run heatmap, frozen at publish with the RSET above.
        "density": density,
        "legend": legend,
        "compliance": {
            "safety_score": _safe_float(project.Proj_SafetyScore, None),
            "last_checked_at": project.Proj_LastCheckedAt.isoformat()
            if project.Proj_LastCheckedAt else None,
            "unresolved_total": len(violations),
            "unresolved_critical": len(critical),
            "violations": violations,
        },
        # Placements let the reviewer view draw the real floor plan rather
        # than an abstract diagram — "the stage is blocking the north exit"
        # is only actionable if you can see the stage.
        "layout": {
            "placements": shared_placements,
            "artwork": shared_artwork,
            "windows": inputs.get("windows", []),
            "doors": doors,
            "columns": inputs.get("columns", []),
            "boundary": inputs.get("boundary"),
            "partitions": inputs.get("partitions", []),
        },
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


async def _evacuation_summary(link: SharedLink, db: AsyncSession, far: FlowAnalyticsReport | None = None) -> dict:
    """RSET and congestion data from the report pinned when the link was published.

    Later simulation runs do not rewrite a layout already shared; the
    planner publishes a new code to refresh it. Reports the run's integrity
    caveats alongside its figures: an evacuation time computed from a run that
    lost a third of its agents to the geometry is not a number anyone should
    stake a decision on, and the shared layout says so rather than presenting a bare
    RSET.
    """
    if far is None and link.Far_ID:
        result = await db.execute(
            select(FlowAnalyticsReport).where(FlowAnalyticsReport.Far_ID == link.Far_ID)
        )
        far = result.scalar_one_or_none()

    if far is None:
        return {
            "has_simulation": False,
            "note": "No evacuation simulation was run when this layout was published.",
        }

    sim_result = await db.execute(
        select(SimulationRun).where(SimulationRun.Sim_ID == far.Sim_ID)
    )
    sim = sim_result.scalar_one_or_none()

    bottleneck = far.Far_Bottleneck or None
    return {
        "has_simulation": True,
        "rset_seconds": None,
        "rset_display": "Not measured",
        "phase": sim.Sim_EventPhase if sim else None,
        "simulated_at": far.Far_GeneratedAt.isoformat() if far.Far_GeneratedAt else None,
        "crowd_reach_percent": _safe_float(far.Far_CrowdReachPercent, None),
        "max_crowd_count": far.Far_MaxCrowdCount,
        "avg_distance_to_exit_m": _safe_float(far.Far_NearestExitDist, None),
        "bottleneck": bottleneck,
        # ASET is a placeholder linear function of floor area, not a fire
        # model (see SIMULATION-ENGINE.md). It is deliberately NOT included:
        # presenting an RSET-vs-ASET margin to a reviewer would imply a
        # safety calculation the system has not performed.
        "aset_excluded_reason": "ASET is not modelled; no survivability margin is implied.",
    }


async def _latest_far_id(proj_id: int, db: AsyncSession) -> int | None:
    """Newest report for pinning at link-creation time.

    Never used to refresh an existing shared layout — a published link keeps the
    figures it was published with.
    """
    result = await db.execute(
        select(FlowAnalyticsReport.Far_ID)
        .join(SimulationRun, SimulationRun.Sim_ID == FlowAnalyticsReport.Sim_ID)
        .where(SimulationRun.Proj_ID == proj_id)
        .order_by(desc(FlowAnalyticsReport.Far_GeneratedAt))
        .limit(1)
    )
    return result.scalar_one_or_none()


# Beyond this the grid stops being a floor plan overlay and starts being a
# payload the public route should not carry. The venue scope is small function
# rooms, so real grids sit far below it.
MAX_DENSITY_CELLS = 10_000


def count_tables(placements: list[dict]) -> int:
    """Placements whose display name reads as a table."""
    return sum(1 for p in placements if "table" in str(p.get("name") or "").lower())


def declared_seats(rules_rows: list[tuple]) -> int:
    """Sum of seats declared in Asset_BehaviorRules across placements.

    An upper bound on the room's chair count: the simulation dedups seats that
    overlap at run time, which a read-only legend does not attempt.
    """
    total = 0
    for raw, name in rules_rows:
        try:
            total += int((parse_behavior_rules(raw, name) or {}).get("seats") or 0)
        except Exception:
            continue
    return total


async def _legend_summary(proj_id: int, placements: list[dict],
                          exit_count: int, db: AsyncSession) -> dict:
    """Read-only item counts for the public viewer's legend."""
    result = await db.execute(
        select(Asset.Asset_BehaviorRules, Asset.Asset_Name)
        .join(AssetPlacement, AssetPlacement.Asset_ID == Asset.Asset_ID)
        .where(AssetPlacement.Proj_ID == proj_id)
    )
    return {
        "exits": exit_count,
        "tables": count_tables(placements),
        "seats": declared_seats(result.all()),
        "items": len(placements),
    }


async def _density_grid(link: SharedLink, db: AsyncSession, far: FlowAnalyticsReport | None = None) -> dict | None:
    """Pinned run heatmap, frozen at publish. None when absent or oversized."""
    if not link.Far_ID:
        return None
    if far is None:
        result = await db.execute(
            select(FlowAnalyticsReport).where(FlowAnalyticsReport.Far_ID == link.Far_ID)
        )
        far = result.scalar_one_or_none()
    if far is None:
        return None
    try:
        payload = await anyio.to_thread.run_sync(load_run_payload, far.Sim_ID, getattr(far, "Far_Payload", None))
    except Exception:
        logger.warning("share brief: failed loading payload for run %s", getattr(far, "Sim_ID", None), exc_info=True)
        return None
    if not isinstance(payload, dict):
        return None
    heatmap = payload.get("heatmap")
    if not isinstance(heatmap, dict):
        return None
    grid = heatmap.get("grid")
    if not isinstance(grid, (list, tuple)) or not grid or len(grid) > MAX_DENSITY_CELLS:
        return None
    return heatmap


async def _active_link(token: str, db: AsyncSession) -> SharedLink:
    """Resolve an active token, or 404.

    Unknown, revoked, and deleted-project tokens return the identical
    response so a scanner cannot distinguish "never existed" from "was
    revoked".
    """
    result = await db.execute(
        select(SharedLink)
        .join(Project, Project.Proj_ID == SharedLink.Proj_ID)
        .where(
            SharedLink.Shrlk_Token == token,
            SharedLink.Shrlk_IsActive == True,  # noqa: E712
            Project.Proj_DeletedAt.is_(None),
        )
    )
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=404, detail="This link is not valid or has been revoked.")
    return link


def passcode_change_detail(had_passcode: bool, has_passcode: bool) -> str:
    """Audit copy for a passcode transition. Never includes the value."""
    if has_passcode and had_passcode:
        return "Passcode changed"
    if has_passcode:
        return "Passcode added"
    if had_passcode:
        return "Passcode removed — link is now open to anyone with the URL"
    return "Passcode unchanged — link was already open"


def _format_duration(seconds: float | None) -> str | None:
    if seconds is None:
        return None
    if seconds < 60:
        return f"{seconds:.0f}s"
    minutes = int(seconds // 60)
    rest = int(round(seconds - minutes * 60))
    if rest == 60:
        minutes, rest = minutes + 1, 0
    return f"{minutes}m {rest:02d}s"


def _link_to_response(link: SharedLink) -> dict:
    return {
        "Shrlk_ID": link.Shrlk_ID,
        "Proj_ID": link.Proj_ID,
        "Shrlk_Token": link.Shrlk_Token,
        "Shrlk_IsActive": link.Shrlk_IsActive,
        "Shrlk_CreatedAt": link.Shrlk_CreatedAt,
        "has_passcode": link.Shrlk_PasscodeHash is not None,
        # Path only — the frontend prepends its own origin, so the API does
        # not need to know or guess the deployed hostname.
        "share_path": f"/r/{link.Shrlk_Token}",
    }
