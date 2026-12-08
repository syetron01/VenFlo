"""AI Venue Capture endpoints (Module 3) — four wall photos → 2D floor plan.

Flow, per KB `20-chapter3-user-interface-design-web.md`:

    1. POST /capture/projects/{id}/session      start or reset a capture
    2. POST /capture/projects/{id}/photos/{corner}      upload, quality-checked
    3. POST /capture/projects/{id}/calibration/detect   Gemini finds a known-size
            object in the photos, OpenCV measures its pixel span
       PUT  /capture/projects/{id}/calibration          the planner confirms it
            (or taps the reference manually — works without an API key)
    4. POST /capture/projects/{id}/generate     Gemini segments, OpenCV measures
       PUT  /capture/projects/{id}/walls/{corner}   the planner traces the wall
            instead, when the model is unreachable
    5. POST /capture/projects/{id}/apply        write dimensions onto the project

Photos come before calibration so detection has something to scan; the KB's
mandate — a scale reference before any dimension exists — is enforced where it
matters, at generate.

EVERY AI STEP HAS A MANUAL TWIN
-------------------------------
Both model calls are conveniences over work a planner can do by hand: tapping
the two ends of a known object instead of having one detected, and tracing a
wall's four corners instead of having it segmented. When a trace exists for
all four corners, generate never calls the model at all. The measurement is
identical either way — the pipeline consumes polygons and has no idea who drew
them — so a missing API key costs the planner effort, never accuracy, and the
feature still runs with no network.

Generate is separate from apply so the planner sees the derived outline and can
"Regenerate" — the KB screen has that button — before it becomes the project's
geometry. Nothing here writes Proj_CustomDimensions until apply.
"""

import anyio
import asyncio
import json
import logging
import math
import re
import mimetypes
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import get_current_user, require_premium
from app.capture import storage
from app.capture.field_log import write_field_log
from app.capture.doorways import apply_doorways, locate_doorways
from app.capture.gemini import (CORNER_ORDER, CaptureFailed, CaptureUnavailable,
                                classify_room, detect_references, estimate_reference,
                                segment_walls, validate_venue_photo)
from app.system_log import write_system_log_standalone
from app.capture.measure import CORNER_TARGETS, MAX_DIMENSION_M, MIN_DIMENSION_M, estimate_room
from app.capture.progress import photo_progress, with_capture_progress
from app.capture.references import (REFERENCES, estimated_candidates,
                                    rank_by_plausibility, reference_candidates,
                                    room_type_candidates)
from app.capture.session_state import (clear_derived, replace_photo, reset_capture,
                                       set_calibration_ref)
from app.capture.vision import (analyse_capture, assess_quality, calibration_scale,
                                image_size, order_quad_points, wall_polygons)
from app.capture.wall_rectification import rectified_wall_length
from app.config import settings
from app.models import CapturedPhoto, User, VenueCapture
from app.ownership import get_owned_project
from database import get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/capture", tags=["capture"])

def _parse_json(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default


async def _get_capture(proj_id, db, create=False, photos_only=False, lock=False):
    query = (select(VenueCapture).where(VenueCapture.Proj_ID == proj_id)
             .order_by(VenueCapture.Capture_ID.desc()).limit(1))
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    result = await db.execute(query)
    capture = result.scalars().first()
    if capture is None and create:
        # Values conform to the KB data dictionary (24-chapter3-data-dictionary.md,
        # Table 13): Capture_Method is (Snap, Upload) and Capture_Status is
        # (Pending Review, Confirmed, Adjusted). Web uploads are "Upload";
        # "Snap" belongs to the mobile camera path. Workflow position is
        # derived in _stage() rather than stored, so the column keeps the
        # vocabulary the manuscript defines.
        capture = VenueCapture(Proj_ID=proj_id, Capture_Method="Upload",
                               Capture_Status="Pending Review")
        db.add(capture)
        await db.commit()
        await db.refresh(capture)
    if photos_only and capture is not None and getattr(capture, "Capture_InputKind", "photos") == "blueprint":
        raise HTTPException(409, "This is a blueprint session. Use its reviewed blueprint workflow, or explicitly switch to Venue photos.")
    return capture


async def _photos_for(capture, db):
    result = await db.execute(
        select(CapturedPhoto).where(CapturedPhoto.Capture_ID == capture.Capture_ID)
        .execution_options(populate_existing=True))
    return {p.Photo_CornerLabel: p for p in result.scalars().all()}


def _load_photos(photos):
    """Read the stored photo bytes back for the vision calls."""
    loaded, raw = {}, {}
    for corner, row in photos.items():
        data = storage.read(row.Photo_URL)
        if data is None:
            target = CORNER_TARGETS[corner]
            raise HTTPException(422, f"The {target} wall photo is missing. Retake it to continue.")
        raw[corner] = data
        loaded[corner] = (mimetypes.guess_type(row.Photo_URL)[0] or "image/jpeg", data)
    return loaded, raw


def _wall_names(keys):
    return ", ".join(f"{CORNER_TARGETS[key].capitalize()} wall" for key in keys)


def _generation_inputs(capture, photos):
    return (
        capture.Capture_ID, capture.Capture_RefLengthM, capture.Capture_RefPixels,
        capture.Capture_RefImageWidth, capture.Capture_RefEstimated,
        capture.Capture_RefLabel, capture.Capture_RefCorner, capture.Capture_ManualWalls,
        {key: (row.Photo_URL, row.Photo_UploadedAt) for key, row in photos.items()},
    )


CONFIDENCE = {"high": "High", "medium": "Medium", "low": "Low"}


def _confidence(value):
    """Normalise to the KB enum (High, Medium, Low); anything odd reads Low."""
    return CONFIDENCE.get(str(value or "").strip().lower(), "Low")


def _stage(capture, photos):
    """Where the planner is in the flow.

    Derived, never stored: Capture_Status is constrained to the KB's review
    vocabulary, and "you still owe me two photos" is not a review state.
    """
    if capture.Capture_Status == "Confirmed":
        return "applied"
    if len(photos) < len(CORNER_ORDER):
        return "photos"
    if not capture.Capture_RefLengthM:
        return "calibration"
    if not capture.Capture_DerivedWidth:
        return "generate"
    return "review"


def _capture_response(capture, photos):
    return {
        "input_kind": getattr(capture, "Capture_InputKind", "photos") or "photos",
        "blueprint": getattr(capture, "Capture_BlueprintDraft", None),
        "capture_id": capture.Capture_ID,
        "method": capture.Capture_Method,
        "status": capture.Capture_Status,
        "stage": _stage(capture, photos),
        "corner_order": list(CORNER_ORDER),
        # Which wall each shot must be framed on. A diagonal corner shot leaves
        # every wall oblique and therefore unmeasurable, so the UI has to tell
        # the planner where to point the camera.
        "corner_targets": dict(CORNER_TARGETS),
        "calibration": {
            "label": capture.Capture_RefLabel,
            "length_m": capture.Capture_RefLengthM,
            "pixels": capture.Capture_RefPixels,
            "image_width": capture.Capture_RefImageWidth,
            "estimated": bool(capture.Capture_RefEstimated),
            "corner": capture.Capture_RefCorner,
            "scale": calibration_scale(capture.Capture_RefLengthM, capture.Capture_RefPixels,
                                       capture.Capture_RefImageWidth,
                                       capture.Capture_RefEstimated),
        } if capture.Capture_RefLengthM else None,
        "photos": {
            corner: {
                "url": p.Photo_URL,
                "quality": _parse_json(p.Photo_Quality, None),
                "uploaded_at": p.Photo_UploadedAt.isoformat() if p.Photo_UploadedAt else None,
            } for corner, p in photos.items()
        },
        "captured_corners": sorted(photos),
        "missing_corners": [c for c in CORNER_ORDER if c not in photos],
        "traced_walls": capture.Capture_ManualWalls or {},
        "derived": {
            "width": capture.Capture_DerivedWidth,
            "height": capture.Capture_DerivedHeight,
            "confidence": capture.Capture_OverallConfidence,
            "polygon": _parse_json(capture.Capture_GeneratedPolygon, None),
        } if capture.Capture_DerivedWidth else None,
        "diagnostics": _parse_json(capture.Capture_Diagnostics, None),
    }


@router.get("/references")
async def list_references(current_user: User = Depends(require_premium)):
    """Calibration reference objects with their standard lengths."""
    return REFERENCES


@router.get("/projects/{proj_id}")
async def get_capture(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    capture = await _get_capture(proj_id, db, create=True)
    return _capture_response(capture, await _photos_for(capture, db))


@router.post("/projects/{proj_id}/session")
async def reset_session(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Start over: drops the photos and the derived outline for this project."""
    await get_owned_project(proj_id, current_user.User_ID, db)
    capture = await _get_capture(proj_id, db, create=True, photos_only=True, lock=True)
    await db.execute(delete(CapturedPhoto).where(CapturedPhoto.Capture_ID == capture.Capture_ID))
    reset_capture(capture)
    await db.commit()
    await db.refresh(capture)
    return _capture_response(capture, {})


@router.post("/projects/{proj_id}/calibration/detect")
async def detect_calibration_reference(
    proj_id: int,
    request: Request,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    return await with_capture_progress(request, lambda report: _detect_reference(proj_id, db, report))


async def _detect_reference(proj_id, db, report):
    """Scan the uploaded wall photos for an object with a standardised size.

    Gemini finds the object and outlines it; OpenCV measures the outline's
    pixel span along the axis the standard length runs (a door's height, a
    table's diameter). Nothing is saved — each candidate is an offer the
    planner confirms through PUT /calibration, prefilled with the standard
    length they can correct. "Balanced Integration": the AI suggests, the
    planner decides.
    """
    report(1, "Loading wall photos")
    capture = await _get_capture(proj_id, db, create=True, photos_only=True)
    photos = await _photos_for(capture, db)
    if not photos:
        raise HTTPException(422, "Upload at least one wall photo before checking for a scale reference.")

    loaded, raw = _load_photos(photos)
    report(10, "Checking photos for scale references")
    try:
        detections = await detect_references(
            loaded, photo_progress(report, len(loaded), "Checking photos for scale references"))
    except CaptureUnavailable as exc:
        await write_system_log_standalone(
            severity="error",
            module="Venue Capture",
            event="Capture scale reference AI unavailable (503)",
            detail=f"Project {proj_id}",
        )
        # Manual tapping still works without a key or credits, so say so.
        raise HTTPException(503, {"message": str(exc),
                                  "fallback": "Tap the reference manually instead."})
    except CaptureFailed as exc:
        await write_system_log_standalone(
            severity="error",
            module="Venue Capture",
            event="Capture scale reference failed",
            detail=f"Project {proj_id}",
        )
        raise HTTPException(422, {"message": str(exc),
                                  "fallback": "Tap the reference manually instead."})

    report(90, "Checking the detected references")
    sizes = {corner: image_size(data) for corner, data in raw.items()}
    candidates, warnings = reference_candidates(detections, sizes)
    if not candidates:
        warnings.append("No door, door frame or round banquet table was clearly "
                        "visible in the photos. Tap the reference manually, or "
                        "retake a wall photo with a door fully in frame.")
    return {"candidates": candidates, "warnings": warnings}


@router.post("/projects/{proj_id}/calibration/estimate")
async def estimate_calibration_reference(
    proj_id: int,
    request: Request,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    return await with_capture_progress(request, lambda report: _estimate_reference(proj_id, db, report))


async def _estimate_reference(proj_id, db, report):
    """Ask the model to estimate a scale, for venues with nothing known in shot.

    Two routes, tried together and returned as one ranked list, because the
    planner should not have to know which one applies to their room:

      1. an object whose size the model can judge — a code-mandated guardrail,
         a standard riser — measured where it says it measured it;
      2. failing that, the room's own type, with the typical span for that kind
         of room supplied from app/capture/room_types.py.

    The second is a population average standing in for a measurement, so it is
    ranked strictly below the first and never displaces it. Both come back
    flagged `estimated`, and a calibration saved from either caps the capture's
    confidence. Gemini is never asked for a length in either route. Nothing is
    saved here.
    """
    report(1, "Loading wall photos")
    capture = await _get_capture(proj_id, db, create=True, photos_only=True)
    photos = await _photos_for(capture, db)
    if not photos:
        raise HTTPException(422, "Upload at least one wall photo first.")

    loaded, raw = _load_photos(photos)
    report(10, "Checking for an estimated scale")
    progress = photo_progress(report, len(loaded) * 2, "Checking for an estimated scale")
    try:
        estimates, classifications = await asyncio.gather(
            estimate_reference(loaded, progress), classify_room(loaded, progress))
    except CaptureUnavailable as exc:
        await write_system_log_standalone(
            severity="error",
            module="Venue Capture",
            event="Capture scale estimate AI unavailable (503)",
            detail=f"Project {proj_id}",
        )
        raise HTTPException(503, {"message": str(exc),
                                  "fallback": "Measure a known object manually instead."})
    except CaptureFailed as exc:
        await write_system_log_standalone(
            severity="error",
            module="Venue Capture",
            event="Capture scale estimate failed",
            detail=f"Project {proj_id}",
        )
        raise HTTPException(422, {"message": str(exc),
                                  "fallback": "Measure a known object manually instead."})

    report(90, "Comparing scale estimates")
    sizes = {corner: image_size(data) for corner, data in raw.items()}
    candidates, warnings = estimated_candidates(estimates, sizes)
    by_type, bounds, type_warnings = room_type_candidates(classifications, sizes)

    # Measured references outrank the typical-size table — unless the scale
    # they imply could not be a room of the classified kind at all, which
    # happens when the reference sits nearer the camera than the walls.
    candidates = rank_by_plausibility(candidates, by_type, bounds)
    warnings.extend(type_warnings)
    if not candidates:
        warnings.append("Nothing in these photos could support a size estimate. "
                        "Measure something you know the length of instead.")
    return {"candidates": candidates, "warnings": warnings, "estimated": True}


@router.put("/projects/{proj_id}/calibration")
async def set_calibration(
    proj_id: int,
    body: dict,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Record the scale reference. Mandatory — without it photos have no size."""
    await get_owned_project(proj_id, current_user.User_ID, db)
    capture = await _get_capture(proj_id, db, create=True, photos_only=True, lock=True)

    try:
        length = float(body.get("length_m"))
        pixels = float(body.get("pixels"))
    except (TypeError, ValueError):
        raise HTTPException(422, "Calibration needs a numeric length_m and pixels.")
    if length <= 0 or pixels <= 0:
        raise HTTPException(422, "Calibration length and pixel span must both be positive.")
    if not 0.1 <= length <= 20.0:
        raise HTTPException(
            422, f"A reference length of {length} m is implausible — check the units.")

    try:
        image_width = int(body.get("image_width") or 0) or None
    except (TypeError, ValueError):
        image_width = None
    try:
        image_height = int(body.get("image_height") or 0) or None
    except (TypeError, ValueError):
        image_height = None

    corner = body.get("corner")
    if corner and corner not in CORNER_ORDER:
        raise HTTPException(422, f"Corner must be one of {', '.join(CORNER_ORDER)}.")
    if corner and (image_width is None or image_height is None):
        photo = (await _photos_for(capture, db)).get(corner)
        if photo is not None:
            image_width = image_width or photo.Photo_Width
            image_height = image_height or photo.Photo_Height

    if image_width and image_height:
        max_span = math.hypot(image_width, image_height) + 1.0
        if pixels > max_span:
            raise HTTPException(
                422, f"The reference spans {pixels:.0f} px, which exceeds the "
                     f"{image_width}×{image_height} px photo.")
    elif image_width and pixels > image_width * 2.5:
        raise HTTPException(
            422, f"The reference spans {pixels:.0f} px, which is implausible for a "
                 f"{image_width} px wide photo.")
    # Provenance of the length, not of the pixels. Recorded because a scale
    # the model guessed and a scale measured off a published standard carry
    # very different weight to whoever reviews the resulting audit. The corner
    # is recorded because the pixel span only means something on that photo.
    set_calibration_ref(
        capture,
        length_m=length, pixels=pixels, image_width=image_width,
        label=(body.get("label") or "Custom reference")[:100],
        estimated=bool(body.get("estimated")), corner=corner)
    # A new scale invalidates anything measured at the old one.
    clear_derived(capture)
    await db.commit()
    await db.refresh(capture)
    return _capture_response(capture, await _photos_for(capture, db))


@router.post("/projects/{proj_id}/photos/{corner}")
async def upload_photo(
    proj_id: int,
    corner: str,
    file: UploadFile = File(...),
    reference: str = Form(None),
    method: str = Form(None),
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Upload one wall photo and report its quality."""
    await get_owned_project(proj_id, current_user.User_ID, db)
    if corner not in CORNER_ORDER:
        raise HTTPException(422, f"Corner must be one of {', '.join(CORNER_ORDER)}.")
    data = await file.read()
    content_type = storage.resolve_content_type(file.content_type, file.filename, data)
    try:
        storage.validate(content_type, len(data))
    except ValueError as exc:
        raise HTTPException(422, str(exc))

    try:
        quality = await anyio.to_thread.run_sync(assess_quality, data)
    except ValueError as exc:
        raise HTTPException(422, f"Could not read that image: {exc}")
    except Exception as exc:
        logger.warning("capture upload: assess_quality failed for project %s corner %s", proj_id, corner, exc_info=True)
        raise HTTPException(422, f"Could not read that image: {exc}")

    if not quality.get("usable"):
        reasons = quality.get("warnings") or [
            "Photo failed quality checks (too dark, overexposed, or low resolution)."
        ]
        raise HTTPException(422, " ".join(reasons))

    try:
        scene = await validate_venue_photo(content_type, data, corner)
    except CaptureUnavailable:
        scene = None
    except CaptureFailed as exc:
        logger.warning(
            "capture upload: venue validation failed for project %s corner %s: %s",
            proj_id, corner, exc,
        )
        scene = None
    if scene and scene.get("is_venue") is False:
        reason = (scene.get("reason") or "This image does not appear to show an indoor venue or room.").strip()
        raise HTTPException(
            422,
            f"Not a valid venue photo: {reason} Please upload a clear photo of the room's walls and floor.",
        )

    capture = await _get_capture(proj_id, db, create=True, photos_only=True, lock=True)
    if method in ("Snap", "Upload"):
        capture.Capture_Method = method
    photos = await _photos_for(capture, db)
    try:
        url = storage.save(proj_id, corner, content_type, data)
    except OSError:
        logger.exception("capture upload: storage.save failed for project %s corner %s", proj_id, corner)
        raise HTTPException(500, "Could not save the uploaded photo to server storage. Please try again.")

    row = photos.get(corner)
    if row is None:
        row = CapturedPhoto(Capture_ID=capture.Capture_ID, Photo_CornerLabel=corner,
                            Photo_URL=url)
        db.add(row)
    row.Photo_URL = url
    row.Photo_UploadedAt = datetime.now(timezone.utc)
    row.Photo_Quality = quality
    row.Photo_Width = quality.get("width")
    row.Photo_Height = quality.get("height")
    row.Photo_ReferenceUsed = (reference or capture.Capture_RefLabel or "")[:100] or None
    # Blur variance is the honest per-photo confidence signal available without
    # the segmentation step; it is normalised rather than invented.
    row.Photo_ConfidenceScore = min(1.0, round(quality.get("blur_variance", 0) / 300.0, 3))

    # The replaced photo invalidates what was measured from it — its trace, any
    # derived room, and the calibration itself when this was the reference's
    # photo (the pixel span only means something on that photo).
    calibration_cleared = replace_photo(capture, corner)

    await db.commit()
    capture = await _get_capture(proj_id, db)
    photos = await _photos_for(capture, db)

    write_field_log("server_upload_photo", {
        "proj_id": proj_id,
        "user_id": current_user.User_ID,
        "corner": corner,
        "bytes": len(data),
        "content_type": content_type,
        "width": quality.get("width"),
        "height": quality.get("height"),
        "usable": quality.get("usable"),
        "warnings": quality.get("warnings"),
    })

    return {"corner": corner, "quality": quality,
            "calibration_cleared": calibration_cleared,
            "capture": _capture_response(capture, photos)}


@router.delete("/projects/{proj_id}/photos/{corner}")
async def delete_photo(
    proj_id: int,
    corner: str,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Remove a single wall photo without resetting the entire capture session."""
    await get_owned_project(proj_id, current_user.User_ID, db)
    if corner not in CORNER_ORDER:
        raise HTTPException(422, f"Corner must be one of {', '.join(CORNER_ORDER)}.")

    capture = await _get_capture(proj_id, db, create=True, photos_only=True, lock=True)
    photos = await _photos_for(capture, db)
    row = photos.get(corner)
    calibration_cleared = False
    if row is not None:
        await db.delete(row)
        storage.delete(proj_id, corner)
        calibration_cleared = replace_photo(capture, corner)
        await db.commit()

    capture = await _get_capture(proj_id, db)
    photos = await _photos_for(capture, db)
    return {"corner": corner, "calibration_cleared": calibration_cleared,
            "capture": _capture_response(capture, photos)}


_MEDIA_PROJECT_RE = re.compile(r"^project-(\d+)/")


@router.get("/media/{path:path}")
async def serve_media(
    path: str,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Serve a stored capture photo back to the review screen.

    Ownership is checked, not just containment. Stored paths are entirely
    predictable — project-1/capture/front-left.jpg — so an unauthenticated
    handler let anyone walk the project IDs and pull every venue's interior
    photographs. The path carries the project it belongs to, so resolve it
    through the same guard every other project-scoped route uses.
    """
    match = _MEDIA_PROJECT_RE.match(path)
    if not match:
        raise HTTPException(404, "Photo not found.")
    # 404, never 403 — the same response for "not yours" and "not there", so
    # the endpoint cannot be used to enumerate which project IDs exist.
    await get_owned_project(int(match.group(1)), current_user.User_ID, db)
    resolved = storage.resolve(path)
    if resolved is None:
        raise HTTPException(404, "Photo not found.")
    return FileResponse(resolved)


class WallReference(BaseModel):
    axis: Literal["width", "height"]
    length_m: float = Field(ge=0.1, le=MAX_DIMENSION_M)
    points: list[tuple[float, float]] = Field(min_length=2, max_length=2)


class WallMeasurement(BaseModel):
    full_wall: bool
    reference: WallReference | None = None


@router.put("/projects/{proj_id}/walls/{corner}")
async def trace_wall(
    proj_id: int,
    corner: str,
    body: dict,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Record a wall outline the planner traced by hand.

    The manual twin of segmentation: the planner taps the corners of the wall
    this shot was framed on, and the polygon goes through exactly the same
    measurement path a model's outline would. Pass a null/empty polygon to
    clear a trace.
    """
    await get_owned_project(proj_id, current_user.User_ID, db)
    if corner not in CORNER_ORDER:
        raise HTTPException(422, f"Corner must be one of {', '.join(CORNER_ORDER)}.")
    capture = await _get_capture(proj_id, db, create=True, photos_only=True, lock=True)
    traced = dict(capture.Capture_ManualWalls or {})

    polygon = body.get("polygon")
    if not polygon:
        traced.pop(corner, None)
    else:
        if not isinstance(polygon, list) or len(polygon) < 3:
            raise HTTPException(422, "A wall outline needs at least three points.")
        points = []
        for point in polygon:
            try:
                y, x = float(point[0]), float(point[1])
            except (TypeError, ValueError, IndexError):
                raise HTTPException(422, "Outline points must be [y, x] number pairs.")
            if not (0 <= y <= 1000 and 0 <= x <= 1000):
                raise HTTPException(
                    422, "Outline points are normalised to 0-1000 against the photo.")
            points.append([y, x])

        # The wall this corner was told to face. Trusting the client's label
        # would let a mislabelled trace measure a depth as a width.
        traced[corner] = {"label": CORNER_TARGETS[corner], "polygon": points,
                          "confirmed": bool(body.get("confirmed") or (body.get("measurement") or {}).get("full_wall")),
                          "traced_at": datetime.now(timezone.utc).isoformat()}
        if body.get("measurement") is not None:
            try:
                measurement = WallMeasurement.model_validate(body["measurement"])
            except ValidationError:
                raise HTTPException(422, "Enter a known width or height and mark its two ends on the wall.") from None

            if measurement.full_wall and len(points) != 4:
                raise HTTPException(422, "Mark the four corners of the full wall.")
            evidence = measurement.model_dump(mode="json", exclude_none=True)
            if measurement.reference:
                if not measurement.full_wall:
                    raise HTTPException(422, "Confirm both wall ends are visible before using a wall reference.")
                if any(not 0 <= value <= 1000 for point in measurement.reference.points for value in point):
                    raise HTTPException(422, "Mark both reference points on the wall photo.")
                photo = (await _photos_for(capture, db)).get(corner)
                if photo is None:
                    raise HTTPException(422, "Upload the wall photo before adding a reference.")
                try:
                    size = (photo.Photo_Width, photo.Photo_Height)
                    if not all(size):
                        raw = storage.read(photo.Photo_URL)
                        if raw is None:
                            raise ValueError("Upload the wall photo again before adding a reference.")
                        size = image_size(raw)
                    metres = rectified_wall_length(points, size, evidence["reference"])
                except ValueError as exc:
                    raise HTTPException(422, str(exc)) from exc
                if not MIN_DIMENSION_M <= metres <= MAX_DIMENSION_M:
                    raise HTTPException(422, "Check the wall corners and the reference measurement.")
                evidence["metres"] = round(float(metres), 2)
            traced[corner]["measurement"] = evidence

    capture.Capture_ManualWalls = traced or None
    # The outlines changed, so any previously derived room is stale.
    clear_derived(capture)
    capture.Capture_Status = "Pending Review"
    await db.commit()
    await db.refresh(capture)
    return _capture_response(capture, await _photos_for(capture, db))


@router.put("/projects/{proj_id}/walls")
async def save_all_walls(
    proj_id: int,
    body: dict,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Save planner-confirmed 4-corner wall traces for multiple corners at once."""
    await get_owned_project(proj_id, current_user.User_ID, db)
    walls_payload = body.get("walls")
    if not isinstance(walls_payload, dict) or not walls_payload:
        raise HTTPException(422, "Provide a non-empty walls map.")

    capture = await _get_capture(proj_id, db, create=True, photos_only=True, lock=True)
    traced = dict(capture.Capture_ManualWalls or {})
    photos = await _photos_for(capture, db)

    for corner, entry in walls_payload.items():
        if corner not in CORNER_ORDER:
            raise HTTPException(422, f"Corner must be one of {', '.join(CORNER_ORDER)}.")
        if not isinstance(entry, dict):
            raise HTTPException(422, f"Invalid wall entry for {corner}.")
        polygon = entry.get("polygon")
        if not polygon:
            traced.pop(corner, None)
            continue
        if not isinstance(polygon, list) or len(polygon) < 3:
            raise HTTPException(422, f"Wall outline for {corner} needs at least three points.")
        points = []
        for point in polygon:
            try:
                y, x = float(point[0]), float(point[1])
            except (TypeError, ValueError, IndexError):
                raise HTTPException(422, "Outline points must be [y, x] number pairs.")
            if not (0 <= y <= 1000 and 0 <= x <= 1000):
                raise HTTPException(422, "Outline points are normalised to 0-1000 against the photo.")
            points.append([y, x])
        traced[corner] = {
            "label": CORNER_TARGETS[corner],
            "polygon": points,
            "confirmed": bool(entry.get("confirmed", True)),
            "traced_at": datetime.now(timezone.utc).isoformat(),
        }
        if entry.get("measurement") is not None:
            try:
                measurement = WallMeasurement.model_validate(entry["measurement"])
            except ValidationError:
                raise HTTPException(422, "Enter a known width or height and mark its two ends on the wall.") from None
            evidence = measurement.model_dump(mode="json", exclude_none=True)
            if measurement.reference:
                photo = photos.get(corner)
                if photo is None:
                    raise HTTPException(422, "Upload the wall photo before adding a reference.")
                size = (photo.Photo_Width, photo.Photo_Height)
                if not all(size):
                    raw = storage.read(photo.Photo_URL)
                    if raw is None:
                        raise HTTPException(422, "Upload the wall photo again before adding a reference.")
                    size = image_size(raw)
                try:
                    metres = rectified_wall_length(points, size, evidence["reference"])
                except ValueError as exc:
                    raise HTTPException(422, str(exc)) from exc
                if not MIN_DIMENSION_M <= metres <= MAX_DIMENSION_M:
                    raise HTTPException(422, "Check the wall corners and the reference measurement.")
                evidence["metres"] = round(float(metres), 2)
            traced[corner]["measurement"] = evidence

    capture.Capture_ManualWalls = traced or None
    # Preserve wall_draft doorways/floor_spans while clearing derived dimensions.
    existing_diag = _parse_json(capture.Capture_Diagnostics, {}) or {}
    wall_draft = existing_diag.get("wall_draft")
    clear_derived(capture)
    if wall_draft:
        capture.Capture_Diagnostics = {"wall_draft": wall_draft}
    capture.Capture_Status = "Pending Review"
    await db.commit()
    await db.refresh(capture)
    return _capture_response(capture, photos)


@router.post("/projects/{proj_id}/walls/detect")
async def detect_wall_drafts(
    proj_id: int,
    request: Request,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Detect editable 4-corner wall quads with Gemini so the planner can review/adjust them."""
    from app.billing.quotas import enforce_monthly_quota

    await get_owned_project(proj_id, current_user.User_ID, db)
    await enforce_monthly_quota(db, current_user, "ai_tokens")
    return await with_capture_progress(request, lambda report: _detect_wall_drafts(proj_id, db, report))


async def _detect_wall_drafts(proj_id, db, report):
    report(1, "Loading wall photos")
    capture = await _get_capture(proj_id, db, create=True, photos_only=True)
    photos = await _photos_for(capture, db)
    missing = [c for c in CORNER_ORDER if c not in photos]
    if missing:
        raise HTTPException(422, f"Add the missing wall photos: {_wall_names(missing)}.")

    loaded, raw = _load_photos(photos)
    existing_diag = _parse_json(capture.Capture_Diagnostics, {}) or {}
    cached_draft = dict(existing_diag.get("wall_draft") or {})
    traced = dict(capture.Capture_ManualWalls or {})

    # Only call Gemini for corners without a saved trace or cached draft.
    to_detect = [c for c in CORNER_ORDER if c not in traced and c not in cached_draft]
    if to_detect:
        report(10, "Detecting wall outlines with Gemini")
        try:
            detected = await segment_walls(
                {c: loaded[c] for c in to_detect},
                photo_progress(report, len(to_detect), "Detecting wall outlines with Gemini"),
            )
            cached_draft.update(detected)
        except (CaptureUnavailable, CaptureFailed) as exc:
            # Non-fatal: planner can still trace manually in Step 3.
            report(100, "Manual trace ready")
            return {
                "walls": {
                    c: {
                        "label": CORNER_TARGETS[c],
                        "polygon": traced[c]["polygon"] if c in traced else None,
                        "source": "planner" if c in traced else "none",
                        "confidence": "high" if c in traced else "low",
                    }
                    for c in CORNER_ORDER
                },
                "warnings": [str(exc)],
                "ai_unavailable": isinstance(exc, CaptureUnavailable),
                "capture": _capture_response(capture, photos),
            }

    # Save cached draft in diagnostics for doorways & fast re-entry.
    diag = dict(existing_diag)
    diag["wall_draft"] = cached_draft
    capture = await _get_capture(proj_id, db, photos_only=True, lock=True)
    capture.Capture_Diagnostics = diag
    await db.commit()
    await db.refresh(capture)

    walls_out = {}
    warnings = []
    for corner in CORNER_ORDER:
        target = CORNER_TARGETS[corner]
        if corner in traced:
            walls_out[corner] = {
                "label": target,
                "polygon": traced[corner]["polygon"],
                "source": "planner",
                "confirmed": bool(traced[corner].get("confirmed")),
                "confidence": "high",
            }
            continue
        seg = cached_draft.get(corner) or {}
        center_wall = next((w for w in (seg.get("walls") or []) if w.get("label") == target), None)
        quad = None
        if center_wall:
            if center_wall.get("polygon"):
                quad = order_quad_points(center_wall["polygon"])
            elif center_wall.get("mask") and center_wall.get("box_2d"):
                size = image_size(raw[corner])
                polys = wall_polygons({"walls": [center_wall]}, size)
                if polys:
                    w_px, h_px = size
                    norm_pts = [[y / h_px * 1000.0, x / w_px * 1000.0] for x, y in polys[0]["span"]["points"]]
                    quad = order_quad_points(norm_pts)
        walls_out[corner] = {
            "label": target,
            "polygon": quad,
            "source": "gemini" if quad else "none",
            "confirmed": False,
            "confidence": center_wall.get("confidence", "medium") if center_wall else "low",
        }
        warnings.extend(seg.get("warnings") or [])

    report(95, "Preparing editable wall outlines")
    return {
        "walls": walls_out,
        "warnings": warnings,
        "ai_unavailable": False,
        "capture": _capture_response(capture, photos),
    }


def _demo_dimensions():
    """The fixed room size for a demo run, or None when not configured.

    Parsed rather than trusted: a malformed value disables the override
    instead of raising, so a typo in .env degrades into real measurement
    rather than breaking capture entirely.
    """
    raw = (settings.DEMO_CAPTURE_DIMENSIONS or "").strip().lower()
    if not raw:
        return None
    try:
        width, height = (float(part) for part in raw.replace("×", "x").split("x", 1))
    except (TypeError, ValueError):
        logger.warning("DEMO_CAPTURE_DIMENSIONS=%r is not 'WIDTHxDEPTH'; ignoring.", raw)
        return None
    if not (0 < width <= 200 and 0 < height <= 200):
        logger.warning("DEMO_CAPTURE_DIMENSIONS=%r is out of range; ignoring.", raw)
        return None
    logger.warning("Venue capture is returning FIXED demo dimensions %s x %s m for "
                   "estimated-scale captures. Unset DEMO_CAPTURE_DIMENSIONS to "
                   "measure for real.", width, height)
    return (round(width, 2), round(height, 2))


async def _store_result(db, capture, photos, width, height, confidence,
                        diagnostics, reasoning, extra=None):
    """Commit a derived room onto the capture and shape the response.

    Shared by the measured path and the demo override so both write the same
    columns — a capture produced either way is loaded, applied and audited by
    exactly the same code.
    """
    polygon = [[0, 0], [width, 0], [width, height], [0, height]]
    capture.Capture_DerivedWidth = width
    capture.Capture_DerivedHeight = height
    capture.Capture_OverallConfidence = confidence
    capture.Capture_GeneratedPolygon = json.dumps(polygon)
    capture.Capture_Status = "Pending Review"
    capture.Capture_Diagnostics = diagnostics
    await db.commit()
    await db.refresh(capture)

    return {
        "width": width, "height": height, "polygon": polygon,
        "confidence": confidence.lower(),
        "rectangular": True,
        "reasoning": reasoning,
        "warnings": [],
        "measurements": [],
        "analysis": diagnostics.get("analysis"),
        "calibration": diagnostics.get("calibration"),
        "capture": _capture_response(capture, photos),
        **(extra or {}),
    }


def _traced_segmentation(capture):
    """Planner traces in the shape gemini.segment_walls would have returned."""
    out = {}
    existing_diag = _parse_json(getattr(capture, "Capture_Diagnostics", None), {}) or {}
    wall_draft = existing_diag.get("wall_draft") or {}
    for corner, wall in (capture.Capture_ManualWalls or {}).items():
        if corner not in CORNER_ORDER:
            continue
        draft_seg = wall_draft.get(corner) or {}
        out[corner] = {
            "corner": corner,
            # Orientation is left to the geometry: vision.wall_polygons reads it
            # off the outline's edge heights, which beats asking the planner to
            # judge whether they were square-on.
            "walls": [{"label": wall["label"], "orientation": "facing",
                       "polygon": wall["polygon"], "mask": None, "box_2d": None,
                       "confidence": "high", "traced": True,
                       "confirmed": bool(wall.get("confirmed") or (wall.get("measurement") or {}).get("full_wall")),
                       "rectified_metres": (wall.get("measurement") or {}).get("metres")}],
            "doorways": draft_seg.get("doorways") or [],
            "floor_visible": True, "rectangular": True,
            "obstructions": [], "warnings": [], "model": "planner-traced",
        }
    return out


def _wall_overlays(per_corner_walls, sizes):
    """Return compact, photo-relative outlines for the review UI."""
    overlays = {}
    for corner, walls in per_corner_walls.items():
        width, height = sizes[corner]
        overlays[corner] = [
            {
                "label": wall["label"],
                "position": "center" if wall["label"] == CORNER_TARGETS[corner] else "side",
                "source": wall["source"],
                "points": [[round(x / width, 5), round(y / height, 5)]
                           for x, y in wall["span"]["points"]],
            }
            for wall in walls
        ]
    return overlays


class ManualRoomDimensions(BaseModel):
    width: float | None = Field(default=None, ge=MIN_DIMENSION_M, le=MAX_DIMENSION_M)
    depth: float | None = Field(default=None, ge=MIN_DIMENSION_M, le=MAX_DIMENSION_M)


@router.post("/projects/{proj_id}/generate")
async def generate_layout(
    proj_id: int,
    request: Request,
    dimensions: ManualRoomDimensions | None = None,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    from app.billing.quotas import enforce_monthly_quota, record_quota_event

    await get_owned_project(proj_id, current_user.User_ID, db)
    await enforce_monthly_quota(db, current_user, "ai_tokens")
    await enforce_monthly_quota(db, current_user, "venue_captures")
    await record_quota_event(db, current_user.User_ID, "venue_captures", commit=True)
    manual_dimensions = dimensions.model_dump(exclude_none=True) if dimensions else {}
    return await with_capture_progress(
        request, lambda report: _generate_layout(proj_id, db, report, manual_dimensions))


async def _generate_layout(proj_id, db, report, manual_dimensions):
    """Derive room dimensions from the four photos.

    Three steps, in the order the feasibility prototype validated: Gemini
    segments the wall planes, OpenCV traces each segmentation into a polygon,
    and the metres come out of pixel spans times the planner's calibration
    scale. No model is asked for a length at any point.

    Nothing is written to the project — the planner reviews the outline and can
    regenerate or discard it.
    """
    report(1, "Loading wall photos")
    capture = await _get_capture(proj_id, db, create=True, photos_only=True)
    photos = await _photos_for(capture, db)

    missing = [c for c in CORNER_ORDER if c not in photos]
    if missing:
        raise HTTPException(422, f"Add the missing wall photos: {_wall_names(missing)}.")
    if not capture.Capture_RefLengthM:
        raise HTTPException(422, "Set the calibration reference before generating — "
                                 "photographs alone give shape, not size.")

    inputs = _generation_inputs(capture, photos)
    loaded, raw = _load_photos(photos)

    # --- OpenCV: measurable geometry. Runs with or without an API key.
    analysis = analyse_capture(raw)

    # --- DEMO OVERRIDE. Off unless DEMO_CAPTURE_DIMENSIONS is set; see
    # app/config.py for why it must stay off outside a walkthrough. Applies
    # only to the estimated-scale path, so measuring a reference or tracing
    # the walls still returns real numbers. Returns early: there is nothing to
    # segment for, and skipping four model calls is what keeps a demo snappy.
    has_wall_reference = any(
        (wall.get("measurement") or {}).get("metres")
        for wall in (capture.Capture_ManualWalls or {}).values()
    )
    fixed = _demo_dimensions() if not (manual_dimensions or has_wall_reference) else None
    if fixed and capture.Capture_RefEstimated:
        width, height = fixed
        report(95, "Saving the walkthrough layout")
        return await _store_result(
            db, capture, photos, width, height, "Medium",
            {"analysis": analysis, "calibration": calibration_scale(
                capture.Capture_RefLengthM, capture.Capture_RefPixels,
                capture.Capture_RefImageWidth, capture.Capture_RefEstimated),
             # Recorded so the stored capture never claims a measurement that
             # was not taken, whatever the screen showed at the time.
             "demo_override": {
                 "dimensions_m": [width, height],
                 "source": "DEMO_CAPTURE_DIMENSIONS",
                 "note": ("Fixed demo dimensions. These photographs were not "
                          "measured; do not treat this capture as evidence of "
                          "the room's size."),
             }},
            reasoning="Room dimensions supplied for this walkthrough.")
    calibration = calibration_scale(capture.Capture_RefLengthM, capture.Capture_RefPixels,
                                    capture.Capture_RefImageWidth,
                                    capture.Capture_RefEstimated)

    unusable = [c for c, r in analysis["per_corner"].items() if not r["quality"].get("usable")]
    if unusable:
        raise HTTPException(422, {
            "message": f"Retake the photos that did not pass the quality check: {_wall_names(unusable)}.",
            "analysis": analysis,
        })

    # --- Outlines. Planner traces win where they exist; the model fills the
    # rest. With all four traced, no model is called and no key is needed.
    segmentation = _traced_segmentation(capture)
    untraced = [c for c in CORNER_ORDER if c not in segmentation]

    if untraced:
        report(10, "Identifying walls and doorways")
        try:
            segmentation.update(await segment_walls(
                {c: loaded[c] for c in untraced},
                photo_progress(report, len(untraced), "Identifying walls and doorways")))
        except (CaptureUnavailable, CaptureFailed) as exc:
            await write_system_log_standalone(
                severity="error",
                module="Venue Capture",
                event="Capture wall segmentation failed",
                detail=f"Project {proj_id} ({type(exc).__name__})",
            )
            # Unreachable model, but the manual path needs no model at all —
            # so this is a prompt to trace, not a dead end.
            raise HTTPException(503 if isinstance(exc, CaptureUnavailable) else 422, {
                "message": (f"{exc} You can outline the walls yourself instead — "
                            f"{len(untraced)} still to trace: {_wall_names(untraced)}."),
                "trace_required": untraced,
                "analysis": analysis, "calibration": calibration,
            })

    # --- OpenCV: each segmentation traced into a measurable polygon.
    report(90, "Measuring the room and locating doors")
    sizes = {corner: image_size(raw[corner]) for corner in segmentation}
    per_corner_walls = {corner: wall_polygons(seg, sizes[corner])
                        for corner, seg in segmentation.items()}
    wall_overlays = _wall_overlays(per_corner_walls, sizes)

    # A retake can overwrite the same URL while Gemini is working. Publish
    # the outlines only if they still describe the current photos and scale.
    capture = await _get_capture(proj_id, db, photos_only=True, lock=True)
    photos = await _photos_for(capture, db)
    if _generation_inputs(capture, photos) != inputs:
        raise HTTPException(409, "Wall photos or scale changed during analysis. Reload the capture and try again.")

    # --- Arithmetic: pixel spans at the planner's scale. Deterministic.
    estimate = estimate_room(per_corner_walls, calibration, segmentation, manual_dimensions)

    if not estimate["ok"]:
        # A dimension no facing wall could supply is not filled in with an
        # oblique reading — that biases the room small, and a small room asks
        # RA 9514 for fewer exits than the real one needs.
        raise HTTPException(422, {
            "message": (
                f"Could not measure the room's {' or '.join(estimate['missing'])} from "
                f"these photographs. " + (estimate["warnings"][0] if estimate["warnings"] else "")
            ).strip(),
            "analysis": analysis, "calibration": calibration, "estimate": estimate,
            "wall_overlays": wall_overlays,
        })

    doors, door_review_walls = locate_doorways(
        segmentation, per_corner_walls, sizes, estimate["width_m"], estimate["depth_m"])
    report(95, "Saving the layout for review")
    return await _store_result(
        db, capture, photos, estimate["width_m"], estimate["depth_m"],
        _confidence(estimate["confidence"]),
        {"analysis": analysis, "calibration": calibration, "estimate": estimate,
         "wall_overlays": wall_overlays, "doors": doors, "door_review_walls": door_review_walls,
         "segmentation": {c: {k: v for k, v in seg.items() if k not in ("walls", "doorways")}
                          for c, seg in segmentation.items()}},
        reasoning=estimate["method"],
        extra={
            "confidence": estimate["confidence"],
            "rectangular": estimate["rectangular"],
            "warnings": estimate["warnings"],
            "dimensions": estimate["dimensions"],
            "measurements": estimate["measurements"],
            "doors": doors,
            "door_review_walls": door_review_walls,
        })


@router.post("/projects/{proj_id}/apply")
async def apply_capture(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Commit the derived outline to the project's blueprint.

    Separate from generate so nothing overwrites a planner's geometry until
    they have looked at the outline and accepted it.
    """
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    capture = await _get_capture(proj_id, db, photos_only=True, lock=True)
    if capture is None or not capture.Capture_DerivedWidth:
        raise HTTPException(422, "Generate a layout before applying it.")

    width = float(capture.Capture_DerivedWidth)
    height = float(capture.Capture_DerivedHeight)
    custom = dict(_parse_json(project.Proj_CustomDimensions, {}) or {})
    provenance = custom.get("capture_provenance")
    boundary = _parse_json(custom.get("boundary"), {}) or {}
    if (custom.get("floorplan") or boundary.get("kind") == "polygon"
            or isinstance(provenance, dict) and provenance.get("kind") == "blueprint"):
        # Accepting a room-photo replacement must not retain the previous
        # blueprint's concave boundary or fixed obstacles at unrelated sizes.
        custom.update(boundary={"kind": "rectangular"}, columns=[], partitions=[], windows=[], doors=[])
        custom.pop('floorplan',None)
        custom.pop('format',None)
    diagnostics = _parse_json(getattr(capture, "Capture_Diagnostics", None), {}) or {}
    custom["doors"] = apply_doorways(custom, diagnostics.get("doors", []))
    custom["boundary"] = {"kind": "rectangular"}
    custom["width"] = width
    custom["height"] = height
    custom["capture_provenance"] = {"kind": "photos", "capture_id": capture.Capture_ID}
    manual_dimensions = (diagnostics.get("estimate") or {}).get("manual_dimensions")
    if manual_dimensions:
        custom["capture_provenance"]["manual_dimensions"] = manual_dimensions
    project.Proj_CustomDimensions = custom
    project.Proj_SafetyScore=None
    project.Proj_LastCheckedAt=None
    # "Confirmed" is the KB's term for a capture the planner has accepted.
    capture.Capture_Status = "Confirmed"
    await db.commit()

    write_field_log("server_apply_capture", {
        "proj_id": proj_id,
        "user_id": current_user.User_ID,
        "width": width,
        "height": height,
        "confidence": capture.Capture_OverallConfidence,
    })

    return {"width": width, "height": height,
            "confidence": capture.Capture_OverallConfidence,
            "message": f"Venue set to {width} m x {height} m from the capture."}


class ClientLogPayload(BaseModel):
    trigger: Literal["auto_error", "manual"] = "manual"
    context: dict = Field(default_factory=dict)
    entries: list[dict] = Field(default_factory=list)


@router.post("/client-logs")
async def ingest_client_logs(
    body: ClientLogPayload,
    current_user: User = Depends(get_current_user),
):
    """Receive mobile capture diagnostic logs wirelessly and save to backend/logs/mobile-field.jsonl."""
    entries = body.entries[-200:]
    write_field_log(
        "mobile_client",
        {
            "user_id": current_user.User_ID,
            "trigger": body.trigger,
            "context": body.context,
            "entry_count": len(entries),
            "entries": entries,
        },
    )
    return {"saved": len(entries)}
