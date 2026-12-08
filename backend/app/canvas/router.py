"""
Canvas endpoints — Assets, Venue Types, Placements.
Prefix: /canvas
"""

import copy
import hashlib
import json
import logging
import math
import uuid
from collections import OrderedDict
from time import monotonic
import anyio

from fastapi import APIRouter, Depends, HTTPException, Query, Body
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete as sa_delete, or_
from app.models import User, Asset, VenueType, AssetPlacement, Project
from app.schemas import (
    AssetOut, AssetCreate, AssetUpdate, AssetArtworkFields,
    VenueTypeOut, VenueTypeCreate, VenueStructurePreviewRequest,
    PlacementOut, PlacementCreate, PlacementUpdate,
)
from app.auth.middleware import get_current_user, require_admin, require_premium
from app.canvas.arrange_worker import layout_snapshot, run_layout_calculation
from app.ownership import get_owned_project
from app.system_log import write_log
from app.venue_types import (
    VenueTypeValidationError, duplicate_payload, validate_venue_type,
    StructureValidationError, _extract_error_node_id,
    is_empty_custom_dimensions, snapshot_template_geometry,
    MAX_DIMENSION,
)
from database import get_db


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/canvas", tags=["canvas"])


@router.post('/projects/{proj_id}/structure/preview')
async def preview_structure(proj_id:int, body:dict, current_user:User=Depends(get_current_user), db:AsyncSession=Depends(get_db)):
    await get_owned_project(proj_id,current_user.User_ID,db)
    if current_user.User_Type!='planner':raise HTTPException(403,'Structure editing is available to planners.')
    from app.floorplan import compile_floorplan, adapt_legacy
    try:return await anyio.to_thread.run_sync(lambda:compile_floorplan(body.get('floorplan') or adapt_legacy(body),body.get('width'),body.get('height')))
    except (ValueError,TypeError,KeyError) as exc:raise HTTPException(422,str(exc)) from None


# ========================================================================
# ASSETS
# ========================================================================
@router.post("/artwork", response_model=AssetArtworkFields)
async def prepare_artwork(
    data: AssetArtworkFields,
    current_user: User = Depends(require_admin),
):
    """Validate artwork before showing its preview; persistence occurs on save."""
    from app.artwork import validate_artwork_image
    if not data.Asset_ArtworkImage:
        raise HTTPException(status_code=400, detail="Choose an artwork file.")
    try:
        image = validate_artwork_image(data.Asset_ArtworkImage)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"Asset_ArtworkKey": None, "Asset_ArtworkImage": image}


@router.get("/assets", response_model=list[AssetOut])
async def list_assets(
    category: str | None = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    query = select(Asset)
    if category:
        query = query.where(Asset.Asset_Category == category)
    # Pro Asset Library is premium (KB feature matrix). Filtered here rather
    # than hidden in the client, so the catalogue a free planner can place is
    # exactly the one the API returns.
    if getattr(current_user, "User_Tier", None) != "premium" and getattr(current_user, "User_Type", None) != "admin":
        placed_in_owned_project = (
            select(AssetPlacement.Asset_ID)
            .join(Project, AssetPlacement.Proj_ID == Project.Proj_ID)
            .where(Project.Owner_ID == current_user.User_ID)
        )
        query = query.where(
            or_(
                Asset.Asset_IsPro.is_(False),
                Asset.Asset_ID.in_(placed_in_owned_project),
            )
        )
    result = await db.execute(query.order_by(Asset.Asset_Category, Asset.Asset_Name))
    return [_asset_to_response(a) for a in result.scalars().all()]


@router.post("/assets", response_model=AssetOut, status_code=201)
async def create_asset(
    data: AssetCreate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    asset = Asset(
        Asset_Name=data.Asset_Name,
        Asset_Category=data.Asset_Category,
        Asset_Width=data.Asset_Width,
        Asset_Length=data.Asset_Length,
        Asset_Color=data.Asset_Color,
        Asset_ArtworkKey=data.Asset_ArtworkKey,
        Asset_ArtworkImage=data.Asset_ArtworkImage,
        Asset_IsPro=data.Asset_IsPro,
        Asset_BehaviorRules=data.Asset_BehaviorRules,
        Asset_Constraints=data.Asset_Constraints,
        Asset_CreatedBy=current_user.User_ID,
    )
    db.add(asset)
    write_log(
        db,
        severity="info",
        module="Display Management",
        event=f"Asset created — '{asset.Asset_Name}'",
        source=current_user.User_ID,
        detail=f"Category: {asset.Asset_Category}, Size: {asset.Asset_Width}×{asset.Asset_Length}m",
    )
    await db.commit()
    await db.refresh(asset)
    return _asset_to_response(asset)


@router.put("/assets/{asset_id}", response_model=AssetOut)
async def update_asset(
    asset_id: int,
    data: AssetUpdate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Asset).where(Asset.Asset_ID == asset_id))
    asset = result.scalar_one_or_none()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    for key, val in data.model_dump(exclude_unset=True).items():
        setattr(asset, key, val)
    write_log(
        db,
        severity="info",
        module="Display Management",
        event=f"Asset updated — '{asset.Asset_Name}'",
        source=current_user.User_ID,
    )
    await db.commit()
    await db.refresh(asset)
    return _asset_to_response(asset)


@router.delete("/assets/{asset_id}", status_code=204)
async def delete_asset(
    asset_id: int,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Asset).where(Asset.Asset_ID == asset_id))
    asset = result.scalar_one_or_none()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    in_use = await db.execute(select(AssetPlacement.AsstP_ID).where(AssetPlacement.Asset_ID == asset_id).limit(1))
    if in_use.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="This asset is used in a project. Remove its placements before deleting it.")
    asset_name = asset.Asset_Name
    await db.delete(asset)
    write_log(
        db,
        severity="warning",
        module="Display Management",
        event=f"Asset deleted — '{asset_name}'",
        source=current_user.User_ID,
    )
    await db.commit()


# ========================================================================
# VENUE TYPES
# ========================================================================
@router.get("/venue-types", response_model=list[VenueTypeOut])
async def list_venue_types(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(VenueType).order_by(VenueType.Vntyp_Name))
    return [_venue_type_to_response(vt) for vt in result.scalars().all()]


@router.post("/venue-types/structure/preview")
async def preview_venue_structure(
    body: dict = Body(...),
    current_user: User = Depends(require_admin),
):
    """Admin venue template structure preview.

    Compiles floorplan geometry without requiring a project or touching
    project tables. Validates pure structural template scope and returns
    Format 3 compiled geometry.
    """
    # 1. Pure structural template scope enforcement: reject asset placements / furniture
    forbidden_keys = ("placements", "asset_placements", "AssetPlacement", "furniture", "stage_placements", "booths")
    for key in forbidden_keys:
        for container in (body, body.get("Vntyp_StructuralData"), body.get("structural_data"), body.get("floorplan")):
            if isinstance(container, dict) and key in container and container[key] is not None:
                raise StructureValidationError(
                    f"Pure structural template scope violation: '{key}' cannot be included in a venue template."
                )

    # 2. Extract dimensions and floorplan
    dims = body.get("Vntyp_Dimensions") or body.get("dimensions") or {}
    width = body.get("width") if body.get("width") is not None else dims.get("width")
    height = body.get("height") if body.get("height") is not None else dims.get("height")

    if width is None or height is None:
        raise StructureValidationError("Dimensions width and height are required.")
    try:
        w_val = float(width)
        h_val = float(height)
    except (TypeError, ValueError):
        raise StructureValidationError("Dimensions must be positive numbers in meters.")
    if not (math.isfinite(w_val) and math.isfinite(h_val) and w_val > 0 and h_val > 0):
        raise StructureValidationError("Dimensions must be positive numbers in meters.")
    if w_val > MAX_DIMENSION or h_val > MAX_DIMENSION:
        raise StructureValidationError(f"Dimensions cannot exceed {MAX_DIMENSION} meters.")

    struct = body.get("Vntyp_StructuralData") or body.get("structural_data") or body
    floorplan = body.get("floorplan") or (struct.get("floorplan") if isinstance(struct, dict) else None)

    from app.floorplan import compile_floorplan, adapt_legacy

    try:
        source_plan = floorplan if floorplan is not None else adapt_legacy(struct if isinstance(struct, dict) else body)
        compiled = await anyio.to_thread.run_sync(
            lambda: compile_floorplan(source_plan, w_val, h_val)
        )
        return compiled
    except (ValueError, TypeError, KeyError) as exc:
        msg = str(exc)
        node_id = _extract_error_node_id(msg)
        raise StructureValidationError(msg, error_node_id=node_id) from None


@router.post("/venue-types", response_model=VenueTypeOut, status_code=201)
async def create_venue_type(
    data: VenueTypeCreate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    try:
        name, dimensions, structure, shape, capacity = validate_venue_type(
            data.Vntyp_Name, data.Vntyp_Dimensions, data.Vntyp_StructuralData,
            data.Vntyp_Shape, data.Vntyp_MaxCapacity)
    except VenueTypeValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    vt = VenueType(
        Vntyp_Name=name,
        Vntyp_Dimensions=dimensions,
        Vntyp_StructuralData=structure,
        Vntyp_Shape=shape,
        Vntyp_MaxCapacity=capacity,
        Vntyp_CreatedBy=current_user.User_ID,
    )
    db.add(vt)
    write_log(
        db,
        severity="info",
        module="Display Management",
        event=f"Venue type created — '{vt.Vntyp_Name}'",
        source=current_user.User_ID,
        detail=f"Shape: {vt.Vntyp_Shape}, Max capacity: {vt.Vntyp_MaxCapacity}",
    )
    await db.commit()
    await db.refresh(vt)
    return _venue_type_to_response(vt)


@router.post("/venue-types/{vt_id}/duplicate", response_model=VenueTypeOut, status_code=201)
async def duplicate_venue_type(
    vt_id: int,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Copy every field — dimensions, structure, shape, capacity — under a new
    database id, so the copy is immediately selectable by planners."""
    result = await db.execute(select(VenueType).where(VenueType.Vntyp_ID == vt_id))
    source = result.scalar_one_or_none()
    if not source:
        raise HTTPException(status_code=404, detail="Venue type not found")
    payload = duplicate_payload(source)
    clone = VenueType(**payload, Vntyp_CreatedBy=current_user.User_ID)
    db.add(clone)
    write_log(
        db,
        severity="info",
        module="Display Management",
        event=f"Venue type duplicated — '{clone.Vntyp_Name}'",
        source=current_user.User_ID,
    )
    await db.commit()
    await db.refresh(clone)
    return _venue_type_to_response(clone)


@router.put("/venue-types/{vt_id}", response_model=VenueTypeOut)
async def update_venue_type(
    vt_id: int,
    data: VenueTypeCreate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(VenueType).where(VenueType.Vntyp_ID == vt_id))
    vt = result.scalar_one_or_none()
    if not vt:
        raise HTTPException(status_code=404, detail="Venue type not found")
    try:
        name, dimensions, structure, shape, capacity = validate_venue_type(
            data.Vntyp_Name, data.Vntyp_Dimensions, data.Vntyp_StructuralData,
            data.Vntyp_Shape, data.Vntyp_MaxCapacity)
    except VenueTypeValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    # Existing Project Isolation Guard (Feature #24):
    # Snapshot pre-edit template geometry for all projects referencing this
    # template whose Proj_CustomDimensions is null or empty.
    pre_edit_snapshot = snapshot_template_geometry(vt)
    proj_result = await db.execute(
        select(Project).where(Project.Vntyp_ID == vt_id)
    )
    matching_projects = proj_result.scalars().all() if hasattr(proj_result, "scalars") else []
    for project in matching_projects:
        if is_empty_custom_dimensions(project.Proj_CustomDimensions):
            project.Proj_CustomDimensions = copy.deepcopy(pre_edit_snapshot)

    vt.Vntyp_Name = name
    vt.Vntyp_Dimensions = dimensions
    vt.Vntyp_StructuralData = structure
    vt.Vntyp_Shape = shape
    vt.Vntyp_MaxCapacity = capacity
    write_log(
        db,
        severity="info",
        module="Display Management",
        event=f"Venue type updated — '{vt.Vntyp_Name}'",
        source=current_user.User_ID,
    )
    await db.commit()
    await db.refresh(vt)
    return _venue_type_to_response(vt)



@router.delete("/venue-types/{vt_id}", status_code=204)
async def delete_venue_type(
    vt_id: int,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(VenueType).where(VenueType.Vntyp_ID == vt_id))
    vt = result.scalar_one_or_none()
    if not vt:
        raise HTTPException(status_code=404, detail="Venue type not found")
    vt_name = vt.Vntyp_Name
    await db.delete(vt)
    write_log(
        db,
        severity="warning",
        module="Display Management",
        event=f"Venue type deleted — '{vt_name}'",
        source=current_user.User_ID,
    )
    await db.commit()


# ========================================================================
# PLACEMENTS
# ========================================================================
@router.get("/projects/{proj_id}/placements", response_model=list[PlacementOut])
async def list_placements(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id)
    )
    return [_placement_to_response(p) for p in result.scalars().all()]


async def _enforce_asset_entitlement(
    asset_ids: list[int],
    current_user: User,
    db: AsyncSession,
) -> None:
    """Block Free-tier users from placing Pro assets directly via API."""
    if current_user.User_Tier == "premium" or current_user.User_Type == "admin":
        return
    unique_ids = sorted({int(aid) for aid in asset_ids if aid is not None})
    if not unique_ids:
        return
    res = await db.execute(
        select(Asset.Asset_ID, Asset.Asset_Name)
        .where(Asset.Asset_ID.in_(unique_ids), Asset.Asset_IsPro.is_(True))
    )
    pro_assets = res.all()
    if pro_assets:
        from app.moderation.quotas import note_tier_bypass_attempt

        names = ", ".join(row.Asset_Name for row in pro_assets[:3])
        await note_tier_bypass_attempt(
            db,
            current_user,
            action="pro_asset_placement",
            detail=f"Attempted to place Pro asset(s): {names}",
        )
        raise HTTPException(
            status_code=402,
            detail="Premium subscription required to place Pro Asset Library items.",
        )


@router.post("/projects/{proj_id}/placements", response_model=PlacementOut, status_code=201)
async def add_placement(
    proj_id: int,
    data: PlacementCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project=await get_owned_project(proj_id, current_user.User_ID, db)
    await _enforce_asset_entitlement([data.Asset_ID], current_user, db)
    await _validate_architectural_placement(project,data.model_dump(),db)
    placement = AssetPlacement(
        Proj_ID=proj_id,
        Asset_ID=data.Asset_ID,
        AsstP_X=data.AsstP_X,
        AsstP_Y=data.AsstP_Y,
        AsstP_Rotation=data.AsstP_Rotation,
        AsstP_Width=data.AsstP_Width,
        AsstP_Height=data.AsstP_Height,
        AsstP_Label=data.AsstP_Label,
        AsstP_Config=data.AsstP_Config,
    )
    db.add(placement)
    await db.commit()
    await db.refresh(placement)
    return _placement_to_response(placement)


@router.put("/projects/{proj_id}/placements/{placement_id}", response_model=PlacementOut)
async def update_placement(
    proj_id: int,
    placement_id: int,
    data: PlacementUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project=await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(AssetPlacement).where(
            AssetPlacement.AsstP_ID == placement_id,
            AssetPlacement.Proj_ID == proj_id,
        )
    )
    placement = result.scalar_one_or_none()
    if not placement:
        raise HTTPException(status_code=404, detail="Placement not found")
    candidate={key:getattr(placement,key,None) for key in ('Asset_ID','AsstP_X','AsstP_Y','AsstP_Width','AsstP_Height','AsstP_Rotation')}
    candidate.update(data.model_dump(exclude_unset=True))
    await _validate_architectural_placement(project,candidate,db)
    for key, val in data.model_dump(exclude_unset=True).items():
        setattr(placement, key, val)
    await db.commit()
    await db.refresh(placement)
    return _placement_to_response(placement)


class PlacementBatchCreate(BaseModel):
    placements: list[PlacementCreate]


class PlacementBatchDelete(BaseModel):
    placement_ids: list[int]


_ROOM_POLY_CACHE: OrderedDict[tuple[int, str], object] = OrderedDict()
_ROOM_POLY_CACHE_MAX = 64


def _get_buffered_room_polygon(proj_id: int, custom: dict, geometry: dict):
    from app.venue_geometry import room_polygon
    digest = hashlib.sha256(
        json.dumps(custom, sort_keys=True, default=str).encode("utf-8")
    ).hexdigest()
    key = (proj_id, digest)
    cached = _ROOM_POLY_CACHE.get(key)
    if cached is not None:
        _ROOM_POLY_CACHE.move_to_end(key)
        return cached
    poly = room_polygon(geometry["width"], geometry["height"], geometry["boundary"]).buffer(1e-7)
    _ROOM_POLY_CACHE[key] = poly
    if len(_ROOM_POLY_CACHE) > _ROOM_POLY_CACHE_MAX:
        _ROOM_POLY_CACHE.popitem(last=False)
    return poly


def _validate_footprints_sync(proj_id: int, custom: dict, project_stub, footprints: list[dict]):
    from app.venue_types import resolve_geometry
    from app.venue_geometry import placement_polygon
    geometry = resolve_geometry(project_stub, None)
    room_poly = _get_buffered_room_polygon(proj_id, custom, geometry)
    for footprint_data in footprints:
        footprint = placement_polygon(footprint_data)
        if not room_poly.covers(footprint):
            raise HTTPException(
                422,
                "The asset overlaps a wall, fixed feature or excluded floor. Place it inside usable indoor space.",
            )


async def _validate_architectural_placements(project, candidates: list[dict], db: AsyncSession):
    from app.venue_types import _as_dict
    custom = _as_dict(project.Proj_CustomDimensions)
    if not custom.get("floorplan") or not candidates:
        return
    asset_ids = {c.get("Asset_ID") for c in candidates if c.get("Asset_ID") is not None}
    assets_by_id: dict[int, Asset] = {}
    if len(asset_ids) == 1:
        only_id = next(iter(asset_ids))
        asset = await db.get(Asset, only_id)
        if asset is not None:
            assets_by_id[only_id] = asset
    elif asset_ids:
        res = await db.execute(select(Asset).where(Asset.Asset_ID.in_(asset_ids)))
        for asset in res.scalars().all():
            assets_by_id[asset.Asset_ID] = asset

    footprints = []
    for candidate in candidates:
        asset = assets_by_id.get(candidate.get("Asset_ID"))
        if asset is None:
            raise HTTPException(404, "Asset not found")
        footprint_data = {
            "x": candidate.get("AsstP_X", 0),
            "y": candidate.get("AsstP_Y", 0),
            "w": candidate.get("AsstP_Width") if candidate.get("AsstP_Width") is not None else asset.Asset_Width,
            "h": candidate.get("AsstP_Height") if candidate.get("AsstP_Height") is not None else asset.Asset_Length,
            "rotation": candidate.get("AsstP_Rotation") or 0,
        }
        if (
            any(not isinstance(value, (int, float)) or not math.isfinite(value) for value in footprint_data.values())
            or footprint_data["w"] <= 0
            or footprint_data["h"] <= 0
        ):
            raise HTTPException(422, "Asset position and dimensions must be finite, with positive width and length.")
        footprints.append(footprint_data)

    await anyio.to_thread.run_sync(
        _validate_footprints_sync, project.Proj_ID, custom, project, footprints
    )


async def _validate_architectural_placement(project, candidate, db):
    await _validate_architectural_placements(project, [candidate], db)


@router.post("/projects/{proj_id}/placements/batch", response_model=list[PlacementOut], status_code=201)
async def add_placements_batch(
    proj_id: int,
    body: PlacementBatchCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    if not body.placements:
        return []
    await _enforce_asset_entitlement(
        [item.Asset_ID for item in body.placements], current_user, db
    )
    await _validate_architectural_placements(
        project, [item.model_dump() for item in body.placements], db
    )
    created = [
        AssetPlacement(
            Proj_ID=proj_id,
            Asset_ID=data.Asset_ID,
            AsstP_X=data.AsstP_X,
            AsstP_Y=data.AsstP_Y,
            AsstP_Rotation=data.AsstP_Rotation,
            AsstP_Width=data.AsstP_Width,
            AsstP_Height=data.AsstP_Height,
            AsstP_Label=data.AsstP_Label,
            AsstP_Config=data.AsstP_Config,
        )
        for data in body.placements
    ]
    db.add_all(created)
    await db.commit()
    for placement in created:
        await db.refresh(placement)
    return [_placement_to_response(p) for p in created]


@router.post("/projects/{proj_id}/placements/batch-delete", status_code=204)
async def remove_placements_batch(
    proj_id: int,
    body: PlacementBatchDelete,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    if not body.placement_ids:
        return
    await db.execute(
        sa_delete(AssetPlacement).where(
            AssetPlacement.Proj_ID == proj_id,
            AssetPlacement.AsstP_ID.in_(body.placement_ids),
        )
    )
    await db.commit()


@router.delete("/projects/{proj_id}/placements/{placement_id}", status_code=204)
async def remove_placement(
    proj_id: int,
    placement_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(AssetPlacement).where(
            AssetPlacement.AsstP_ID == placement_id,
            AssetPlacement.Proj_ID == proj_id,
        )
    )
    placement = result.scalar_one_or_none()
    if not placement:
        raise HTTPException(status_code=404, detail="Placement not found")
    await db.delete(placement)
    await db.commit()


@router.delete("/projects/{proj_id}/placements", status_code=204)
async def clear_all_placements(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove every placement from a project (Clear Canvas / Reset)."""
    await get_owned_project(proj_id, current_user.User_ID, db)
    from sqlalchemy import delete as sa_delete
    await db.execute(sa_delete(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id))
    await db.commit()


@router.post("/projects/{proj_id}/auto-arrange")
async def auto_arrange(
    proj_id: int,
    # Heuristic solver is on the Premium journey in the KB storyboard;
    # a free account builds the layout by hand.
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
    # Dashboard's "Generate the layout" — a fresh project with no canvas yet —
    # asks for a generated layout from the headcount. Everything else, and the
    # Layout Editor's Auto-Arrange button in particular, arranges the assets
    # the planner has already placed.
    generate: bool = Query(False),
    preview: bool = Query(False),
    apply: bool = Query(False),
    body: dict | None = Body(None),
):
    """Heuristic Constraint Solver — arrange the canvas, or generate one.

    Default (`generate=false`): re-lay the placements already on the canvas.
    The arranger in app/canvas/solver.py moves what is there into positions
    that satisfy the RA 9514 aisle, clearance and extinguisher-coverage
    predicates with the fewest necessary moves; it adds nothing and removes
    nothing, so what comes back is the planner's own asset choice, tidied.
    An empty canvas is refused rather than filled.

    `preview=true`: computes proposed layout, diff, stats and before/after
    verdicts without mutating the database.

    `apply=true`: commits the previewed positions after verifying the layout
    has not become stale.

    `generate=true`: synthesise a starting layout from headcount.
    """
    from app.compliance.router import _load_engine_inputs
    from app.assistant.conversation import compute_layout_fingerprint

    owner_id = current_user.User_ID
    await get_owned_project(proj_id, owner_id, db)

    # Geometry + live rules come from the compliance engine's own loader, so
    # the solver is constrained by exactly what the checker will measure.
    inputs = layout_snapshot(await _load_engine_inputs(proj_id, db))
    started_at = monotonic()

    if generate:
        placements, scored, notes = await _generate_layout(proj_id, owner_id, inputs, db, started_at)
        summary = await run_layout_calculation(
            "score", proj_id, {**inputs, "placements": scored}, started_at=started_at,
        )
        await db.commit()
        return {
            "placements": [_placement_to_response(p) for p in placements],
            "summary": {"score": summary["score"], "status": summary.get("status"),
                        "max_occupant_load": summary.get("max_occupant_load"),
                        "checks": summary["checks"]},
            "notes": notes,
        }

    if not inputs["placements"]:
        raise HTTPException(
            status_code=400,
            detail="Nothing to arrange yet — place some assets on the canvas first.")

    current_fp = compute_layout_fingerprint(inputs)
    await db.rollback()  # Release the read transaction while the worker computes.

    # 1. Preview mode — compute arrangement, diff, before/after checks without mutating DB
    if preview:
        arranged, notes, before_summary, after_summary = await run_layout_calculation(
            "preview", proj_id, inputs, started_at=started_at,
        )

        orig_by_id = {p["id"]: p for p in inputs["placements"]}
        moves = []
        for p in arranged:
            if p.get("moved"):
                orig = orig_by_id.get(p["id"]) or p
                moves.append({
                    "id": p["id"],
                    "name": p.get("name") or p.get("label"),
                    "label": p.get("label"),
                    "from": [round(float(orig["x"]), 2), round(float(orig["y"]), 2)],
                    "to": [round(float(p["x"]), 2), round(float(p["y"]), 2)],
                    "w": round(float(p["w"]), 2),
                    "h": round(float(p["h"]), 2),
                })

        diff = {"moves": moves, "additions": [], "removals": []}
        stats = {
            "moved": notes.get("moved", len(moves)),
            "unchanged": notes.get("unchanged", len(inputs["placements"]) - len(moves)),
            "unresolved": len(notes.get("unresolved", [])),
        }
        proposal_id = f"aa-{uuid.uuid4().hex[:8]}"

        preview_placements = [
            {
                "AsstP_ID": p["id"],
                "Proj_ID": proj_id,
                "Asset_ID": p.get("asset_id"),
                "AsstP_X": float(p["x"]),
                "AsstP_Y": float(p["y"]),
                "AsstP_Rotation": int(p.get("rotation") or 0),
                "AsstP_Width": float(p["w"]) if p.get("w") is not None else None,
                "AsstP_Height": float(p["h"]) if p.get("h") is not None else None,
                "AsstP_Label": p.get("label", ""),
                "AsstP_UpdatedAt": None,
            }
            for p in arranged
        ]

        return {
            "preview": True,
            "proposal_id": proposal_id,
            "layout_fingerprint": current_fp,
            "no_useful_changes": notes.get("no_useful_changes", False),
            "explanation": notes.get("explanation", ""),
            "placements": preview_placements,
            "diff": diff,
            "stats": stats,
            "summary": {"score": after_summary["score"], "status": after_summary.get("status"),
                        "max_occupant_load": after_summary.get("max_occupant_load"),
                        "checks": after_summary["checks"]},
            "before_summary": {"score": before_summary["score"], "status": before_summary.get("status"),
                               "checks": before_summary["checks"]},
            "after_summary": {"score": after_summary["score"], "status": after_summary.get("status"),
                              "checks": after_summary["checks"]},
            "venue_issues": notes.get("venue_issues", []),
            "notes": notes,
        }

    # 2. Apply mode — validate fingerprint and save to DB
    if apply:
        expected_fp = (body or {}).get("layout_fingerprint")
        if expected_fp and expected_fp != current_fp:
            raise HTTPException(
                status_code=409,
                detail="Layout has changed since Auto-Arrange preview was generated. Please regenerate preview."
            )

    if apply and body and body.get("placements"):
        by_id = await _lock_current_canvas(proj_id, owner_id, inputs, db)
        updated_rows = []
        for item in body["placements"]:
            pid = item.get("AsstP_ID") if item.get("AsstP_ID") is not None else item.get("id")
            row = by_id.get(pid)
            if row is None:
                continue
            x_val = item.get("AsstP_X", item.get("x"))
            y_val = item.get("AsstP_Y", item.get("y"))
            if x_val is not None:
                row.AsstP_X = float(x_val)
            if y_val is not None:
                row.AsstP_Y = float(y_val)
            if "AsstP_Rotation" in item or "rotation" in item:
                rot_val = item.get("AsstP_Rotation", item.get("rotation"))
                if rot_val is not None:
                    row.AsstP_Rotation = int(round(float(rot_val)))
            updated_rows.append(row)
        await _flush_placements(db, updated_rows)
        notes = body.get("notes") or {"moved": len(updated_rows)}
        placements = [by_id[orig["id"]] for orig in inputs["placements"] if orig["id"] in by_id]
        seen_ids = {p.AsstP_ID for p in placements}
        for row in by_id.values():
            if row.AsstP_ID not in seen_ids:
                placements.append(row)
        scored = []
        for orig in inputs["placements"]:
            row = by_id.get(orig["id"])
            scored.append({
                "id": orig["id"],
                "asset_id": orig.get("asset_id"),
                "x": float(row.AsstP_X) if row is not None else float(orig["x"]),
                "y": float(row.AsstP_Y) if row is not None else float(orig["y"]),
                "w": float(row.AsstP_Width) if (row is not None and row.AsstP_Width is not None) else float(orig["w"]),
                "h": float(row.AsstP_Height) if (row is not None and row.AsstP_Height is not None) else float(orig["h"]),
                "rotation": float(row.AsstP_Rotation or 0) if row is not None else float(orig.get("rotation") or 0),
                "label": (row.AsstP_Label if row is not None and row.AsstP_Label else orig.get("label", "")),
                "category": orig.get("category") or "Furniture & Seating",
                "name": orig.get("name") or orig.get("label") or "",
            })
    else:
        # Direct execution and legacy apply requests both run the solver.
        placements, scored, notes = await _arrange_canvas(proj_id, owner_id, inputs, db, started_at)

    summary = await run_layout_calculation(
        "score", proj_id, {**inputs, "placements": scored}, started_at=started_at,
    )
    await db.commit()
    return {
        **({"applied": True} if apply else {}),
        "placements": [_placement_to_response(p) for p in placements],
        "summary": {"score": summary["score"], "status": summary.get("status"),
                    "max_occupant_load": summary.get("max_occupant_load"),
                    "checks": summary["checks"]},
        "notes": notes,
    }


async def _lock_current_canvas(proj_id, owner_id, inputs, db):
    """Recheck the layout under row locks before saving a computed result."""
    from app.compliance.router import _load_engine_inputs

    # Lock the project first to serialize replacements and block placement
    # inserts via the foreign key. Existing placements have their own locks.
    await db.execute(select(Project.Proj_ID).where(Project.Proj_ID == proj_id).with_for_update())
    await get_owned_project(proj_id, owner_id, db)
    rows = await db.execute(
        select(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id).with_for_update()
    )
    latest = layout_snapshot(await _load_engine_inputs(proj_id, db))
    latest["placements"] = sorted(latest["placements"], key=lambda item: item["id"])
    original = {**inputs, "placements": sorted(inputs["placements"], key=lambda item: item["id"])}
    if latest != original:
        raise HTTPException(409, "Layout has changed since Auto-Arrange started. Please try again.")
    return {p.AsstP_ID: p for p in rows.scalars().all()}


async def _flush_placements(db, placements):
    # Get database-generated fields before scoring. A worker failure leaves
    # these writes uncommitted so the session can roll them back.
    await db.flush()
    for placement in placements:
        await db.refresh(placement)


async def _arrange_canvas(proj_id, owner_id, inputs, db, started_at):
    """Move the project's existing placements into the arranger's positions.

    Rows are updated in place, so placement ids — and anything hanging off
    them, like a selection in the editor — survive the arrange.
    """
    arranged, notes = await run_layout_calculation("arrange", proj_id, inputs, started_at=started_at)
    by_id = await _lock_current_canvas(proj_id, owner_id, inputs, db)
    placements = []
    for item in arranged:
        row = by_id[item["id"]]
        row.AsstP_X, row.AsstP_Y = item["x"], item["y"]
        if "rotation" in item:
            row.AsstP_Rotation = item["rotation"]
        placements.append(row)
    await _flush_placements(db, placements)

    scored = [
        {"id": p.AsstP_ID, "x": float(p.AsstP_X), "y": float(p.AsstP_Y),
         "w": item["w"], "h": item["h"],
         "rotation": float(p.AsstP_Rotation or 0),
         "label": p.AsstP_Label, "category": item["category"], "name": item["name"]}
        for p, item in zip(placements, arranged)
    ]
    return placements, scored, notes


async def _generate_layout(proj_id, owner_id, inputs, db, started_at):
    """Synthesise a layout from the headcount and replace the canvas with it."""
    asset_rows = await db.execute(select(Asset))
    assets_by_name = {
        a.Asset_Name: (a.Asset_ID, float(a.Asset_Width), float(a.Asset_Length),
                       a.Asset_Category)
        for a in asset_rows.scalars().all()
    }

    await db.rollback()
    solved, notes = await run_layout_calculation(
        "generate", proj_id, inputs, started_at=started_at,
        generation=(inputs["occupancy"] or 100, assets_by_name),
    )

    # Clear the canvas only once the solver has actually produced something,
    # so a failed solve never leaves the planner with an empty project.
    existing = await _lock_current_canvas(proj_id, owner_id, inputs, db)
    for p in existing.values():
        await db.delete(p)

    placements = [
        AssetPlacement(
            Proj_ID=proj_id, Asset_ID=item["asset_id"],
            AsstP_X=item["x"], AsstP_Y=item["y"], AsstP_Rotation=0,
            AsstP_Width=item["w"], AsstP_Height=item["h"], AsstP_Label=item["label"],
        )
        for item in solved
    ]
    db.add_all(placements)
    await _flush_placements(db, placements)

    scored = [
        {"id": p.AsstP_ID, "x": float(p.AsstP_X), "y": float(p.AsstP_Y),
         "w": float(p.AsstP_Width), "h": float(p.AsstP_Height),
         "rotation": float(p.AsstP_Rotation or 0),
         "label": p.AsstP_Label, "category": item["category"], "name": item["name"]}
        for p, item in zip(placements, solved)
    ]
    return placements, scored, notes


# ========================================================================
# HELPERS
# ========================================================================
def _asset_to_response(a: Asset) -> dict:
    import json
    return {
        "Asset_ID": a.Asset_ID,
        "Asset_Name": a.Asset_Name,
        "Asset_Category": a.Asset_Category,
        "Asset_Width": float(a.Asset_Width),
        "Asset_Length": float(a.Asset_Length),
        "Asset_Color": a.Asset_Color,
        "Asset_ArtworkKey": getattr(a, "Asset_ArtworkKey", None),
        "Asset_ArtworkImage": getattr(a, "Asset_ArtworkImage", None),
        "Asset_IsPro": a.Asset_IsPro,
        "Asset_BehaviorRules": a.Asset_BehaviorRules,
        "Asset_Constraints": a.Asset_Constraints,
        "Asset_CreatedBy": a.Asset_CreatedBy,
        "Asset_CreatedAt": a.Asset_CreatedAt.isoformat() if a.Asset_CreatedAt else None,
    }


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


def _venue_type_to_response(vt: VenueType) -> dict:
    return {
        "Vntyp_ID": vt.Vntyp_ID,
        "Vntyp_Name": vt.Vntyp_Name,
        "Vntyp_Dimensions": _parse_json(vt.Vntyp_Dimensions, {}),
        "Vntyp_StructuralData": _parse_json(vt.Vntyp_StructuralData, {}),
        "Vntyp_Shape": vt.Vntyp_Shape,
        "Vntyp_MaxCapacity": vt.Vntyp_MaxCapacity,
        "Vntyp_CreatedBy": vt.Vntyp_CreatedBy,
        "Vntyp_LastModified": vt.Vntyp_LastModified.isoformat() if vt.Vntyp_LastModified else None,
    }


def _placement_to_response(p: AssetPlacement) -> dict:
    return {
        "AsstP_ID": p.AsstP_ID,
        "Proj_ID": p.Proj_ID,
        "Asset_ID": p.Asset_ID,
        "AsstP_X": float(p.AsstP_X),
        "AsstP_Y": float(p.AsstP_Y),
        "AsstP_Rotation": p.AsstP_Rotation,
        "AsstP_Width": float(p.AsstP_Width) if p.AsstP_Width is not None else None,
        "AsstP_Height": float(p.AsstP_Height) if p.AsstP_Height is not None else None,
        "AsstP_Label": p.AsstP_Label,
        "AsstP_Config": _parse_json(getattr(p, "AsstP_Config", None), None),
        "AsstP_UpdatedAt": p.AsstP_UpdatedAt.isoformat() if p.AsstP_UpdatedAt else None,
    }
