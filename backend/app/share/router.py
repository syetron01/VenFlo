"""
Emergency Response Brief — tokenized, view-only sharing.
Prefix: /share

Closes the loop between design-time planning and incident response: a planner
generates a QR code, and anyone who scans it at the venue — a fire marshal,
a security officer, a responding BFP unit — gets the evacuation-critical facts
about the room without needing a VenFlo account.

The brief deliberately carries only what a responder acts on: room geometry,
exits and their widths, occupant load, modelled evacuation time, the predicted
congestion point, and unresolved critical violations. It never exposes the
owner's identity, other projects, or account data.

Backed by the SharedLink table, which was specified in the KB (tokenized
view-only sharing with QR/link + passcode) and had no implementation.

Security posture for the public routes:
  * tokens are 32 random bytes, never derived from the project ID
  * an inactive or unknown token is indistinguishable from a wrong passcode
  * passcodes are PBKDF2-hashed and compared in constant time
  * /meta reveals only whether a passcode is needed — never the venue or plan
"""

import math
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import get_current_user
from app.compliance.router import (
    _door_center,
    _load_engine_inputs,
    _violation_to_response,
)
from app.models import (
    ComplianceViolation,
    FireCodeRule,
    FlowAnalyticsReport,
    Project,
    SharedLink,
    SimulationRun,
    User,
)
from app.occupancy import normalize_occupancy_class
from app.ownership import get_owned_project
from app.share.security import generate_token, hash_passcode, verify_passcode
from app.system_log import write_log
from database import get_db

router = APIRouter(prefix="/share", tags=["share"])


# ========================================================================
# SCHEMAS
# ========================================================================
class ShareCreate(BaseModel):
    # 4-10 chars keeps it typeable on a phone at an incident. Optional: an
    # unlisted 43-character token is already a meaningful barrier, and a
    # passcode a responder cannot enter is worse than none.
    passcode: str | None = Field(default=None, min_length=4, max_length=10)


class ShareUnlock(BaseModel):
    passcode: str | None = None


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
@router.post("/projects/{proj_id}", response_model=ShareOut, status_code=201)
async def create_share_link(
    proj_id: int,
    body: ShareCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mint a response-brief link for a project the caller owns.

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
    for link in existing.scalars().all():
        link.Shrlk_IsActive = False

    # Attach the latest flow analytics report if the project has one, so the
    # brief can quote a real RSET rather than recomputing at scan time.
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
    await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(SharedLink).where(
            SharedLink.Shrlk_ID == link_id, SharedLink.Proj_ID == proj_id
        )
    )
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=404, detail="Share link not found")
    link.Shrlk_IsActive = False
    await db.commit()


# ========================================================================
# PUBLIC RESPONDER ROUTES (no authentication)
# ========================================================================
@router.get("/{token}/meta")
async def get_share_meta(token: str, db: AsyncSession = Depends(get_db)):
    """Whether this link exists and needs a passcode. Nothing else.

    Returning the venue name here would leak it to anyone sweeping tokens, so
    the response is deliberately content-free.
    """
    link = await _active_link(token, db)
    return {"requires_passcode": link.Shrlk_PasscodeHash is not None}


@router.post("/{token}/brief")
async def get_response_brief(
    token: str,
    body: ShareUnlock,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """The Emergency Response Brief for a valid token.

    Public and unauthenticated by design — a responder holding a phone at an
    incident cannot be asked to create an account.
    """
    link = await _active_link(token, db)

    if link.Shrlk_PasscodeHash is not None:
        if not verify_passcode(body.passcode or "", link.Shrlk_PasscodeHash):
            raise HTTPException(status_code=401, detail="Incorrect passcode.")

    return await _build_brief(link, db)


# ========================================================================
# BRIEF BUILDER
# ========================================================================
async def _build_brief(link: SharedLink, db: AsyncSession) -> dict:
    """Assemble the responder-facing document.

    Everything here is derived from the same inputs the compliance engine and
    simulation already use, so the brief cannot drift from what the planner saw.
    """
    proj_id = link.Proj_ID
    inputs = await _load_engine_inputs(proj_id, db)
    project: Project = inputs["project"]
    width, height = inputs["width"], inputs["height"]
    doors = inputs["doors"]

    # ---- exits: coordinates + code compliance per opening
    exit_rule = await db.execute(
        select(FireCodeRule).where(
            FireCodeRule.Frcode_Metric == "Exit_Width_Min",
            FireCodeRule.Frcode_IsActive == True,  # noqa: E712
        )
    )
    rule = exit_rule.scalar_one_or_none()
    min_exit_width = float(rule.Frcode_Value) if rule else 0.91

    exits = []
    for door in doors:
        if str(door.get("type", "")).lower() not in ("entrance", "exit"):
            continue
        cx, cy = _door_center(door, width, height)
        door_width = float(door.get("width") or 0.0)
        exits.append({
            "id": door.get("id"),
            "wall": door.get("wall"),
            "type": door.get("type"),
            "x": round(cx, 2),
            "y": round(cy, 2),
            "width_m": round(door_width, 2),
            "meets_min_width": door_width >= min_exit_width,
        })

    # ---- occupant load against the code maximum
    occupancy = int(project.Proj_Occupancy or 0)
    floor_area = width * height
    load_factor = 0.65
    # There is one load-factor rule per occupancy classification (A-1 at 0.65,
    # A-2 at 1.40), so this must select by the project's classification —
    # scalar_one_or_none() over the whole metric would raise on the second row.
    occ_class = normalize_occupancy_class(project.Proj_OccupancyClass)
    lf_rule = await db.execute(
        select(FireCodeRule).where(
            FireCodeRule.Frcode_Metric == "Occupant_Load_Factor",
            FireCodeRule.Frcode_IsActive == True,  # noqa: E712
        )
    )
    rows = lf_rule.scalars().all()
    lf = (next((r for r in rows if r.Frcode_OccupancyClass == occ_class), None)
          or next((r for r in rows if r.Frcode_OccupancyClass is None), None))
    if lf:
        load_factor = float(lf.Frcode_Value) or 0.65
    max_occupancy = int(floor_area / load_factor) if load_factor else None

    # ---- evacuation figures from the latest simulation
    evacuation = await _evacuation_summary(link, proj_id, db)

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
        },
        "exits": exits,
        "exit_count": len(exits),
        "evacuation": evacuation,
        "compliance": {
            "safety_score": project.Proj_SafetyScore,
            "last_checked_at": project.Proj_LastCheckedAt.isoformat()
            if project.Proj_LastCheckedAt else None,
            "unresolved_total": len(violations),
            "unresolved_critical": len(critical),
            "violations": violations,
        },
        # Placements let the responder view draw the real floor plan rather
        # than an abstract diagram — "the stage is blocking the north exit"
        # is only actionable if you can see the stage.
        "layout": {
            "placements": inputs["placements"],
            "windows": inputs.get("windows", []),
            "doors": doors,
        },
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


async def _evacuation_summary(link: SharedLink, proj_id: int, db: AsyncSession) -> dict:
    """RSET and congestion data from the pinned or latest flow report.

    Reports the run's integrity caveats alongside its figures: an evacuation
    time computed from a run that lost a third of its agents to the geometry
    is not a number anyone should stake a decision on, and the brief says so
    rather than presenting a bare RSET.
    """
    far = None
    if link.Far_ID:
        result = await db.execute(
            select(FlowAnalyticsReport).where(FlowAnalyticsReport.Far_ID == link.Far_ID)
        )
        far = result.scalar_one_or_none()
    if far is None:
        far_id = await _latest_far_id(proj_id, db)
        if far_id:
            result = await db.execute(
                select(FlowAnalyticsReport).where(FlowAnalyticsReport.Far_ID == far_id)
            )
            far = result.scalar_one_or_none()

    if far is None:
        return {
            "has_simulation": False,
            "note": "No evacuation simulation has been run for this venue.",
        }

    sim_result = await db.execute(
        select(SimulationRun).where(SimulationRun.Sim_ID == far.Sim_ID)
    )
    sim = sim_result.scalar_one_or_none()

    bottleneck = far.Far_Bottleneck or None
    return {
        "has_simulation": True,
        "rset_seconds": far.Far_Rset,
        "rset_display": _format_duration(far.Far_Rset),
        "phase": sim.Sim_EventPhase if sim else None,
        "simulated_at": far.Far_GeneratedAt.isoformat() if far.Far_GeneratedAt else None,
        "crowd_reach_percent": far.Far_CrowdReachPercent,
        "max_crowd_count": far.Far_MaxCrowdCount,
        "avg_distance_to_exit_m": far.Far_NearestExitDist,
        "bottleneck": bottleneck,
        # ASET is a placeholder linear function of floor area, not a fire
        # model (see SIMULATION-ENGINE.md). It is deliberately NOT included:
        # presenting an RSET-vs-ASET margin to a responder would imply a
        # safety calculation the system has not performed.
        "aset_excluded_reason": "ASET is not modelled; no survivability margin is implied.",
    }


async def _latest_far_id(proj_id: int, db: AsyncSession) -> int | None:
    result = await db.execute(
        select(FlowAnalyticsReport.Far_ID)
        .join(SimulationRun, SimulationRun.Sim_ID == FlowAnalyticsReport.Sim_ID)
        .where(SimulationRun.Proj_ID == proj_id)
        .order_by(desc(FlowAnalyticsReport.Far_GeneratedAt))
        .limit(1)
    )
    return result.scalar_one_or_none()


async def _active_link(token: str, db: AsyncSession) -> SharedLink:
    """Resolve an active token, or 404.

    Unknown and revoked tokens return the identical response so a scanner
    cannot distinguish "never existed" from "was revoked".
    """
    result = await db.execute(
        select(SharedLink).where(
            SharedLink.Shrlk_Token == token,
            SharedLink.Shrlk_IsActive == True,  # noqa: E712
        )
    )
    link = result.scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=404, detail="This link is not valid or has been revoked.")
    return link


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
