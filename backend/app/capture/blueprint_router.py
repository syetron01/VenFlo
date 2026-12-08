"""Planner-only, project-owned blueprint drafts. AI never writes active geometry."""
import copy
import hashlib
import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import require_premium
from app.capture import blueprint as bp, storage
from app.capture.blueprint_quality import assess_blueprint
from app.capture.gemini import MODEL, CaptureFailed, CaptureUnavailable, extract_blueprint, generate_blueprint_layout,repair_blueprint_layout
from app.system_log import write_system_log_standalone
from app.capture.router import _capture_response, _get_capture, _photos_for
from app.capture.session_state import reset_capture
from app.models import Asset, AssetPlacement, User, VenueCapture
from app.ownership import get_owned_project
from app.venue_geometry import structural_floor
from database import get_db

router = APIRouter(prefix="/capture/projects/{proj_id}", tags=["blueprint-capture"])


def planner(current_user: User = Depends(require_premium)):
    if current_user.User_Type != "planner":
        raise HTTPException(403, "Blueprint capture is available to planners only.")
    return current_user


async def locked(proj_id, user, db):
    project = await get_owned_project(proj_id, user.User_ID, db)
    capture = (await db.execute(select(VenueCapture).where(VenueCapture.Proj_ID == proj_id)
                               .order_by(VenueCapture.Capture_ID.desc()).limit(1)
                               .with_for_update().execution_options(populate_existing=True))).scalars().first()
    if capture is None:
        raise HTTPException(409, "Open the capture screen before editing a blueprint.")
    return project, capture


def draft_for(capture, revision):
    if capture.Capture_InputKind != "blueprint":
        raise HTTPException(409, "Choose Blueprint photo / image first.")
    draft = copy.deepcopy(capture.Capture_BlueprintDraft or {"format": 1, "revision": 0})
    if isinstance(revision, bool) or not isinstance(revision, int):
        raise HTTPException(422, "Reload the capture screen to obtain its saved revision.")
    if draft["revision"] != revision:
        raise HTTPException(409, "This blueprint changed in another request. Reload the saved draft and try again.")
    return draft


def save(capture, draft):
    draft["revision"] += 1
    draft["reviewed"] = False
    draft.pop("accepted_revision", None)
    if draft.get("geometry"):
        g=draft["geometry"]
        draft["usable_area_m2"]=round(structural_floor(g["width"],g["height"],g["boundary"],g["columns"],g["partitions"]).area,2)
    else:
        draft.pop("usable_area_m2",None)
    capture.Capture_BlueprintDraft = draft
    capture.Capture_Status = "Pending Review"
    return draft


def invalid(exc):
    raise HTTPException(422, str(exc)) from None


def reviewed_source_evidence(draft):
    evidence = copy.deepcopy(draft.get("source_evidence") or (draft.get("quality") or {}).get("evidence") or {})
    excluded = {entry["index"] for entry in draft.get("evidence_exclusions", [])}
    if isinstance(evidence.get("rooms"), list):
        evidence["rooms"] = [room for index, room in enumerate(evidence["rooms"]) if index not in excluded]
    return evidence


def write_image(proj_id, image):
    data = bp.encode_image(image)
    digest = hashlib.sha256(data).hexdigest()
    return storage.save(proj_id, f"blueprint-{digest}", "image/png", data), digest


@router.put("/source")
async def choose_source(proj_id: int, body: dict, user: User = Depends(planner), db: AsyncSession = Depends(get_db)):
    await get_owned_project(proj_id, user.User_ID, db)
    await _get_capture(proj_id, db, create=True)
    _, capture = await locked(proj_id, user, db)
    kind = body.get("kind")
    if kind not in ("photos", "blueprint"):
        raise HTTPException(422, "Choose Venue photos or Blueprint photo / image.")
    current = getattr(capture, "Capture_InputKind", "photos")
    if kind != current:
        if not body.get("discard") and ((capture.Capture_BlueprintDraft or {}).get("image_url") or await _photos_for(capture, db)):
            raise HTTPException(409, "Confirm discarding the current capture draft before changing its source.")
        old_revision = (capture.Capture_BlueprintDraft or {}).get("revision", 0)
        reset_capture(capture)
        capture.Capture_InputKind = kind
        # Keep a revision tombstone even in photo mode. Otherwise switching away
        # and back can recycle an old revision while an AI request is in flight.
        capture.Capture_BlueprintDraft = {"format": 1, "revision": old_revision+1}
        # Explicit discard clears draft photo rows, not the applied project plan.
        from sqlalchemy import delete
        from app.models import CapturedPhoto
        await db.execute(delete(CapturedPhoto).where(CapturedPhoto.Capture_ID == capture.Capture_ID))
        await db.commit()
    return _capture_response(capture, await _photos_for(capture, db))


@router.post("/blueprint/image")
async def upload_image(proj_id: int, file: UploadFile = File(...), revision: int = Form(...),
                       source_kind: str = Form("auto"), user: User = Depends(planner), db: AsyncSession = Depends(get_db)):
    _, capture = await locked(proj_id, user, db)
    previous = draft_for(capture, revision)
    if source_kind not in ("auto", "flat", "photo"):
        raise HTTPException(422, "Unsupported blueprint source kind.")
    data = await file.read(storage.MAX_BYTES+1)
    try:
        storage.validate(file.content_type, len(data))
        image = bp.decode_image(data)
        url, digest = write_image(proj_id, image)
        original_digest = hashlib.sha256(data).hexdigest()
        original_url = storage.save(proj_id, f"blueprint-original-{original_digest}", file.content_type, data)
    except ValueError as exc: invalid(exc)
    h, w = image.shape[:2]
    draft = {"format": 1, "revision": previous["revision"], "image_url": url, "original_url": original_url, "original_digest":original_digest,
             "digest": digest, "width": w, "height": h, "source_kind": source_kind, "transforms": []}
    save(capture, draft)
    await db.commit()
    return draft


@router.put("/blueprint/prepare")
async def prepare(proj_id: int, body: dict, user: User = Depends(planner), db: AsyncSession = Depends(get_db)):
    _, capture = await locked(proj_id, user, db)
    draft = draft_for(capture, body.get("revision"))
    if not draft.get("image_url"):
        raise HTTPException(422, "Upload a blueprint image first.")
    try:
        data = storage.read(draft["image_url"])
        if data is None: raise ValueError("Source image is missing. Upload it again.")
        image, transform = bp.prepare_image(bp.decode_image(data, resize=False), crop=body.get("crop"), rotation=body.get("rotation",0),
                                            corners=body.get("corners"), aspect=body.get("aspect"))
        url, digest = write_image(proj_id, image)
    except (ValueError, TypeError) as exc: invalid(exc)
    h, w = image.shape[:2]
    draft = {"format": 1, "revision": draft["revision"], "original_url": draft["original_url"],
             "original_digest":draft.get("original_digest"),
             "image_url": url, "digest": digest, "width": w, "height": h, "source_kind": draft["source_kind"],
             "rectified": draft.get("rectified",False) or bool(body.get("corners")),
             "transforms": [*draft.get("transforms",[]), transform]}
    save(capture, draft)
    await db.commit()
    return draft


@router.post("/blueprint/analyze")
async def analyze(proj_id: int, body: dict, user: User = Depends(planner), db: AsyncSession = Depends(get_db)):
    _, capture = await locked(proj_id, user, db)
    draft = draft_for(capture, body.get("revision"))
    if not draft.get("image_url"):
        raise HTTPException(422, "Upload a blueprint image first.")
    revision = draft["revision"]
    data = storage.read(draft["image_url"])
    if data is None: raise HTTPException(422, "Source image is missing. Upload it again.")
    # Release the row lock during network work, then reject stale completions.
    await db.commit()
    try:
        raw = await extract_blueprint(data)
        drawing, dimensions, issues = bp.clean_detection(raw, draft["width"], draft["height"])
    except CaptureUnavailable:
        await write_system_log_standalone(
            severity="error",
            module="Venue Capture",
            event="Blueprint AI unavailable (503)",
            detail=f"Project {proj_id}",
            subject=user.User_ID,
        )
        raise HTTPException(503, "Blueprint AI is unavailable. Retry later or trace this image manually.") from None
    except CaptureFailed:
        await write_system_log_standalone(
            severity="error",
            module="Venue Capture",
            event="Blueprint analysis failed (502)",
            detail=f"Project {proj_id}",
            subject=user.User_ID,
        )
        raise HTTPException(502, "Blueprint analysis failed. Retry or trace this image manually.") from None
    except (ValueError, KeyError, TypeError, IndexError) as exc:
        if isinstance(exc, ValueError): invalid(exc)
        raise HTTPException(422, "AI returned incomplete drawing data. Retry or trace it manually.") from None
    _, capture = await locked(proj_id, user, db)
    draft = draft_for(capture, revision)
    for key in ("geometry", "calibration", "origin"): draft.pop(key, None)
    draft.update(drawing=drawing, dimensions=dimensions, issues=issues, perspective_detected=raw.get("perspective_distorted") is True,
                 analysis={"model": MODEL, "prompt_version": 1, "digest": draft["digest"]})
    save(capture, draft)
    await db.commit()
    return draft


async def _catalog_assets(db):
    try:
        rows = (await db.execute(select(Asset))).scalars().all()
        return list(rows)
    except Exception:
        return []


@router.post("/blueprint/generate")
async def generate(proj_id: int, body: dict, user: User = Depends(planner), db: AsyncSession = Depends(get_db)):
    from app.billing.quotas import enforce_monthly_quota, record_quota_event

    _, capture = await locked(proj_id,user,db)
    await enforce_monthly_quota(db, user, "ai_tokens")
    await enforce_monthly_quota(db, user, "blueprint_generations")
    draft = draft_for(capture,body.get("revision"))
    data = storage.read(draft.get("image_url","")) if draft.get("image_url") else None
    if not data: raise HTTPException(422,"Upload a blueprint image first.")
    revision = draft["revision"]
    await record_quota_event(db, user.User_ID, "blueprint_generations", commit=False)
    await db.commit()
    try:
        result = await generate_blueprint_layout(data)
        if not isinstance(result,dict) or not isinstance(result.get("geometry"),dict):
            raise ValueError("Gemini could not identify a floor plan. Upload a clearer blueprint and try again.")
        initial_result = copy.deepcopy(result)
        source_evidence = initial_result.get("source_evidence")
        try:geometry = bp.validate_geometry(result["geometry"])
        except ValueError as validation_error:
            original_basis=result.get('scale_basis','estimated');original_notes=result.get('notes',[])
            result=await repair_blueprint_layout(data,{key: value for key, value in result.items()
                                                       if key != "source_evidence"},str(validation_error))
            if not isinstance(result,dict) or not isinstance(result.get('geometry'),dict):raise ValueError('The blueprint topology could not be corrected. Try a clearer plan.')
            try:
                geometry=bp.validate_geometry(result['geometry'])
            except ValueError:
                try:
                    geometry=bp.validate_geometry(bp.sanitize_ai_geometry(result['geometry']))
                except ValueError:
                    geometry=bp.validate_geometry(bp.sanitize_ai_geometry(initial_result['geometry']))
            if original_basis!='drawing_dimensions':result['scale_basis']='estimated'
            if isinstance(original_notes,list) and isinstance(result.get('notes',[]),list):result['notes']=list(dict.fromkeys(str(note) for note in original_notes+result.get('notes',[])))
        basis = result.get("scale_basis")
        if basis not in ("drawing_dimensions","estimated"): basis = "estimated"
        notes = result.get("notes",[])
        if not isinstance(notes,list): raise ValueError("Gemini returned incomplete review notes. Try again.")
        notes = [str(note)[:500] for note in notes[:30]]
        raw_assets = result.get("detected_assets")
        if not isinstance(raw_assets, list) or not raw_assets:
            raw_assets = initial_result.get("detected_assets") or []
        detected_assets = bp.sanitize_detected_assets(raw_assets, geometry["width"], geometry["height"])
    except CaptureUnavailable:
        await write_system_log_standalone(
            severity="error",
            module="Venue Capture",
            event="Blueprint geometry AI unavailable (503)",
            detail=f"Project {proj_id}",
            subject=user.User_ID,
        )
        raise HTTPException(503,"Gemini is unavailable. Please try again shortly.") from None
    except CaptureFailed:
        await write_system_log_standalone(
            severity="error",
            module="Venue Capture",
            event="Blueprint geometry analysis failed (502)",
            detail=f"Project {proj_id}",
            subject=user.User_ID,
        )
        raise HTTPException(502,"Gemini could not analyze this image. Retry or upload a clearer blueprint.") from None
    except (ValueError,TypeError,KeyError) as exc:
        if isinstance(exc,ValueError): invalid(exc)
        raise HTTPException(422,"Gemini returned an incomplete floor plan. Please try again.") from None
    _,capture = await locked(proj_id,user,db)
    draft = draft_for(capture,revision)
    for key in ("drawing","calibration","origin","dimensions"): draft.pop(key,None)
    catalog = await _catalog_assets(db)
    detected_assets = bp.match_detected_assets_to_catalog(detected_assets, catalog)
    usable_area = structural_floor(geometry["width"], geometry["height"],
                                   geometry["boundary"], geometry["columns"], geometry["partitions"]).area
    quality = assess_blueprint(geometry, source_evidence, usable_area, data)
    draft.update(geometry=geometry,scale_basis=basis,issues=notes,quality=quality,
                 detected_assets=detected_assets,
                 source_evidence=quality["evidence"],evidence_exclusions=[],
                 analysis={"model":MODEL,"prompt_version":5,"quality_version":1,"digest":draft["digest"]})
    save(capture,draft)
    await db.commit()
    return draft


@router.put("/blueprint/draft")
async def edit_draft(proj_id: int, body: dict, user: User = Depends(planner), db: AsyncSession = Depends(get_db)):
    _, capture = await locked(proj_id, user, db)
    draft = draft_for(capture, body.get("revision"))
    if not draft.get("image_url"): raise HTTPException(422, "Upload a blueprint image first.")
    try:
        if "outline" in body:
            points = body["outline"]
            if not isinstance(points,list) or not 3 <= len(points) <= 64: raise ValueError("Trace between 3 and 64 outline corners.")
            # Explicit manual tracing replaces detections; no uncertain objects
            # are silently carried over from a previous AI interpretation.
            draft["drawing"] = {"outline": [bp.point(p,draft["width"],draft["height"]) for p in points],
                                "doors": [], "windows": [], "columns": [], "partitions": []}
            draft["issues"] = ["Manually traced outline: add and verify doors, columns and partitions in Edit structure."]
            for key in ("geometry","calibration","origin","analysis","dimensions"): draft.pop(key,None)
        if "references" in body:
            if not draft.get("drawing"): raise ValueError("Detect or trace the hall outline first.")
            calibration = bp.calibrate(draft,body["references"])
            geometry, origin = bp.to_geometry(draft["drawing"],calibration)
            draft.update(calibration=calibration, geometry=geometry, origin=origin)
        if "geometry" in body:
            if not draft.get("calibration") and not draft.get("quality") and not draft.get("geometry"):
                raise ValueError("Confirm scale before editing metre dimensions.")
            draft["geometry"] = bp.validate_geometry(body["geometry"])
            if draft.get("calibration"):
                draft["drawing"] = bp.from_geometry(draft["geometry"],draft["origin"],draft["calibration"])
            draft["manually_adjusted"] = True
        if "detected_assets" in body:
            if not isinstance(body["detected_assets"], list):
                raise ValueError("Detected assets must be a list.")
            g = draft.get("geometry") or {}
            w = g.get("width", 20.0)
            h = g.get("height", 15.0)
            cleaned_assets = bp.sanitize_detected_assets(body["detected_assets"], w, h)
            catalog = await _catalog_assets(db)
            draft["detected_assets"] = bp.match_detected_assets_to_catalog(cleaned_assets, catalog)
            draft["manually_adjusted"] = True
        if "evidence_exclusions" in body:
            rooms = (draft.get("source_evidence") or {}).get("rooms") or []
            supplied = body["evidence_exclusions"]
            if not draft.get("quality") or not isinstance(supplied, list):
                raise ValueError("Source labels can only be corrected on a generated draft.")
            cleaned = []
            for entry in supplied:
                if not isinstance(entry, dict) or isinstance(entry.get("index"), bool) or not isinstance(entry.get("index"), int) or not 0 <= entry["index"] < len(rooms):
                    raise ValueError("Choose an existing source label to correct.")
                reason = str(entry.get("reason") or "").strip()
                if len(reason) < 10 or len(reason) > 500:
                    raise ValueError("Explain why this detected label is not a room (10–500 characters).")
                if entry["index"] in {item["index"] for item in cleaned}:
                    raise ValueError("Each source label can be corrected once.")
                cleaned.append({"index": entry["index"], "reason": reason})
            draft["evidence_exclusions"] = cleaned
        if draft.get("quality") and ("geometry" in body or "evidence_exclusions" in body):
            g = draft["geometry"]
            usable = structural_floor(g["width"],g["height"],g["boundary"],g["columns"],g["partitions"]).area
            image_data = storage.read(draft.get("image_url", "")) if draft.get("image_url") else None
            draft["quality"] = assess_blueprint(g, reviewed_source_evidence(draft), usable, image_data)
        if body.get("clear_calibration"):
            for key in ("geometry","calibration","origin"): draft.pop(key,None)
        if body.get("reviewed"):
            if not draft.get("calibration"): raise ValueError("Confirm scale first.")
            draft["geometry"] = bp.validate_geometry(draft.get("geometry"))
            if not body.get("issues_acknowledged"): raise ValueError("Confirm that you reviewed the detection notes and opening roles.")
    except (ValueError, TypeError, KeyError) as exc:
        if isinstance(exc, ValueError): invalid(exc)
        raise HTTPException(422,"The draft is incomplete. Check the outline and measurements.") from None
    save(capture, draft)
    if body.get("reviewed"):
        draft["reviewed"] = True
        draft["reviewed_revision"] = draft["revision"]
        capture.Capture_BlueprintDraft = dict(draft)
    await db.commit()
    return draft


@router.post("/blueprint/apply")
async def apply(proj_id: int, body: dict, user: User = Depends(planner), db: AsyncSession = Depends(get_db)):
    project, capture = await locked(proj_id, user, db)
    draft = draft_for(capture, body.get("revision"))
    if body.get("approve") is True:
        draft["reviewed"] = True
        draft["reviewed_revision"] = draft["revision"]
    if not draft.get("reviewed") or draft.get("reviewed_revision") != draft["revision"]:
        raise HTTPException(422, "Review the current geometry, measurements and opening roles before applying.")
    try: geometry = bp.validate_geometry(draft.get("geometry"))
    except ValueError as exc: invalid(exc)
    if geometry.get('floorplan'):
        # The model never chooses a private media URL. Keep the server-owned
        # source only in the editable graph; public drawing metadata excludes it.
        reference = geometry['floorplan'].get('reference') or {}
        geometry['floorplan']['reference']={**{key: reference.get(key, default) for key, default in (
            ('x', 0), ('y', 0), ('width', geometry['width']),
            ('height', geometry['height']), ('rotation', 0))}, 'url': draft['image_url']}
    old = project.Proj_CustomDimensions
    if isinstance(old,str):
        try: old=json.loads(old)
        except ValueError: old={}
    old=dict(old) if isinstance(old,dict) else {}
    # A legacy/polygon replacement must not leave an authoritative older wall
    # graph behind; otherwise readers recompile that graph over the new image.
    if not geometry.get('floorplan'):old.pop('floorplan',None)
    # Explicit structural keys replace the old room, including empty opening
    # lists. Never invent generic exits or retain stale template structures.
    project.Proj_CustomDimensions = {**(old if isinstance(old,dict) else {}), **geometry,
                                     "capture_provenance": {"kind":"blueprint", "capture_id":capture.Capture_ID,
                                                            "revision":draft["revision"], "digest":draft["digest"],
                                                            "scale_basis":draft.get("scale_basis","confirmed_reference"),
                                                            "evidence_exclusions":draft.get("evidence_exclusions",[])}}
    placed_assets_count = 0
    raw_detected = draft.get("detected_assets") or []
    if body.get("apply_assets", True) is not False and raw_detected:
        catalog = await _catalog_assets(db)
        matched = bp.match_detected_assets_to_catalog(
            bp.sanitize_detected_assets(raw_detected, geometry["width"], geometry["height"]),
            catalog,
        )
        valid_to_place = [item for item in matched if item.get("asset_id") is not None]
        if valid_to_place:
            await db.execute(delete(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id))
            placements = []
            for item in valid_to_place:
                aw = float(item.get("width") or 1.0)
                ah = float(item.get("height") or 1.0)
                px = max(0.0, min(float(geometry["width"]) - aw, round(float(item["x"]) - aw / 2.0, 3)))
                py = max(0.0, min(float(geometry["height"]) - ah, round(float(item["y"]) - ah / 2.0, 3)))
                placements.append(AssetPlacement(
                    Proj_ID=proj_id,
                    Asset_ID=int(item["asset_id"]),
                    AsstP_X=max(0.0, px),
                    AsstP_Y=max(0.0, py),
                    AsstP_Rotation=int(item.get("rotation") or 0) % 360,
                    AsstP_Width=aw,
                    AsstP_Height=ah,
                    AsstP_Label=str(item.get("label") or item.get("asset_name") or "Detected Asset")[:150],
                ))
            db.add_all(placements)
            placed_assets_count = len(placements)
    draft["accepted_revision"] = draft["revision"]
    project.Proj_SafetyScore=None
    project.Proj_LastCheckedAt=None
    capture.Capture_BlueprintDraft = draft
    capture.Capture_Status = "Confirmed"
    await db.commit()
    return {"geometry":geometry,"placed_assets_count":placed_assets_count,"message":"Reviewed blueprint floor plan applied to this project."}
