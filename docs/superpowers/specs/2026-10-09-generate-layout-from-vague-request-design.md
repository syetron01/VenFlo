# Generate Layout From Vague Request — Design

**Date:** 2026-10-09
**Status:** Approved
**Area:** `backend/app/assistant/` (Layout Assistant / AI Asset Placement)

## Problem

A planner typed "placed some assets for a gathering" and the assistant answered with
its canned capability fallback ("I did not follow that. I can answer questions…").
Every event-level phrasing — "set the room up", "fill the room", "place some
furniture" — lands on `unknown`, because the grammar only understands specific
assets, counts and places.

The product already owns the right machinery: the `rearrange` action runs the
heuristic constraint solver (`app/canvas/solver.py:solve_layout`) and generates the
standard MICE starter layout for a headcount. It is simply never triggered by a
general setup request. This spec adds that trigger without widening what the model
is allowed to decide: language classifies, the solver places, the rule engine scores.

## Requirements (as approved)

1. A vague placement request ("place some assets for a gathering") generates a
   full layout using the project's planned headcount (`Proj_Occupancy`), announced
   and undoable. No extra confirmation turn when a headcount is already known.
2. If the project has no headcount, the assistant asks for one in plain text; the
   reply is understood as the answer (no frontend changes, no quick-reply chips).
3. If the room already has assets, the assistant does not replace them. It says so
   and offers the existing explicit paths: "start over" (`rearrange`) or name assets.
4. The asset mix is always the solver's standard MICE set (stage, registration,
   buffet, tables for the headcount, extinguishers, exit signs). Gemini's job is
   interpretation only.
5. The model still never emits coordinates or dimensions. `generate` is a closed
   grammar action, validated by `coerce`, with a deterministic fallback parser.

## Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Routing | New `generate` action in the grammar | Keeps the closed-grammar contract: Gemini can classify it, `coerce` validates it, the pattern parser catches it without an API key, `executor` stays pure |
| Write path | Reuses the existing `rearrange` op + `_resolve_layout` | Same solver, same undo (`restore_layout` + `set_occupancy`), same re-scoring — no new write vocabulary |
| Replacement | Never on a `generate` turn | A three-word sentence must not wipe a checked layout; "start over"/"from scratch" already parse to `rearrange`, which is the explicit, undoable path |
| Headcount | `guests` in the message, else `Proj_Occupancy` | Every create path collects occupancy (default 100); asking is reserved for old projects without one |
| Clarification UI | Plain text question + reply continuation via `previous` | No frontend change; mirrors the existing `room_size` / `focus` continuation pattern |
| Asset mix | Solver's standard MICE set | KB scope is MICE (conferences, exhibitions); new style profiles are out of scope for v1 |

## Architecture

### 1. Grammar (`app/assistant/intent.py`)

- `ACTIONS` gains `"generate"`, between `"rearrange"` and `"set_room"`.
- New `_SETUP` pattern, checked in `parse_command` after the `set_room` branch and
  before `_REMOVE`/`_MOVE`/`_ADD`, gated on `not asset`:
  - setup verbs with a room noun: "set/fill (it|this|the room|hall|ballroom|venue|space|floor) (up|out)"
  - "furnish/prepare the (room|hall|ballroom|venue|space|floor)"
  - a vague object: "place/placed/put/add … some|a few|the … assets?|furniture|stuff|things"
  - a setup for an event: "set/prepare/plan … for a gathering|event|function|party|reception|conference|…"
- A named asset always wins: "set up 4 booths" resolves `asset` first and stays `add`.
- Headcount continuation: when the deterministic parse would be `unknown` and
  `previous["action"] == "generate"`, a stated headcount ("120 guests") or a bare
  number ("120", 1–5000) becomes `generate` with `guests` set.
- `generate` commands carry no geometry: `width/height/doors/windows` stay
  `None`/empty, exactly like every non-`set_room` action.
- Explicit `rearrange` phrasings keep their shipped behavior and are not routed
  through the new guards: `_REARRANGE` is checked first, so "arrange the room",
  "start over" and "from scratch" still wipe and regenerate immediately (already
  undoable). Only the new `_SETUP` phrasings get the ask-before-replacing guard.

### 2. Model contract (`app/assistant/llm.py`)

- `INTENT_PROMPT` gains the action description: `generate` = the planner asked for
  the room to be set up or furnished in general terms without naming assets; the
  solver decides a standard layout's contents.
- Rules added: never use `generate` when the planner names an asset (that is `add`);
  if the recent conversation asked for a guest count and the planner replies with a
  number, return `generate` with that number in `guests`.
- The JSON schema is unchanged (`guests` already exists). No new field.

### 3. Coercion (`app/assistant/intent.py:coerce`)

- `generate` is accepted as-is (it is in `ACTIONS`); guests are validated by the
  existing 1–5000 clamp.
- Guard: a model-proposed `generate` whose deterministic fallback is a specific
  instruction (`add`/`remove`/`move` with an asset) is discarded for the fallback.
  A model may recognize a general setup request; it may not widen a specific
  instruction into a whole-room generate.
- The reverse (model says `add` with no asset, fallback says `generate`) already
  falls back correctly through the existing "no asset → return fallback" path.

### 4. Executor (`app/assistant/executor.py`)

New pure planner `_plan_generate(intent, inputs)`, wired into `plan_command`:

| Room state | Headcount | Result |
|---|---|---|
| has placements | any | no ops. Message: room already has N assets; say "start over" for a fresh full layout, or name what to add. `needs="confirm_replace"` |
| empty | `guests` stated, else `inputs["occupancy"]` > 0 | op `{"kind": "rearrange", "occupancy": guests or None}`; message opener names the headcount source ("the 150 guests you mentioned" / "the 100 guests planned for this project"). Solving, scoring and Undo are the existing `rearrange` path. |
| empty | none | no ops. Message asks how many guests; `needs="plan_headcount"` |

- `_rearrange_message` gains an optional `opener`: with one it reads "Setting the
  room up for … The heuristic constraint solver placed 17 tables, seating 100 of
  100 guests. The rule engine scores the result 92%."; without one it is unchanged
  ("Re-ran the heuristic constraint solver — …").
- `_plan_add` with a `None` asset currently emits `“None” is not in the asset
  library…`; it now asks for a subject and points at "set the room up". (The
  `_SETUP` pattern makes this path rare, but it must not leak `None`.)
- `suggestions()` offers "Set the room up for a gathering" first when the canvas
  is empty, so the capability is discoverable.

### 5. Router (`app/assistant/router.py`)

- `_blocked_on_room` needs no code change (`generate` is not `set_room`, so it
  waits for a room); its test list is updated.
- The write loop passes `plan.get("opener")` to `_rearrange_message`.
- Nothing else changes: the op kind is `rearrange`, so `_apply`, undo, rescoring
  and the score note are the shipped paths.

## Data Flow

1. Planner types "placed some assets for a gathering" in AI Asset Placement.
2. `parse_requests` reads it as one `generate` command (pattern parser); Gemini,
   when configured, returns the same action and `coerce_all` confirms it.
3. Router: room exists, so the write path runs `_plan_generate`. Empty room,
   `Proj_Occupancy = 100` → op `rearrange`.
4. `_apply` snapshots the layout for Undo, `_resolve_layout` runs `solve_layout`,
   `_evaluate` re-scores, reply carries placements, score, opener + notes, `undo`.

## Messages (representative)

- Generate, project headcount: "Setting the room up for the 100 guests planned for
  this project. The heuristic constraint solver placed 17 tables, seating 102 of
  100 guests. The rule engine scores the result 92%."
- Generate, stated headcount: "Setting the room up for the 150 guests you
  mentioned. …"
- No headcount: "How many guests are you setting the room up for? Tell me a
  number — for example “120 guests” — and I will run the solver for a full
  compliant layout."
- Non-empty: "This room already has 12 assets placed, and setting it up from
  scratch would replace them. Say “start over” if you want the solver to lay out a
  fresh compliant plan, or tell me what to add instead — for example “add 4
  exhibition booths”."

## Testing

All in `backend/tests/test_assistant.py` (pytest, no DB; run with
`.venv/Scripts/python.exe -m pytest tests/ -v`).

- **Parser:** the reported phrasing and variants parse to `generate`; "set up 4
  booths" stays `add`; questions stay `ask`; the headcount follow-up ("120 guests",
  bare "120") becomes `generate` with `guests=120`; gibberish stays `unknown`.
- **Coercion:** model-proposed `generate` with guests is accepted; a model cannot
  widen a specific `add` fallback into `generate`.
- **Executor:** the three table rows above, including the occupancy announcement
  text and the no-ops on a populated room.
- **Router/helpers:** `_blocked_on_room("generate", False)` is `True`;
  `_rearrange_message(..., opener=...)` renders the setup wording.
- **Suggestions:** the empty-canvas editor list offers the setup prompt.

## Verification

Backend only — no frontend changes. `pytest tests/test_assistant.py -v`, then the
full backend suite for regressions, plus a manual pass on a premium project:
empty room + "placed some assets for a gathering" → layout generated, score chip,
Undo works; populated room → the ask-before-replace reply; project without
occupancy → the headcount question and its follow-up.
