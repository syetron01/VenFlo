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
from app.assistant.intent import coerce_all, parse_requests
from app.auth.middleware import require_premium
from app.canvas.router import _placement_to_response
from app.compliance.router import (_evaluate, _load_engine_inputs, _parse_json,
                                   _persist_check)
from app.models import (Asset, AssetPlacement, FlowAnalyticsReport, SimulationRun,
                        User)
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
            "boundary": inputs.get("boundary") or {"kind": "rectangular"},
            "geometry_source": inputs.get("geometry_source", "default"),
            "geometry_limitations": list(inputs.get("geometry_limitations") or [])}


# The workflow screens the panel floats over. A `screen` outside this set is
# ignored rather than refused — it only picks starter prompts, and a stale
# client must not lose the ability to chat over a cosmetic field.
SCREENS = ("layout", "compliance", "simulation", "flow")


async def _latest_simulation(proj_id, db):
    """The project's most recent simulation run, or None.

    Joined to its flow report rather than left-joined on purpose: a run whose
    report was never written has no metrics to quote, and naming a run the
    assistant can then say nothing about is worse than saying there is none.
    Ordering mirrors `app/simulation/router.py`'s own latest-run query.

    Returned as a plain dict of stored values — every number here came out of
    the simulation engine and was written to the database. The one derived
    figure, the evacuation margin, is a subtraction of two of them, and it is
    computed here because `llm.compose_answer` is forbidden from inferring a
    number that is not already in the facts block.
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
    rset = float(far.Far_Rset) if far.Far_Rset is not None else None
    aset = float(far.Far_Aset) if far.Far_Aset is not None else None
    return {
        "event_phase": run.Sim_EventPhase,
        "run_at": run.Sim_RunAt.isoformat() if run.Sim_RunAt else None,
        "rset_s": rset,
        "aset_s": aset,
        "evac_margin_s": round(aset - rset, 1) if (rset is not None and aset is not None) else None,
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


def _model_context(inputs, summary, focus, room_defined=True, screen=None):
    """The room, in the terms the intent parser is allowed to reason about.

    Deliberately has no coordinates in it beyond the room's own size: the model
    is choosing between "near the stage" and "against the left wall", not
    picking a spot.
    """
    inventory = {}
    for p in inputs["placements"]:
        inventory[p.get("name", "Unknown")] = inventory.get(p.get("name", "Unknown"), 0) + 1
    if not room_defined:
        # Told plainly, so the model asks for the room instead of reasoning
        # about the engine's placeholder as if the planner had given it.
        return {"room_size_m": None,
                "room_is_not_defined_yet": True,
                "planned_guests": inputs.get("occupancy") or 0,
                "placed_now": inventory,
                "planner_is_looking_at": screen,
                "planner_clicked_a_spot": bool(focus)}
    return {
        "room_size_m": [round(inputs["width"], 2), round(inputs["height"], 2)],
        "planned_guests": inputs.get("occupancy") or 0,
        "placed_now": inventory,
        "exit_walls": sorted({d.get("wall") for d in inputs["doors"]
                              if str(d.get("type", "")).lower() in ("entrance", "exit")}),
        # Which screen the planner is on. "Why is it slow?" is a question about
        # a run on the Simulation screen and about aisles on the editor.
        "planner_is_looking_at": screen,
        "planner_clicked_a_spot": bool(focus),
        "compliance_score": summary.get("score"),
    }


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
    project = await get_owned_project(proj_id, current_user.User_ID, db)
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
    }


@router.post("/projects/{proj_id}/chat")
async def assistant_chat(
    proj_id: int,
    body: AssistantChatRequest,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    inputs = await _load_engine_inputs(proj_id, db)
    # A project created through AI-Assisted with no Venue Type has no room yet.
    # The engine's inputs still load — it substitutes a 20 × 15 m placeholder so
    # it always has something to measure — but none of those numbers describe
    # the planner's venue, so nothing derived from them may be reported until a
    # `set_room` turn has replaced them with the room they actually have.
    room_defined = _room_defined(project, inputs)
    _, summary = _evaluate(proj_id, inputs) if room_defined else (None, {})
    screen = body.screen if body.screen in SCREENS else None

    focus = body.focus if (body.focus and len(body.focus) == 2) else None
    # One message may carry several instructions. Both readings return a list,
    # so "change the dimensions to 29 x 33, add 9 tables and a stage near the
    # exit" is three commands rather than the first one and two dropped.
    fallbacks = parse_requests(body.message, focus=focus, previous=body.previous)

    history = [t.model_dump() for t in body.history]
    proposed = await llm.parse_intent(body.message, history,
                                      _model_context(inputs, summary, focus, room_defined, screen))
    intents = coerce_all(proposed, fallbacks) if proposed else fallbacks
    understood_by = "gemini" if proposed else "keywords"

    # A room description anywhere in the message defines the room before the
    # rest of it is carried out. "Add 10 tables, a dimension of 40 by 20" is one
    # thought, and a planner should not have to learn that the clauses only work
    # in one order — nothing can be placed in a room that does not exist yet, so
    # the room goes first whatever position it was written in. Stable, so
    # everything else keeps the order it was said in.
    intents.sort(key=lambda s: 0 if s["action"] == "set_room" else 1)

    # The client sends the last command back as `previous` so a follow-up
    # ("two more") knows what it refers to — which means the last one.
    intent = intents[-1]

    def reply(text, changed=False, state=None, defined=None, **extra):
        state = state or inputs
        defined = room_defined if defined is None else defined
        return {"reply": text, "intent": intent, "understood_by": understood_by,
                "changed": changed, "venue": _venue(state, defined),
                "room_defined": defined,
                "seating": executor.seating(state) if defined else None, **extra}

    # ------------------------------------------- nothing to talk about yet
    # Checked after that reordering, so the message is only refused when it
    # describes no room at all — not merely when it mentions one second.
    if not room_defined and intents[0]["action"] != "set_room":
        # Deliberately including `ask`: every fact the assistant could offer
        # here — area, occupant load, aisle verdicts — would be measured off the
        # placeholder room, and an answer about a venue the planner does not
        # have is worse than no answer.
        return reply("Tell me about the room first and I will set it up — its size, and where "
                     "the doors are. For example: “It's a 20 by 15 metre hall, entrance on the "
                     "south wall, fire exit on the north wall.” Once the room exists I can "
                     "place assets in it and check it against RA 9514.",
                     needs="room_size", suggestions=list(executor.ROOM_SUGGESTIONS),
                     placements=await _placements(proj_id, db), summary=summary)

    assets = await _assets_by_name(db)
    lines, detail, undo = [], [], []
    needs = None
    changed = False
    defined = room_defined
    multi = len(intents) > 1

    # Loaded once, and only when something in this message actually asks a
    # question — a write turn has no use for it and should not pay for the join.
    sim = None
    if any(s["action"] in ("ask", "unknown") for s in intents):
        sim = await _latest_simulation(proj_id, db)

    for step in intents:
        action = step["action"]

        # ------------------------------------------------- read-only steps
        if action in ("ask", "unknown"):
            if multi and action == "unknown":
                # In a list of instructions, one that was not understood is
                # named and skipped. Answering it with the full facts block
                # would bury the steps that did run.
                lines.append("I did not follow one part of that, so I left it alone.")
                continue
            # Scored fresh if an earlier step in this same message already
            # wrote: a question answered from the summary this turn started
            # with would describe a layout the planner no longer has.
            data = executor.facts(inputs, _evaluate(proj_id, inputs)[1] if changed else summary,
                                  simulation=sim)
            grounded = executor.answer_question(step.get("question") or body.message, data)
            if action == "ask":
                phrased = await llm.compose_answer(step.get("question") or body.message, data)
                lines.append(phrased or grounded)
            else:
                lines.append("I did not follow that. " + grounded)
            continue

        # An instruction that needs a room, in a message whose earlier
        # instruction was supposed to supply one but could not. Said once for
        # the whole message however many instructions are waiting on it —
        # repeating it per instruction buries the reason in its own echo.
        #
        if _blocked_on_room(action, defined):
            if needs != "room_size":
                lines.append("I could not do the rest until the room exists — tell me a size "
                             "in that range and I will carry on with the rest of your message.")
            needs = "room_size"
            continue

        # ------------------------------------------------------ write steps
        plan = executor.plan_command(step, inputs, assets)
        if not plan["ops"]:
            lines.append(plan["message"])
            needs = needs or plan["needs"]
            continue

        step_undo, notes = await _apply(proj_id, project, plan["ops"], inputs, assets, db)
        # Reversing the whole turn means undoing the steps back to front, so
        # each new step's inverse goes in front of the ones before it.
        undo = step_undo + undo
        detail.extend(plan["detail"])
        changed = True
        if any(op["kind"] == "set_room" for op in plan["ops"]):
            defined = True

        # Re-read before planning the next step: "make it 29 × 33 and add 9
        # tables" has to fit those tables in the new room, not the old one.
        inputs = await _load_engine_inputs(proj_id, db)
        lines.append(_rearrange_message(notes, _evaluate(proj_id, inputs)[1]) if notes
                     else plan["message"])

    # One line per instruction, so a planner who asked for three things can see
    # what happened to each of them rather than reading a run-on paragraph.
    joined = ("\n".join(lines) if multi else (lines[0] if lines else ""))

    if not changed:
        return reply(joined or "I did not follow that.", needs=needs,
                     placements=await _placements(proj_id, db), summary=summary)

    # Score the layout as stored, once, after every step — so the verdict
    # describes the plan the planner now has rather than any intermediate one.
    violations, new_summary = _evaluate(proj_id, inputs)
    await _persist_check(proj_id, violations, new_summary, db)

    message = joined
    # A room that did not exist a moment ago has no "before" score to compare
    # against — reporting the first verdict as a rise from zero would credit
    # this turn with compliance it merely measured for the first time.
    if room_defined:
        message += _score_note(summary, new_summary)
    else:
        message += f" The rule engine scores the result {new_summary.get('score')}%."

    return reply(message, changed=True, state=inputs, defined=defined, detail=detail,
                 undo=undo, needs=needs,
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
            custom.update({"width": op["width"], "height": op["height"],
                           "doors": op["doors"], "windows": op["windows"]})
            project.Proj_CustomDimensions = custom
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
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Reverse one assistant turn using the inverse it handed back."""
    project = await get_owned_project(proj_id, current_user.User_ID, db)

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
                "changed": True, "suggestions": list(executor.ROOM_SUGGESTIONS)}

    violations, summary = _evaluate(proj_id, inputs)
    await _persist_check(proj_id, violations, summary, db)
    return {"placements": await _placements(proj_id, db), "summary": summary,
            "seating": executor.seating(inputs), "venue": _venue(inputs),
            "room_defined": True, "changed": True}
