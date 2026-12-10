"""Layout Assistant endpoints — chat over the heuristic constraint solver.

Prefix: /assistant

The AI-Assisted project flow (KB `22-chapter3-storyboard.md`) ends with a
proposed layout the planner is expected to refine. Until now the only way to
refine it was to open the editor and drag things. This is the conversational
half: "add four tables near the stage", "move the buffet off the exit wall",
"how many people can this room legally hold", as well as multi-turn event
planning ("Hello" -> "Add some assets" -> "A board meeting with multiple
officials" -> "12" -> preview -> "Looks good, apply it").

THE DIVISION OF LABOUR
----------------------
    conversation  app/assistant/conversation.py       session facts & turn flow
    language      app/assistant/intent.py + llm.py    what was asked for
    geometry      app/assistant/executor.py           where that can legally go
    verdict       app/compliance/router.py            whether the result passes

Every write goes through the same predicates the rule engine measures with,
and every response carries the engine's fresh verdict on the layout it just
produced. The assistant therefore cannot introduce a violation without saying
so in the same breath — and if a request has no legal answer, it reports that
instead of placing something illegal.

Every change is reversible: the response carries `undo`, the exact inverse of
what was applied, in the same vocabulary auto-resolve uses.
"""

import asyncio
import logging
import re
import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.assistant import conversation, executor, llm
from app.assistant.intent import (DEFAULT_DOOR_WIDTH, MAX_BRIEF_COMMANDS,
                                  ROOM_MAX_M, ROOM_MIN_M, _distribute,
                                  coerce, coerce_all, dynamic_spec_for_asset,
                                  parse_command, parse_requests,
                                  seats_for_asset)
from app.auth.middleware import require_premium
from app.canvas.router import _placement_to_response
from app.compliance.router import (_evaluate, _load_engine_inputs, _parse_json,
                                   _persist_check)
from app.models import (Asset, AssetPlacement, FlowAnalyticsReport,
                        SimulationRun, User)
from app.ownership import get_owned_project
from app.schemas import (AssistantBriefRequest, AssistantChatRequest,
                         AssistantUndoRequest)
from database import get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/assistant", tags=["assistant"])


async def _assets_by_name(db):
    rows = await db.execute(select(Asset))
    return {a.Asset_Name: (a.Asset_ID, float(a.Asset_Width), float(a.Asset_Length),
                           a.Asset_Category)
            for a in rows.scalars().all()}


async def _placements(proj_id, db):
    rows = await db.execute(
        select(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id)
        .order_by(AssetPlacement.AsstP_ID))
    return [_placement_to_response(p) for p in rows.scalars().all()]


def _venue(inputs, defined=True):
    """The room's geometry, or None when the project has not got one yet.

    `_load_engine_inputs` falls back to a 20 × 15 m room so the compliance
    engine always has something to measure. That default is a placeholder, not
    a measurement, so it is never handed to the planner as though it were their
    venue — the panel shows its "describe your room" state instead.
    """
    if not defined:
        return None
    return {"width": inputs["width"], "height": inputs["height"],
            "doors": inputs["doors"], "windows": inputs["windows"],
            # Additive: structural template data so the assistant can describe
            # columns/boundary and say where the geometry came from.
            "columns": list(inputs.get("columns") or []),
            "partitions": list(inputs.get("partitions") or []),
            "boundary": inputs.get("boundary") or {"kind": "rectangular"},
            "geometry_source": inputs.get("geometry_source", "default"),
            "geometry_limitations": list(inputs.get("geometry_limitations") or [])}


# The workflow screens the panel floats over. A `screen` outside this set is
# ignored rather than refused — it only picks starter prompts, and a stale
# client must not lose the ability to chat over a cosmetic field.
SCREENS = ("layout", "compliance", "simulation", "flow")


def _read_intents(message, proposed, fallbacks, assets_by_name=None):
    """Use the model's validated reading without turning a vague request into a guess."""
    intents = coerce_all(proposed, fallbacks, assets_by_name=assets_by_name) if proposed else fallbacks
    if (len(fallbacks) == 1 and fallbacks[0]["action"] == "add"
            and not fallbacks[0]["asset"]
            and re.search(r"\b(?:assets?|furniture|things?)\b", message, re.I)):
        # A model may select a valid library asset even when the planner has
        # named none. Ask what they want instead of proposing arbitrary chairs.
        return fallbacks, "keywords"
    protected_actions = {"rearrange", "fix_violations", "rotate", "resize", "rename", "configure", "duplicate", "replace", "edit_room"}
    if any(f["action"] in protected_actions for f in fallbacks) and not any(
        s["action"] in protected_actions for s in intents
    ):
        # Never let the model downgrade a clear deterministic editor command into
        # an asset-less `add` or `unknown`.
        return fallbacks, "keywords"
    model_used = bool(proposed and any(
        step is not fallbacks[i] if i < len(fallbacks)
        else step.get("action") != "unknown"
        for i, step in enumerate(intents)))
    return intents, "gemini" if model_used else "keywords"


async def _latest_simulation(proj_id, db):
    """The project's most recent simulation run, or None.

    Joined to its flow report rather than left-joined on purpose: a run whose
    report was never written has no metrics to quote, and naming a run the
    assistant can then say nothing about is worse than saying there is none.
    Ordering mirrors `app/simulation/router.py`'s own latest-run query.

    Old database rows used travel time as RSET and an area formula as ASET.
    Neither is a full safety measurement, so these fields remain unmeasured.
    """
    row = (await db.execute(
        select(SimulationRun, FlowAnalyticsReport)
        .join(FlowAnalyticsReport, FlowAnalyticsReport.Sim_ID == SimulationRun.Sim_ID)
        .where(SimulationRun.Proj_ID == proj_id)
        .order_by(SimulationRun.Sim_RunAt.desc())
        .limit(1))).first()
    if row is None:
        return None

    run, far = row
    return {
        "event_phase": run.Sim_EventPhase,
        "run_at": run.Sim_RunAt.isoformat() if run.Sim_RunAt else None,
        "rset_s": None,
        "aset_s": None,
        "evac_margin_s": None,
        "avg_time_to_zone_s": far.Far_AvgTimeToZone,
        "max_crowd_count": far.Far_MaxCrowdCount,
        "crowd_reach_percent": far.Far_CrowdReachPercent,
        "nearest_exit_dist_m": far.Far_NearestExitDist,
        "bottleneck": far.Far_Bottleneck,
    }


def _blocked_on_room(action, room_defined):
    """Whether an instruction has to wait for a room to exist first.

    `set_room` never waits, and that exemption is load-bearing: it is the
    instruction that creates the room, so making it wait for one stops the room
    from ever existing and answers a planner describing their venue by asking
    them to describe their venue. That is exactly what happened when the
    multi-instruction loop was added, because nothing tested it.
    """
    return not room_defined and action != "set_room"


def _room_defined(project, inputs=None):
    """Has this project got a room the planner is actually working in?

    Three ways to have one: a venue template, dimensions stored on the project
    (which the Layout Editor writes as soon as it draws a room, and `set_room`
    writes when the planner describes one), or assets already placed.

    That last one matters. Everything else in the product — the compliance
    engine, the solver, the simulation — falls back to a 20 × 15 m room and
    gets on with it, so a layout can be built, scored and simulated without
    anything ever being written to `Proj_CustomDimensions`. The assistant used
    to be the only component that refused, telling a planner looking at a
    populated floor plan to describe the room first. If there are assets in it,
    there is a room.
    """
    custom = _parse_json(project.Proj_CustomDimensions, None) or {}
    if bool(project.Vntyp_ID) or bool(custom.get("width") and custom.get("height")):
        return True
    return bool(inputs and inputs.get("placements"))


def _nearest_door_tag(placement, doors, width, height):
    """Semantic proximity tag to the nearest door, without exposing coordinates."""
    if not doors:
        return None
    px = placement.get("x", 0) + placement.get("w", 0) / 2
    py = placement.get("y", 0) + placement.get("h", 0) / 2
    best = None
    for d in doors:
        dx_pt, dy_pt = executor._door_center(d, width, height)
        dist = ((dx_pt - px) ** 2 + (dy_pt - py) ** 2) ** 0.5
        if dist <= 2.5 and (best is None or dist < best[0]):
            best = (dist, str(d.get("type", "door")).lower())
    return f"near_{best[1]}" if best else None


def _model_context(inputs, summary, focus, room_defined=True, screen=None,
                   violations=None, selected_placement_id=None, session=None, assets=None):
    """The room, in the terms the intent parser is allowed to reason about.

    Deliberately has no coordinates in it beyond the room's own size: the model
    is choosing between "near the stage" and "against the left wall", not
    picking a spot.
    """
    inventory = {}
    placed_items = []
    selected_asset = None
    doors = inputs.get("doors") or []
    for p in inputs["placements"]:
        inventory[p.get("name", "Unknown")] = inventory.get(p.get("name", "Unknown"), 0) + 1
        cfg = p.get("config") if isinstance(p.get("config"), dict) else None
        is_dyn = bool(dynamic_spec_for_asset(name=p.get("name"), category=p.get("category"), artwork_key=p.get("artwork_key")) or cfg)
        if len(placed_items) < 30:
            item_info = {
                "label": p.get("label"),
                "name": p.get("name"),
                "x_m": round(float(p.get("x", 0.0)), 2),
                "y_m": round(float(p.get("y", 0.0)), 2),
                "w_m": round(float(p.get("w", 0.0)), 2),
                "h_m": round(float(p.get("h", 0.0)), 2),
                "rotation_deg": int(p.get("rotation") or 0),
            }
            door_tag = _nearest_door_tag(p, doors, inputs.get("width", 20.0), inputs.get("height", 15.0))
            if door_tag:
                item_info["proximity"] = door_tag
            if is_dyn and cfg is not None:
                item_info["dynamic"] = True
                item_info["chairs"] = cfg.get("chairs", 0)
                if cfg.get("headChairs"):
                    item_info["head_chairs"] = True
            placed_items.append(item_info)
        if selected_placement_id is not None and p.get("id") == selected_placement_id:
            selected_asset = {
                "id": p.get("id"),
                "label": p.get("label"),
                "name": p.get("name"),
                "x_m": round(float(p.get("x", 0.0)), 2),
                "y_m": round(float(p.get("y", 0.0)), 2),
                "w_m": round(float(p.get("w", 0.0)), 2),
                "h_m": round(float(p.get("h", 0.0)), 2),
                "rotation_deg": int(p.get("rotation") or 0),
            }
            if is_dyn and cfg is not None:
                selected_asset["dynamic"] = True
                selected_asset["chairs"] = cfg.get("chairs", 0)

    dynamic_library_assets = []
    for name, meta in (assets or {}).items():
        cat = meta[3] if isinstance(meta, (tuple, list)) and len(meta) >= 4 else None
        spec = dynamic_spec_for_asset(name=name, category=cat)
        if spec:
            dynamic_library_assets.append({
                "name": name,
                "kind": spec["kind"],
                "max_chairs": spec["max_chairs"],
                "supports_head_chairs": spec["supports_head_chairs"],
            })

    last_asset = ((session or {}).get("preferences") or {}).get("last_asset")
    if not room_defined:
        # Told plainly, so the model asks for the room instead of reasoning
        # about the engine's placeholder as if the planner had given it.
        return {"room_size_m": None,
                "room_is_not_defined_yet": True,
                "planned_guests": inputs.get("occupancy") or 0,
                "placed_now": inventory,
                "dynamic_library_assets": dynamic_library_assets,
                "last_asset": last_asset,
                "planner_is_looking_at": screen,
                "planner_clicked_a_spot": bool(focus)}
    active_violations = [
        {
            "severity": v.get("Vltn_Severity"),
            "description": str(v.get("Vltn_Description") or "")[:180],
        }
        for v in (violations or [])[:8]
    ]
    seating_info = executor.seating(inputs)
    doors_summary = [
        {
            "type": str(d.get("type", "door")).lower(),
            "wall": d.get("wall"),
            "position_m": round(float(d.get("position") or 0.0), 2),
            "width_m": round(float(d.get("width") or 0.0), 2),
        }
        for d in doors[:10]
    ]
    return {
        "room_size_m": [round(inputs["width"], 2), round(inputs["height"], 2)],
        "coordinate_system": {
            "origin": "top-left (0, 0)",
            "x_axis": "0 to width_m (left/west to right/east)",
            "y_axis": "0 to height_m (top/north/above to bottom/south/below)",
        },
        "planned_guests": seating_info["planned_guests"],
        "seating_summary": {
            "seats_placed": seating_info["seats_placed"],
            "seats_short": max(0, seating_info["planned_guests"] - seating_info["seats_placed"]),
            "assets_placed": seating_info["assets_placed"],
        },
        "placed_now": inventory,
        "placed_items": placed_items,
        "dynamic_library_assets": dynamic_library_assets,
        "selected_asset": selected_asset,
        "last_asset": last_asset,
        "active_violations": active_violations,
        "doors_summary": doors_summary,
        "exit_walls": sorted({d.get("wall") for d in doors
                              if str(d.get("type", "")).lower() in ("entrance", "exit")}),
        # Which screen the planner is on. "Why is it slow?" is a question about
        # a run on the Simulation screen and about aisles on the editor.
        "planner_is_looking_at": screen,
        "planner_clicked_a_spot": bool(focus),
        "compliance_score": summary.get("score"),
    }


def _dynamic_greeting(inputs, summary, room_defined, session, message):
    """Build a live, project-aware greeting instead of a static one-liner."""
    filipino = bool(re.search(r"\b(kumusta|kamusta|magandang)\b", (message or "").lower()))
    if session.get("event_type") and session.get("attendee_count") is None:
        noun = (session.get("preferences") or {}).get("attendee_noun") or "attendees"
        session["awaiting_question"] = "attendee_count"
        return (
            f"Kumusta! Pinaplano natin ang iyong {session['event_type']}. Ilang {noun} ang kailangan ng upuan?"
            if filipino
            else f"Hi! We’re planning your {session['event_type']}. How many {noun} need seats?"
        )
    if not room_defined:
        return (
            "Kumusta! Sabihin mo ang sukat ng kwarto at kung nasaan ang mga pinto para masimulan natin ang layout."
            if filipino
            else "Hi! Tell me your room size and where the doors are, and we’ll set up the venue together."
        )
    w, h = round(float(inputs["width"]), 1), round(float(inputs["height"]), 1)
    seating_info = executor.seating(inputs)
    placed_count = seating_info["assets_placed"]
    failing = [c for c in (summary or {}).get("checks", []) if c.get("status") == "fail"]
    if placed_count == 0:
        session["awaiting_question"] = "event_type"
        return (
            f"Kumusta! Handa na ang {w:g} × {h:g} m na venue. Anong klaseng event ang pinaplano mo?"
            if filipino
            else f"Hi! Your {w:g} × {h:g} m room is ready. What kind of event are you planning?"
        )
    parts = [
        f"Kumusta! May {placed_count} assets na sa iyong {w:g} × {h:g} m na venue"
        if filipino
        else f"Hi! Your {w:g} × {h:g} m room currently has {placed_count} placed assets"
    ]
    if seating_info["seats_placed"]:
        seat_clause = f" ({seating_info['seats_placed']} seats"
        if seating_info["planned_guests"]:
            seat_clause += f" for {seating_info['planned_guests']} guests"
        seat_clause += ")"
        parts[0] += seat_clause
    if failing:
        parts.append(
            f"at may {len(failing)} compliance finding(s) na kailangang ayusin."
            if filipino
            else f"and {len(failing)} compliance finding(s) to address."
        )
    else:
        parts.append(
            "at maayos ang preliminary compliance checks."
            if filipino
            else "and all preliminary checks are passing."
        )
    parts.append("Ano ang gusto mong gawin sunod?" if filipino else "What would you like to adjust next?")
    return " ".join(parts)


def _assistant_follow_ups(inputs, summary, room_defined, session, intent, changed, preview):
    """Return 2-3 dynamic follow-up prompt chips tailored to the live layout state."""
    if not room_defined:
        return list(executor.ROOM_SUGGESTIONS)[:3]
    if preview and session.get("pending_proposal"):
        return ["Looks good, apply it", "Cancel preview"]
    out = []
    failing = [c for c in (summary or {}).get("checks", []) if c.get("status") == "fail"]
    seating_info = executor.seating(inputs)
    guests = seating_info["planned_guests"]
    seated = seating_info["seats_placed"]
    if failing:
        out.append("Fix all compliance violations")
        out.append(f"Why is {failing[0]['title']} failing?")
    if guests and seated < guests:
        out.append(f"Seat the remaining {guests - seated} guests")
    placements = inputs.get("placements") or []
    if not placements:
        out.append("Set up seating for a banquet")
        out.append("Set up a board meeting for 12 officials")
    elif not any("Stage" in (p.get("name") or "") for p in placements):
        out.append("Add a stage against the front wall")
    if intent and intent.get("action") == "add" and intent.get("asset") and changed:
        out.append(f"Add 2 more {intent['asset']}")
    if not failing and len(out) < 3:
        out.append("How many people can this room legally hold?")
    return list(dict.fromkeys(out))[:3]


def _compute_preview_diff(before_inputs, proposed_placements):
    old_by_id = {p["id"]: p for p in before_inputs.get("placements", [])}
    new_by_id = {p["AsstP_ID"]: p for p in proposed_placements}

    additions = [
        {
            "id": p["AsstP_ID"],
            "name": p.get("Asset_Name") or p.get("AsstP_Label") or "Asset",
            "label": p.get("AsstP_Label"),
            "x": p["AsstP_X"],
            "y": p["AsstP_Y"],
            "w": p["AsstP_Width"],
            "h": p["AsstP_Height"],
            "rotation": p.get("AsstP_Rotation", 0),
        }
        for p in proposed_placements if p["AsstP_ID"] not in old_by_id
    ]

    moves = [
        {
            "id": p["AsstP_ID"],
            "name": p.get("Asset_Name") or p.get("AsstP_Label") or "Asset",
            "label": p.get("AsstP_Label"),
            "from": [old_by_id[p["AsstP_ID"]]["x"], old_by_id[p["AsstP_ID"]]["y"]],
            "to": [p["AsstP_X"], p["AsstP_Y"]],
            "w": p["AsstP_Width"],
            "h": p["AsstP_Height"],
        }
        for p in proposed_placements
        if p["AsstP_ID"] in old_by_id and (
            abs(old_by_id[p["AsstP_ID"]]["x"] - p["AsstP_X"]) > 0.01 or
            abs(old_by_id[p["AsstP_ID"]]["y"] - p["AsstP_Y"]) > 0.01
        )
    ]

    removals = [
        {
            "id": pid,
            "name": old_p.get("name") or old_p.get("label") or "Asset",
            "label": old_p.get("label"),
            "x": old_p["x"],
            "y": old_p["y"],
        }
        for pid, old_p in old_by_id.items() if pid not in new_by_id
    ]
    updates = []
    for p in proposed_placements:
        pid = p["AsstP_ID"]
        if pid not in old_by_id:
            continue
        old_p = old_by_id[pid]
        changes = []
        old_rot = int(old_p.get("rotation") or 0)
        new_rot = int(p.get("AsstP_Rotation") or 0)
        if old_rot != new_rot:
            changes.append(f"rotated {old_rot}° → {new_rot}°")
        if abs(float(old_p["w"]) - float(p["AsstP_Width"])) > 0.01 or abs(float(old_p["h"]) - float(p["AsstP_Height"])) > 0.01:
            changes.append(f"resized to {float(p['AsstP_Width']):.2f}×{float(p['AsstP_Height']):.2f} m")
        if (old_p.get("label") or "") != (p.get("AsstP_Label") or ""):
            changes.append(f"renamed to {p.get('AsstP_Label')}")
        old_cfg = old_p.get("config") if isinstance(old_p.get("config"), dict) else {}
        new_cfg = p.get("AsstP_Config") if isinstance(p.get("AsstP_Config"), dict) else {}
        if old_cfg != new_cfg and new_cfg:
            if new_cfg.get("chairs") is not None and old_cfg.get("chairs") != new_cfg.get("chairs"):
                changes.append(f"chairs: {new_cfg.get('chairs')}")
            if bool(old_cfg.get("headChairs")) != bool(new_cfg.get("headChairs")):
                changes.append("head chairs enabled" if new_cfg.get("headChairs") else "head chairs removed")
        if changes:
            updates.append({
                "id": pid,
                "name": p.get("Asset_Name") or p.get("AsstP_Label") or "Asset",
                "label": p.get("AsstP_Label"),
                "changes": changes,
            })

    return {"additions": additions, "moves": moves, "removals": removals, "updates": updates}


@router.get("/projects/{proj_id}/context")
async def assistant_context(
    proj_id: int,
    screen: str | None = None,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """What the panel needs to open: geometry, layout, verdict, starter prompts.

    The geometry returned here is the geometry the *compliance engine* uses, so
    the plan the planner sees beside the chat is the plan being scored.
    """
    user_id = int(current_user.User_ID)
    project = await get_owned_project(proj_id, user_id, db)
    inputs = await _load_engine_inputs(proj_id, db)
    room_defined = _room_defined(project, inputs)
    # Scoring a room the planner has not described yet would score the engine's
    # placeholder, so the verdict is withheld until there is a room to judge.
    _, summary = _evaluate(proj_id, inputs) if room_defined else (None, {})
    screen = screen if screen in SCREENS else None
    # Only needed to decide whether the sim-flavoured prompts are worth
    # offering — a prompt the assistant can only answer "no run yet" to is a
    # poor way to open a conversation.
    has_run = bool(await _latest_simulation(proj_id, db)) if screen in ("simulation", "flow") else False
    session = await conversation.load_session(proj_id, db)
    return {
        "venue": _venue(inputs, room_defined),
        "room_defined": room_defined,
        "placements": await _placements(proj_id, db),
        "summary": summary,
        "seating": executor.seating(inputs) if room_defined else None,
        "suggestions": executor.suggestions(inputs, summary, screen, has_run) if room_defined
                       else list(executor.ROOM_SUGGESTIONS),
        # Stated plainly so the panel can label which reading it is giving the
        # planner. A keyword match dressed up as AI would be a lie about how
        # the answer was reached.
        "ai_parsing": llm.available(),
        "layout_fingerprint": conversation.compute_layout_fingerprint(inputs),
        "session": conversation.serialize_session_for_client(session),
    }


def _tool_location(
    kind: str | None,
    value: str | None,
    focus=None,
    side: str | None = None,
    target_label: str | None = None,
    point=None,
) -> dict:
    k = (kind or "anywhere").strip().lower()
    v = (value or "").strip()
    if k == "point":
        if isinstance(point, (list, tuple)) and len(point) == 2:
            return {"kind": "point", "point": [point[0], point[1]]}
        if focus and len(focus) == 2:
            return {"kind": "point", "point": list(focus)}
        return {"kind": "point", "point": None}
    if k == "region":
        reg = {"center": "centre", "middle": "centre"}.get(v.lower(), v.lower())
        return {"kind": "region", "region": reg or "centre"}
    if k == "wall":
        return {"kind": "wall", "wall": v.lower() or "top"}
    if k == "door":
        return {"kind": "door", "door": "exit" if "exit" in v.lower() else "entrance"}
    if k == "near" and (v or target_label):
        loc = {"kind": "near", "target": v}
        if side:
            loc["side"] = str(side).strip().lower()
        if target_label:
            loc["target_label"] = str(target_label).strip()
        return loc
    if k == "corner":
        return {"kind": "corner", "corner": v.lower() or "top-left"}
    if k == "center":
        return {"kind": "region", "region": "centre"}
    return {"kind": "anywhere"}


async def _run_agent_chat(
    *,
    proj_id: int,
    project,
    body,
    history,
    model_ctx,
    session_state,
    session,
    assets,
    inputs,
    violations,
    summary,
    room_defined: bool,
    current_fp: str,
    focus,
    is_preview: bool,
    db: AsyncSession,
):
    """Execute a single-loop Gemini tool-calling turn, returning a response dict or None."""
    state = {
        "inputs": inputs,
        "violations": violations,
        "summary": summary,
        "defined": room_defined,
        "changed": False,
        "needs": None,
        "undo": [],
        "detail": [],
        "commands": [],
        "lines": [],
    }
    before_inputs = inputs
    before_summary = summary
    empty_fallback = parse_command("")

    async def _run_validated_cmd(candidate: dict):
        tool_fallback = empty_fallback
        cand_loc = candidate.get("location")
        if isinstance(cand_loc, dict) and cand_loc.get("kind") == "point":
            raw_pt = cand_loc.get("point")
            if isinstance(raw_pt, (list, tuple)) and len(raw_pt) == 2:
                try:
                    px, py = float(raw_pt[0]), float(raw_pt[1])
                    if 0.0 <= px <= ROOM_MAX_M and 0.0 <= py <= ROOM_MAX_M:
                        tool_fallback = {
                            **empty_fallback,
                            "location": {"kind": "point", "point": [round(px, 2), round(py, 2)]},
                        }
                except (TypeError, ValueError):
                    pass
        cmd = coerce(candidate, tool_fallback, assets_by_name=assets)
        if cmd["action"] == "unknown":
            return {"applied": False, "message": "That action or asset could not be matched in the library."}
        if _blocked_on_room(cmd["action"], state["defined"]):
            state["needs"] = "room_size"
            return {
                "applied": False,
                "needs": "room_size",
                "message": "The room dimensions and doors must be defined before placing or organizing items.",
            }
        plan = executor.plan_command(
            cmd,
            state["inputs"],
            assets,
            violations=state["violations"],
            selected_placement_id=body.selected_placement_id,
        )
        if not plan["ops"]:
            state["needs"] = state["needs"] or plan.get("needs")
            return {"applied": False, "needs": plan.get("needs"), "message": plan.get("message") or "No changes applied."}

        step_undo, notes = await _apply(
            proj_id, project, plan["ops"], state["inputs"], assets, db, commit=not is_preview
        )
        state["undo"] = step_undo + state["undo"]
        state["detail"].extend(plan["detail"])
        state["commands"].append(cmd)
        state["changed"] = True
        if any(op["kind"] == "set_room" for op in plan["ops"]):
            state["defined"] = True

        state["inputs"] = await _load_engine_inputs(proj_id, db)
        state["violations"], state["summary"] = _evaluate(proj_id, state["inputs"]) if state["defined"] else ([], {})
        msg = (
            _rearrange_message(notes, state["summary"], opener=plan.get("opener"))
            if notes
            else plan["message"]
        )
        if msg:
            state["lines"].append(msg)
        return {
            "applied": True,
            "message": msg,
            "detail": plan["detail"],
            "room_defined": state["defined"],
            "seating": executor.seating(state["inputs"]) if state["defined"] else None,
            "summary": state["summary"],
            "failing_checks": sorted(list(_failing(state["summary"]))),
        }

    async def _tool_executor(name: str, args: dict):
        args = args if isinstance(args, dict) else {}
        if name == "get_layout_state":
            eval_v, eval_s = _evaluate(proj_id, state["inputs"]) if state["defined"] else ([], {})
            facts = executor.facts(state["inputs"], eval_s, violations=eval_v)
            facts["room_defined"] = state["defined"]
            facts["seating"] = executor.seating(state["inputs"]) if state["defined"] else None
            return facts

        if name == "search_asset_library":
            q = str(args.get("query") or "").strip().lower()
            catalog = _build_assets_catalog(assets)
            if q:
                catalog = [a for a in catalog if q in a["name"].lower() or q in (a.get("category") or "").lower()]
            return {"assets": catalog[:40], "total_matching": len(catalog)}

        if name == "set_or_edit_room":
            mode = str(args.get("mode") or "set_room").strip().lower()
            if mode == "set_room":
                return await _run_validated_cmd(
                    {
                        "action": "set_room",
                        "width": args.get("width"),
                        "height": args.get("height"),
                        "doors": args.get("doors") or [],
                        "windows": args.get("windows") or [],
                    }
                )
            return await _run_validated_cmd(
                {
                    "action": "edit_room",
                    "edit_room": {
                        "room_op": mode,
                        "width": args.get("width"),
                        "height": args.get("height"),
                        "wall": args.get("wall"),
                        "door_type": args.get("door_type"),
                        "count": args.get("count"),
                        "door_width": args.get("door_width"),
                    },
                }
            )

        if name == "place_assets":
            return await _run_validated_cmd(
                {
                    "action": "add",
                    "asset": args.get("asset"),
                    "count": args.get("count"),
                    "guests": args.get("guests"),
                    "chairs": args.get("chairs"),
                    "head_chairs": args.get("head_chairs"),
                    "location": _tool_location(
                        args.get("location_kind"),
                        args.get("location_value"),
                        focus=focus,
                        side=args.get("location_side"),
                        target_label=args.get("target_location_label"),
                        point=args.get("point"),
                    ),
                }
            )

        if name == "modify_assets":
            return await _run_validated_cmd(
                {
                    "action": args.get("action"),
                    "asset": args.get("asset"),
                    "target_asset": args.get("target_asset"),
                    "target_label": args.get("target_label"),
                    "new_label": args.get("new_label"),
                    "count": args.get("count"),
                    "angle": args.get("angle"),
                    "offset": args.get("offset"),
                    "item_width": args.get("item_width"),
                    "item_height": args.get("item_height"),
                    "chairs": args.get("chairs"),
                    "head_chairs": args.get("head_chairs"),
                    "issue": args.get("issue"),
                    "location": _tool_location(
                        args.get("location_kind"),
                        args.get("location_value"),
                        focus=focus,
                        side=args.get("location_side"),
                        target_label=args.get("target_location_label"),
                        point=args.get("point"),
                    ),
                }
            )

        if name == "organize_layout":
            mode = str(args.get("mode") or "rearrange").strip().lower()
            if mode not in ("rearrange", "fix_violations", "generate", "clear"):
                return {"applied": False, "message": f"Unsupported organize mode: {mode}"}
            return await _run_validated_cmd(
                {
                    "action": mode,
                    "guests": args.get("guests"),
                    "asset": args.get("asset"),
                }
            )

        return {"applied": False, "message": f"Unknown tool: {name}"}

    try:
        agent_res = await asyncio.wait_for(
            llm.run_assistant_agent(
                body.message,
                history,
                model_ctx,
                session_state,
                _tool_executor,
                is_preview=is_preview,
            ),
            timeout=22.0,
        )
    except Exception as exc:
        logger.warning("assistant agent loop timed out or failed: %s", exc)
        agent_res = None

    if not agent_res or not agent_res.get("reply"):
        if state["changed"]:
            await db.rollback()
        return None

    final_intent = state["commands"][-1] if state["commands"] else {"action": "ask", "question": body.message}
    if not state["changed"]:
        return {
            "reply": agent_res["reply"],
            "changed": False,
            "preview": False,
            "committed": False,
            "needs": state["needs"],
            "intent_override": final_intent,
            "placements": await _placements(proj_id, db),
            "summary": state["summary"],
            "state": state["inputs"],
            "defined": state["defined"],
        }

    eval_violations, new_summary = _evaluate(proj_id, state["inputs"])
    failing_checks = sorted(list(_failing(new_summary)))

    if is_preview:
        proposed_placements = await _placements(proj_id, db)
        diff = _compute_preview_diff(before_inputs, proposed_placements)
        partial = any(
            k in l.lower()
            for l in state["lines"]
            for k in ("could not fit", "short", "only ", "not placed")
        )
        await db.rollback()
        proposal_id = f"prop-{uuid.uuid4().hex[:8]}"
        session["pending_proposal"] = {
            "proposal_id": proposal_id,
            "layout_fingerprint": current_fp,
            "commands": state["commands"],
            "original_message": body.message,
            "is_conversational": False,
            "diff": diff,
            "placements": proposed_placements,
            "summary": new_summary,
            "before_summary": before_summary,
            "failing_checks": failing_checks,
            "detail": state["detail"],
            "undo": state["undo"],
            "reply": agent_res["reply"],
        }
        session["awaiting_question"] = "approval"
        return {
            "reply": agent_res["reply"],
            "changed": True,
            "preview": True,
            "committed": False,
            "proposal_id": proposal_id,
            "state": before_inputs,
            "defined": state["defined"],
            "detail": state["detail"],
            "undo": state["undo"],
            "needs": state["needs"],
            "intent_override": final_intent,
            "placements": proposed_placements,
            "summary": new_summary,
            "before_summary": before_summary,
            "failing_checks": failing_checks,
            "diff": diff,
            "partial": partial,
            "unsupported": False,
        }

    await _persist_check(proj_id, eval_violations, new_summary, db)
    session["pending_proposal"] = None
    session["awaiting_question"] = None
    session["event_type"] = None
    session["attendee_count"] = None
    session["seating_preference"] = None
    return {
        "reply": agent_res["reply"],
        "changed": True,
        "preview": False,
        "committed": True,
        "state": state["inputs"],
        "defined": state["defined"],
        "detail": state["detail"],
        "undo": state["undo"],
        "needs": state["needs"],
        "intent_override": final_intent,
        "placements": await _placements(proj_id, db),
        "summary": new_summary,
        "failing_checks": failing_checks,
    }


@router.post("/projects/{proj_id}/chat")
async def assistant_chat(
    proj_id: int,
    body: AssistantChatRequest,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    user_id = int(current_user.User_ID)
    from app.billing.quotas import enforce_monthly_quota
    from app.moderation.quotas import check_gemini_fair_use

    await enforce_monthly_quota(db, current_user, "ai_tokens")
    await check_gemini_fair_use(db, current_user)
    project = await get_owned_project(proj_id, user_id, db)
    inputs = await _load_engine_inputs(proj_id, db)
    # A project created through AI-Assisted with no Venue Type has no room yet.
    # The engine's inputs still load — it substitutes a 20 × 15 m placeholder so
    # it always has something to measure — but none of those numbers describe
    # the planner's venue, so nothing derived from them may be reported until a
    # `set_room` turn has replaced them with the room they actually have.
    room_defined = _room_defined(project, inputs)
    violations, summary = _evaluate(proj_id, inputs) if room_defined else ([], {})
    screen = body.screen if body.screen in SCREENS else None

    focus = body.focus if (body.focus and len(body.focus) == 2) else None
    assets = await _assets_by_name(db)
    session = await conversation.load_session(proj_id, db)
    current_fp = conversation.compute_layout_fingerprint(inputs)
    history = [t.model_dump() for t in body.history]
    pending_brief = ((session.get("preferences") or {}).get("pending_brief") or "").strip()
    if (
        pending_brief
        and not room_defined
        and not conversation.GREETING_RE.match((body.message or "").strip())
        and not (session.get("pending_proposal") and conversation.REJECT_RE.match((body.message or "").strip()))
    ):
        combined_brief = f"{pending_brief}\n\n{body.message.strip()}".strip()
        return await assistant_generate_from_brief(
            proj_id,
            AssistantBriefRequest(
                brief=combined_brief,
                project_name=getattr(project, "Proj_Name", None),
                event_type=getattr(project, "Proj_EventType", None),
                expected_guests=inputs.get("occupancy") or getattr(project, "Proj_Occupancy", None),
                venue_name=getattr(project, "Proj_VenueName", None),
            ),
            current_user=current_user,
            db=db,
        )

    model_ctx = _model_context(
        inputs,
        summary,
        focus,
        room_defined,
        screen,
        violations=violations,
        selected_placement_id=body.selected_placement_id,
        session=session,
        assets=assets,
    )

    # 1. Pre-check deterministic fast-paths to avoid wasted Gemini calls and latency
    is_preview = bool(getattr(body, "preview", False))
    pending_prop = session.get("pending_proposal")
    is_explicit_approve = bool(getattr(body, "approve", False))
    is_button_apply = bool(
        not is_preview
        and pending_prop
        and (
            is_explicit_approve
            or (body.proposal_id and body.proposal_id == pending_prop.get("proposal_id"))
            or body.message.strip() == (pending_prop.get("original_message") or "").strip()
        )
    )
    raw_msg = (body.message or "").strip()
    is_det_greeting = bool(conversation.GREETING_RE.match(raw_msg))
    is_det_approve = bool(pending_prop and conversation.APPROVE_RE.match(raw_msg))
    is_det_reject = bool(pending_prop and conversation.REJECT_RE.match(raw_msg))
    skip_llm = is_button_apply or is_det_greeting or is_det_approve or is_det_reject

    session_state = {
        "event_type": session.get("event_type"),
        "attendee_count": session.get("attendee_count"),
        "seating_preference": session.get("seating_preference"),
        "awaiting_question": session.get("awaiting_question"),
        "has_pending_proposal": bool(pending_prop),
    }

    if (
        not skip_llm
        and llm.available()
        and not session.get("awaiting_question")
        and not conversation.BROAD_REQUEST_RE.match(raw_msg)
    ):
        agent_out = await _run_agent_chat(
            proj_id=proj_id,
            project=project,
            body=body,
            history=history,
            model_ctx=model_ctx,
            session_state=session_state,
            session=session,
            assets=assets,
            inputs=inputs,
            violations=violations,
            summary=summary,
            room_defined=room_defined,
            current_fp=current_fp,
            focus=focus,
            is_preview=is_preview,
            db=db,
        )
        if agent_out is not None:
            reply_text = agent_out.pop("reply")
            agent_changed = agent_out.pop("changed")
            agent_state = agent_out.pop("state")
            agent_defined = agent_out.pop("defined")
            agent_intent = agent_out.pop("intent_override")
            agent_follow_ups = _assistant_follow_ups(
                agent_state,
                agent_out.get("summary") or summary,
                agent_defined,
                session,
                agent_intent,
                agent_changed,
                bool(agent_out.get("preview")),
            )
            payload = {
                "reply": reply_text,
                "intent": agent_intent,
                "understood_by": "gemini",
                "changed": agent_changed,
                "venue": _venue(agent_state, agent_defined),
                "room_defined": agent_defined,
                "seating": executor.seating(agent_state) if agent_defined else None,
                "layout_fingerprint": conversation.compute_layout_fingerprint(agent_state),
                "follow_ups": agent_follow_ups,
                **agent_out,
            }
            conversation.append_turn_to_session(session, body.message, payload, is_apply_click=False)
            saved = await conversation.save_session(proj_id, session, db)
            payload["session"] = conversation.serialize_session_for_client(saved)
            return payload

    async def _safe_interpret():
        try:
            return await asyncio.wait_for(
                llm.interpret_turn(
                    body.message,
                    history,
                    model_ctx,
                    session_state=session_state,
                    available_assets=list(assets.keys()),
                ),
                timeout=6.0,
            )
        except Exception as exc:
            logger.debug("llm.interpret_turn timed out or failed: %s", exc)
            return None

    async def _safe_parse_intent():
        try:
            return await asyncio.wait_for(
                llm.parse_intent(
                    body.message,
                    history,
                    model_ctx,
                    available_assets=list(assets.keys()),
                ),
                timeout=6.0,
            )
        except Exception as exc:
            logger.debug("llm.parse_intent timed out or failed: %s", exc)
            return None

    if skip_llm:
        llm_turn, proposed = None, None
    elif conversation.BROAD_REQUEST_RE.match(raw_msg):
        llm_turn, proposed = await _safe_interpret(), None
    else:
        llm_turn, proposed = await asyncio.gather(_safe_interpret(), _safe_parse_intent())

    turn_info = conversation.interpret_and_validate_turn(
        body.message, session, assets, llm_payload=llm_turn
    )

    effective_previous = body.previous
    if not effective_previous:
        last_asset = (session.get("preferences") or {}).get("last_asset")
        if last_asset:
            effective_previous = {"action": "add", "asset": last_asset}
    fallbacks = parse_requests(body.message, focus=focus, previous=effective_previous, assets_by_name=assets)
    intents, understood_by = _read_intents(body.message, proposed, fallbacks, assets_by_name=assets)
    if turn_info.get("used_gemini"):
        understood_by = "gemini"

    # Collapse duplicate rearrange steps (e.g. two clauses in one sentence)
    seen_rearrange = False
    collapsed_intents = []
    for step in intents:
        if step["action"] == "rearrange" and step.get("guests") is None:
            if seen_rearrange:
                continue
            seen_rearrange = True
        collapsed_intents.append(step)
    intents = collapsed_intents or intents

    intents.sort(key=lambda s: 0 if s["action"] == "set_room" else 1)
    intent = intents[-1]

    async def finalize_and_reply(text, changed=False, state=None, defined=None, is_apply_click=False, **extra):
        state = state or inputs
        defined = room_defined if defined is None else defined
        final_intent = extra.pop("intent_override", intent)
        if final_intent and final_intent.get("asset"):
            session.setdefault("preferences", {})["last_asset"] = final_intent["asset"]
        summary_for_chips = extra.get("summary") or summary
        follow_ups = extra.pop(
            "follow_ups",
            _assistant_follow_ups(
                state,
                summary_for_chips,
                defined,
                session,
                final_intent,
                changed,
                bool(extra.get("preview")),
            ),
        )
        payload = {
            "reply": text,
            "intent": final_intent,
            "understood_by": understood_by,
            "changed": changed,
            "venue": _venue(state, defined),
            "room_defined": defined,
            "seating": executor.seating(state) if defined else None,
            "layout_fingerprint": conversation.compute_layout_fingerprint(state),
            "follow_ups": follow_ups,
            **extra,
        }
        conversation.append_turn_to_session(
            session, body.message, payload, is_apply_click=is_apply_click
        )
        saved = await conversation.save_session(proj_id, session, db)
        payload["session"] = conversation.serialize_session_for_client(saved)
        return payload

    # 2. Check if this request is approving a pending proposal (either via chat or UI Apply button)
    is_chat_approve = bool(pending_prop and turn_info["turn_kind"] == "approve_proposal")

    if (is_chat_approve or is_button_apply) and pending_prop:
        expected_fp = body.layout_fingerprint or pending_prop.get("layout_fingerprint")
        prop_commands = list(pending_prop.get("commands") or intents)
        conversational_prop = bool(pending_prop.get("is_conversational"))

        if expected_fp and expected_fp != current_fp:
            # Stale proposal! The layout changed since the proposal was created.
            # Do NOT overwrite the newer layout — regenerate the preview against the current layout.
            before_inputs = inputs
            lines, detail, undo = [], [], []
            defined = room_defined
            for step in prop_commands:
                plan = executor.plan_command(
                    step,
                    inputs,
                    assets,
                    violations=violations,
                    selected_placement_id=body.selected_placement_id,
                )
                if not plan["ops"]:
                    lines.append(plan["message"])
                    continue
                step_undo, notes = await _apply(
                    proj_id, project, plan["ops"], inputs, assets, db, commit=False
                )
                undo = step_undo + undo
                detail.extend(plan["detail"])
                inputs = await _load_engine_inputs(proj_id, db)
                lines.append(
                    _rearrange_message(notes, _evaluate(proj_id, inputs)[1])
                    if notes
                    else plan["message"]
                )

            _, new_summary = _evaluate(proj_id, inputs)
            failing_checks = sorted(list(_failing(new_summary)))
            proposed_placements = await _placements(proj_id, db)
            diff = _compute_preview_diff(before_inputs, proposed_placements)
            await db.rollback()

            new_prop_id = f"prop-{uuid.uuid4().hex[:8]}"
            regen_msg = (
                "The layout changed since this proposal was created, so I refreshed the "
                "preview for the current floor plan. Please review and apply the updated arrangement."
            )
            session["pending_proposal"] = {
                **pending_prop,
                "proposal_id": new_prop_id,
                "layout_fingerprint": current_fp,
                "diff": diff,
                "placements": proposed_placements,
                "summary": new_summary,
                "before_summary": summary,
                "failing_checks": failing_checks,
                "detail": detail,
                "undo": undo,
                "reply": regen_msg,
            }
            session["awaiting_question"] = "approval"
            return await finalize_and_reply(
                regen_msg,
                changed=True,
                preview=True,
                committed=False,
                stale_regenerated=True,
                proposal_id=new_prop_id,
                state=before_inputs,
                defined=defined,
                detail=detail,
                undo=undo,
                placements=proposed_placements,
                summary=new_summary,
                before_summary=summary,
                failing_checks=failing_checks,
                diff=diff,
                partial=False,
                unsupported=False,
                is_apply_click=is_button_apply and not is_chat_approve,
            )

        # Layout has NOT changed since the proposal was created -> commit the approved proposal!
        lines, detail, undo = [], [], []
        changed = False
        defined = room_defined
        for step in prop_commands:
            plan = executor.plan_command(
                step,
                inputs,
                assets,
                violations=violations,
                selected_placement_id=body.selected_placement_id,
            )
            if not plan["ops"]:
                lines.append(plan["message"])
                continue
            step_undo, notes = await _apply(
                proj_id, project, plan["ops"], inputs, assets, db, commit=True
            )
            undo = step_undo + undo
            detail.extend(plan["detail"])
            changed = True
            if any(op["kind"] == "set_room" for op in plan["ops"]):
                defined = True
            inputs = await _load_engine_inputs(proj_id, db)
            lines.append(
                _rearrange_message(notes, _evaluate(proj_id, inputs)[1])
                if notes
                else plan["message"]
            )

        session["pending_proposal"] = None
        session["awaiting_question"] = None
        session["event_type"] = None
        session["attendee_count"] = None
        session["seating_preference"] = None

        if not changed:
            joined_no_change = "\n".join(lines) if lines else "No changes could be applied."
            return await finalize_and_reply(
                joined_no_change,
                changed=False,
                preview=False,
                committed=False,
                placements=await _placements(proj_id, db),
                summary=summary,
            )

        violations, new_summary = _evaluate(proj_id, inputs)
        failing_checks = sorted(list(_failing(new_summary)))
        await _persist_check(proj_id, violations, new_summary, db)

        if is_chat_approve or conversational_prop:
            done_msg = "Done. I’ve added the approved arrangement to the layout."
            if room_defined:
                done_msg += _score_note(summary, new_summary)
        else:
            done_msg = "\n".join(lines) if len(lines) > 1 else (lines[0] if lines else "Done.")
            if room_defined:
                done_msg += _score_note(summary, new_summary)
            else:
                done_msg += f" The compliance score is {new_summary.get('score')}%."

        return await finalize_and_reply(
            done_msg,
            changed=True,
            preview=False,
            committed=True,
            state=inputs,
            defined=defined,
            detail=detail,
            undo=undo,
            placements=await _placements(proj_id, db),
            summary=new_summary,
            failing_checks=failing_checks,
            is_apply_click=is_button_apply and not is_chat_approve,
        )

    # 3. Reject / cancel pending proposal via chat
    if pending_prop and turn_info["turn_kind"] == "reject_proposal":
        session["pending_proposal"] = None
        session["awaiting_question"] = None
        return await finalize_and_reply(
            "Okay, I discarded that layout preview. What would you like to try instead?",
            changed=False,
            preview=False,
            committed=False,
            placements=await _placements(proj_id, db),
            summary=summary,
        )

    # 4. Greeting turn ("Hello", "Hi")
    if turn_info["turn_kind"] == "greeting":
        if not session.get("pending_proposal"):
            session["event_type"] = None
            session["attendee_count"] = None
            session["seating_preference"] = None
        greet_text = _dynamic_greeting(inputs, summary, room_defined, session, body.message)
        return await finalize_and_reply(
            greet_text,
            changed=False,
            preview=False,
            committed=False,
            placements=await _placements(proj_id, db),
            summary=summary,
        )

    # 5. Room existence gate for non-greeting turns
    if not room_defined and intents[0]["action"] != "set_room":
        return await finalize_and_reply(
            "Tell me about the room first and I will set it up — its size, and where "
            "the doors are. For example: “It's a 20 by 15 metre hall, entrance on the "
            "south wall, fire exit on the north wall.” Once the room exists I can "
            "place assets in it and check it against RA 9514.",
            needs="room_size",
            suggestions=list(executor.ROOM_SUGGESTIONS),
            placements=await _placements(proj_id, db),
            summary=summary,
        )

    # 6. Unavailable / unknown asset explicitly requested
    if turn_info["turn_kind"] == "unavailable_asset":
        unavail_msg = conversation.format_unavailable_asset_reply(
            turn_info["unavailable_assets"], assets
        )
        session["awaiting_question"] = "asset_choice"
        return await finalize_and_reply(
            unavail_msg,
            changed=False,
            preview=False,
            committed=False,
            needs="asset",
            placements=await _placements(proj_id, db),
            summary=summary,
        )

    # 7. Broad request ("Add some assets.", "place some assets for an event")
    # or event details turn ("A board meeting with multiple officials.", "12.")
    if turn_info["turn_kind"] in ("broad_request", "provide_details"):
        if turn_info.get("event_type"):
            session["event_type"] = turn_info["event_type"]
        if turn_info.get("attendee_noun"):
            session.setdefault("preferences", {})["attendee_noun"] = turn_info["attendee_noun"]
        if turn_info.get("attendee_count") is not None:
            session["attendee_count"] = turn_info["attendee_count"]
        if turn_info.get("seating_preference"):
            session["seating_preference"] = turn_info["seating_preference"]

        # If the planner explicitly references "my event" / "this event" / "this project",
        # inherit saved project metadata instead of re-asking what they already configured.
        if re.search(r"\b(?:my|this|our)\s+(?:event|project)\b", body.message, re.I):
            proj_ev = conversation.clean_str(getattr(project, "Proj_EventType", None))
            if not session.get("event_type") and proj_ev and proj_ev.lower() not in ("other", "general", "custom"):
                session["event_type"] = proj_ev.lower()
            proj_occ = getattr(project, "Proj_Occupancy", None)
            if session.get("attendee_count") is None and proj_occ and int(proj_occ) > 0:
                session["attendee_count"] = int(proj_occ)

        pending_intent = {
            "action": "add",
            "asset": session.get("seating_preference"),
            "count": None,
            "count_requested": None,
            "guests": session.get("attendee_count"),
            "location": {"kind": "anywhere"},
            "width": None,
            "height": None,
            "doors": [],
            "windows": [],
            "question": "",
        }

        # Decide what information is still missing (one question at a time, never repeating)
        if not session.get("event_type"):
            session["awaiting_question"] = "event_type"
            if session.get("attendee_count") is not None:
                ask_event = (
                    f"Got it—{session['attendee_count']} attendees. What kind of event are you "
                    f"setting up (for example, a board meeting, banquet, or conference)?"
                )
            else:
                ask_event = "Sure. What kind of event are you setting up?"
            return await finalize_and_reply(
                ask_event,
                changed=False,
                preview=False,
                committed=False,
                needs="event_type",
                intent_override=pending_intent,
                placements=await _placements(proj_id, db),
                summary=summary,
            )

        if session.get("attendee_count") is None:
            ev_type = session["event_type"]
            noun = (session.get("preferences") or {}).get("attendee_noun") or (
                "officials" if "board" in ev_type else "attendees"
            )
            session["awaiting_question"] = "attendee_count"
            article = "an" if ev_type[0].lower() in "aeiou" else "a"
            ask_count = (
                f"Got it—{article} {ev_type}. How many {noun} need seats? "
                f"I’ll use that to draft a layout for you to review."
            )
            return await finalize_and_reply(
                ask_count,
                changed=False,
                preview=False,
                committed=False,
                needs="attendee_count",
                intent_override=pending_intent,
                placements=await _placements(proj_id, db),
                summary=summary,
            )

        # Both event_type and attendee_count are known! Draft a layout proposal in preview mode.
        prop_commands, furniture_desc = conversation.select_event_proposal_commands(
            session, assets
        )
        if not prop_commands:
            session["awaiting_question"] = "asset_choice"
            return await finalize_and_reply(
                furniture_desc,
                changed=False,
                preview=False,
                committed=False,
                needs="asset",
                intent_override=pending_intent,
                placements=await _placements(proj_id, db),
                summary=summary,
            )

        before_inputs = inputs
        lines, detail, undo = [], [], []
        changed = False
        defined = room_defined
        for step in prop_commands:
            plan = executor.plan_command(
                step,
                inputs,
                assets,
                violations=violations,
                selected_placement_id=body.selected_placement_id,
            )
            if not plan["ops"]:
                lines.append(plan["message"])
                continue
            step_undo, notes = await _apply(
                proj_id, project, plan["ops"], inputs, assets, db, commit=False
            )
            undo = step_undo + undo
            detail.extend(plan["detail"])
            changed = True
            inputs = await _load_engine_inputs(proj_id, db)
            lines.append(plan["message"])

        if not changed:
            await db.rollback()
            fallback_msg = lines[0] if lines else "I could not fit that arrangement in the current layout."
            return await finalize_and_reply(
                fallback_msg,
                changed=False,
                preview=False,
                committed=False,
                placements=await _placements(proj_id, db),
                summary=summary,
            )

        _, new_summary = _evaluate(proj_id, inputs)
        failing_checks = sorted(list(_failing(new_summary)))
        proposed_placements = await _placements(proj_id, db)
        diff = _compute_preview_diff(before_inputs, proposed_placements)
        partial = any(
            "could not fit" in l.lower()
            or "short" in l.lower()
            or "only" in l.lower()
            or "not placed" in l.lower()
            for l in lines
        )
        await db.rollback()

        proposal_id = f"prop-{uuid.uuid4().hex[:8]}"
        count_val = session["attendee_count"]
        draft_msg = f"I’ve drafted seating for {count_val} using the {furniture_desc}."
        if partial and lines:
            draft_msg += f" ({lines[0]})"

        session["pending_proposal"] = {
            "proposal_id": proposal_id,
            "layout_fingerprint": current_fp,
            "commands": prop_commands,
            "original_message": body.message,
            "is_conversational": True,
            "diff": diff,
            "placements": proposed_placements,
            "summary": new_summary,
            "before_summary": summary,
            "failing_checks": failing_checks,
            "detail": detail,
            "undo": undo,
            "reply": draft_msg,
        }
        session["awaiting_question"] = "approval"

        return await finalize_and_reply(
            draft_msg,
            changed=True,
            preview=True,
            committed=False,
            proposal_id=proposal_id,
            state=before_inputs,
            defined=defined,
            detail=detail,
            undo=undo,
            intent_override=prop_commands[-1],
            placements=proposed_placements,
            summary=new_summary,
            before_summary=summary,
            failing_checks=failing_checks,
            diff=diff,
            partial=partial,
            unsupported=False,
        )

    # 7b. Revise chair/head-chair configuration on a pending Dynamic Asset preview
    if (
        pending_prop
        and is_preview
        and len(intents) == 1
        and intents[0]["action"] == "configure"
        and not intents[0].get("target_label")
        and (intents[0].get("chairs") is not None or intents[0].get("head_chairs") is not None)
    ):
        revised = []
        revised_any = False
        for p_step in pending_prop.get("commands") or []:
            p_copy = dict(p_step)
            p_asset = p_copy.get("asset")
            p_cat = (assets.get(p_asset) or (None, None, None, None))[3] if p_asset in assets else None
            if p_copy.get("action") == "add" and dynamic_spec_for_asset(name=p_asset, category=p_cat):
                if intents[0].get("chairs") is not None:
                    p_copy["chairs"] = intents[0]["chairs"]
                if intents[0].get("head_chairs") is not None:
                    p_copy["head_chairs"] = intents[0]["head_chairs"]
                revised_any = True
            revised.append(p_copy)
        if revised_any:
            intents = revised
            intent = intents[-1]

    # 8. Direct commands and read-only questions
    lines, detail, undo = [], [], []
    needs = None
    changed = False
    defined = room_defined
    multi = len(intents) > 1

    # Loaded once, and only when something in this message actually asks a
    # question — a write turn has no use for it and should not pay for the join.
    sim = None
    if any(s["action"] == "ask" for s in intents):
        sim = await _latest_simulation(proj_id, db)

    before_inputs = inputs
    for step in intents:
        action = step["action"]

        # ------------------------------------------------- read-only steps
        if action in ("ask", "unknown"):
            if multi and action == "unknown":
                lines.append("I did not follow one part of that, so I left it alone.")
                continue
            if action == "unknown":
                if session.get("awaiting_question") == "event_type":
                    lines.append(
                        "What kind of event are you setting up—for example, a board meeting, "
                        "conference, or banquet?"
                    )
                elif session.get("awaiting_question") == "attendee_count":
                    noun = (session.get("preferences") or {}).get("attendee_noun") or "attendees"
                    lines.append(
                        f"How many {noun} need seats for your {session.get('event_type') or 'event'}?"
                    )
                elif (body.previous and body.previous.get("action") == "add"
                        and not body.previous.get("asset")):
                    lines.append("Sure. What kind of event are you setting up, or which asset "
                                 "would you like to place first?")
                else:
                    lines.append("Tell me what kind of event you’re planning, what furniture to "
                                 "add, move, or remove, or ask a question about the current layout.")
                continue
            # Scored fresh if an earlier step in this same message already
            # wrote: a question answered from the summary this turn started
            # with would describe a layout the planner no longer has.
            eval_violations, eval_summary = _evaluate(proj_id, inputs) if changed else (violations, summary)
            data = executor.facts(inputs, eval_summary, simulation=sim, violations=eval_violations)
            grounded = executor.answer_question(step.get("question") or body.message, data)
            phrased = await llm.compose_answer(step.get("question") or body.message, data, history=history)
            lines.append(phrased or grounded)
            continue

        if _blocked_on_room(action, defined):
            if needs != "room_size":
                lines.append("I could not do the rest until the room exists — tell me a size "
                             "in that range and I will carry on with the rest of your message.")
            needs = "room_size"
            continue

        # ------------------------------------------------------ write steps
        plan = executor.plan_command(
            step,
            inputs,
            assets,
            violations=violations,
            selected_placement_id=body.selected_placement_id,
        )
        if not plan["ops"]:
            if plan.get("needs") == "asset" and not step.get("asset"):
                session["awaiting_question"] = "event_type"
                lines.append("Sure. What kind of event are you setting up?")
                needs = "event_type"
            else:
                lines.append(plan["message"])
                needs = needs or plan["needs"]
            continue

        step_undo, notes = await _apply(proj_id, project, plan["ops"], inputs, assets, db, commit=not is_preview)
        undo = step_undo + undo
        detail.extend(plan["detail"])
        changed = True
        if any(op["kind"] == "set_room" for op in plan["ops"]):
            defined = True

        inputs = await _load_engine_inputs(proj_id, db)
        lines.append(_rearrange_message(notes, _evaluate(proj_id, inputs)[1],
                                        opener=plan.get("opener")) if notes
                     else plan["message"])

    deduped = list(dict.fromkeys(l for l in lines if l))
    joined = ("\n".join(deduped) if multi else (deduped[0] if deduped else ""))

    if not changed:
        return await finalize_and_reply(
            joined or "I did not follow that.",
            changed=False,
            preview=False,
            committed=False,
            needs=needs,
            placements=await _placements(proj_id, db),
            summary=summary,
        )

    violations, new_summary = _evaluate(proj_id, inputs)
    failing_checks = sorted(list(_failing(new_summary)))

    if is_preview:
        proposed_placements = await _placements(proj_id, db)
        diff = _compute_preview_diff(before_inputs, proposed_placements)

        partial = any(
            "could not fit" in l.lower()
            or "short" in l.lower()
            or "only" in l.lower()
            or "not placed" in l.lower()
            for l in lines
        )
        unsupported = any(s.get("action") == "unknown" for s in intents)

        # Roll back uncommitted preview changes completely before saving session
        await db.rollback()

        preview_msg = _preview_voice(joined)
        if room_defined:
            preview_msg += _score_note(summary, new_summary).replace(
                " Compliance is now", " Expected compliance is").replace(
                " Heads up: the compliance score dropped", " Heads up: the compliance score would drop").replace(
                "this change broke", "this change would break")
        else:
            preview_msg += f" The expected compliance score is {new_summary.get('score')}%."

        proposal_id = f"prop-{uuid.uuid4().hex[:8]}"
        session["pending_proposal"] = {
            "proposal_id": proposal_id,
            "layout_fingerprint": current_fp,
            "commands": intents,
            "original_message": body.message,
            "is_conversational": False,
            "diff": diff,
            "placements": proposed_placements,
            "summary": new_summary,
            "before_summary": summary,
            "failing_checks": failing_checks,
            "detail": detail,
            "undo": undo,
            "reply": preview_msg,
        }
        session["awaiting_question"] = "approval"

        return await finalize_and_reply(
            preview_msg,
            changed=True,
            preview=True,
            committed=False,
            proposal_id=proposal_id,
            state=before_inputs,
            defined=defined,
            detail=detail,
            undo=undo,
            needs=needs,
            placements=proposed_placements,
            summary=new_summary,
            before_summary=summary,
            failing_checks=failing_checks,
            diff=diff,
            partial=partial,
            unsupported=unsupported,
        )

    await _persist_check(proj_id, violations, new_summary, db)
    session["pending_proposal"] = None
    session["awaiting_question"] = None
    session["event_type"] = None
    session["attendee_count"] = None
    session["seating_preference"] = None

    message = joined
    if room_defined:
        message += _score_note(summary, new_summary)
    else:
        message += f" The compliance score is {new_summary.get('score')}%."

    if llm.available():
        try:
            polished = await asyncio.wait_for(
                llm.compose_edit_summary(
                    body.message,
                    executor.facts(inputs, new_summary, violations=violations),
                    {"messages": deduped, "detail": detail},
                    is_preview=False,
                ),
                timeout=6.0,
            )
            if polished:
                message = polished
        except Exception as exc:
            logger.debug("compose_edit_summary fallback: %s", exc)

    return await finalize_and_reply(
        message,
        changed=True,
        preview=False,
        committed=True,
        state=inputs,
        defined=defined,
        detail=detail,
        undo=undo,
        needs=needs,
        placements=await _placements(proj_id, db),
        summary=new_summary,
        failing_checks=failing_checks,
    )


def _failing(summary):
    return {c["title"] for c in summary.get("checks", []) if c["status"] == "fail"}


def _preview_voice(message):
    """Describe a proposal without claiming it has already changed the plan."""
    verbs = {
        "placed": "place",
        "moved": "move",
        "removed": "remove",
        "cleared": "clear",
        "rotated": "rotate",
        "resized": "resize",
        "renamed": "rename",
        "duplicated": "duplicate",
        "replaced": "replace",
        "shifted": "shift",
        "arranged": "arrange",
        "prepared": "apply",
        "added": "add",
        "updated": "update",
    }
    return re.sub(
        r"(?m)^I (" + "|".join(verbs.keys()) + r")\b",
        lambda match: f"I can {verbs[match.group(1)]}",
        message,
    )


def _score_note(before, after):
    """What this turn did to the compliance verdict.

    Only checks that were passing *before* are attributed to the change. A rule
    the layout was already breaking is not something this turn caused, and
    saying "now failing X" about a pre-existing failure would pin the planner's
    own layout on their last sentence.
    """
    delta = (after.get("score") or 0) - (before.get("score") or 0)
    if delta == 0:
        return ""
    if delta > 0:
        return f" Compliance is now {after['score']}%, up {delta}."
    broke = sorted(_failing(after) - _failing(before))
    note = f" Heads up: the compliance score dropped {abs(delta)} points to {after['score']}%"
    if broke:
        return note + f" — this change broke {', '.join(broke)}."
    return note + ", from rules this layout was already failing."


def _rearrange_message(notes, summary, opener=None):
    if opener:
        parts = [f"{opener} The heuristic constraint solver placed "
                 f"{notes.get('tables', 0)} tables, seating {notes.get('seated', 0)} of "
                 f"{notes.get('requested_seats', 0)} guests. "
                 f"The rule engine scores the result {summary.get('score')}%."]
    else:
        parts = [f"This arrangement has {notes.get('tables', 0)} tables and seats "
                 f"{notes.get('seated', 0)} of {notes.get('requested_seats', 0)} planned guests. "
                 f"Its compliance score is {summary.get('score')}%."]
    short = notes.get("seating_shortfall")
    if short:
        parts.append(f" {short['seats_short']} seats short — the room cannot take "
                     f"{short['tables_needed']} tables with legal aisles.")
    if notes.get("skipped"):
        parts.append(f" Not placed: {', '.join(notes['skipped'])}.")
    return "".join(parts)


async def _apply(proj_id, project, ops, inputs, assets, db, commit: bool = True):
    """Apply planned operations, returning their exact inverse.

    Mirrors `compliance.router.apply_auto_resolve`: the plan is produced
    server-side from the layout as it stands, and the client cannot inject an
    operation of its own — it only sends a sentence.
    """
    by_id = {p["id"]: p for p in inputs["placements"]}
    undo = []
    created = []
    notes = None

    for op in ops:
        kind = op["kind"]

        if kind == "rearrange":
            undo.append({"kind": "restore_layout", "placements": [
                {"asset_id": _asset_id_of(p, assets), "x": p["x"], "y": p["y"],
                 "w": p["w"], "h": p["h"], "label": p["label"]}
                for p in inputs["placements"]]})
            if op.get("occupancy"):
                undo.append({"kind": "set_occupancy", "to": project.Proj_Occupancy})
                project.Proj_Occupancy = op["occupancy"]
            notes = await _resolve_layout(proj_id, project, inputs, assets, db)
            continue

        if kind == "set_room":
            # Read-merge-write on the blueprint, the same shape auto-resolve
            # already uses for door edits (`compliance.router.apply_auto_resolve`)
            # and the same shape the Layout Editor reads back. One undo entry
            # for the whole blueprint: size and openings are interdependent, so
            # restoring them piecemeal could leave a room that was never there.
            stored = _parse_json(project.Proj_CustomDimensions, {}) or {}
            # The snapshot has to be a *separate* dict: taking it from the same
            # object the merge below mutates would hand back an "undo" holding
            # the new room, and the turn would be unrevertable.
            undo.append({"kind": "restore_room", "custom": dict(stored)})
            custom = dict(stored)
            # The Layout Editor's `doorOrientation` reads hinge along the wall:
            # left/right edges swing from a top/bottom jamb, horizontal edges
            # from a left/right jamb. Normalise here, at the write boundary, so
            # a chat-built or Gemini-proposed room is stored in the same shape
            # the editor and the simulation already consume.
            doors = []
            for door in op["doors"]:
                item = dict(door)
                wall = str(item.get("wall") or "bottom").lower()
                allowed = ("top", "bottom") if wall in ("left", "right") else ("left", "right")
                hinge = str(item.get("hinge") or allowed[0]).lower()
                item["hinge"] = hinge if hinge in allowed else allowed[0]
                doors.append(item)
            for stale_key in ("floorplan", "boundary", "spaces"):
                custom.pop(stale_key, None)
            custom.update({"width": op["width"], "height": op["height"],
                           "doors": doors, "windows": [dict(w) for w in op["windows"]]})
            project.Proj_CustomDimensions = custom
            continue

        if kind == "add_placement":
            row = AssetPlacement(
                Proj_ID=proj_id, Asset_ID=op["asset_id"],
                AsstP_X=op["to"][0], AsstP_Y=op["to"][1], AsstP_Rotation=int(op.get("rotation") or 0),
                AsstP_Width=op["width"], AsstP_Height=op["height"],
                AsstP_Label=op["label"], AsstP_Config=op.get("config"))
            db.add(row)
            created.append(row)

        elif kind == "move_placement":
            row = await db.get(AssetPlacement, op["placement_id"])
            if row is None or row.Proj_ID != proj_id:
                continue                       # deleted mid-flight; skip, don't fail
            prev = by_id.get(op["placement_id"])
            undo.append({"kind": "move_placement", "placement_id": row.AsstP_ID,
                         "to": [float(prev["x"]), float(prev["y"])]})
            row.AsstP_X, row.AsstP_Y = op["to"][0], op["to"][1]

        elif kind == "rotate_placement":
            row = await db.get(AssetPlacement, op["placement_id"])
            if row is None or row.Proj_ID != proj_id:
                continue
            undo.append({"kind": "rotate_placement", "placement_id": row.AsstP_ID,
                         "rotation": int(row.AsstP_Rotation or 0)})
            row.AsstP_Rotation = int(op["rotation"]) % 360

        elif kind == "resize_placement":
            row = await db.get(AssetPlacement, op["placement_id"])
            if row is None or row.Proj_ID != proj_id:
                continue
            undo.append({"kind": "resize_placement", "placement_id": row.AsstP_ID,
                         "width": float(row.AsstP_Width) if row.AsstP_Width is not None else float(by_id.get(op["placement_id"], {}).get("w", 1.0)),
                         "height": float(row.AsstP_Height) if row.AsstP_Height is not None else float(by_id.get(op["placement_id"], {}).get("h", 1.0))})
            row.AsstP_Width = float(op["width"])
            row.AsstP_Height = float(op["height"])

        elif kind == "rename_placement":
            row = await db.get(AssetPlacement, op["placement_id"])
            if row is None or row.Proj_ID != proj_id:
                continue
            undo.append({"kind": "rename_placement", "placement_id": row.AsstP_ID,
                         "label": row.AsstP_Label})
            row.AsstP_Label = op["label"]

        elif kind == "configure_placement":
            row = await db.get(AssetPlacement, op["placement_id"])
            if row is None or row.Proj_ID != proj_id:
                continue
            undo.append({"kind": "configure_placement", "placement_id": row.AsstP_ID,
                         "config": dict(row.AsstP_Config) if isinstance(row.AsstP_Config, dict) else row.AsstP_Config})
            row.AsstP_Config = dict(op["config"]) if isinstance(op.get("config"), dict) else op.get("config")

        elif kind == "remove_placement":
            row = await db.get(AssetPlacement, op["placement_id"])
            if row is None or row.Proj_ID != proj_id:
                continue
            # Undo re-creates the asset rather than resurrecting the row, so it
            # comes back with a new AsstP_ID. Same asset, same place, new key.
            undo.append({"kind": "restore_placement", "asset_id": row.Asset_ID,
                         "x": float(row.AsstP_X), "y": float(row.AsstP_Y),
                         "w": float(row.AsstP_Width) if row.AsstP_Width is not None else None,
                         "h": float(row.AsstP_Height) if row.AsstP_Height is not None else None,
                         "rotation": row.AsstP_Rotation or 0,
                         "label": row.AsstP_Label})
            await db.delete(row)

    if commit:
        await db.commit()
        for row in created:
            await db.refresh(row)
            undo.append({"kind": "remove_placement", "placement_id": row.AsstP_ID})
    else:
        await db.flush()
        for row in created:
            undo.append({"kind": "remove_placement", "placement_id": row.AsstP_ID})
    return undo, notes


def _asset_id_of(placement, assets):
    entry = assets.get(placement.get("name"))
    return entry[0] if entry else None


async def _resolve_layout(proj_id, project, inputs, assets, db):
    """Whole-room re-solve. Same solver the AI-Assisted create flow runs."""
    from app.canvas.solver import solve_layout

    solved, notes = solve_layout(inputs["width"], inputs["height"], inputs["doors"],
                                 project.Proj_Occupancy or 100, assets, inputs["rules"],
                                 columns=inputs.get("columns"), boundary=inputs.get("boundary"), partitions=inputs.get("partitions"))
    existing = await db.execute(select(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id))
    for row in existing.scalars().all():
        await db.delete(row)
    db.add_all([
        AssetPlacement(Proj_ID=proj_id, Asset_ID=item["asset_id"],
                       AsstP_X=item["x"], AsstP_Y=item["y"], AsstP_Rotation=0,
                       AsstP_Width=item["w"], AsstP_Height=item["h"],
                       AsstP_Label=item["label"])
        for item in solved])
    return notes


@router.post("/projects/{proj_id}/undo")
async def assistant_undo(
    proj_id: int,
    body: AssistantUndoRequest,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Reverse one assistant turn using the inverse it handed back."""
    user_id = int(current_user.User_ID)
    project = await get_owned_project(proj_id, user_id, db)

    for act in body.undo:
        kind = act.get("kind")

        if kind == "set_occupancy":
            project.Proj_Occupancy = act.get("to")

        elif kind == "restore_room":
            # The blueprint exactly as it was, including "there wasn't one" —
            # an empty snapshot restores to None so the project goes back to
            # having no room at all rather than to an empty dict that reads as
            # one. `Proj_CustomDimensions` is nullable (models.py:95).
            custom = act.get("custom") or None
            project.Proj_CustomDimensions = custom

        elif kind == "restore_layout":
            existing = await db.execute(
                select(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id))
            for row in existing.scalars().all():
                await db.delete(row)
            await db.flush()
            db.add_all([
                AssetPlacement(Proj_ID=proj_id, Asset_ID=p["asset_id"],
                               AsstP_X=p["x"], AsstP_Y=p["y"], AsstP_Rotation=0,
                               AsstP_Width=p["w"], AsstP_Height=p["h"],
                               AsstP_Label=p["label"])
                for p in act.get("placements", []) if p.get("asset_id")])

        elif kind == "restore_placement":
            db.add(AssetPlacement(
                Proj_ID=proj_id, Asset_ID=act["asset_id"],
                AsstP_X=act["x"], AsstP_Y=act["y"],
                AsstP_Rotation=act.get("rotation") or 0,
                AsstP_Width=act.get("w"), AsstP_Height=act.get("h"),
                AsstP_Label=act.get("label")))

        else:
            row = await db.get(AssetPlacement, act.get("placement_id"))
            if row is None or row.Proj_ID != proj_id:
                continue
            if kind == "move_placement":
                row.AsstP_X, row.AsstP_Y = act["to"][0], act["to"][1]
            elif kind == "rotate_placement":
                row.AsstP_Rotation = int(act["rotation"]) % 360
            elif kind == "resize_placement":
                row.AsstP_Width = float(act["width"])
                row.AsstP_Height = float(act["height"])
            elif kind == "rename_placement":
                row.AsstP_Label = act.get("label")
            elif kind == "configure_placement":
                row.AsstP_Config = dict(act["config"]) if isinstance(act.get("config"), dict) else act.get("config")
            elif kind == "remove_placement":
                await db.delete(row)

    await db.commit()

    inputs = await _load_engine_inputs(proj_id, db)
    # Undoing a `set_room` turn can leave the project with no room again, so the
    # response is gated the same way the chat's is — no placeholder geometry
    # reported as though it were the planner's venue.
    room_defined = _room_defined(project, inputs)
    if not room_defined:
        return {"placements": await _placements(proj_id, db), "summary": {},
                "seating": None, "venue": None, "room_defined": False,
                "changed": True, "suggestions": list(executor.ROOM_SUGGESTIONS),
                "layout_fingerprint": conversation.compute_layout_fingerprint(inputs)}

    violations, summary = _evaluate(proj_id, inputs)
    await _persist_check(proj_id, violations, summary, db)
    return {"placements": await _placements(proj_id, db), "summary": summary,
            "seating": executor.seating(inputs), "venue": _venue(inputs),
            "room_defined": True, "changed": True,
            "layout_fingerprint": conversation.compute_layout_fingerprint(inputs)}


@router.delete("/projects/{proj_id}/session")
async def reset_assistant_session(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Clear the project's planning session so the planner can start a fresh conversation."""
    user_id = int(current_user.User_ID)
    await get_owned_project(proj_id, user_id, db)
    fresh = conversation.default_session_dict(proj_id)
    saved = await conversation.save_session(proj_id, fresh, db)
    return {"session": conversation.serialize_session_for_client(saved)}


def _build_assets_catalog(assets: dict) -> list[dict]:
    catalog = []
    for name, meta in assets.items():
        _id, w, l, cat = meta
        entry = {
            "name": name,
            "category": cat,
            "size_m": [round(float(w), 2), round(float(l), 2)],
        }
        seats = seats_for_asset(name)
        if seats:
            entry["seats"] = seats
        dyn = dynamic_spec_for_asset(name=name, category=cat)
        if dyn:
            entry["dynamic"] = {
                "kind": dyn["kind"],
                "max_chairs": dyn["max_chairs"],
                "supports_head_chairs": dyn["supports_head_chairs"],
            }
        catalog.append(entry)
    return catalog


def _build_rules_summary(rules: dict) -> list[dict]:
    return [
        {
            "metric": metric,
            "title": getattr(r, "Frcode_Title", metric),
            "value": float(getattr(r, "Frcode_Value", 0.0)),
            "unit": getattr(r, "Frcode_Unit", ""),
            "operator": getattr(r, "Frcode_Operator", ""),
            "section": getattr(r, "Frcode_Section", ""),
        }
        for metric, r in (rules or {}).items()
    ]


def _default_doors_for_exit_count(width: float, height: float, exit_count: int) -> list[dict]:
    walls = ("bottom", "top", "right", "left")
    raw = []
    count = max(1, min(8, int(exit_count or 2)))
    for idx in range(count):
        dtype = "entrance" if idx == 0 else "exit"
        raw.append({
            "wall": walls[idx % len(walls)],
            "type": dtype,
            "width": DEFAULT_DOOR_WIDTH[dtype],
        })
    return _distribute(raw, width, height)


@router.post("/projects/{proj_id}/generate-from-brief")
async def assistant_generate_from_brief(
    proj_id: int,
    body: AssistantBriefRequest,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Generate an initial compliant layout from a multi-paragraph project creation brief."""
    from app.billing.quotas import enforce_monthly_quota
    from app.moderation.quotas import check_gemini_fair_use

    await enforce_monthly_quota(db, current_user, "ai_tokens")
    await check_gemini_fair_use(db, current_user)

    user_id = int(current_user.User_ID)
    project = await get_owned_project(proj_id, user_id, db)
    inputs = await _load_engine_inputs(proj_id, db)
    room_defined = _room_defined(project, inputs)
    assets = await _assets_by_name(db)
    session = await conversation.load_session(proj_id, db)

    brief_text = (body.brief or "").strip()
    form_meta = {
        "project_name": body.project_name or getattr(project, "Proj_Name", None),
        "event_type": body.event_type or getattr(project, "Proj_EventType", None),
        "expected_guests": body.expected_guests or inputs.get("occupancy") or getattr(project, "Proj_Occupancy", None),
        "room_width_m": body.room_width_m,
        "room_length_m": body.room_length_m,
        "exit_count": body.exit_count,
        "venue_name": body.venue_name or getattr(project, "Proj_VenueName", None),
        "event_date": body.event_date,
    }
    assets_catalog = _build_assets_catalog(assets)
    rules_summary = _build_rules_summary(inputs.get("rules") or {})

    # 1. Plan from Gemini (20s timeout) with full live asset + RA 9514 rule context
    plan_payload = None
    try:
        plan_payload = await asyncio.wait_for(
            llm.plan_project_brief(brief_text, form_meta, assets_catalog, rules_summary),
            timeout=20.0,
        )
    except Exception as exc:
        logger.debug("llm.plan_project_brief failed or timed out: %s", exc)

    unavailable_requests = []
    if isinstance(plan_payload, dict) and isinstance(plan_payload.get("unavailable_requests"), list):
        unavailable_requests = [
            conversation.clean_str(u) for u in plan_payload["unavailable_requests"][:10]
        ]
        unavailable_requests = [u for u in unavailable_requests if u]

    det_fallbacks = parse_requests(brief_text, assets_by_name=assets) if brief_text else []
    raw_cmds = plan_payload.get("commands") if isinstance(plan_payload, dict) else None
    if isinstance(raw_cmds, list) and raw_cmds:
        # Do not pair Gemini's brief commands by index with regex-split clauses:
        # clause order differs from Gemini's ordered command list, and an index
        # mismatch would replace a skipped command with an unrelated fallback.
        intents = coerce_all(
            raw_cmds,
            [],
            assets_by_name=assets,
            max_commands=MAX_BRIEF_COMMANDS,
        )
        intents = [s for s in intents if s.get("action") != "unknown"]
        if not intents:
            intents = det_fallbacks[:MAX_BRIEF_COMMANDS]
            understood_by = "keywords"
        else:
            understood_by = "gemini"
    else:
        intents = det_fallbacks[:MAX_BRIEF_COMMANDS]
        understood_by = "keywords"

    # 2. Check required brief details: room dimensions, exits/doors, and event type
    set_room_step = next(
        (s for s in intents if s.get("action") == "set_room" and s.get("width") and s.get("height")),
        None,
    )
    has_set_room = set_room_step is not None
    if not room_defined and not has_set_room and body.room_width_m and body.room_length_m:
        w = max(ROOM_MIN_M, min(ROOM_MAX_M, float(body.room_width_m)))
        h = max(ROOM_MIN_M, min(ROOM_MAX_M, float(body.room_length_m)))
        doors = _default_doors_for_exit_count(w, h, body.exit_count or 2)
        set_room_step = {
            "action": "set_room",
            "asset": None,
            "count": None,
            "count_requested": None,
            "guests": None,
            "location": {"kind": "anywhere"},
            "issue": None,
            "width": w,
            "height": h,
            "doors": doors,
            "windows": [],
            "question": "",
        }
        intents.insert(0, set_room_step)
        has_set_room = True

    detected_event_type, _ = conversation._extract_event_type_and_noun(brief_text)
    raw_event_type = conversation.clean_str(
        body.event_type
        or (plan_payload.get("event_type") if isinstance(plan_payload, dict) else None)
        or detected_event_type
        or (getattr(project, "Proj_EventType", None) if str(getattr(project, "Proj_EventType", "") or "").lower() not in ("", "other", "general", "custom") else None)
    )
    has_doors_info = bool(
        room_defined
        or body.exit_count
        or (set_room_step and set_room_step.get("doors"))
        or re.search(r"\b(?:exits?|entrances?|doors?|doorways?|egress|labasan|pultahan)\b", brief_text, re.I)
    )
    missing_items = []
    if not room_defined and not has_set_room:
        missing_items.append("room dimensions (width × length in metres)")
    if not has_doors_info:
        missing_items.append("door and exit locations (or number of exits)")
    if not raw_event_type:
        missing_items.append("event type (e.g. conference, banquet, wedding, workshop, exhibition)")

    if missing_items:
        session.setdefault("preferences", {})["pending_brief"] = brief_text
        if raw_event_type:
            session["event_type"] = raw_event_type.lower()
        if form_meta.get("expected_guests"):
            session["attendee_count"] = int(form_meta["expected_guests"])
        session["awaiting_question"] = "brief_details"
        if len(missing_items) == 1:
            missing_str = missing_items[0]
        elif len(missing_items) == 2:
            missing_str = f"{missing_items[0]} and {missing_items[1]}"
        else:
            missing_str = ", ".join(missing_items[:-1]) + f", and {missing_items[-1]}"
        ask_text = (
            f"Before I generate the layout, I still need your {missing_str}. "
            f"For example: “It’s a 20 by 15 m conference hall with the main entrance on the south wall and an emergency exit on the north wall.”"
        )
        payload = {
            "reply": ask_text,
            "intent": intents[-1] if intents else {"action": "unknown"},
            "understood_by": understood_by,
            "changed": False,
            "preview": False,
            "committed": False,
            "venue": _venue(inputs, room_defined),
            "room_defined": room_defined,
            "seating": executor.seating(inputs) if room_defined else None,
            "needs": "room_size" if (not room_defined and not has_set_room) else "brief_details",
            "suggestions": list(executor.ROOM_SUGGESTIONS) if (not room_defined and not has_set_room) else [],
            "follow_ups": list(executor.ROOM_SUGGESTIONS)[:2] if (not room_defined and not has_set_room) else [],
            "placements": await _placements(proj_id, db),
            "summary": {},
            "layout_fingerprint": conversation.compute_layout_fingerprint(inputs),
        }
        user_msg = brief_text or "Generate layout from project details"
        conversation.append_turn_to_session(session, user_msg, payload)
        saved = await conversation.save_session(proj_id, session, db)
        payload["session"] = conversation.serialize_session_for_client(saved)
        return payload

    if (session.get("preferences") or {}).get("pending_brief"):
        session["preferences"].pop("pending_brief", None)
    session["awaiting_question"] = None

    # 3. Ensure there is at least a seating/event setup if brief only gave event type & guests
    has_write_asset = any(s.get("action") in ("add", "generate", "rearrange") for s in intents)
    if not has_write_asset:
        ev_type = (raw_event_type or "").strip().lower()
        guests_val = form_meta.get("expected_guests")
        if ev_type or guests_val:
            prop_cmds, _ = conversation.select_event_proposal_commands(
                {"event_type": ev_type or "event", "attendee_count": guests_val or 12},
                assets,
            )
            if prop_cmds:
                intents.extend(prop_cmds)

    # Sort so set_room always executes before placements
    intents.sort(key=lambda s: 0 if s.get("action") == "set_room" else 1)

    # 4. Execute validated commands via the constraint solver
    lines, detail, undo, partial_notes = [], [], [], []
    changed = False
    defined = room_defined
    needs = None
    for step in intents:
        action = step.get("action")
        if action in ("ask", "unknown"):
            continue
        if _blocked_on_room(action, defined):
            needs = "room_size"
            continue
        plan = executor.plan_command(step, inputs, assets)
        if not plan["ops"]:
            if plan.get("message"):
                partial_notes.append(plan["message"])
            needs = needs or plan.get("needs")
            continue
        step_undo, notes = await _apply(proj_id, project, plan["ops"], inputs, assets, db, commit=True)
        undo = step_undo + undo
        detail.extend(plan["detail"])
        changed = True
        if any(op["kind"] == "set_room" for op in plan["ops"]):
            defined = True
        inputs = await _load_engine_inputs(proj_id, db)
        msg = _rearrange_message(notes, _evaluate(proj_id, inputs)[1], opener=plan.get("opener")) if notes else plan["message"]
        if msg:
            lines.append(msg)
            if any(k in msg.lower() for k in ("only ", "could not fit", "short", "not placed")):
                partial_notes.append(msg)

    if not defined:
        reply_text = (
            "Tell me your room dimensions and where the doors are (for example, “20 by 15 m hall, "
            "entrance on the south wall, fire exit on the north wall”) so I can generate the layout."
        )
        return {
            "reply": reply_text,
            "intent": intents[-1] if intents else {"action": "unknown"},
            "understood_by": understood_by,
            "changed": False,
            "preview": False,
            "committed": False,
            "venue": None,
            "room_defined": False,
            "seating": None,
            "needs": "room_size",
            "suggestions": list(executor.ROOM_SUGGESTIONS),
            "follow_ups": list(executor.ROOM_SUGGESTIONS)[:3],
            "placements": await _placements(proj_id, db),
            "summary": {},
            "layout_fingerprint": conversation.compute_layout_fingerprint(inputs),
        }

    violations, new_summary = _evaluate(proj_id, inputs)
    failing_checks = sorted(list(_failing(new_summary)))
    await _persist_check(proj_id, violations, new_summary, db)

    # 5. Compose natural walkthrough summary grounded in live engine facts
    facts = executor.facts(inputs, new_summary, violations=violations)
    facts["available_library_assets"] = [a["name"] for a in assets_catalog]
    facts["project_name"] = form_meta["project_name"]

    natural_summary = None
    try:
        natural_summary = await asyncio.wait_for(
            llm.compose_brief_summary(brief_text, facts, unavailable_requests, partial_notes),
            timeout=20.0,
        )
    except Exception as exc:
        logger.warning("llm.compose_brief_summary failed or timed out: %s", exc)

    if not natural_summary:
        seating_info = executor.seating(inputs)
        parts = [
            f"I’ve set up your {inputs['width']:g} × {inputs['height']:g} m venue for "
            f"{form_meta['project_name'] or 'your event'} with {seating_info['assets_placed']} placed assets "
            f"({seating_info['seats_placed']} seats for {seating_info['planned_guests']} expected guests)."
        ]
        score_val = new_summary.get("score")
        if score_val is not None:
            if failing_checks:
                parts.append(f"Preliminary RA 9514 compliance is {score_val}% (flagging {', '.join(failing_checks)}).")
            else:
                parts.append(f"Preliminary RA 9514 compliance is {score_val}% with all evaluated checks passing.")
        elif failing_checks:
            parts.append(f"Preliminary RA 9514 checks flagged {', '.join(failing_checks)}.")
        else:
            parts.append("All evaluated preliminary RA 9514 checks are passing.")
        if unavailable_requests:
            parts.append(
                f"Note: {', '.join(unavailable_requests)} {'are' if len(unavailable_requests) > 1 else 'is'} "
                f"not in your current asset library, so I skipped {'them' if len(unavailable_requests) > 1 else 'it'}."
            )
        if partial_notes:
            parts.append(partial_notes[0])
        natural_summary = " ".join(parts)

    final_intent = intents[-1] if intents else {"action": "generate"}
    follow_ups = _assistant_follow_ups(inputs, new_summary, defined, session, final_intent, changed, False)
    user_label = brief_text if brief_text else (
        f"Set up {form_meta['event_type'] or 'event'} for {form_meta['expected_guests'] or ''} guests".strip()
    )

    payload = {
        "reply": natural_summary,
        "intent": final_intent,
        "understood_by": understood_by,
        "changed": changed,
        "preview": False,
        "committed": changed,
        "venue": _venue(inputs, defined),
        "room_defined": defined,
        "seating": executor.seating(inputs),
        "detail": detail,
        "undo": undo,
        "placements": await _placements(proj_id, db),
        "summary": new_summary,
        "failing_checks": failing_checks,
        "unavailable_requests": unavailable_requests,
        "layout_fingerprint": conversation.compute_layout_fingerprint(inputs),
        "follow_ups": follow_ups,
    }
    conversation.append_turn_to_session(session, user_label, payload)
    saved = await conversation.save_session(proj_id, session, db)
    payload["session"] = conversation.serialize_session_for_client(saved)
    return payload
