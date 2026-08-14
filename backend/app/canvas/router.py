"""
Canvas endpoints — Assets, Venue Types, Placements.
Prefix: /canvas
"""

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
from database import get_db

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
    # Free tier: exclude Pro assets
    if current_user.User_Tier != "premium":
        query = query.where(Asset.Asset_IsPro == False)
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
    from sqlalchemy import delete as sa_delete
    await db.execute(sa_delete(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id))
    await db.commit()


@router.post("/projects/{proj_id}/auto-arrange", response_model=list[PlacementOut])
async def auto_arrange(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Heuristic constraint solver — arranges assets for a project based on the
    venue template dimensions and expected occupancy, honoring RA 9514 basics:
    stage along the top wall, buffet along a side wall, registration near the
    entrance, tables on a grid with aisle spacing, extinguishers at corners,
    exit signage at door positions.
    """
    # Load project + venue dimensions
    proj_result = await db.execute(select(Project).where(Project.Proj_ID == proj_id))
    project = proj_result.scalar_one_or_none()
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

    occupancy = project.Proj_Occupancy or 100

    # Clear existing placements
    existing = await db.execute(select(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id))
    for p in existing.scalars().all():
        await db.delete(p)

    placements = []

    def place(asset_id, x, y, rotation, w, h, label):
        placements.append(AssetPlacement(
            Proj_ID=proj_id, Asset_ID=asset_id,
            AsstP_X=round(x, 2), AsstP_Y=round(y, 2),
            AsstP_Rotation=rotation,
            AsstP_Width=w, AsstP_Height=h,
            AsstP_Label=label,
        ))

    # 1. Stage (asset 6, 4x3m) — centered along the top wall, 1m clearance
    place(6, (width - 4.0) / 2, 1.0, 0, 4.0, 3.0, "Main Stage")

    # 2. Registration desk (asset 9, 2x0.6m) — near the main entrance (bottom-left)
    place(9, 1.0, height - 1.5, 0, 2.0, 0.6, "Registration")

    # 3. Buffet station (asset 10, 3x0.8m) — top-right free zone, clear of stage & table rows
    place(10, width - 4.0, 2.0, 0, 3.0, 0.8, "Buffet")

    # 4. Round tables (asset 1, 1.5m dia, 6 seats) — grid with 1.5m aisle spacing
    #    Clear zones: stage (top, 1.5m aisle below it), registration/entrance
    #    (bottom 2.5m), buffet lane (right). Tables that don't fit aren't placed.
    tables_needed = max(2, (occupancy + 5) // 6)
    max_cols = max(1, int((width - 9.0) // 3.0))
    max_rows = max(1, int((height - 8.0) // 3.0))
    tables_placed = 0
    for row in range(max_rows):
        for col in range(max_cols):
            if tables_placed >= tables_needed:
                break
            tx = 2.0 + col * 3.0
            ty = 5.5 + row * 3.0
            place(1, tx, ty, 0, 1.5, 1.5, f"Table {tables_placed + 1}")
            tables_placed += 1
        if tables_placed >= tables_needed:
            break

    # 5. Fire extinguishers (asset 12, 0.4x0.3m) — two corners, 23m coverage rule
    place(12, 0.5, 0.5, 0, 0.4, 0.3, "Fire Ext. 1")
    place(12, width - 0.9, height - 0.8, 0, 0.4, 0.3, "Fire Ext. 2")

    # 6. Exit signage (asset 11, 0.3x0.2m) — at door positions (bottom-center + top-right)
    place(11, width / 2 - 0.15, height - 0.2, 0, 0.3, 0.2, "Exit Sign A")
    place(11, width - 0.5, 0.3, 0, 0.3, 0.2, "Exit Sign B")

    db.add_all(placements)
    await db.commit()
    for p in placements:
        await db.refresh(p)
    return [_placement_to_response(p) for p in placements]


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
        "AsstP_Width": float(p.AsstP_Width) if p.AsstP_Width else None,
        "AsstP_Height": float(p.AsstP_Height) if p.AsstP_Height else None,
        "AsstP_Label": p.AsstP_Label,
        "AsstP_UpdatedAt": p.AsstP_UpdatedAt.isoformat() if p.AsstP_UpdatedAt else None,
    }
