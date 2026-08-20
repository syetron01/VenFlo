"""Layout Assistant endpoints — chat over the heuristic constraint solver.

Prefix: /assistant

The AI-Assisted project flow (KB `22-chapter3-storyboard.md`) ends with a
proposed layout the planner is expected to refine. Until now the only way to
refine it was to open the editor and drag things. This is the conversational
half: "add four tables near the stage", "move the buffet off the exit wall",
"how many people can this room legally hold".

THE DIVISION OF LABOUR
----------------------
    language      app/assistant/intent.py + llm.py   what was asked for
    geometry      app/assistant/executor.py          where that can legally go
    verdict       app/compliance/router.py           whether the result passes

Every write goes through the same predicates the rule engine measures with,
and every response carries the engine's fresh verdict on the layout it just
produced. The assistant therefore cannot introduce a violation without saying
so in the same breath — and if a request has no legal answer, it reports that
instead of placing something illegal.

Every change is reversible: the response carries `undo`, the exact inverse of
what was applied, in the same vocabulary auto-resolve uses.
"""

import logging

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.assistant import executor, llm
from app.assistant.intent import coerce, parse_command
from app.auth.middleware import get_current_user
from app.canvas.router import _placement_to_response
from app.compliance.router import _evaluate, _load_engine_inputs, _persist_check
from app.models import Asset, AssetPlacement, User
from app.ownership import get_owned_project
from app.schemas import AssistantChatRequest, AssistantUndoRequest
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


def _venue(inputs):
    return {"width": inputs["width"], "height": inputs["height"],
            "doors": inputs["doors"], "windows": inputs["windows"]}


def _model_context(inputs, summary, focus):
    """The room, in the terms the intent parser is allowed to reason about.

    Deliberately has no coordinates in it beyond the room's own size: the model
    is choosing between "near the stage" and "against the left wall", not
    picking a spot.
    """
    inventory = {}
    for p in inputs["placements"]:
        inventory[p.get("name", "Unknown")] = inventory.get(p.get("name", "Unknown"), 0) + 1
    return {
        "room_size_m": [round(inputs["width"], 2), round(inputs["height"], 2)],
        "planned_guests": inputs.get("occupancy") or 0,
        "placed_now": inventory,
        "exit_walls": sorted({d.get("wall") for d in inputs["doors"]
                              if str(d.get("type", "")).lower() in ("entrance", "exit")}),
        "planner_clicked_a_spot": bool(focus),
        "compliance_score": summary.get("score"),
    }


@router.get("/projects/{proj_id}/context")
async def assistant_context(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """What the panel needs to open: geometry, layout, verdict, starter prompts.

    The geometry returned here is the geometry the *compliance engine* uses, so
    the plan the planner sees beside the chat is the plan being scored.
    """
    await get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await _load_engine_inputs(proj_id, db)
    _, summary = _evaluate(proj_id, inputs)
    return {
        "venue": _venue(inputs),
        "placements": await _placements(proj_id, db),
        "summary": summary,
        "seating": executor.seating(inputs),
        "suggestions": executor.suggestions(inputs, summary),
        # Stated plainly so the panel can label which reading it is giving the
        # planner. A keyword match dressed up as AI would be a lie about how
        # the answer was reached.
        "ai_parsing": llm.available(),
    }


@router.post("/projects/{proj_id}/chat")
async def assistant_chat(
    proj_id: int,
    body: AssistantChatRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await _load_engine_inputs(proj_id, db)
    _, summary = _evaluate(proj_id, inputs)

    focus = body.focus if (body.focus and len(body.focus) == 2) else None
    fallback = parse_command(body.message, focus=focus, previous=body.previous)

    history = [t.model_dump() for t in body.history]
    proposed = await llm.parse_intent(body.message, history,
                                      _model_context(inputs, summary, focus))
    intent = coerce(proposed, fallback) if proposed else fallback
    understood_by = "gemini" if proposed else "keywords"

    def reply(text, changed=False, state=None, **extra):
        state = state or inputs
        return {"reply": text, "intent": intent, "understood_by": understood_by,
                "changed": changed, "venue": _venue(state),
                "seating": executor.seating(state), **extra}

    # ------------------------------------------------------ read-only paths
    if intent["action"] in ("ask", "unknown"):
        data = executor.facts(inputs, summary)
        grounded = executor.answer_question(intent.get("question") or body.message, data)
        if intent["action"] == "ask":
            phrased = await llm.compose_answer(intent.get("question") or body.message, data)
            text = phrased or grounded
        else:
            text = ("I did not follow that. " + grounded)
        return reply(text, placements=await _placements(proj_id, db), summary=summary)

    # ------------------------------------------------------ write paths
    assets = await _assets_by_name(db)
    plan = executor.plan_command(intent, inputs, assets)
    if not plan["ops"]:
        return reply(plan["message"], needs=plan["needs"],
                     placements=await _placements(proj_id, db), summary=summary)

    undo, notes = await _apply(proj_id, project, plan["ops"], inputs, assets, db)

    # Re-read the layout as stored and score *that*, so the verdict and the
    # seat count in the reply describe the plan the planner now has, not the
    # one the assistant intended to produce.
    fresh = await _load_engine_inputs(proj_id, db)
    violations, new_summary = _evaluate(proj_id, fresh)
    await _persist_check(proj_id, violations, new_summary, db)

    message = _rearrange_message(notes, new_summary) if notes else plan["message"]
    message += _score_note(summary, new_summary)

    return reply(message, changed=True, state=fresh, detail=plan["detail"], undo=undo,
                 placements=await _placements(proj_id, db), summary=new_summary)


def _failing(summary):
    return {c["title"] for c in summary.get("checks", []) if c["status"] == "fail"}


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


def _rearrange_message(notes, summary):
    parts = [f"Re-ran the heuristic constraint solver — {notes.get('tables', 0)} tables placed, "
             f"seating {notes.get('seated', 0)} of {notes.get('requested_seats', 0)} guests. "
             f"The rule engine scores the result {summary.get('score')}%."]
    short = notes.get("seating_shortfall")
    if short:
        parts.append(f" {short['seats_short']} seats short — the room cannot take "
                     f"{short['tables_needed']} tables with legal aisles.")
    if notes.get("skipped"):
        parts.append(f" Not placed: {', '.join(notes['skipped'])}.")
    return "".join(parts)


async def _apply(proj_id, project, ops, inputs, assets, db):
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

        if kind == "add_placement":
            row = AssetPlacement(
                Proj_ID=proj_id, Asset_ID=op["asset_id"],
                AsstP_X=op["to"][0], AsstP_Y=op["to"][1], AsstP_Rotation=0,
                AsstP_Width=op["width"], AsstP_Height=op["height"],
                AsstP_Label=op["label"])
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

    await db.commit()
    for row in created:
        await db.refresh(row)
        undo.append({"kind": "remove_placement", "placement_id": row.AsstP_ID})
    return undo, notes


def _asset_id_of(placement, assets):
    entry = assets.get(placement.get("name"))
    return entry[0] if entry else None


async def _resolve_layout(proj_id, project, inputs, assets, db):
    """Whole-room re-solve. Same solver the AI-Assisted create flow runs."""
    from app.canvas.solver import solve_layout

    solved, notes = solve_layout(inputs["width"], inputs["height"], inputs["doors"],
                                 project.Proj_Occupancy or 100, assets, inputs["rules"])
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
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Reverse one assistant turn using the inverse it handed back."""
    project = await get_owned_project(proj_id, current_user.User_ID, db)

    for act in body.undo:
        kind = act.get("kind")

        if kind == "set_occupancy":
            project.Proj_Occupancy = act.get("to")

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
            elif kind == "remove_placement":
                await db.delete(row)

    await db.commit()

    inputs = await _load_engine_inputs(proj_id, db)
    violations, summary = _evaluate(proj_id, inputs)
    await _persist_check(proj_id, violations, summary, db)
    return {"placements": await _placements(proj_id, db), "summary": summary,
            "seating": executor.seating(inputs), "venue": _venue(inputs)}
