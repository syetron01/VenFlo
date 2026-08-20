"""
Canvas endpoints — Assets, Venue Types, Placements.
Prefix: /canvas
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models import User, Asset, VenueType, AssetPlacement, Project
from app.schemas import (
    AssetOut, AssetCreate, AssetUpdate,
    VenueTypeOut, VenueTypeCreate,
    PlacementOut, PlacementCreate, PlacementUpdate,
)
from app.auth.middleware import get_current_user, require_admin, require_premium
from app.ownership import get_owned_project
from database import get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/canvas", tags=["canvas"])


# ========================================================================
# ASSETS
# ========================================================================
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
    if current_user.User_Tier != "premium":
        query = query.where(Asset.Asset_IsPro.is_(False))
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
        Asset_IsPro=data.Asset_IsPro,
        Asset_BehaviorRules=data.Asset_BehaviorRules,
        Asset_Constraints=data.Asset_Constraints,
        Asset_CreatedBy=current_user.User_ID,
    )
    db.add(asset)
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
    await db.delete(asset)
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


@router.post("/venue-types", response_model=VenueTypeOut, status_code=201)
async def create_venue_type(
    data: VenueTypeCreate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    vt = VenueType(
        Vntyp_Name=data.Vntyp_Name,
        Vntyp_Dimensions=data.Vntyp_Dimensions or {},
        Vntyp_Shape=data.Vntyp_Shape,
        Vntyp_MaxCapacity=data.Vntyp_MaxCapacity,
        Vntyp_CreatedBy=current_user.User_ID,
    )
    db.add(vt)
    await db.commit()
    await db.refresh(vt)
    return _venue_type_to_response(vt)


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
    vt.Vntyp_Name = data.Vntyp_Name
    vt.Vntyp_Dimensions = data.Vntyp_Dimensions or {}
    vt.Vntyp_Shape = data.Vntyp_Shape
    vt.Vntyp_MaxCapacity = data.Vntyp_MaxCapacity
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
    await db.delete(vt)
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


@router.post("/projects/{proj_id}/placements", response_model=PlacementOut, status_code=201)
async def add_placement(
    proj_id: int,
    data: PlacementCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    placement = AssetPlacement(
        Proj_ID=proj_id,
        Asset_ID=data.Asset_ID,
        AsstP_X=data.AsstP_X,
        AsstP_Y=data.AsstP_Y,
        AsstP_Rotation=data.AsstP_Rotation,
        AsstP_Width=data.AsstP_Width,
        AsstP_Height=data.AsstP_Height,
        AsstP_Label=data.AsstP_Label,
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
    for key, val in data.model_dump(exclude_unset=True).items():
        setattr(placement, key, val)
    await db.commit()
    await db.refresh(placement)
    return _placement_to_response(placement)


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
):
    """Heuristic Constraint Solver — generate a compliant starting layout.

    Replaces the previous parametric template, which had no cost function, no
    constraint satisfaction and no collision checking, and so routinely emitted
    overlapping or non-compliant layouts. The solver in app/canvas/solver.py
    only emits positions that already satisfy the RA 9514 aisle, clearance and
    extinguisher-coverage predicates, and the result is re-scored here with the
    real rule engine so the response reports a verdict rather than a claim.

    Existing placements are replaced — this generates a layout, it does not
    merge into one.
    """
    from app.canvas.solver import solve_layout
    from app.compliance.router import _load_engine_inputs, _evaluate

    project = await get_owned_project(proj_id, current_user.User_ID, db)

    # Geometry + live rules come from the compliance engine's own loader, so
    # the solver is constrained by exactly what the checker will measure.
    inputs = await _load_engine_inputs(proj_id, db)
    width, height = inputs["width"], inputs["height"]
    occupancy = project.Proj_Occupancy or 100

    asset_rows = await db.execute(select(Asset))
    assets_by_name = {
        a.Asset_Name: (a.Asset_ID, float(a.Asset_Width), float(a.Asset_Length),
                       a.Asset_Category)
        for a in asset_rows.scalars().all()
    }

    solved, notes = solve_layout(
        width, height, inputs["doors"], occupancy, assets_by_name, inputs["rules"])

    if notes.get("skipped"):
        logger.warning("auto-arrange project %s: skipped %s", proj_id, notes["skipped"])

    # Clear the canvas only once the solver has actually produced something,
    # so a failed solve never leaves the planner with an empty project.
    existing = await db.execute(select(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id))
    for p in existing.scalars().all():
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
    await db.commit()
    for p in placements:
        await db.refresh(p)

    # Score the generated layout with the real rule engine. The solver claims
    # compliance by construction; this is the claim being checked rather than
    # asserted, and it is what the Review screen shows the planner.
    _, summary = _evaluate(proj_id, {**inputs, "placements": [
        {"id": p.AsstP_ID, "x": float(p.AsstP_X), "y": float(p.AsstP_Y),
         "w": float(p.AsstP_Width), "h": float(p.AsstP_Height),
         "label": p.AsstP_Label, "category": item["category"], "name": item["name"]}
        for p, item in zip(placements, solved)
    ]})

    return {
        "placements": [_placement_to_response(p) for p in placements],
        "summary": {"score": summary["score"], "status": summary.get("status"),
                    "max_occupant_load": summary.get("max_occupant_load"),
                    "checks": summary["checks"]},
        # Seats the room could not take. A 12x9 m room physically cannot hold
        # ten banquet rounds with legal aisles; saying so is more use to the
        # planner than silently seating fewer people than they asked for.
        "notes": notes,
    }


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
        "AsstP_UpdatedAt": p.AsstP_UpdatedAt.isoformat() if p.AsstP_UpdatedAt else None,
    }
