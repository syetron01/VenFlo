"""
Project endpoints — CRUD, duplicate, version history.
Prefix: /projects
"""

import json
from types import MappingProxyType

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update
from sqlalchemy.orm import selectinload
from app.models import User, Project, ProjectVersion, VenueType, SharedLink
from app.schemas import (
    ProjectCreate, ProjectUpdate, ProjectOut, ProjectListOut,
    ProjectVersionOut, VersionCreate, VersionPreviewOut,
)
from app.auth.middleware import get_current_user, require_premium
from app.occupancy import normalize_occupancy_class
from app.ownership import get_owned_project
from app.system_log import write_log, creation_mode_label
from database import get_db

router = APIRouter(prefix="/projects", tags=["projects"])

FREE_TIER_LIMIT = 2



# ---- List ----
@router.get("", response_model=ProjectListOut)
async def list_projects(
    status_filter: str | None = Query(None, alias="status"),
    search: str | None = Query(None),
    sort: str | None = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    query = select(Project).where(
        Project.Owner_ID == current_user.User_ID,
        Project.Proj_DeletedAt.is_(None),
    )
    if status_filter:
        query = query.where(Project.Proj_Status == status_filter)
    if search:
        pattern = f"%{search}%"
        query = query.where(
            (Project.Proj_Name.ilike(pattern)) | (Project.Proj_VenueName.ilike(pattern))
        )

    count_q = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_q)).scalar() or 0

    order_map = {
        "recent": (Project.Proj_UpdatedAt.desc(),),
        "event_soon": (Project.Proj_EventDate.asc().nullslast(), Project.Proj_UpdatedAt.desc()),
        "event_latest": (Project.Proj_EventDate.desc().nullslast(), Project.Proj_UpdatedAt.desc()),
        "attention": (func.coalesce(Project.Proj_SafetyScore, 70.0).asc(), Project.Proj_UpdatedAt.desc()),
        "name": (func.lower(Project.Proj_Name).asc(), Project.Proj_UpdatedAt.desc()),
    }
    order_clauses = order_map.get(sort or "recent", order_map["recent"])
    query = query.order_by(*order_clauses).offset((page - 1) * limit).limit(limit)
    result = await db.execute(query)
    projects = result.scalars().all()

    return ProjectListOut(
        items=[_project_to_response(p) for p in projects],
        total=total,
        page=page,
        limit=limit,
    )


async def _enforce_free_project_cap(
    current_user: User,
    db: AsyncSession,
    *,
    action: str = "create_project",
) -> None:
    """Enforce Free-tier active project limit (archived & soft-deleted projects don't count)."""
    if current_user.User_Tier != "free" or current_user.User_Type == "admin":
        return
    count_q = select(func.count()).select_from(
        select(Project).where(
            Project.Owner_ID == current_user.User_ID,
            Project.Proj_DeletedAt.is_(None),
            Project.Proj_Status != "archived",
        ).subquery()
    )
    active_count = (await db.execute(count_q)).scalar() or 0
    if active_count >= FREE_TIER_LIMIT:
        if action == "duplicate_project":
            from app.moderation.quotas import note_tier_bypass_attempt

            await note_tier_bypass_attempt(
                db,
                current_user,
                action="project_duplicate_cap",
                detail=f"Attempted duplicate with {active_count} active projects on Free tier",
            )
        raise HTTPException(
            status_code=402,
            detail=f"Free tier limited to {FREE_TIER_LIMIT} active projects. "
                   f"Upgrade to premium for unlimited projects.",
        )


# ---- Create ----
@router.post("", response_model=ProjectOut, status_code=201)
async def create_project(
    data: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _enforce_free_project_cap(current_user, db, action="create_project")

    # Validate the venue type before inserting. A dangling Vntyp_ID used to
    # surface as an unhandled ForeignKeyViolationError — a 500 that told the
    # planner nothing and looked like the server was broken.
    venue_type = None
    if data.Vntyp_ID is not None:
        vt_res = await db.execute(
            select(VenueType).where(VenueType.Vntyp_ID == data.Vntyp_ID))
        venue_type = vt_res.scalar_one_or_none()
        if venue_type is None:
            raise HTTPException(
                status_code=422,
                detail=f"Venue type {data.Vntyp_ID} does not exist. "
                       f"Pick one from the venue type list, or leave it unset.")
    _validate_venue_capacity(data.Proj_Occupancy, venue_type)

    norm_occ = normalize_occupancy_class(data.Proj_OccupancyClass)
    confirmed = bool(data.Proj_OccupancyClassConfirmed) if data.Proj_OccupancyClassConfirmed is not None else False
    if not norm_occ:
        confirmed = False
    status_val = data.Proj_Status or ("draft" if not confirmed else "active")

    project = Project(
        Owner_ID=current_user.User_ID,
        Proj_Name=data.Proj_Name,
        Vntyp_ID=data.Vntyp_ID,
        Proj_VenueName=data.Proj_VenueName,
        Proj_EventDate=data.Proj_EventDate,
        Proj_Occupancy=data.Proj_Occupancy,
        Proj_OccupancyClass=norm_occ,
        Proj_OccupancyClassConfirmed=confirmed,
        Proj_Status=status_val,
    )
    db.add(project)
    # Flush so the audit entry can name the project that was created.
    await db.flush()
    label = creation_mode_label(data.CreationMode)
    venue = f" · venue: {project.Proj_VenueName}" if project.Proj_VenueName else ""
    write_log(db, severity="info", module="Projects",
              event=f"Project created — {label}" if label else "Project created",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"'{project.Proj_Name}'{venue}")
    # v1 is the project as created; every later version comes from an
    # explicit Save version. `create_version` commits this transaction.
    from app.versions import create_version
    await create_version(project, db, current_user.User_ID, initial=True)
    await db.refresh(project)
    return _project_to_response(project)


# ---- Get ----
@router.get("/{proj_id}", response_model=ProjectOut)
async def get_project(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    return _project_to_response(project)


# ---- Update ----
@router.put("/{proj_id}", response_model=ProjectOut)
async def update_project(
    proj_id: int,
    data: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(proj_id, current_user.User_ID, db)

    # Same guard as create: a dangling Vntyp_ID used to surface as an
    # unhandled ForeignKeyViolationError — a 500 that told the planner
    # nothing and looked like the server was broken.
    fields_set = data.model_dump(exclude_unset=True)
    effective_vt_id = fields_set["Vntyp_ID"] if "Vntyp_ID" in fields_set else project.Vntyp_ID
    effective_occ = fields_set["Proj_Occupancy"] if "Proj_Occupancy" in fields_set else project.Proj_Occupancy
    venue_type = None
    if effective_vt_id is not None and ("Vntyp_ID" in fields_set or "Proj_Occupancy" in fields_set):
        vt_res = await db.execute(
            select(VenueType).where(VenueType.Vntyp_ID == effective_vt_id))
        venue_type = vt_res.scalar_one_or_none()
        if "Vntyp_ID" in fields_set and venue_type is None:
            raise HTTPException(
                status_code=422,
                detail=f"Venue type {effective_vt_id} does not exist. "
                       f"Pick one from the venue type list, or clear the selection.")
        _validate_venue_capacity(effective_occ, venue_type)

    changed = apply_project_update(project, data)
    # Room geometry is auto-saved while the planner drags, so it is kept out
    # of the audit trail — logging it would bury every real event under
    # hundreds of door-position writes.
    audited = [f for f in changed if f != "Proj_CustomDimensions"]
    if audited:
        labels = ", ".join(FIELD_LABELS[f] for f in audited)
        write_log(db, severity="info", module="Projects", event="Project updated",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=f"'{project.Proj_Name}' — {labels}")
    await db.commit()
    await db.refresh(project)
    return _project_to_response(project)


# ---- Delete (soft) ----
@router.delete("/{proj_id}", status_code=204)
async def delete_project(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    project.Proj_DeletedAt = func.now()
    # A share link outlives the planner's dashboard: kill the public layout in
    # the same transaction, or a poster on a wall keeps serving a deleted
    # project. The public routes also refuse soft-deleted projects, so this is
    # the first of two locks.
    result = await db.execute(
        update(SharedLink)
        .where(SharedLink.Proj_ID == proj_id,
               SharedLink.Shrlk_IsActive == True)  # noqa: E712
        .values(Shrlk_IsActive=False)
    )
    if result.rowcount:
        write_log(db, severity="warning", module="Sharing",
                  event="Share links revoked",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=f"'{project.Proj_Name}' deleted — {result.rowcount} active link(s) deactivated")
    write_log(db, severity="warning", module="Projects", event="Project deleted",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=f"'{project.Proj_Name}'")
    await db.commit()


# ---- Duplicate ----
@router.post("/{proj_id}/duplicate", response_model=ProjectOut, status_code=201)
async def duplicate_project(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _enforce_free_project_cap(current_user, db, action="duplicate_project")
    source = await _get_owned_project(proj_id, current_user.User_ID, db)
    clone = Project(
        Owner_ID=current_user.User_ID,
        Vntyp_ID=source.Vntyp_ID,
        Proj_Name=f"{source.Proj_Name} (Copy)",
        Proj_VenueName=source.Proj_VenueName,
        Proj_EventDate=source.Proj_EventDate,
        Proj_Occupancy=source.Proj_Occupancy,
        Proj_OccupancyClass=source.Proj_OccupancyClass,
        # The copy keeps the room it was built with: without this a project
        # whose geometry lived in Proj_CustomDimensions fell back to a default
        # room, and every compliance number described a venue nobody chose.
        Proj_CustomDimensions=(
            dict(source.Proj_CustomDimensions)
            if isinstance(source.Proj_CustomDimensions, dict)
            else source.Proj_CustomDimensions
        ),
    )
    db.add(clone)
    await db.flush()
    # A duplicate is a new project: it starts its own history at v1 rather
    # than inheriting the source's snapshots.
    from app.versions import create_version
    await create_version(clone, db, current_user.User_ID, initial=True,
                         initial_changes=f"Duplicated from “{source.Proj_Name}”")
    await db.refresh(clone)
    return _project_to_response(clone)


# ---- Stats / Version History ----
@router.get("/{proj_id}/stats", response_model=list[ProjectVersionOut])
async def get_project_stats(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == proj_id)
        .order_by(ProjectVersion.ProjV_Version.asc())
    )
    versions = result.scalars().all()
    if not versions:
        from app.versions import ensure_initial_version
        v1 = await ensure_initial_version(project, db)
        versions = [v1]
    return [_version_to_response(v) for v in versions]


# ---- Version history ----
@router.get("/{proj_id}/versions/preview", response_model=VersionPreviewOut)
async def preview_version(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """What the save dialog shows: the next version number and the exact
    changes a save would record, computed on the engine's own inputs."""
    from app.compliance.router import load_engine_inputs
    from app.versions import (
        build_snapshot, compose_changes, diff_snapshots, evaluate_best_effort,
        project_has_layout,
    )

    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await load_engine_inputs(proj_id, db)
    has_layout = project_has_layout(project, inputs["placements"])
    # No real room yet: a placeholder-room verdict would be invented, so the
    # preview shows no score until there is a layout to measure.
    if has_layout:
        summary, status = await evaluate_best_effort(proj_id, inputs)
    else:
        summary, status = None, None

    latest = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == proj_id)
        .order_by(ProjectVersion.ProjV_Version.desc())
        .limit(1)
    )).scalar_one_or_none()

    snapshot = build_snapshot(project, inputs, summary, status)
    changes = diff_snapshots(latest.ProjV_Snapshot if latest else None, snapshot)
    return VersionPreviewOut(
        version=(latest.ProjV_Version if latest else 0) + 1,
        has_layout=has_layout,
        changes=changes,
        changes_text=compose_changes(changes, None),
        metrics={
            "safety_score": (summary or {}).get("score"),
            "occupancy": inputs["occupancy"],
            "occupancy_class": (summary or {}).get("occupancy_class")
            or inputs["project"].Proj_OccupancyClass,
        },
    )


@router.post("/{proj_id}/versions", response_model=ProjectVersionOut, status_code=201)
async def create_project_version(
    proj_id: int,
    data: VersionCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Freeze the current layout as the next saved version."""
    from app.versions import create_version

    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    row = await create_version(project, db, current_user.User_ID, data.note)
    return _version_to_response(row)


@router.post("/{proj_id}/versions/{version_num}/restore", response_model=ProjectVersionOut, status_code=201)
async def restore_project_version(
    proj_id: int,
    version_num: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Restore a previously saved version snapshot as a new current version."""
    from app.versions import restore_version

    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    row = await restore_version(project, version_num, db, current_user.User_ID)
    return _version_to_response(row)


@router.get("/{proj_id}/versions/export")
async def export_project_versions(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """CSV of the version history. Premium only — the KB's historical
    analytics are a paid journey, and the mobile export is gated the same."""
    from app.versions import ensure_initial_version, versions_to_csv

    project = await _get_owned_project(proj_id, current_user.User_ID, db)
    rows = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == proj_id)
        .order_by(ProjectVersion.ProjV_Version.asc())
    )).scalars().all()
    if not rows:
        v1 = await ensure_initial_version(project, db)
        rows = [v1]
    return Response(
        content=versions_to_csv(rows),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="project-{proj_id}-versions.csv"'},
    )


# ---- Helpers ----
def _validate_venue_capacity(occupancy: int | None, venue_type: VenueType | None) -> None:
    if occupancy is not None and venue_type is not None and venue_type.Vntyp_MaxCapacity is not None:
        if occupancy > venue_type.Vntyp_MaxCapacity:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Expected occupancy ({occupancy}) exceeds "
                    f"{venue_type.Vntyp_Name}'s maximum capacity of {venue_type.Vntyp_MaxCapacity}."
                ),
            )


async def _get_owned_project(proj_id: int, user_id: int, db: AsyncSession) -> Project:
    """Thin alias kept for this module's existing call sites.

    The canonical implementation lives in app/ownership.py so that the canvas,
    compliance, and simulation routers enforce the identical rule.
    """
    return await get_owned_project(proj_id, user_id, db)


# Human labels for the audit trail. One entry per ProjectUpdate field; the
# test suite fails if a future field is added without one.
FIELD_LABELS = MappingProxyType({
    "Proj_Name": "project name",
    "Vntyp_ID": "venue type",
    "Proj_VenueName": "venue name",
    "Proj_EventDate": "event date",
    "Proj_Status": "status",
    "Proj_Occupancy": "expected guests",
    "Proj_OccupancyClass": "Occupancy Classification",
    "Proj_OccupancyClassConfirmed": "occupancy classification confirmed",
    "Proj_CustomDimensions": "room geometry",
})


def apply_project_update(project: Project, data: ProjectUpdate) -> list[str]:
    """Apply an update payload to a project in place.

    Only fields the client actually sent (`exclude_unset`) are touched.
    Returns the names of the fields whose values changed, so the caller can
    decide what is worth an audit entry.
    """
    changed: list[str] = []
    dump = data.model_dump(exclude_unset=True)

    if "Proj_OccupancyClass" in dump:
        dump["Proj_OccupancyClass"] = normalize_occupancy_class(dump["Proj_OccupancyClass"])
        if dump["Proj_OccupancyClass"] is None:
            # Clearing or setting occupancy class to None must reset confirmation flag to False
            dump["Proj_OccupancyClassConfirmed"] = False
    elif getattr(project, "Proj_OccupancyClass", None) is None:
        if dump.get("Proj_OccupancyClassConfirmed"):
            dump["Proj_OccupancyClassConfirmed"] = False

    for key, val in dump.items():
        if getattr(project, key, None) != val:
            changed.append(key)
        setattr(project, key, val)
    if any(key in changed for key in ('Proj_CustomDimensions','Vntyp_ID','Proj_Occupancy','Proj_OccupancyClass','Proj_OccupancyClassConfirmed')):
        # A previous assessment does not describe the newly edited floor.
        project.Proj_SafetyScore=None
        project.Proj_LastCheckedAt=None
    return changed


def _parse_json(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        import json
        return json.loads(value)
    except (TypeError, ValueError):
        return default


def _project_to_response(p: Project) -> dict:
    return {
        "Proj_ID": p.Proj_ID,
        "Owner_ID": p.Owner_ID,
        "Vntyp_ID": p.Vntyp_ID,
        "Proj_Name": p.Proj_Name,
        "Proj_VenueName": p.Proj_VenueName,
        "Proj_EventDate": p.Proj_EventDate.isoformat() if p.Proj_EventDate else None,
        "Proj_Status": p.Proj_Status,
        "Proj_Occupancy": p.Proj_Occupancy,
        "Proj_OccupancyClass": normalize_occupancy_class(p.Proj_OccupancyClass),
        "Proj_OccupancyClassConfirmed": bool(getattr(p, "Proj_OccupancyClassConfirmed", False)),
        "Proj_Version": p.Proj_Version,
        "Proj_Thumbnail": p.Proj_Thumbnail,
        "Proj_CustomDimensions": _parse_json(p.Proj_CustomDimensions, None),
        "Proj_SafetyScore": p.Proj_SafetyScore,
        "Proj_OptimizationScore": p.Proj_OptimizationScore,
        "Proj_LastCheckedAt": p.Proj_LastCheckedAt.isoformat() if p.Proj_LastCheckedAt else None,
        "Proj_CreatedAt": p.Proj_CreatedAt.isoformat() if p.Proj_CreatedAt else None,
        "Proj_UpdatedAt": p.Proj_UpdatedAt.isoformat() if p.Proj_UpdatedAt else None,
    }


def _version_to_response(v: ProjectVersion) -> dict:
    return {
        "ProjV_ID": v.ProjV_ID,
        "Proj_ID": v.Proj_ID,
        "ProjV_Version": v.ProjV_Version,
        "ProjV_SafetyCompliance": v.ProjV_SafetyCompliance,
        "ProjV_Changes": v.ProjV_Changes,
        "ProjV_CreatedAt": v.ProjV_CreatedAt.isoformat() if v.ProjV_CreatedAt else None,
    }
