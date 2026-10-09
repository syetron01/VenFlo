# Generate Layout From Vague Request — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A vague setup request ("placed some assets for a gathering") generates the solver's standard compliant layout for the project's headcount, announced and undoable, instead of the canned "I did not follow that" fallback.

**Architecture:** A new closed-grammar action `generate` recognized by both the pattern parser and the Gemini prompt; the executor turns it into the existing `rearrange` solver op (never on a populated room, never without a headcount — those two paths ask first). Positions remain 100% solver-authored.

**Tech Stack:** Python 3 / FastAPI backend (`backend/app/assistant/`), pytest. No frontend changes, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-09-generate-layout-from-vague-request-design.md`

## Global Constraints

- Backend only: `backend/app/assistant/{intent,llm,executor,router}.py` and `backend/tests/test_assistant.py`. Do not touch the frontend.
- The language model never emits coordinates or dimensions; `generate` carries no geometry (`width/height/doors/windows` stay None/empty).
- Asset mix is always `solve_layout`'s standard MICE set; no new placement profiles.
- Copy style follows the existing strings: curly quotes (“ ”), em dash (—), plain professional English.
- Run tests from `D:\Development\VenFlo\backend` with `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q` (PowerShell 5.1; no `&&`).
- The action name is exactly `generate`; the `needs` values are exactly `plan_headcount` and `confirm_replace`; the Plan-dict key carrying the announcement is exactly `opener`.
- Explicit `rearrange` phrasings ("arrange", "start over", "from scratch") keep shipped behavior — `_REARRANGE` is checked before `_SETUP`.

---

### Task 1: Parser recognizes setup requests as `generate`

**Files:**
- Modify: `backend/app/assistant/intent.py` (ACTIONS line 97; new `_SETUP` regex near `_ADD` line ~151; action chain in `parse_command` line ~429)
- Test: `backend/tests/test_assistant.py` (class `TestParsing`, line ~80; `TestRoomDescribedMidMessage.test_everything_else_does_wait_for_a_room`, line ~300)

**Interfaces:**
- Consumes: existing `parse_command(text, focus=None, previous=None)` and the `asset` variable resolved before the action chain.
- Produces: `parse_command("placed some assets for a gathering")["action"] == "generate"`; `"generate"` in `ACTIONS`.

- [ ] **Step 1: Write the failing tests**

Add to `TestParsing` in `backend/tests/test_assistant.py` (after `test_gibberish_stays_unknown`):

```python
    def test_placing_some_assets_is_a_setup_request(self):
        cmd = parse_command("placed some assets for a gathering")
        assert cmd["action"] == "generate"
        assert cmd["guests"] is None
        assert cmd["asset"] is None

    def test_setting_up_the_room_is_a_setup_request(self):
        assert parse_command("set up the room for a gathering")["action"] == "generate"

    def test_fill_and_furnish_are_setup_requests(self):
        assert parse_command("fill the room")["action"] == "generate"
        assert parse_command("furnish the hall")["action"] == "generate"

    def test_a_named_asset_beats_the_setup_reading(self):
        cmd = parse_command("set up 4 booths")
        assert cmd["action"] == "add"
        assert cmd["asset"] == "Exhibition Booth (3x3m)"
```

Update `test_everything_else_does_wait_for_a_room` to include the new action:

```python
        for action in ("add", "move", "remove", "clear", "rearrange", "generate"):
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q -k "setup_request or beats_the_setup or does_wait_for_a_room"`
Expected: FAIL — `generate` not in `ACTIONS`, action parses as `unknown`/`add`.

- [ ] **Step 3: Implement**

In `backend/app/assistant/intent.py`, change `ACTIONS`:

```python
ACTIONS = ("add", "remove", "move", "clear", "rearrange", "generate", "set_room", "ask", "unknown")
```

Add `_SETUP` next to `_REARRANGE`/`_CLEAR` (after `_QUESTION`):

```python
# A request for the room to be set up in general terms — a gathering, an event,
# "place some assets" — names no piece of furniture, so there is no `add` to
# perform and no question to answer. It is the "Generate Layout" flow: the
# solver lays out the standard compliant set for the planner's headcount.
# Read only when no asset was named, so "set up 4 booths" stays a specific
# `add`. Checked after `_REARRANGE`, whose phrasings keep their shipped
# behavior.
_SETUP = re.compile(
    r"\b(?:set|fill)\b(?:\s+up)?\s+"
    r"(?:it|this|these|things|everything|the\s+room|the\s+hall|the\s+ballroom|"
    r"the\s+venue|the\s+space|the\s+floor|our\s+room|my\s+room)\b(?:\s+up)?"
    r"|\b(?:furnish|prepare)\b[^.;]{0,30}\b(?:room|hall|ballroom|venue|space|floor)\b"
    r"|\b(?:place[ds]?|placing|put|putting|add(?:ed|ing)?|fill(?:ed|ing)?)\b"
    r"[^.;]{0,20}\b(?:some|a\s+few|several|the)\b[^.;]{0,20}\b"
    r"(?:assets?|furniture|stuff|things)\b"
    r"|\b(?:set|prepare|plan)\b[^.;]{0,20}\bfor\s+(?:a|an|the)\s+"
    r"(?:gathering|event|function|party|reception|conference|convention|"
    r"expo|exhibition|trade\s*show|seminar|assembly)\b"
)
```

In `parse_command`, insert one branch into the action chain, between the `set_room` branch and `elif re.search(_REMOVE, raw):`:

```python
    elif re.search(_SETUP, raw) and not asset:
        action = "generate"
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q`
Expected: PASS (144 passed).

- [ ] **Step 5: Commit**

```powershell
git add backend/app/assistant/intent.py backend/tests/test_assistant.py
git commit -m "feat(assistant): recognise general setup requests as a generate action"
```

---

### Task 2: Headcount follow-up answers the setup question

**Files:**
- Modify: `backend/app/assistant/intent.py` (`parse_command`, after the `_OPENING_SUBJECT` override, line ~459)
- Test: `backend/tests/test_assistant.py` (`TestParsing`)

**Interfaces:**
- Consumes: `parse_command`'s existing `previous` parameter (the client sends the last turn's command back), `guests` and `raw` locals.
- Produces: `parse_command("120 guests", previous=generate_cmd)` and `parse_command("120", previous=generate_cmd)` both return `action == "generate"`, `guests == 120`, `count is None`.

- [ ] **Step 1: Write the failing tests**

Add to `TestParsing`:

```python
    def test_a_headcount_answers_the_setup_question(self):
        asked = parse_command("set up the room")
        cmd = parse_command("120 guests", previous=asked)
        assert cmd["action"] == "generate"
        assert cmd["guests"] == 120

    def test_a_bare_number_answers_the_setup_question(self):
        asked = parse_command("place some assets")
        cmd = parse_command("120", previous=asked)
        assert cmd["action"] == "generate"
        assert cmd["guests"] == 120
        assert cmd["count"] is None

    def test_a_bare_number_alone_is_still_not_a_command(self):
        assert parse_command("120")["action"] != "generate"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q -k "answers_the_setup_question or bare_number_alone"`
Expected: FAIL — both follow-ups parse as `unknown`.

- [ ] **Step 3: Implement**

In `parse_command`, after the `_OPENING_SUBJECT` override block, add:

```python
    # The assistant asked how many guests the setup is for and the planner
    # answered with just that. After that question a bare number is the answer
    # to it, not a command of its own.
    if action == "unknown" and previous and previous.get("action") == "generate":
        if guests:
            action = "generate"
            count = requested = None
        else:
            bare = re.fullmatch(r"\d{1,4}", raw)
            if bare and 1 <= int(bare.group(1)) <= 5000:
                guests = int(bare.group(1))
                action = "generate"
                count = requested = None
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q`
Expected: PASS (147 passed).

- [ ] **Step 5: Commit**

```powershell
git add backend/app/assistant/intent.py backend/tests/test_assistant.py
git commit -m "feat(assistant): read a bare headcount as the answer to the setup question"
```

---

### Task 3: Coercion accepts model-proposed `generate`, blocks widening

**Files:**
- Modify: `backend/app/assistant/intent.py` (`coerce`, after the action-validation line ~677)
- Test: `backend/tests/test_assistant.py` (`TestModelIsBounded`)

**Interfaces:**
- Consumes: existing `coerce(candidate, fallback)` contract.
- Produces: `coerce({"action": "generate", ...}, fallback)` returns a `generate` command; a `generate` candidate over an `add`/`remove`/`move` fallback returns the fallback unchanged.

- [ ] **Step 1: Write the failing tests**

Add to `TestModelIsBounded`:

```python
    def test_a_model_may_recognise_a_setup_request(self):
        fallback = parse_command("we are having a party here")   # no pattern match
        got = coerce({"action": "generate", "asset": None, "count": None, "guests": 80,
                      "location": {"kind": "anywhere"}}, fallback)
        assert got["action"] == "generate"
        assert got["guests"] == 80

    def test_a_model_cannot_widen_an_add_into_a_generate(self):
        fallback = parse_command("add 2 tables")
        got = coerce({"action": "generate", "guests": None,
                      "location": {"kind": "anywhere"}}, fallback)
        assert got == fallback
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q -k "recognise_a_setup_request or widen_an_add"`
Expected: `test_a_model_may_recognise_a_setup_request` already passes once Task 1 added `generate` to `ACTIONS` — it is the regression guard for acceptance. `test_a_model_cannot_widen_an_add_into_a_generate` FAILS (the model candidate wins over the `add` fallback).

- [ ] **Step 3: Implement**

In `coerce`, after:

```python
    action = str(candidate.get("action", "")).lower().strip()
    if action not in ACTIONS or action == "unknown":
        return fallback
```

add:

```python
    # A model may recognise a general setup request the patterns missed, but it
    # may not widen a specific instruction into a whole-room generate: when the
    # patterns read the sentence as a concrete add/move/remove, that reading wins.
    if action == "generate" and fallback.get("action") in ("add", "remove", "move"):
        return fallback
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q`
Expected: PASS (149 passed).

- [ ] **Step 5: Commit**

```powershell
git add backend/app/assistant/intent.py backend/tests/test_assistant.py
git commit -m "feat(assistant): validate model-proposed generate commands without widening adds"
```

---

### Task 4: Executor plans the setup — generate only when empty and a headcount exists

**Files:**
- Modify: `backend/app/assistant/executor.py` (new `_plan_generate` after `_plan_rearrange` line ~847; `plan_command` line ~940)
- Test: `backend/tests/test_assistant.py` (new class `TestGenerateLayout`)

**Interfaces:**
- Consumes: `parse_command`'s `generate` action (Task 1); `inputs["placements"]`, `inputs["occupancy"]`; the existing `rearrange` op vocabulary and `_plan(...)` helper.
- Produces: `_plan_generate(intent, inputs)` returning a `Plan` with `ops == [{"kind": "rearrange", "occupancy": <int|None>}]` plus `plan["opener"]`, or no ops with `needs="plan_headcount"` / `needs="confirm_replace"`. `plan_command` dispatches `action == "generate"`.

- [ ] **Step 1: Write the failing tests**

Add a new class after `TestClear` in `backend/tests/test_assistant.py`:

```python
class TestGenerateLayout:
    """A vague setup request gets the solver's standard plan — announced.

    The request names no asset, so the only honest answer is the one the
    "Generate Layout with Chat Assistant" flow already promises: the heuristic
    solver lays out a compliant starter plan for a headcount. The headcount is
    the project's planned one or the one the planner stated; a populated room
    is never replaced on a vague sentence.
    """

    def test_the_project_headcount_drives_the_setup(self):
        plan = executor.plan_command(parse_command("placed some assets for a gathering"),
                                     inputs(occupancy=60), ASSETS)
        assert plan["ops"] == [{"kind": "rearrange", "occupancy": None}]
        assert "60 guests planned for this project" in plan["opener"]

    def test_a_stated_headcount_wins_and_is_written_back(self):
        plan = executor.plan_command(parse_command("set up the room for 150 guests"),
                                     inputs(occupancy=60), ASSETS)
        assert plan["ops"] == [{"kind": "rearrange", "occupancy": 150}]
        assert "150 guests you mentioned" in plan["opener"]

    def test_without_any_headcount_it_asks(self):
        plan = executor.plan_command(parse_command("place some assets"),
                                     inputs(occupancy=0), ASSETS)
        assert plan["ops"] == []
        assert plan["needs"] == "plan_headcount"
        assert "How many guests" in plan["message"]

    def test_a_populated_room_is_never_replaced(self):
        existing = [placement(1, 2.0, 2.0)]
        plan = executor.plan_command(parse_command("place some assets"),
                                     inputs(existing), ASSETS)
        assert plan["ops"] == []
        assert plan["needs"] == "confirm_replace"
        assert "already has 1 asset" in plan["message"]
        assert "start over" in plan["message"]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q -k GenerateLayout`
Expected: FAIL — `_plan_generate` does not exist; `plan_command` returns an empty Plan.

- [ ] **Step 3: Implement**

In `backend/app/assistant/executor.py`, after `_plan_rearrange` add:

```python
def _plan_generate(intent, inputs):
    """The planner asked for the room to be set up in general terms.

    The one place a vague request may change the layout, and only when there is
    a room to change: the solver runs the same standard MICE set `rearrange`
    runs, for the headcount the planner stated or the one the project already
    plans for. A populated room is never replaced on a sentence like "place
    some assets" — that is what the explicit "start over" is for.
    """
    placements = inputs["placements"]
    if placements:
        n = len(placements)
        return _plan(
            needs="confirm_replace",
            message=(f"This room already has {n} asset{'s' if n != 1 else ''} placed, and "
                     f"setting it up from scratch would replace them. Say “start over” if "
                     f"you want the solver to lay out a fresh compliant plan, or tell me "
                     f"what to add instead — for example “add 4 exhibition booths”."))

    guests = intent.get("guests")
    occupancy = int(inputs.get("occupancy") or 0)
    if not guests and not occupancy:
        return _plan(needs="plan_headcount",
                     message="How many guests are you setting the room up for? Tell me a number "
                             "— for example “120 guests” — and I will run the solver for a full "
                             "compliant layout.")

    if guests:
        opener = f"Setting the room up for the {guests} guests you mentioned."
    else:
        opener = f"Setting the room up for the {occupancy} guests planned for this project."

    plan = _plan(ops=[{"kind": "rearrange", "occupancy": guests or None}], message=opener)
    # Travels to the router's reply builder, which folds the solver's notes in
    # after it ("… The heuristic constraint solver placed 17 tables …").
    plan["opener"] = opener
    return plan
```

In `plan_command`, after the `rearrange` branch:

```python
    if action == "generate":
        return _plan_generate(intent, inputs)
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q`
Expected: PASS (153 passed).

- [ ] **Step 5: Commit**

```powershell
git add backend/app/assistant/executor.py backend/tests/test_assistant.py
git commit -m "feat(assistant): plan a standard layout for generate requests, guarded"
```

---

### Task 5: The reply announces the setup instead of "Re-ran the solver"

**Files:**
- Modify: `backend/app/assistant/executor.py` (`_rearrange_message`, line ~421)
- Modify: `backend/app/assistant/router.py` (line ~367)
- Test: `backend/tests/test_assistant.py` (new class `TestSetupMessage`)

**Interfaces:**
- Consumes: `plan["opener"]` produced by Task 4; existing `notes` shape (`tables`, `seated`, `requested_seats`, `seating_shortfall`).
- Produces: `_rearrange_message(notes, summary, opener=None)`; the router passes `opener=plan.get("opener")`.

- [ ] **Step 1: Write the failing tests**

Add after `TestGenerateLayout`:

```python
class TestSetupMessage:
    """A generate turn reads as a setup; a rearrange turn reads as a re-run."""

    def test_the_opener_replaces_the_re_run_wording(self):
        from app.assistant.router import _rearrange_message
        notes = {"tables": 17, "seated": 102, "requested_seats": 100}
        msg = _rearrange_message(
            notes, {"score": 92},
            opener="Setting the room up for the 100 guests planned for this project.")
        assert msg.startswith("Setting the room up for the 100 guests")
        assert "The heuristic constraint solver placed 17 tables" in msg
        assert "Re-ran" not in msg
        assert "92%" in msg

    def test_rearrange_keeps_its_wording(self):
        from app.assistant.router import _rearrange_message
        msg = _rearrange_message(
            {"tables": 3, "seated": 18, "requested_seats": 18}, {"score": 80})
        assert msg.startswith("Re-ran the heuristic constraint solver")
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q -k SetupMessage`
Expected: FAIL — `_rearrange_message` takes no `opener` argument.

- [ ] **Step 3: Implement**

In `backend/app/assistant/executor.py`, replace `_rearrange_message`:

```python
def _rearrange_message(notes, summary, opener=None):
    """The solver's account of a re-solve, opened by the generate announcement
    when there is one ("Setting the room up for … The heuristic constraint
    solver placed …")."""
    if opener:
        parts = [f"{opener} The heuristic constraint solver placed "
                 f"{notes.get('tables', 0)} tables, seating {notes.get('seated', 0)} of "
                 f"{notes.get('requested_seats', 0)} guests. "
                 f"The rule engine scores the result {summary.get('score')}%."]
    else:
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
```

In `backend/app/assistant/router.py`, the step loop currently reads:

```python
        lines.append(_rearrange_message(notes, _evaluate(proj_id, inputs)[1]) if notes
                     else plan["message"])
```

Change it to:

```python
        lines.append(_rearrange_message(notes, _evaluate(proj_id, inputs)[1],
                                        opener=plan.get("opener")) if notes
                     else plan["message"])
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q`
Expected: PASS (155 passed).

- [ ] **Step 5: Commit**

```powershell
git add backend/app/assistant/executor.py backend/app/assistant/router.py backend/tests/test_assistant.py
git commit -m "feat(assistant): announce a generated layout as a setup, not a re-run"
```

---

### Task 6: Asset-less `add` asks for a subject; empty canvas offers the setup prompt

**Files:**
- Modify: `backend/app/assistant/executor.py` (`_plan_add` line ~629; `suggestions` line ~1227)
- Test: `backend/tests/test_assistant.py` (`TestAdd`; `TestScreenSuggestions`)

**Interfaces:**
- Consumes: existing `_plan_add(intent, inputs, assets_by_name)` and `suggestions(inputs, summary, screen=None, has_run=False)`.
- Produces: no `“None” is not in the asset library` message; `suggestions(inputs_with_empty_canvas, summary)[0] == "Set the room up for a gathering"`.

- [ ] **Step 1: Write the failing tests**

Add to `TestAdd`:

```python
    def test_an_add_with_no_subject_asks_for_one(self):
        plan = executor.plan_command(parse_command("add"), inputs(), ASSETS)
        assert plan["ops"] == []
        assert "Tell me what to place" in plan["message"]
        assert "None" not in plan["message"]
```

Add to `TestScreenSuggestions`:

```python
    def test_an_empty_canvas_offers_the_setup_prompt(self):
        out = executor.suggestions(inputs(), SIM_SUMMARY)
        assert out[0] == "Set the room up for a gathering"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q -k "no_subject or setup_prompt"`
Expected: FAIL — `_plan_add` prints `“None” is not in the asset library`; the first suggestion is "Seat the remaining 60 guests".

- [ ] **Step 3: Implement**

In `_plan_add`, replace the missing-asset branch:

```python
    if item is None:
        if not name:
            return _plan(message="Tell me what to place — for example “add 4 tables” — or say "
                                 "“set the room up” and I will lay out a full compliant plan.")
        return _plan(message=f"“{name}” is not in the asset library, so I cannot place it. "
                             f"An administrator manages the library under Manage Assets.")
```

In `suggestions`, in the default (editor/layout) branch, prepend when the canvas is empty:

```python
    placements = inputs["placements"]
    seated = sum(SEATS.get(p.get("name", ""), 0) for p in placements)
    guests = int(inputs.get("occupancy") or 0)
    out = []
    if not placements:
        out.append("Set the room up for a gathering")
    if guests and seated < guests:
        out.append(f"Seat the remaining {guests - seated} guests")
```

(Leave the rest of the branch unchanged.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q`
Expected: PASS (157 passed).

- [ ] **Step 5: Commit**

```powershell
git add backend/app/assistant/executor.py backend/tests/test_assistant.py
git commit -m "feat(assistant): ask for a subject on asset-less adds, offer the setup prompt"
```

---

### Task 7: Gemini prompt teaches the `generate` action

**Files:**
- Modify: `backend/app/assistant/llm.py` (`INTENT_PROMPT`, lines 85-175)
- Test: `backend/tests/test_assistant.py` (new class `TestSetupPrompt`)

**Interfaces:**
- Consumes: `llm.INTENT_PROMPT` string used by `parse_intent`.
- Produces: the prompt lists `generate` with its rule; `coerce` (Task 3) is the safety net.

- [ ] **Step 1: Write the failing test**

Add after `TestSetupMessage`:

```python
class TestSetupPrompt:
    """The model is told about generate; the grammar still bounds it."""

    def test_the_intent_prompt_teaches_generate(self):
        from app.assistant import llm
        assert "generate" in llm.INTENT_PROMPT
        assert "guest count" in llm.INTENT_PROMPT
```

- [ ] **Step 2: Run test to verify it fails**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q -k teaches_generate`
Expected: FAIL — `generate` is not listed in `INTENT_PROMPT`.

- [ ] **Step 3: Implement**

In `INTENT_PROMPT`'s allowed-actions block, after the `rearrange` line:

```
  generate   the planner asked for the room to be set up or furnished in \
general terms — "place some assets", "set the room up", "fill the room" — \
naming no asset; the solver lays out a standard compliant plan
```

In the Rules section, after the `rearrange`-adjacent rules, add:

```
- Use "generate" only when the planner asks for the room to be prepared or set \
up in general terms and names no asset. If they name one ("set up 4 booths", \
"add tables"), use "add".
- If the recent conversation asked how many guests the setup is for and the \
planner answers with a number, return "generate" with that number in "guests".
```

And after the multi-command example, add:

```
Example — "set the room up for 150 guests" is one command, with the headcount \
in "guests" and no asset:
[{{"action": "generate", "asset": null, "count": null, "guests": 150,
  "location": {{"kind": "anywhere"}}, "question": ""}}]
```

- [ ] **Step 4: Run test to verify it passes**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -q`
Expected: PASS (158 passed).

- [ ] **Step 5: Commit**

```powershell
git add backend/app/assistant/llm.py backend/tests/test_assistant.py
git commit -m "feat(assistant): teach the Gemini intent prompt the generate action"
```

---

### Task 8: Full-suite verification and manual pass

**Files:**
- No code changes; verification only.

- [ ] **Step 1: Run the assistant suite**

Run: `.venv\Scripts\python.exe -m pytest tests/test_assistant.py -v`
Expected: PASS, 158 tests.

- [ ] **Step 2: Run the full backend suite for regressions**

Run: `.venv\Scripts\python.exe -m pytest tests/ -q`
Expected: PASS (no failures; solver and compliance suites included).

- [ ] **Step 3: Manual browser pass (premium project, per RUN.txt)**

1. Empty room, project with occupancy 100 → type "placed some assets for a gathering" in AI Asset Placement. Expect: "Setting the room up for the 100 guests planned for this project. The heuristic constraint solver placed N tables, seating … The rule engine scores the result …%." with a compliance chip and Undo; canvas shows the layout.
2. Hit Undo → layout returns to empty.
3. Same room with assets placed → same sentence. Expect the ask-before-replacing reply, no canvas change.
4. A project with occupancy unset → "place some assets" → the headcount question; reply "120 guests" → layout generated for 120.
5. "set up 4 booths" → still adds four booths (not a full generate).

- [ ] **Step 4: Commit (only if manual pass reveals copy tweaks; otherwise nothing to commit)**

```powershell
git status --short
```

---

## Self-Review

**Spec coverage:**
- Req 1 (generate with project headcount, announced, undoable) → Tasks 1, 4, 5.
- Req 2 (plain-text headcount question + follow-up) → Tasks 2, 4.
- Req 3 (never replace populated rooms; "start over" path) → Task 4 (guard; `_REARRANGE` untouched).
- Req 4 (solver's standard MICE set only) → Task 4 reuses the `rearrange` op; no new profiles.
- Req 5 (closed grammar; model bounded) → Tasks 1, 3, 7.
- Discoverability + `None` leak fix → Task 6.
- Verification → Task 8.

**Placeholder scan:** none — every step carries exact code, commands and expected results.

**Type consistency:** action string `generate`, key `opener`, needs values `plan_headcount`/`confirm_replace`, function `_plan_generate(intent, inputs)`, regex `_SETUP` — used identically across tasks and tests. `Plan` remains a `dict` subclass, so `plan["opener"]` and `plan.get("opener")` are valid.
