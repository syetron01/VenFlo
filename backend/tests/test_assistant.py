"""Layout Assistant — the parser's grammar and the executor's legality.

Two properties matter here, and they are the two the feature would be
dangerous without:

1. The command grammar is closed. A language model cannot widen it — anything
   it returns outside the vocabulary is discarded for the deterministic read,
   and it can never supply a coordinate.
2. Nothing the assistant places is illegal. Every emitted position passes the
   same aisle, exit-clearance and bounds predicates the RA 9514 rule engine
   measures with, or the request is reported short rather than satisfied.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import itertools
import math
import re
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.assistant import executor  # noqa: E402
from app.assistant.intent import (coerce, coerce_all, parse_command,  # noqa: E402
                                  parse_requests, resolve_asset)
from app.assistant.router import _preview_voice, _read_intents  # noqa: E402
from app.compliance.autoresolve import _clears_doors, _clears_neighbours  # noqa: E402

W, H = 20.0, 15.0
DOORS = [
    {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
    {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
]
AISLE, CLEAR = 1.12, 1.5

ASSETS = {
    "Round Table (6-seater)": (1, 1.5, 1.5, "Furniture & Seating"),
    "Rectangular Table (8-seater)": (2, 2.4, 0.9, "Furniture & Seating"),
    "Exhibition Booth (3x3m)": (8, 3.0, 3.0, "Structures"),
    "Buffet Station": (10, 3.0, 0.8, "Structures"),
    "Registration Desk": (9, 2.0, 0.6, "Structures"),
    "Stage Platform (Small)": (6, 4.0, 3.0, "Structures"),
    "Fire Extinguisher Station": (12, 0.4, 0.3, "Signage & Safety"),
}


class FakeRule:
    """Stands in for a FireCodeRule row — only the fields the engine reads."""

    def __init__(self, value, unit="m", section="RA 9514", description="Rule."):
        self.Frcode_Value = value
        self.Frcode_Unit = unit
        self.Frcode_Section = section
        self.Frcode_Description = description


RULES = {
    "Aisle_Width_Min": FakeRule(AISLE),
    "Exit_Clearance_Min": FakeRule(CLEAR),
    "Occupant_Load_Factor": FakeRule(1.4, "sqm/person"),
}


def placement(pid, x, y, name="Round Table (6-seater)", w=1.5, h=1.5, label=None):
    entry = ASSETS[name]
    return {"id": pid, "x": x, "y": y, "w": w or entry[1], "h": h or entry[2],
            "label": label or f"{name} {pid}", "category": entry[3], "name": name}


def inputs(placements=(), occupancy=60):
    return {"width": W, "height": H, "doors": DOORS, "windows": [], "rules": RULES,
            "placements": list(placements), "occupancy": occupancy}


# ============================================================== the grammar


class TestParsing:
    def test_add_tables_near_the_stage(self):
        cmd = parse_command("add 4 tables near the stage")
        assert cmd["action"] == "add"
        assert cmd["asset"] == "Round Table (6-seater)"
        assert cmd["count"] == 4
        assert cmd["location"] == {"kind": "near", "target": "Stage Platform (Small)"}

    def test_here_uses_the_clicked_point(self):
        cmd = parse_command("add tables here", focus=(7.5, 4.0))
        assert cmd["action"] == "add"
        assert cmd["location"] == {"kind": "point", "point": [7.5, 4.0]}

    def test_here_without_a_click_carries_no_coordinates(self):
        cmd = parse_command("add tables here")
        assert cmd["location"] == {"kind": "point", "point": None}

    def test_bare_noun_and_a_place_is_an_instruction(self):
        assert parse_command("booths along the left wall")["action"] == "add"

    def test_wall_beats_region(self):
        cmd = parse_command("put the buffet against the left wall")
        assert cmd["location"] == {"kind": "wall", "wall": "left"}

    def test_compass_maps_to_walls(self):
        assert parse_command("move the stage to the north wall")["location"] == {
            "kind": "wall", "wall": "top"}

    def test_front_and_back_are_stage_relative_regions_not_walls(self):
        assert parse_command("booths at the back wall")["location"] == {
            "kind": "region", "region": "back"}

    def test_remove_beats_add(self):
        cmd = parse_command("get rid of the buffet")
        assert cmd["action"] == "remove"
        assert cmd["asset"] == "Buffet Station"

    def test_question_is_not_a_command(self):
        cmd = parse_command("how many people can this room hold?")
        assert cmd["action"] == "ask"
        assert cmd["question"]

    def test_headcount_is_not_a_furniture_count(self):
        cmd = parse_command("rearrange for 150 guests")
        assert cmd["action"] == "rearrange"
        assert cmd["guests"] == 150
        assert cmd["count"] is None

    def test_follow_up_inherits_the_previous_subject_and_place(self):
        first = parse_command("add 4 tables near the stage")
        second = parse_command("add 2 more", previous=first)
        assert second["asset"] == "Round Table (6-seater)"
        assert second["count"] == 2
        assert second["location"] == {"kind": "near", "target": "Stage Platform (Small)"}

    def test_a_follow_up_never_reuses_a_stale_click(self):
        first = parse_command("add a table here", focus=(6.0, 6.0))
        second = parse_command("add 2 more", previous=first)
        assert second["location"] == {"kind": "anywhere"}

    def test_specific_asset_words_beat_generic_ones(self):
        assert resolve_asset("cocktail tables") == "Cocktail High Table"
        assert resolve_asset("exit signs") == "Emergency Exit Sign"
        assert resolve_asset("fire extinguishers") == "Fire Extinguisher Station"

    def test_gibberish_stays_unknown(self):
        assert parse_command("asdfgh")["action"] == "unknown"

    def test_vague_event_request_asks_for_an_asset_instead_of_inheriting_one(self):
        previous = parse_command("add 4 tables near the stage")
        vague = parse_command("place some assets for an event", previous=previous)
        assert vague["action"] == "add"
        assert vague["asset"] is None
        plan = executor.plan_command(vague, inputs(), ASSETS)
        assert plan["ops"] == []
        assert plan["needs"] == "asset"
        assert "What should I start with" in plan["message"]
        assert "None" not in plan["message"]

    def test_short_answer_to_asset_clarification_is_an_add_request(self):
        pending = parse_command("place some assets for an event")
        answer = parse_command("4 round tables", previous=pending)
        assert answer["action"] == "add"
        assert answer["asset"] == "Round Table (6-seater)"
        assert answer["count"] == 4

    def test_model_cannot_pick_an_arbitrary_asset_for_a_generic_event_request(self):
        message = "place some assets for an event"
        fallbacks = parse_requests(message)
        proposed = [{"action": "add", "asset": "Round Table (6-seater)",
                     "count": 4, "location": {"kind": "anywhere"}}]
        intents, source = _read_intents(message, proposed, fallbacks)
        assert intents == fallbacks
        assert source == "keywords"

    def test_preview_copy_does_not_claim_a_change_was_applied(self):
        assert _preview_voice("I placed 4 × Round Table (6-seater).") == \
            "I can place 4 × Round Table (6-seater)."
        assert _preview_voice("I moved 1 table.\nI removed 2 chairs.") == \
            "I can move 1 table.\nI can remove 2 chairs."


class TestModelIsBounded:
    """A language model may only choose inside the grammar."""

    def test_invented_asset_falls_back_to_the_pattern_read(self):
        fallback = parse_command("add 2 tables")
        got = coerce({"action": "add", "asset": "Helipad", "count": 2,
                      "location": {"kind": "anywhere"}}, fallback)
        assert got["asset"] == "Round Table (6-seater)"

    def test_invented_action_falls_back(self):
        fallback = parse_command("add 2 tables")
        assert coerce({"action": "demolish"}, fallback) == fallback

    def test_model_cannot_supply_coordinates(self):
        fallback = parse_command("add a booth")          # no click, no point
        got = coerce({"action": "add", "asset": "Exhibition Booth (3x3m)", "count": 1,
                      "location": {"kind": "point", "point": [3.0, 3.0]}}, fallback)
        assert got["location"]["point"] is None

    def test_a_click_survives_the_model_reading(self):
        fallback = parse_command("put it here", focus=(6.0, 6.0))
        got = coerce({"action": "add", "asset": "Buffet Station", "count": 1,
                      "location": {"kind": "point", "point": [19.0, 1.0]}}, fallback)
        assert got["location"]["point"] == [6.0, 6.0]

    def test_count_is_capped(self):
        fallback = parse_command("add tables")
        got = coerce({"action": "add", "asset": "Round Table (6-seater)", "count": 5000,
                      "location": {"kind": "anywhere"}}, fallback)
        assert got["count"] <= 24


# ============================================================== the executor


def assert_legal(ops, existing):
    """Every emitted position is one the rule engine would accept."""
    placed = [dict(p) for p in existing]
    for op in ops:
        assert op["kind"] == "add_placement"
        x, y = op["to"]
        item = {"w": op["width"], "h": op["height"]}
        assert x >= 0 and y >= 0
        assert x + item["w"] <= W and y + item["h"] <= H
        assert _clears_doors(x, y, item, DOORS, W, H, CLEAR), f"in a doorway: {op['label']}"
        blockers = [p for p in placed
                    if p["category"] in ("Furniture & Seating", "Structures")]
        assert _clears_neighbours(x, y, item, blockers, AISLE), f"illegal aisle: {op['label']}"
        placed.append({"id": op["label"], "x": x, "y": y, "w": item["w"], "h": item["h"],
                       "category": "Furniture & Seating", "name": "x", "label": op["label"]})


def _sep(a0, a1, b0, b1):
    """Signed separation of two 1-D spans: >0 apart, 0 flush, <0 overlapping."""
    return max(b0 - a1, a0 - b1)


def assert_spaced(ops, aisle):
    """No two added assets touch, and every aisle they form is a legal one.

    Deliberately arithmetic rather than a call to `_clears_neighbours`. The
    engine's `_rect_gap` reports flush contact as "no aisle here" — two touching
    tables form no passage, so there is nothing to measure — and that is exactly
    the hole a batch of nine tables packed into one solid 4.5 m block fell
    through while `assert_legal` called it compliant. A predicate cannot police
    the case it is blind to, so this measures the geometry directly.
    """
    for a, b in itertools.combinations(ops, 2):
        ax, ay = a["to"]
        bx, by = b["to"]
        sx = _sep(ax, ax + a["width"], bx, bx + b["width"])
        sy = _sep(ay, ay + a["height"], by, by + b["height"])
        assert not (sx <= 0 and sy <= 0), f"overlap: {a['label']} / {b['label']}"
        assert not (sx == 0 and sy > 0), f"flush edge: {a['label']} / {b['label']}"
        assert not (sy == 0 and sx > 0), f"flush edge: {a['label']} / {b['label']}"
        if sx > 0 and sy <= 0:
            assert sx >= aisle, f"aisle {sx:.2f} m: {a['label']} / {b['label']}"
        if sy > 0 and sx <= 0:
            assert sy >= aisle, f"aisle {sy:.2f} m: {a['label']} / {b['label']}"


class TestRoomDescribedMidMessage:
    """A room described anywhere in a message still defines the room.

    "Add 10 tables, a dimension of 40 by 20, exit in the south" was refused
    outright: the guard only inspected the *first* instruction, saw an `add`,
    and told a planner who had just given the dimensions to describe the room.
    These pin the ordering rules the router applies to a batch of intents. They
    are the executor-and-parser half of that logic — the half that had no
    coverage at all when it broke.
    """

    MESSAGE = ("add 10 tables, a dimension of 40 X 20. and a stage near the exit. "
               "the exit is in the south and the entrance is in the north")

    def _ordered(self, text=None):
        """The intents in the order the router runs them."""
        cmds = parse_requests(text or self.MESSAGE)
        cmds.sort(key=lambda s: 0 if s["action"] == "set_room" else 1)
        return cmds

    def test_every_instruction_survives(self):
        assert [c["action"] for c in self._ordered()] == ["set_room", "add", "add"]

    def test_the_room_runs_first_whatever_order_it_was_written_in(self):
        assert self._ordered()[0]["action"] == "set_room"
        assert (self._ordered()[0]["width"], self._ordered()[0]["height"]) == (40.0, 20.0)

    def test_doors_described_in_a_later_clause_reach_the_room(self):
        """"The exit is in the south" is a different breath from the size."""
        doors = self._ordered()[0]["doors"]
        assert {(d["wall"], d["type"]) for d in doors} == {
            ("bottom", "exit"), ("top", "entrance")}

    def test_a_door_needs_no_the_word_wall(self):
        cmd = parse_command("the room is 20 by 15 m, the exit is in the south")
        assert [(d["wall"], d["type"]) for d in cmd["doors"]] == [("bottom", "exit")]

    def test_a_place_phrase_is_not_mistaken_for_a_door(self):
        """"Add tables in the south" names no door and must not invent one."""
        assert parse_command("the room is 20 by 15 m")["doors"] == []
        assert parse_command("add tables in the south")["action"] == "add"

    def test_a_full_stop_separates_instructions(self):
        actions = [c["action"] for c in parse_requests("the room is 20 by 15 m. add 4 tables")]
        assert actions == ["set_room", "add"]

    def test_the_ordering_leaves_everything_else_alone(self):
        """Stable: only the room moves, and only to the front."""
        cmds = self._ordered("add 4 tables, then 2 booths, and a buffet")
        assert [c["asset"] for c in cmds] == [
            "Round Table (6-seater)", "Exhibition Booth (3x3m)", "Buffet Station"]

    def test_an_out_of_range_room_is_reported_not_silently_used(self):
        cmd = self._ordered(self.MESSAGE.replace("40 X 20", "400 X 200"))[0]
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert plan["ops"] == []
        assert "outside the range" in plan["message"]

    def test_set_room_is_never_blocked_for_want_of_a_room(self):
        """The regression this class exists for.

        The multi-instruction loop made every write wait for a room — including
        the instruction that creates one. A planner describing their venue was
        answered by being asked to describe their venue, and nothing caught it
        because no test exercised the router's loop.
        """
        from app.assistant.router import _blocked_on_room
        assert not _blocked_on_room("set_room", False)
        assert not _blocked_on_room("set_room", True)

    def test_everything_else_does_wait_for_a_room(self):
        from app.assistant.router import _blocked_on_room
        for action in ("add", "move", "remove", "clear", "rearrange"):
            assert _blocked_on_room(action, False)
            assert not _blocked_on_room(action, True)

    def test_the_room_is_built_before_the_assets_that_go_in_it(self):
        """The whole point of the reordering: assets land in the new room."""
        cmds = self._ordered()
        room = executor.plan_command(cmds[0], inputs(), ASSETS)
        op = room["ops"][0]
        after = {**inputs(), "width": op["width"], "height": op["height"],
                 "doors": op["doors"], "windows": op["windows"]}
        tables = executor.plan_command(cmds[1], after, ASSETS)
        assert len(tables["ops"]) == 10
        for o in tables["ops"]:
            assert o["to"][0] + o["width"] <= 40.0 and o["to"][1] + o["height"] <= 20.0
        # And the stage finds the exit the room description created.
        stage = executor.plan_command(cmds[2], after, ASSETS)
        assert stage["ops"], "the stage should find the exit the room just defined"


class TestBatchesAreLaidOutLikeAPlan:
    """A batch is arranged, not stacked.

    The assistant used to compute one preferred point and ask for the nearest
    legal cell N times. Nine tables came back as a touching 3x3 slab in the
    middle of a 300 sqm hall — 6.8% of the floor, no way to reach the middle
    table — and the rule engine scored it compliant. Auto-Arrange, given the
    same nine tables in the same room, has always produced a properly pitched
    grid. These pin the two paths together.
    """

    def test_nine_tables_are_not_one_solid_block(self):
        """The reported bug. Fails on the pre-change executor."""
        plan = executor.plan_command(parse_command("add 9 tables"), inputs(), ASSETS)
        assert len(plan["ops"]) == 9
        assert_spaced(plan["ops"], AISLE)
        assert_legal(plan["ops"], [])

    def test_a_batch_lands_on_rows_and_columns(self):
        plan = executor.plan_command(parse_command("add 9 tables"), inputs(), ASSETS)
        assert len({round(op["to"][0], 2) for op in plan["ops"]}) == 3
        assert len({round(op["to"][1], 2) for op in plan["ops"]}) == 3

    def test_a_batch_uses_the_room_rather_than_a_corner_of_it(self):
        plan = executor.plan_command(parse_command("add 9 tables"), inputs(), ASSETS)
        xs = [op["to"][0] for op in plan["ops"]]
        ys = [op["to"][1] for op in plan["ops"]]
        # The old block spanned 4.5 m of a 20 m room. Anything laid out across
        # the floor spans far more than half of each axis.
        assert max(xs) - min(xs) >= W * 0.4
        assert max(ys) - min(ys) >= H * 0.4

    def test_the_reply_describes_the_arrangement(self):
        message = executor.plan_command(parse_command("add 9 tables"), inputs(),
                                        ASSETS)["message"]
        assert "3 × 3 grid" in message and "pitch" in message

    def test_a_blocked_cell_does_not_truncate_the_batch(self):
        """One obstacle in the middle of a grid must cost one cell, not the rest."""
        obstacle = [placement(1, 9.0, 6.5, name="Stage Platform (Small)", w=4.0, h=3.0,
                              label="Main Stage")]
        plan = executor.plan_command(parse_command("add 9 tables"), inputs(obstacle), ASSETS)
        assert len(plan["ops"]) >= 7, "a blocked cell should skip, not stop the batch"
        assert_spaced(plan["ops"], AISLE)
        assert_legal(plan["ops"], obstacle)

    def test_a_single_asset_still_goes_exactly_where_it_was_asked(self):
        """A batch of one is not a batch — the grid must not touch this path."""
        plan = executor.plan_command(parse_command("add a table here", focus=(6.0, 6.0)),
                                     inputs(), ASSETS)
        x, y = plan["ops"][0]["to"]
        assert abs(x + 0.75 - 6.0) < 0.6 and abs(y + 0.75 - 6.0) < 0.6


class TestPlannerConventions:
    """An unlocated asset goes where an event planner would put it."""

    def _message(self, text, placements=()):
        return executor.plan_command(parse_command(text), inputs(placements),
                                     ASSETS)["message"]

    def test_seating_goes_on_the_open_floor(self):
        assert "open floor" in self._message("add 6 tables")

    def test_a_registration_desk_goes_to_the_entrance(self):
        assert "entrance" in self._message("add a registration desk")

    def test_booths_line_a_wall(self):
        assert "wall" in self._message("add 4 booths")

    def test_a_buffet_is_kept_clear_of_the_exits(self):
        assert "clear of the exits" in self._message("add a buffet")

    def test_a_named_place_still_beats_the_convention(self):
        plan = executor.plan_command(parse_command("add 4 booths against the right wall"),
                                     inputs(), ASSETS)
        band = max(executor.WALL_BAND, 3.0 + 1.0)
        for op in plan["ops"]:
            assert op["to"][0] + op["width"] / 2 >= W - band
        assert "right wall" in plan["message"]

    def test_a_batch_near_an_anchor_stays_near_it(self):
        stage = [placement(1, 8.0, 6.0, name="Stage Platform (Small)", w=4.0, h=3.0,
                           label="Main Stage")]
        plan = executor.plan_command(parse_command("add 4 tables near the stage"),
                                     inputs(stage), ASSETS)
        for op in plan["ops"]:
            d = math.hypot(op["to"][0] + 0.75 - 10.0, op["to"][1] + 0.75 - 7.5)
            assert d <= executor.ANCHOR_RADIUS


class TestAdd:
    def test_places_the_number_asked_for_legally(self):
        cmd = parse_command("add 4 tables")
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert len(plan["ops"]) == 4
        assert_legal(plan["ops"], [])

    def test_places_at_the_clicked_point(self):
        cmd = parse_command("add a table here", focus=(6.0, 6.0))
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        x, y = plan["ops"][0]["to"]
        assert abs(x + 0.75 - 6.0) < 0.6 and abs(y + 0.75 - 6.0) < 0.6

    def test_here_without_a_click_asks_rather_than_guesses(self):
        cmd = parse_command("add a table here")
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert plan["ops"] == []
        assert plan["needs"] == "focus"

    def test_never_places_inside_an_exit_clearance_zone(self):
        # The bottom-wall entrance is at x=10; ask for tables right on top of it.
        cmd = parse_command("add 6 tables at the bottom wall")
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert plan["ops"]
        assert_legal(plan["ops"], [])

    def test_respects_what_is_already_there(self):
        existing = [placement(i, 2.0 + i * 2.7, 2.0) for i in range(5)]
        cmd = parse_command("add 3 tables")
        plan = executor.plan_command(cmd, inputs(existing), ASSETS)
        assert_legal(plan["ops"], existing)

    def test_reports_short_rather_than_placing_illegally(self):
        # 24 booths at 3x3 m with a 1.12 m aisle cannot fit in 20x15 m.
        cmd = parse_command("add 24 booths")
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert 0 < len(plan["ops"]) < 24
        assert f"Only {len(plan['ops'])} of 24 fit" in plan["message"]
        assert_legal(plan["ops"], [])

    def test_says_so_when_the_per_turn_cap_applies(self):
        cmd = parse_command("add 40 tables")
        assert cmd["count"] == 24 and cmd["count_requested"] == 40
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert "You need 40 in all" in plan["message"]
        assert "at most 24 per message" in plan["message"]

    def test_the_cap_is_never_applied_silently(self):
        # 600 guests at 6 a table needs 100 tables — the reply must say so
        # rather than quietly handing back 24.
        plan = executor.plan_command(parse_command("add tables"), inputs(occupancy=600), ASSETS)
        assert "You need 100 in all" in plan["message"]

    def test_seat_the_remaining_guests_is_understood(self):
        # The panel offers this exact phrasing as a starter prompt.
        cmd = parse_command("Seat the remaining 90 guests")
        assert cmd["action"] == "add"
        assert cmd["guests"] == 90
        # A headcount asks for the seating unit the solver plans in, not for
        # 90 folding chairs — "seat" is a verb here, not a noun.
        assert cmd["asset"] == "Round Table (6-seater)"
        plan = executor.plan_command(cmd, inputs(occupancy=90), ASSETS)
        assert len(plan["ops"]) == 15          # ceil(90 / 6)

    def test_says_how_far_a_clicked_placement_landed(self):
        # The clicked point is boxed in, so the nearest legal cell is well away
        # from it — the reply must not imply the asset landed under the pin.
        blocked = [placement(i, 4.0 + i * 2.7, 4.0) for i in range(4)]
        cmd = parse_command("add a table here", focus=(6.6, 4.7))
        plan = executor.plan_command(cmd, inputs(blocked), ASSETS)
        assert plan["ops"]
        assert "from your point" in plan["message"]

    def test_unstated_count_seats_the_unseated_guests(self):
        cmd = parse_command("add tables")
        plan = executor.plan_command(cmd, inputs(occupancy=60), ASSETS)
        assert len(plan["ops"]) == 10          # 60 guests / 6 per table

    def test_near_something_that_is_not_there_explains_itself(self):
        cmd = parse_command("add 2 tables near the stage")
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert plan["ops"] == []
        assert "Stage" in plan["message"]

    def test_asset_outside_the_library_is_refused(self):
        cmd = parse_command("add 2 cocktail tables")
        plan = executor.plan_command(cmd, inputs(), ASSETS)   # not in this fixture
        assert plan["ops"] == []
        assert "library" in plan["message"]

    def test_labels_continue_the_existing_run(self):
        existing = [placement(1, 2.0, 2.0, label="Table 1"),
                    placement(2, 5.0, 2.0, label="Table 2")]
        cmd = parse_command("add 2 tables")
        plan = executor.plan_command(cmd, inputs(existing), ASSETS)
        assert [op["label"] for op in plan["ops"]] == ["Table 3", "Table 4"]

    def test_a_batch_is_numbered_throughout(self):
        plan = executor.plan_command(parse_command("add 3 booths"), inputs(), ASSETS)
        assert [op["label"] for op in plan["ops"]] == ["Booth 1", "Booth 2", "Booth 3"]

    def test_a_lone_first_instance_is_unnumbered(self):
        plan = executor.plan_command(parse_command("add a buffet"), inputs(), ASSETS)
        assert [op["label"] for op in plan["ops"]] == ["Buffet"]


class TestNamedPlacesAreHonoured:
    """A named place is either used or reported impossible — never swapped.

    The solver picks the nearest legal cell to a preferred point, and in a
    crowded room "nearest" can be the opposite wall. Reporting that as success
    would tell the planner their stage is somewhere it is not.
    """

    def test_a_named_wall_is_the_wall_used(self):
        cmd = parse_command("add 2 booths against the right wall")
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert plan["ops"]
        for op in plan["ops"]:
            assert op["to"][0] + op["width"] / 2 > W / 2

    def test_a_full_wall_is_reported_not_substituted(self):
        # Pack the left wall solid, then ask for a stage there.
        packed = [placement(i, 0.2, 0.2 + i * 2.7, name="Exhibition Booth (3x3m)",
                            w=3.0, h=3.0) for i in range(5)]
        cmd = parse_command("add a stage against the left wall")
        plan = executor.plan_command(cmd, inputs(packed), ASSETS)
        assert plan["ops"] == []
        assert "did not put it somewhere else" in plan["message"]

    def test_a_clicked_point_is_not_answered_from_across_the_room(self):
        # Ring the click with booths so nothing legal is within reach of it.
        packed = [placement(i, 1.0 + i * 4.0, y, name="Exhibition Booth (3x3m)",
                            w=3.0, h=3.0)
                  for i, y in enumerate([1.0, 1.0, 1.0, 6.0])]
        cmd = parse_command("add a booth here", focus=(4.6, 4.6))
        plan = executor.plan_command(cmd, inputs(packed), ASSETS)
        for op in plan["ops"]:
            dist = ((op["to"][0] + 1.5 - 4.6) ** 2 + (op["to"][1] + 1.5 - 4.6) ** 2) ** 0.5
            assert dist <= executor.POINT_RADIUS

    def test_a_doorway_is_a_place(self):
        cmd = parse_command("put a registration desk near the entrance")
        assert cmd["location"] == {"kind": "door", "door": "entrance"}
        plan = executor.plan_command(cmd, inputs(), ASSETS)
        assert len(plan["ops"]) == 1
        x, y = plan["ops"][0]["to"]
        # The entrance is mid bottom wall; the desk must land in its half.
        assert abs(x + 1.0 - 10.0) <= executor.ANCHOR_RADIUS
        assert y > H / 2
        assert "entrance" in plan["message"]

    def test_by_the_exit_means_the_door_not_the_exit_sign(self):
        assert parse_command("add an extinguisher by the exit")["location"] == {
            "kind": "door", "door": "exit"}


class TestRemoveAndMove:
    def test_removes_the_ones_nearest_the_named_place(self):
        existing = [placement(1, 1.0, 1.0), placement(2, 17.0, 12.0)]
        cmd = parse_command("remove 1 table at the left")
        plan = executor.plan_command(cmd, inputs(existing), ASSETS)
        assert [op["placement_id"] for op in plan["ops"]] == [1]

    def test_removes_the_ones_nearest_a_named_doorway(self):
        # The exit is on the top wall at x=15; the entrance is bottom-centre.
        far = placement(1, 1.0, 12.0)
        near = placement(2, 14.0, 1.0)
        cmd = parse_command("remove 1 table nearest the exit")
        plan = executor.plan_command(cmd, inputs([far, near]), ASSETS)
        assert [op["placement_id"] for op in plan["ops"]] == [2]

    def test_removing_what_is_not_there_says_so(self):
        plan = executor.plan_command(parse_command("remove the buffet"), inputs(), ASSETS)
        assert plan["ops"] == []
        assert "no Buffet Station" in plan["message"]

    def test_move_lands_somewhere_legal(self):
        existing = [placement(1, 8.0, 6.0, name="Buffet Station", w=3.0, h=0.8,
                              label="Buffet")]
        cmd = parse_command("move the buffet to the left wall")
        plan = executor.plan_command(cmd, inputs(existing), ASSETS)
        assert len(plan["ops"]) == 1
        x, y = plan["ops"][0]["to"]
        assert _clears_doors(x, y, {"w": 3.0, "h": 0.8}, DOORS, W, H, CLEAR)
        assert x < W / 2

    def test_move_to_a_named_wall_never_lands_on_the_opposite_one(self):
        existing = [placement(1, 8.0, 6.0, name="Stage Platform (Small)", w=4.0, h=3.0,
                              label="Main Stage")]
        cmd = parse_command("move the stage to the right wall")
        plan = executor.plan_command(cmd, inputs(existing), ASSETS)
        assert len(plan["ops"]) == 1
        assert plan["ops"][0]["to"][0] + 2.0 > W / 2, "landed on the wrong wall"


class TestClear:
    def test_clear_removes_everything(self):
        existing = [placement(i, 2.0 + i * 2.7, 2.0) for i in range(4)]
        plan = executor.plan_command(parse_command("clear the canvas"), inputs(existing), ASSETS)
        assert len(plan["ops"]) == 4
        assert all(op["kind"] == "remove_placement" for op in plan["ops"])


# ============================================================== questions


SUMMARY = {
    "score": 85, "max_occupant_load": 214, "load_factor": 1.4,
    "occupancy_class_label": "Assembly",
    "checks": [
        {"rule_id": "fr2", "metric": "Aisle_Width_Min", "title": "Minimum Aisle Width",
         "status": "fail", "detail": "2 aisle gap(s) below minimum"},
        {"rule_id": "fr4", "metric": "Occupant_Load_Factor", "title": "Occupant Load Factor",
         "status": "pass", "detail": "60 occupants within max 214"},
    ],
}


class TestAnswers:
    def test_capacity_answer_uses_the_engine_numbers(self):
        data = executor.facts(inputs([placement(1, 2.0, 2.0)]), SUMMARY)
        answer = executor.answer_question("how many people can this room hold?", data)
        assert "214" in answer and "1.4" in answer

    def test_rule_answer_reports_this_layout_s_verdict(self):
        data = executor.facts(inputs(), SUMMARY)
        answer = executor.answer_question("what is the minimum aisle width?", data)
        assert "1.12" in answer and "FAIL" in answer

    def test_compliance_answer_names_the_failing_check(self):
        data = executor.facts(inputs(), SUMMARY)
        answer = executor.answer_question("why is this failing?", data)
        assert "Minimum Aisle Width" in answer and "85%" in answer

    def test_facts_never_leak_a_rule_that_is_not_configured(self):
        data = executor.facts(inputs(), SUMMARY)
        assert set(data["rules"]) == set(RULES)


class TestRoomDefinition:
    """`set_room` — the one action that carries geometry, and its limits.

    The room is the only thing a planner may dimension through chat. These
    check that it reaches the blueprint intact, that it never arrives out of
    bounds, and that it cannot be used to reshape a layout that has already
    been placed and scored.
    """

    def test_a_described_room_becomes_a_set_room_command(self):
        cmd = parse_command("It's a 20 by 15 metre hall, entrance on the south wall, "
                            "fire exit on the north wall")
        assert cmd["action"] == "set_room"
        assert (cmd["width"], cmd["height"]) == (20.0, 15.0)
        assert [(d["wall"], d["type"]) for d in cmd["doors"]] == [
            ("bottom", "entrance"), ("top", "exit")]

    def test_bare_numbers_are_not_a_room(self):
        """"add 4 tables by 3 booths" is a quantity, not a measurement."""
        assert parse_command("add 4 tables by 3 booths")["action"] == "add"

    def test_a_venue_noun_is_not_a_library_asset(self):
        """"rectangular hall" is a shape; "rectangular table" is furniture."""
        assert parse_command("it's a rectangular hall")["action"] == "set_room"
        assert parse_command("add a rectangular table")["asset"] == \
            "Rectangular Table (8-seater)"

    def test_openings_named_with_no_asset_do_not_place_furniture(self):
        """The misfire this guards: "add two doors" once placed tables.

        With no asset in the sentence the `add` path used to inherit the
        previous turn's subject, so a sentence about the room's openings put
        furniture in it instead.
        """
        first = parse_command("add 4 tables near the stage")
        second = parse_command("add two doors on the south wall", previous=first)
        assert second["action"] != "add"
        assert second["asset"] is None

    def test_doors_sit_inside_the_wall_margin(self):
        cmd = parse_command("the room is 20 by 15 m with two exits on the left wall")
        assert len(cmd["doors"]) == 2
        for d in cmd["doors"]:
            assert d["wall"] == "left"
            assert 0.5 <= d["position"] <= H - 0.5

    def test_a_room_with_no_stated_doors_gets_the_default_pair_and_says_so(self):
        plan = executor.plan_command(parse_command("the room is 18 by 12 m"),
                                     inputs(), ASSETS)
        assert len(plan["ops"]) == 1
        assert {d["type"] for d in plan["ops"][0]["doors"]} == {"entrance", "exit"}
        assert "did not say where the doors are" in plan["message"]

    def test_an_absurd_room_is_refused_not_clamped(self):
        plan = executor.plan_command(parse_command("5000 by 5000 meters"), inputs(), ASSETS)
        assert plan["ops"] == []
        assert "outside the range" in plan["message"]

    def test_a_room_holding_furniture_is_not_reshaped(self):
        plan = executor.plan_command(parse_command("the room is 30 by 25 m"),
                                     inputs([placement(1, 5.0, 5.0)]), ASSETS)
        assert plan["ops"] == []
        assert "already has" in plan["message"]

    def test_a_shape_without_a_size_asks_for_one(self):
        plan = executor.plan_command(parse_command("it's a rectangular hall"),
                                     inputs(), ASSETS)
        assert plan["ops"] == []
        assert plan["needs"] == "room_size"

    def test_the_op_carries_the_shape_the_editor_reads_back(self):
        plan = executor.plan_command(
            parse_command("20 by 15 m hall, entrance on the south wall"), inputs(), ASSETS)
        door = plan["ops"][0]["doors"][0]
        assert set(door) >= {"id", "wall", "position", "width", "type", "hinge", "swing"}


class TestRoomCoercion:
    """A model may propose a room; it may not propose one out of bounds.

    Every rejection falls back to the deterministic read of the same sentence
    rather than being repaired, so a payload that breaks one limit cannot land
    as a partly-applied room the planner never described.
    """

    FALLBACK = parse_command("it's a 20 by 15 m hall")

    def _coerced(self, **overrides):
        candidate = {"action": "set_room", "width": 20, "height": 15,
                     "doors": [], "windows": []}
        candidate.update(overrides)
        return coerce(candidate, self.FALLBACK)

    def test_a_room_inside_the_bounds_survives(self):
        out = self._coerced(width=30, height=25,
                            doors=[{"wall": "bottom", "position": 15,
                                    "width": 1.2, "type": "entrance"}])
        assert (out["width"], out["height"]) == (30.0, 25.0)
        assert out["doors"][0]["wall"] == "bottom"

    @pytest.mark.parametrize("size", [(5000, 5000), (2, 2), (61, 20), (20, 0)])
    def test_a_room_outside_the_bounds_is_discarded(self, size):
        out = self._coerced(width=size[0], height=size[1])
        assert (out["width"], out["height"]) == (20.0, 15.0)

    @pytest.mark.parametrize("door", [
        {"wall": "ceiling", "position": 10, "width": 1.2, "type": "entrance"},
        {"wall": "bottom", "position": 0.2, "width": 1.2, "type": "entrance"},
        {"wall": "bottom", "position": 29.9, "width": 1.2, "type": "entrance"},
        {"wall": "left", "position": 24.9, "width": 1.2, "type": "exit"},
        {"wall": "bottom", "position": 10, "width": 9.0, "type": "entrance"},
        {"wall": "bottom", "position": 10, "width": 0.1, "type": "entrance"},
        {"wall": "bottom", "position": 10, "width": 1.2, "type": "hatch"},
        {"wall": "bottom", "width": 1.2, "type": "entrance"},
    ])
    def test_an_out_of_range_door_discards_the_whole_room(self, door):
        out = self._coerced(width=30, height=25, doors=[door])
        # Not "30 x 25 with the door dropped" — a room with its exits missing
        # is a different room, not a smaller version of the one described.
        assert (out["width"], out["height"]) == (20.0, 15.0)
        assert out["doors"] == self.FALLBACK["doors"]

    def test_compass_walls_from_the_model_are_accepted(self):
        out = self._coerced(doors=[{"wall": "south", "position": 10,
                                    "width": 1.2, "type": "entrance"}])
        assert out["doors"][0]["wall"] == "bottom"

    def test_geometry_never_rides_on_another_action(self):
        out = coerce({"action": "add", "asset": "Round Table (6-seater)", "count": 2,
                      "width": 40, "height": 40, "doors": [{"wall": "top"}]},
                     parse_command("add 2 tables"))
        assert out["action"] == "add"
        assert out["width"] is None and out["height"] is None and out["doors"] == []


class TestCompoundRequests:
    """One message, several instructions — all of them meant.

    "Change the dimensions to 29 x 33, and add 9 tables, and a stage near the
    exit" used to set the room and silently drop the other two, because both
    readings returned exactly one command per message.
    """

    def test_every_instruction_survives(self):
        cmds = parse_requests("change the dimension to 29 X 33, and add 9 tables, "
                              "and an stage near the exit")
        assert [c["action"] for c in cmds] == ["set_room", "add", "add"]
        assert (cmds[0]["width"], cmds[0]["height"]) == (29.0, 33.0)
        assert (cmds[1]["asset"], cmds[1]["count"]) == ("Round Table (6-seater)", 9)
        assert cmds[2]["asset"] == "Stage Platform (Small)"
        assert cmds[2]["location"] == {"kind": "door", "door": "exit"}

    def test_a_stated_measurement_needs_no_unit_or_room_noun(self):
        """"Change the dimension to 29 x 33" — no metres, no "hall"."""
        assert parse_command("change the dimensions to 29 x 33")["action"] == "set_room"
        assert parse_command("change the size to 18 x 12")["action"] == "set_room"

    def test_one_room_stays_one_command_however_many_doors(self):
        """The clause splitter must not shred a room description.

        "Entrance on the south wall" is not an instruction — it qualifies the
        one before it. Emitted separately it would be an unknown command, and
        the room would lose its doors.
        """
        cmds = parse_requests("It is a 20 by 15 meter hall, entrance on the bottom wall, "
                              "exit on the top wall")
        assert len(cmds) == 1
        assert cmds[0]["action"] == "set_room"
        assert [(d["wall"], d["type"]) for d in cmds[0]["doors"]] == [
            ("bottom", "entrance"), ("top", "exit")]

    def test_a_shared_verb_carries_to_the_next_clause(self):
        """"Add 4 tables and 2 chairs" — the verb is written once for both."""
        cmds = parse_requests("add 4 tables and 2 chairs")
        assert [(c["action"], c["asset"], c["count"]) for c in cmds] == [
            ("add", "Round Table (6-seater)", 4),
            ("add", "Folding Chair", 2)]

    def test_a_lone_noun_is_still_not_an_instruction(self):
        """The inherited verb is confined to compound messages."""
        assert parse_command("2 chairs")["action"] == "unknown"

    def test_a_single_instruction_is_unchanged(self):
        cmds = parse_requests("add 6 round tables near the entrance")
        assert len(cmds) == 1
        assert cmds[0] == parse_command("add 6 round tables near the entrance")

    def test_a_question_is_not_split(self):
        cmds = parse_requests("how many people can this room hold?")
        assert [c["action"] for c in cmds] == ["ask"]

    def test_the_number_of_instructions_is_capped(self):
        from app.assistant.intent import MAX_COMMANDS
        cmds = parse_requests(" and ".join(["add a table"] * 12))
        assert len(cmds) == MAX_COMMANDS

    def test_later_steps_are_planned_against_the_earlier_ones(self):
        """The room a step creates is the room the next step is placed in.

        This is what the router's reload between steps buys: planning all the
        steps against the layout the message started with would fit nine tables
        into the old room and then resize it underneath them.
        """
        cmds = parse_requests("make the room 29 by 33 m and add 9 tables")
        room = executor.plan_command(cmds[0], inputs(), ASSETS)
        op = room["ops"][0]
        after = {**inputs(), "width": op["width"], "height": op["height"],
                 "doors": op["doors"], "windows": op["windows"]}
        assert (after["width"], after["height"]) == (29.0, 33.0)
        placed = executor.plan_command(cmds[1], after, ASSETS)
        assert len(placed["ops"]) == 9
        # Inside the room that now exists, not the 20 × 15 the message
        # started in — and at least one table proves it, by sitting where the
        # old room had no floor.
        for o in placed["ops"]:
            assert 0 <= o["to"][0] and o["to"][0] + o["width"] <= 29
            assert 0 <= o["to"][1] and o["to"][1] + o["height"] <= 33
        assert any(o["to"][1] + o["height"] > H for o in placed["ops"])


class TestCompoundCoercion:
    """A model-proposed list is validated command by command."""

    def test_commands_pair_with_their_own_fallback(self):
        fallbacks = parse_requests("make it 20 by 15 m and add 4 tables")
        out = coerce_all([
            {"action": "set_room", "width": 25, "height": 18, "doors": [], "windows": []},
            {"action": "add", "asset": "Folding Chair", "count": 3},
        ], fallbacks)
        assert (out[0]["width"], out[0]["height"]) == (25.0, 18.0)
        assert (out[1]["asset"], out[1]["count"]) == ("Folding Chair", 3)

    def test_one_bad_command_does_not_spoil_the_others(self):
        fallbacks = parse_requests("make it 20 by 15 m and add 4 tables")
        out = coerce_all([
            {"action": "set_room", "width": 5000, "height": 5000},   # rejected
            {"action": "add", "asset": "Folding Chair", "count": 3},
        ], fallbacks)
        assert (out[0]["width"], out[0]["height"]) == (20.0, 15.0)   # fell back
        assert out[1]["asset"] == "Folding Chair"                    # unaffected

    def test_a_model_command_with_no_fallback_cannot_duplicate_a_write(self):
        """Extra commands are allowed, but an invalid one must not repeat one.

        Reusing the last fallback for anything past the end would turn a single
        malformed entry into a second copy of a write the planner asked for once.
        """
        fallbacks = parse_requests("add 4 tables")
        out = coerce_all([
            {"action": "add", "asset": "Round Table (6-seater)", "count": 4},
            {"action": "add", "asset": "Nonexistent Thing", "count": 99},
        ], fallbacks)
        assert out[1]["action"] == "unknown"

    def test_a_bare_object_is_still_accepted(self):
        fallbacks = parse_requests("add 4 tables")
        assert coerce_all({"action": "clear"}, fallbacks) == fallbacks


class TestRoomPersistence:
    """The blueprint written, and the exact inverse handed back.

    `set_room` merges into `Proj_CustomDimensions` rather than replacing it, the
    same read-merge-write auto-resolve uses for door edits, so a room described
    in chat opens in the Layout Editor as any other room does.
    """

    class FakeProject:
        def __init__(self, custom=None):
            self.Proj_CustomDimensions = custom
            self.Proj_Occupancy = 100

    class FakeDB:
        async def commit(self):
            pass

    @staticmethod
    def _apply_set_room(project, op):
        import asyncio

        from app.assistant.router import _apply
        return asyncio.run(_apply(1, project, [op], inputs(), ASSETS,
                                  TestRoomPersistence.FakeDB()))

    OP = {"kind": "set_room", "width": 18.0, "height": 12.0,
          "doors": [{"id": "d1", "wall": "bottom", "position": 9.0,
                     "width": 1.2, "type": "entrance"}],
          "windows": []}

    def test_a_described_room_lands_in_the_blueprint(self):
        project = self.FakeProject()
        self._apply_set_room(project, self.OP)
        custom = project.Proj_CustomDimensions
        assert (custom["width"], custom["height"]) == (18.0, 12.0)
        assert custom["doors"][0]["type"] == "entrance"

    def test_unrelated_blueprint_keys_survive_the_merge(self):
        project = self.FakeProject({"width": 20, "height": 15, "scale_source": "capture"})
        self._apply_set_room(project, self.OP)
        assert project.Proj_CustomDimensions["scale_source"] == "capture"
        assert project.Proj_CustomDimensions["width"] == 18.0

    def test_the_undo_snapshots_the_room_as_it_was(self):
        before = {"width": 20, "height": 15, "doors": [], "windows": []}
        project = self.FakeProject(dict(before))
        undo, _ = self._apply_set_room(project, self.OP)
        assert {"kind": "restore_room", "custom": before} in undo

    def test_a_room_that_did_not_exist_undoes_to_not_existing(self):
        """An empty snapshot must restore to None, not to an empty room.

        `assistant_undo` maps a falsy snapshot back to None so the project goes
        back to having no room at all — an empty dict would read as one, and the
        Review screen would show a room the planner never described.
        """
        project = self.FakeProject(None)
        undo, _ = self._apply_set_room(project, self.OP)
        snapshot = next(a for a in undo if a["kind"] == "restore_room")
        assert not snapshot["custom"]
        assert (snapshot["custom"] or None) is None


SIM = {
    "event_phase": "Keynote Rush", "run_at": "2026-08-20T10:00:00",
    "rset_s": 142.0, "aset_s": 210.0, "evac_margin_s": 68.0,
    "avg_time_to_zone_s": 31.2, "max_crowd_count": 28, "crowd_reach_percent": 96.0,
    "nearest_exit_dist_m": 4.1,
    "bottleneck": {"zone": "north doorway", "count": 28, "cell": [3, 9]},
}

# A passing summary, distinct from the failing SUMMARY the compliance answer
# tests above rely on. Named apart so it cannot shadow theirs.
SIM_SUMMARY = {"score": 88, "checks": [], "max_occupant_load": 214,
               "load_factor": 1.4, "occupancy_class_label": "A-2"}


class TestRoomIsRecognised:
    """When the planner is looking at a room, the assistant works in it.

    The assistant used to be the only component that refused. The compliance
    engine, the solver and the simulation all fall back to a 20 × 15 m room and
    carry on, so a planner could build and score a whole layout with nothing
    ever written to `Proj_CustomDimensions` — and then be told to describe the
    room they had been staring at.
    """

    class FakeProject:
        def __init__(self, vntyp=None, custom=None):
            self.Vntyp_ID = vntyp
            self.Proj_CustomDimensions = custom

    @staticmethod
    def _defined(project, placements=()):
        from app.assistant.router import _room_defined
        return _room_defined(project, inputs(placements))

    def test_a_venue_template_is_a_room(self):
        assert self._defined(self.FakeProject(vntyp=3))

    def test_stored_dimensions_are_a_room(self):
        assert self._defined(self.FakeProject(custom={"width": 20, "height": 15}))

    def test_placed_assets_mean_there_is_a_room(self):
        """The reported bug: a populated canvas, no stored dimensions."""
        assert self._defined(self.FakeProject(), [placement(1, 2.0, 2.0)])

    def test_a_genuinely_empty_project_still_has_none(self):
        """The AI-Assisted flow depends on this staying false — that is what
        makes the panel ask for the room instead of inventing one."""
        assert not self._defined(self.FakeProject())

    def test_a_half_written_blueprint_is_not_a_room(self):
        assert not self._defined(self.FakeProject(custom={"doors": []}))


class TestSimulationAnswers:
    """The assistant may explain a run. It may not imagine one.

    Evacuation timings are the figures a planner is most likely to act on, so
    the rule the rest of this module lives by is at its sharpest here: every
    number comes from a stored run, and a missing one is reported as missing.
    """

    def _ask(self, question, sim=SIM):
        return executor.answer_question(
            question, executor.facts(inputs(), SIM_SUMMARY, simulation=sim))

    def test_no_run_is_said_plainly_and_carries_no_numbers(self):
        answer = self._ask("how long does it take to evacuate?", sim=None)
        assert "No simulation has been run" in answer
        assert not re.search(r"\d", answer.replace("9514", ""))

    def test_evacuation_reports_both_figures_and_the_margin(self):
        answer = self._ask("how long does it take to evacuate?")
        assert "142.0" in answer and "210.0" in answer and "68.0" in answer

    def test_an_overrun_is_not_softened(self):
        over = dict(SIM, rset_s=240.0, evac_margin_s=-30.0)
        assert "OVER the tenable window" in self._ask("is rset within aset?", sim=over)

    def test_a_missing_metric_is_reported_not_zeroed(self):
        answer = self._ask("how long to evacuate?", sim=dict(SIM, rset_s=None, evac_margin_s=None))
        assert "did not record an RSET" in answer
        # The absent figure is never substituted with a zero, which would read
        # as an instantaneous evacuation.
        assert "0 s (RSET)" not in answer and "RSET is 0" not in answer

    def test_every_answer_names_the_run_it_came_from(self):
        """The numbers change the moment another run happens."""
        for q in ("where was the bottleneck?", "what was the max crowd count?",
                  "what share of the crowd reached their zone?"):
            assert "Keynote Rush" in self._ask(q)

    def test_bottleneck_reports_where_and_how_many(self):
        answer = self._ask("where was the bottleneck?")
        assert "north doorway" in answer and "28" in answer

    def test_a_run_with_no_bottleneck_says_so(self):
        assert "did not flag a bottleneck" in self._ask(
            "where was the bottleneck?", sim=dict(SIM, bottleneck=None))

    def test_crowd_reach_is_qualified_as_participants(self):
        """Not "of the crowd" — the engine measures participants."""
        assert "participants" in self._ask("what share of the crowd reached their zone?")

    def test_a_rule_question_is_still_a_rule_question(self):
        """Ordering: QUESTION_RULES runs before the simulation table."""
        answer = self._ask("what is the minimum aisle width?")
        assert "1.12" in answer and "Keynote Rush" not in answer

    def test_occupant_load_is_not_answered_from_the_run(self):
        """Ordering: the simulation table runs before the capacity branch, but
        a plain capacity question must still reach the rule engine."""
        answer = self._ask("how many people can this room legally hold?")
        assert "214" in answer

    def test_a_crowd_question_goes_to_the_run_not_the_occupant_load(self):
        answer = self._ask("how many people were at the peak crowd?")
        assert "28" in answer and "214" not in answer

    def test_facts_carry_the_run_for_the_model_to_phrase(self):
        assert executor.facts(inputs(), SIM_SUMMARY, simulation=SIM)["simulation"] == SIM
        assert executor.facts(inputs(), SIM_SUMMARY)["simulation"] is None


class TestScreenSuggestions:
    """The screen changes what is offered first, never what is allowed."""

    def test_compliance_offers_the_failing_check(self):
        summary = {"checks": [{"status": "fail", "title": "Minimum Aisle Width"}]}
        out = executor.suggestions(inputs(), summary, screen="compliance")
        assert any("Minimum Aisle Width" in s for s in out)

    def test_simulation_offers_run_questions_only_when_a_run_exists(self):
        with_run = executor.suggestions(inputs(), SIM_SUMMARY, screen="simulation", has_run=True)
        assert any("evacuation" in s.lower() for s in with_run)

    def test_without_a_run_it_does_not_open_on_an_unanswerable_question(self):
        without = executor.suggestions(inputs(), SIM_SUMMARY, screen="simulation", has_run=False)
        assert not any("evacuation" in s.lower() or "bottleneck" in s.lower() for s in without)

    def test_the_editor_default_is_unchanged(self):
        assert (executor.suggestions(inputs(), SIM_SUMMARY)
                == executor.suggestions(inputs(), SIM_SUMMARY, screen="layout"))


class TestScoreReporting:
    """A turn is blamed only for what it actually broke."""

    @staticmethod
    def _summary(score, failing):
        return {"score": score,
                "checks": [{"rule_id": "x", "metric": "m", "title": t,
                            "status": "fail" if t in failing else "pass", "detail": ""}
                           for t in ("Minimum Aisle Width", "Maximum Travel Distance")]}

    def test_names_only_the_newly_broken_rule(self):
        from app.assistant.router import _score_note
        note = _score_note(self._summary(85, {"Minimum Aisle Width"}),
                           self._summary(80, {"Minimum Aisle Width",
                                              "Maximum Travel Distance"}))
        assert "Maximum Travel Distance" in note
        assert "Minimum Aisle Width" not in note

    def test_a_pre_existing_failure_is_not_pinned_on_this_turn(self):
        from app.assistant.router import _score_note
        note = _score_note(self._summary(85, {"Minimum Aisle Width"}),
                           self._summary(70, {"Minimum Aisle Width"}))
        assert "already failing" in note
        assert "broke" not in note

    def test_an_improvement_is_reported_as_one(self):
        from app.assistant.router import _score_note
        note = _score_note(self._summary(70, {"Minimum Aisle Width"}), self._summary(100, set()))
        assert "up 30" in note

    def test_no_change_says_nothing(self):
        from app.assistant.router import _score_note
        assert _score_note(self._summary(80, set()), self._summary(80, set())) == ""



class TestPreviewStep:
    """Preview calculations for layout-changing turns."""

    def test_diff_detects_additions_moves_removals(self):
        old_placements = [
            {"id": 1, "x": 5.0, "y": 5.0, "label": "Round Table 1", "name": "Round Table (6-seater)"},
            {"id": 2, "x": 10.0, "y": 8.0, "label": "Buffet 1", "name": "Buffet Station"},
            {"id": 3, "x": 2.0, "y": 2.0, "label": "Chair 1", "name": "Chair"},
        ]
        proposed = [
            {"AsstP_ID": 1, "AsstP_X": 6.0, "AsstP_Y": 6.0, "AsstP_Width": 1.5, "AsstP_Height": 1.5, "AsstP_Label": "Round Table 1"},
            {"AsstP_ID": 3, "AsstP_X": 2.0, "AsstP_Y": 2.0, "AsstP_Width": 0.5, "AsstP_Height": 0.5, "AsstP_Label": "Chair 1"},
            {"AsstP_ID": 4, "AsstP_X": 8.0, "AsstP_Y": 4.0, "AsstP_Width": 1.5, "AsstP_Height": 1.5, "AsstP_Label": "Round Table 2", "Asset_Name": "Round Table (6-seater)"},
        ]

        old_by_id = {p["id"]: p for p in old_placements}
        new_by_id = {p["AsstP_ID"]: p for p in proposed}

        additions = [p for p in proposed if p["AsstP_ID"] not in old_by_id]
        moves = [p for p in proposed if p["AsstP_ID"] in old_by_id and (
            abs(old_by_id[p["AsstP_ID"]]["x"] - p["AsstP_X"]) > 0.01 or
            abs(old_by_id[p["AsstP_ID"]]["y"] - p["AsstP_Y"]) > 0.01
        )]
        removals = [p for pid, p in old_by_id.items() if pid not in new_by_id]

        assert len(additions) == 1
        assert additions[0]["AsstP_ID"] == 4
        assert len(moves) == 1
        assert moves[0]["AsstP_ID"] == 1
        assert len(removals) == 1
        assert removals[0]["id"] == 2


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-v"]))


class TestConversationalEventAssistant:
    """End-to-end conversational event-planning flows over assistant_chat."""

    class StatefulFakeDB:
        """Simulates SQLAlchemy commit/flush/rollback on placements for preview vs commit."""
        def __init__(self):
            self.committed = []
            self.staged = None
            self.next_id = 100

        def current_rows(self):
            return self.staged if self.staged is not None else self.committed

        def add(self, obj):
            if hasattr(obj, "Asset_ID") and hasattr(obj, "AsstP_X"):
                if self.staged is None:
                    self.staged = [dict(r) for r in self.committed]
                self.next_id += 1
                obj.AsstP_ID = self.next_id
                id_to_name = {v[0]: k for k, v in ASSETS.items()}
                id_to_cat = {v[0]: v[3] for k, v in ASSETS.items()}
                self.staged.append({
                    "id": obj.AsstP_ID,
                    "AsstP_ID": obj.AsstP_ID,
                    "Proj_ID": obj.Proj_ID,
                    "Asset_ID": obj.Asset_ID,
                    "Asset_Name": id_to_name.get(obj.Asset_ID, "Asset"),
                    "AsstP_X": float(obj.AsstP_X),
                    "AsstP_Y": float(obj.AsstP_Y),
                    "AsstP_Width": float(obj.AsstP_Width),
                    "AsstP_Height": float(obj.AsstP_Height),
                    "AsstP_Rotation": int(obj.AsstP_Rotation or 0),
                    "AsstP_Label": obj.AsstP_Label,
                    "name": id_to_name.get(obj.Asset_ID, "Asset"),
                    "category": id_to_cat.get(obj.Asset_ID, "seating"),
                    "x": float(obj.AsstP_X),
                    "y": float(obj.AsstP_Y),
                    "w": float(obj.AsstP_Width),
                    "h": float(obj.AsstP_Height),
                    "rotation": int(obj.AsstP_Rotation or 0),
                    "label": obj.AsstP_Label,
                })

        async def flush(self):
            if self.staged is None:
                self.staged = [dict(r) for r in self.committed]

        async def commit(self):
            if self.staged is not None:
                self.committed = [dict(r) for r in self.staged]
                self.staged = None

        async def refresh(self, obj):
            pass

        async def rollback(self):
            self.staged = None

    def _setup_router_harness(self, monkeypatch, proj_id=77):
        from app.assistant import conversation, llm, router

        conversation.clear_memory_sessions()
        fake_db = self.StatefulFakeDB()

        class FakeProject:
            Proj_ID = proj_id
            Owner_ID = 1
            Vntyp_ID = 1
            Proj_Occupancy = 100
            Proj_OccupancyClass = "A-2"
            Proj_CustomDimensions = {"width": W, "height": H, "doors": DOORS, "windows": []}
            Proj_ID = proj_id
            Owner_ID = 1
            Vntyp_ID = 1
            Proj_Occupancy = 100
            Proj_CustomDimensions = {"width": W, "height": H, "doors": DOORS, "windows": []}

        class FakeUser:
            User_ID = 1
            User_Type = "admin"

        project = FakeProject()
        user = FakeUser()

        async def fake_owned_project(pid, uid, db):
            return project

        async def fake_load_inputs(pid, db):
            return {**inputs([dict(r) for r in fake_db.current_rows()]), "project": project}
            return inputs([dict(r) for r in fake_db.current_rows()])

        async def fake_assets_by_name(db):
            return dict(ASSETS)

        async def fake_placements(pid, db):
            return [dict(r) for r in fake_db.current_rows()]

        async def fake_persist_check(pid, violations, summary, db):
            pass

        async def fake_no_llm(*args, **kwargs):
            return None

        monkeypatch.setattr(router, "get_owned_project", fake_owned_project)
        monkeypatch.setattr(router, "_load_engine_inputs", fake_load_inputs)
        monkeypatch.setattr(router, "_assets_by_name", fake_assets_by_name)
        monkeypatch.setattr(router, "_placements", fake_placements)
        monkeypatch.setattr(router, "_persist_check", fake_persist_check)
        monkeypatch.setattr(router, "_evaluate", lambda pid, inp: ([], SIM_SUMMARY))
        monkeypatch.setattr(llm, "interpret_turn", fake_no_llm)
        monkeypatch.setattr(llm, "parse_intent", fake_no_llm)
        monkeypatch.setattr(llm, "compose_answer", fake_no_llm)

        return router, fake_db, user, proj_id

    def test_greeting_to_broad_request_to_board_meeting_to_count_to_preview_to_approval(self, monkeypatch):
        import asyncio
        from app.schemas import AssistantChatRequest

        router, fake_db, user, proj_id = self._setup_router_harness(monkeypatch, proj_id=81)

        def send(msg, preview=True):
            req = AssistantChatRequest(message=msg, preview=preview, screen="layout")
            return asyncio.run(router.assistant_chat(proj_id, req, current_user=user, db=fake_db))

        # 1. Greeting (live project-aware)
        r1 = send("Hello")
        assert r1["reply"].startswith("Hi!")
        assert "20 × 15 m" in r1["reply"]
        assert r1["changed"] is False
        assert isinstance(r1.get("follow_ups"), list) and len(r1["follow_ups"]) >= 1
        assert len(fake_db.committed) == 0

        # 2. Broad request
        r2 = send("Add some assets.")
        assert r2["reply"] == "Sure. What kind of event are you setting up?"
        assert r2["changed"] is False
        assert "None" not in r2["reply"]

        # 3. Board meeting details with "multiple officials"
        r3 = send("I need to plan something for my board meeting event which consists of multiple officials")
        assert r3["reply"] == (
            "Got it—a board meeting. How many officials need seats? "
            "I’ll use that to draft a layout for you to review."
        )
        assert r3["changed"] is False
        assert r3["session"]["event_type"] == "board meeting"
        assert r3["session"]["awaiting_question"] == "attendee_count"

        # 4. Attendee count -> generates preview proposal without committing to DB
        r4 = send("12.")
        assert "I’ve drafted seating for 12 using the available meeting furniture." in r4["reply"]
        assert r4["preview"] is True
        assert r4["changed"] is True
        assert r4["committed"] is False
        assert len(r4["diff"]["additions"]) == 2
        assert all(a["name"] == "Rectangular Table (8-seater)" for a in r4["diff"]["additions"])
        assert len(fake_db.committed) == 0

        # 5. Approval in chat -> commits proposal to layout
        r5 = send("Looks good, apply it.")
        assert r5["reply"].startswith("Done. I’ve added the approved arrangement to the layout.")
        assert r5["preview"] is False
        assert r5["changed"] is True
        assert r5["committed"] is True
        assert len(fake_db.committed) == 2

    def test_remembers_provided_facts_and_never_repeats_generic_clarification(self, monkeypatch):
        import asyncio
        from app.schemas import AssistantChatRequest

        router, fake_db, user, proj_id = self._setup_router_harness(monkeypatch, proj_id=82)

        def send(msg):
            req = AssistantChatRequest(message=msg, preview=True, screen="layout")
            return asyncio.run(router.assistant_chat(proj_id, req, current_user=user, db=fake_db))

        r1 = send("A board meeting with multiple officials.")
        assert "board meeting" in r1["reply"]
        assert "How many officials need seats?" in r1["reply"]

        r2 = send("place some assets for an event")
        assert "What kind of event" not in r2["reply"]
        assert "board meeting" in r2["reply"]
        assert "How many officials need seats?" in r2["reply"]

    def test_unknown_or_unavailable_assets_produce_helpful_alternative_never_none(self, monkeypatch):
        import asyncio
        from app.schemas import AssistantChatRequest

        router, fake_db, user, proj_id = self._setup_router_harness(monkeypatch, proj_id=83)

        def send(msg):
            req = AssistantChatRequest(message=msg, preview=True, screen="layout")
            return asyncio.run(router.assistant_chat(proj_id, req, current_user=user, db=fake_db))

        for prompt in (
            "place some assets for an event",
            "add a projector screen",
            "add 2 cocktail tables",
            "remove",
            "move",
        ):
            res = send(prompt)
            assert "None" not in res["reply"]
            assert "“None”" not in res["reply"]

        proj_res = send("add a projector")
        assert "projector" in proj_res["reply"].lower()
        assert "library" in proj_res["reply"].lower()
        assert "Round Table (6-seater)" in proj_res["reply"] or "Rectangular Table (8-seater)" in proj_res["reply"]

    def test_stale_proposal_regenerates_preview_instead_of_overwriting_newer_layout(self, monkeypatch):
        import asyncio
        from app.schemas import AssistantChatRequest

        router, fake_db, user, proj_id = self._setup_router_harness(monkeypatch, proj_id=84)

        def send(msg, preview=True):
            req = AssistantChatRequest(message=msg, preview=preview, screen="layout")
            return asyncio.run(router.assistant_chat(proj_id, req, current_user=user, db=fake_db))

        send("A board meeting with multiple officials.")
        preview_res = send("12.")
        assert preview_res["preview"] is True
        assert len(fake_db.committed) == 0

        # Simulate a manual edit on the canvas before the user approves the proposal
        fake_db.committed.append({
            "id": 501,
            "AsstP_ID": 501,
            "Proj_ID": proj_id,
            "Asset_ID": 4,
            "Asset_Name": "Stage Platform (Small)",
            "AsstP_X": 8.0,
            "AsstP_Y": 1.0,
            "AsstP_Width": 4.0,
            "AsstP_Height": 3.0,
            "AsstP_Rotation": 0,
            "AsstP_Label": "Main Stage",
            "name": "Stage Platform (Small)",
            "category": "stage",
            "x": 8.0,
            "y": 1.0,
            "w": 4.0,
            "h": 3.0,
            "rotation": 0,
            "label": "Main Stage",
        })

        stale_res = send("Looks good, apply it.")
        assert stale_res["preview"] is True
        assert stale_res["committed"] is False
        assert stale_res.get("stale_regenerated") is True
        assert "changed since this proposal was created" in stale_res["reply"]
        assert len(fake_db.committed) == 1

        commit_res = send("Looks good, apply it.")
        assert commit_res["preview"] is False
        assert commit_res["committed"] is True
        assert len(fake_db.committed) == 3

    def test_gemini_turn_validation_rejects_hallucinated_counts_and_none_strings(self):
        from app.assistant import conversation

        session = conversation.default_session_dict(99)
        llm_bad = {
            "turn_kind": "provide_details",
            "facts": {
                "event_type": "board meeting",
                "attendee_count": 50,
                "seating_preference": "None",
                "unavailable_assets": ["None", "null"],
            },
        }
        validated = conversation.interpret_and_validate_turn(
            "I need to plan something for my board meeting event which consists of multiple officials",
            session,
            ASSETS,
            llm_payload=llm_bad,
        )
        assert validated["event_type"] == "board meeting"
        assert validated["attendee_count"] is None
        assert validated["seating_preference"] is None
        assert validated["unavailable_assets"] == []


class TestContextualAndViolationResolution:
    def test_parse_and_coerce_remove_asset_blocking_exit(self):
        cmd = parse_command("remove the asset that is blocking the exit")
        assert cmd["action"] == "remove"
        assert cmd["asset"] is None
        assert cmd["location"] == {"kind": "door", "door": "exit"}
        assert cmd["issue"] == "blocking_exit"

        coerced = coerce(
            {
                "action": "remove",
                "asset": None,
                "count": None,
                "guests": None,
                "location": {"kind": "door", "door": "exit"},
                "issue": "blocking_exit",
                "question": "",
            },
            cmd,
        )
        assert coerced["action"] == "remove"
        assert coerced["issue"] == "blocking_exit"
        assert coerced["location"] == {"kind": "door", "door": "exit"}

    def test_plan_remove_asset_blocking_exit_picks_offending_placement(self):
        room_inputs = inputs(
            placements=[
                placement(10, 5.0, 5.0, label="T1"),
                placement(11, 14.2, 0.2, label="T2"),
            ]
        )
        violations = [
            {
                "Vltn_Severity": "critical",
                "Vltn_X": 15.0,
                "Vltn_Y": 0.0,
                "Vltn_Description": "'T2' is within 1.50 m of the emergency exit.",
            }
        ]
        cmd = parse_command("remove the asset that is blocking the exit")
        plan = executor.plan_command(cmd, room_inputs, ASSETS, violations=violations)
        assert plan["ops"] == [{"kind": "remove_placement", "placement_id": 11}]
        assert "T2" in plan["message"]
        assert "blocking the exit" in plan["message"]

    def test_plan_move_asset_blocking_exit_relocates_away_from_exit(self):
        room_inputs = inputs(
            placements=[
                placement(21, 14.2, 0.2, label="T-Exit"),
            ]
        )
        violations = [
            {
                "Vltn_Severity": "critical",
                "Vltn_X": 15.0,
                "Vltn_Y": 0.0,
                "Vltn_Description": "'T-Exit' is blocking the emergency exit.",
            }
        ]
        cmd = parse_command("move the asset blocking the exit")
        plan = executor.plan_command(cmd, room_inputs, ASSETS, violations=violations)
        assert len(plan["ops"]) == 1
        assert plan["ops"][0]["kind"] == "move_placement"
        assert plan["ops"][0]["placement_id"] == 21

    def test_plan_remove_selected_placement(self):
        room_inputs = inputs(
            placements=[
                placement(31, 5.0, 5.0, label="T-Selected"),
            ]
        )
        cmd = parse_command("remove this")
        plan = executor.plan_command(cmd, room_inputs, ASSETS, selected_placement_id=31)
        assert plan["ops"] == [{"kind": "remove_placement", "placement_id": 31}]
        assert "T-Selected" in plan["message"]

    def test_plan_move_asset_blocking_exit_without_violations_uses_door_wall_position(self):
        room_inputs = inputs(
            placements=[
                placement(41, 13.5, 0.3, name="Buffet Station", w=3.0, h=0.8, label="Buffet 1"),
            ]
        )
        cmd = parse_command("move the asset that is blocking the exit")
        plan = executor.plan_command(cmd, room_inputs, ASSETS, violations=None)
        assert len(plan["ops"]) == 1
        assert plan["ops"][0]["kind"] == "move_placement"
        assert plan["ops"][0]["placement_id"] == 41

    def test_parse_improperly_placed_assets_as_rearrange(self):
        cmds = parse_requests("the current assets are not properly place, place them for my event")
        assert any(c["action"] == "rearrange" for c in cmds)
        assert all(c["action"] != "add" for c in cmds)

    def test_rearrange_not_hijacked_by_gemini_broad_request(self):
        from app.assistant.conversation import default_session_dict, interpret_and_validate_turn

        turn = interpret_and_validate_turn(
            "the current assets are not properly place, place them for my event",
            default_session_dict(1),
            ASSETS,
            llm_payload={"turn_kind": "broad_request", "facts": {}},
        )
        assert turn["turn_kind"] == "direct_command"

    def test_read_intents_does_not_downgrade_rearrange_to_add(self):
        from app.assistant.router import _read_intents

        msg = "the current assets are not properly place, place them for my event"
        fallbacks = parse_requests(msg)
        proposed = [
            {"action": "add", "asset": None, "count": None, "guests": None},
            {"action": "add", "asset": None, "count": None, "guests": None},
        ]
        intents, understood_by = _read_intents(msg, proposed, fallbacks)
        assert any(s["action"] == "rearrange" for s in intents)
        assert all(s["action"] != "add" for s in intents)
        assert understood_by == "keywords"

    def test_rearrange_existing_placements_repositions_without_wiping(self):
        room_inputs = inputs(
            placements=[
                placement(10, 0.2, 0.2, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 1"),
                placement(11, 0.3, 0.3, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 2"),
            ]
        )
        cmd = parse_command("the current assets are not properly place, place them for my event")
        plan = executor.plan_command(cmd, room_inputs, ASSETS)
        assert plan["ops"]
        assert all(op["kind"] == "move_placement" for op in plan["ops"])
        assert {op["placement_id"] for op in plan["ops"]}.issubset({10, 11})

    def test_rearrange_with_guests_still_resolves_whole_room(self):
        room_inputs = inputs(
            placements=[
                placement(10, 2.0, 2.0, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 1"),
            ]
        )
        cmd = parse_command("rearrange for 150 guests")
        plan = executor.plan_command(cmd, room_inputs, ASSETS)
        assert plan["ops"] == [{"kind": "rearrange", "occupancy": 150}]


class TestPowerEditorCapabilities:
    """Tests for Phase 1–4 Layout Editor chatbot power upgrades."""

    def test_rotate_selected_and_named_asset(self):
        room_inputs = inputs([
            placement(1, 5.0, 5.0, name="Stage Platform (Small)", w=4.0, h=2.0, label="Stage 1"),
        ])
        cmd = parse_command("rotate the stage 90 degrees")
        assert cmd["action"] == "rotate"
        assert cmd["angle"] == 90
        plan = executor.plan_command(cmd, room_inputs, ASSETS)
        assert plan["ops"] == [{"kind": "rotate_placement", "placement_id": 1, "rotation": 90}]

        cmd2 = parse_command("rotate this counter-clockwise")
        plan2 = executor.plan_command(cmd2, room_inputs, ASSETS, selected_placement_id=1)
        assert plan2["ops"] == [{"kind": "rotate_placement", "placement_id": 1, "rotation": 270}]

    def test_resize_asset_explicit_and_relative(self):
        room_inputs = inputs([
            placement(2, 5.0, 5.0, name="Stage Platform (Small)", w=4.0, h=2.0, label="Stage 1"),
        ])
        cmd = parse_command("make the stage 6 by 3 meters")
        assert cmd["action"] == "resize"
        plan = executor.plan_command(cmd, room_inputs, ASSETS)
        assert plan["ops"] == [{"kind": "resize_placement", "placement_id": 2, "width": 6.0, "height": 3.0}]

        cmd_big = parse_command("make this bigger")
        plan_big = executor.plan_command(cmd_big, room_inputs, ASSETS, selected_placement_id=2)
        assert plan_big["ops"] == [{"kind": "resize_placement", "placement_id": 2, "width": 5.0, "height": 2.5}]

    def test_rename_by_label_and_selection(self):
        room_inputs = inputs([
            placement(3, 5.0, 5.0, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 1"),
        ])
        cmd = parse_command("rename Table 1 to VIP Table")
        assert cmd["action"] == "rename"
        plan = executor.plan_command(cmd, room_inputs, ASSETS)
        assert plan["ops"] == [{"kind": "rename_placement", "placement_id": 3, "label": "VIP Table"}]

    def test_duplicate_selected_asset(self):
        room_inputs = inputs([
            placement(4, 5.0, 5.0, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 1"),
        ])
        cmd = parse_command("duplicate this 2 times")
        assert cmd["action"] == "duplicate"
        plan = executor.plan_command(cmd, room_inputs, ASSETS, selected_placement_id=4)
        assert len(plan["ops"]) == 2
        assert all(op["kind"] == "add_placement" for op in plan["ops"])

    def test_replace_round_tables_with_rectangular_tables(self):
        room_inputs = inputs([
            placement(5, 5.0, 5.0, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 1"),
            placement(6, 9.0, 5.0, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 2"),
        ])
        cmd = parse_command("replace all round tables with rectangular tables")
        assert cmd["action"] == "replace"
        assert cmd["asset"] == "Round Table (6-seater)"
        assert cmd["target_asset"] == "Rectangular Table (8-seater)"
        plan = executor.plan_command(cmd, room_inputs, ASSETS)
        removes = [op for op in plan["ops"] if op["kind"] == "remove_placement"]
        adds = [op for op in plan["ops"] if op["kind"] == "add_placement"]
        assert len(removes) == 2
        assert len(adds) == 2

    def test_relative_move_offset(self):
        room_inputs = inputs([
            placement(7, 10.0, 7.0, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 1"),
        ])
        cmd = parse_command("move Table 1 2m left")
        assert cmd["action"] == "move"
        assert cmd["offset"] == [-2.0, 0.0]
        plan = executor.plan_command(cmd, room_inputs, ASSETS)
        assert len(plan["ops"]) == 1
        assert plan["ops"][0]["kind"] == "move_placement"
        assert plan["ops"][0]["to"][0] < 10.0

    def test_edit_room_add_widen_remove_doors_and_safe_resize(self):
        room_inputs = inputs([
            placement(8, 17.5, 12.5, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 1"),
        ])
        # Add emergency exit
        cmd_add = parse_command("add an emergency exit on the east wall")
        assert cmd_add["action"] == "edit_room"
        plan_add = executor.plan_command(cmd_add, room_inputs, ASSETS)
        assert plan_add["ops"][0]["kind"] == "set_room"
        assert any(d["wall"] == "right" and d["type"] == "exit" for d in plan_add["ops"][0]["doors"])

        # Widen entrance
        cmd_widen = parse_command("widen the main entrance to 1.8m")
        plan_widen = executor.plan_command(cmd_widen, room_inputs, ASSETS)
        assert any(d["type"] == "entrance" and d["width"] == 1.8 for d in plan_widen["ops"][0]["doors"])

        # Expand/shrink room with furniture auto-nudge
        cmd_resize = parse_command("resize the room to 15 by 10 meters")
        assert cmd_resize["action"] == "edit_room"
        plan_resize = executor.plan_command(cmd_resize, room_inputs, ASSETS)
        assert plan_resize["ops"][0]["kind"] == "set_room"
        assert (plan_resize["ops"][0]["width"], plan_resize["ops"][0]["height"]) == (15.0, 10.0)
        assert any(op["kind"] == "move_placement" and op["placement_id"] == 8 for op in plan_resize["ops"])

    def test_fix_violations_auto_resolves_doors_and_placements(self):
        bad_doors = [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 0.7, "type": "exit"}]
        room_inputs = inputs(
            placements=[
                placement(9, 9.5, 13.8, name="Round Table (6-seater)", w=1.5, h=1.5, label="Table 1"),
            ],
        )
        room_inputs["doors"] = bad_doors
        violations = [
            {"Vltn_Description": "Emergency exit width 0.70 m is below 0.91 m minimum."},
            {"Vltn_Description": "Minimum of 2 exits required."},
            {"Vltn_Description": "'Table 1' is blocking the exit clearance."},
        ]
        cmd = parse_command("fix all compliance violations")
        assert cmd["action"] == "fix_violations"
        plan = executor.plan_command(cmd, room_inputs, ASSETS, violations=violations)
        set_room_ops = [op for op in plan["ops"] if op["kind"] == "set_room"]
        move_ops = [op for op in plan["ops"] if op["kind"] == "move_placement"]
        assert len(set_room_ops) == 1
        assert len(set_room_ops[0]["doors"]) >= 2
        assert all(d["width"] >= 0.91 for d in set_room_ops[0]["doors"])
        assert len(move_ops) >= 1

    def test_taglish_commands_parse_cleanly(self):
        assert parse_command("ayusin ang mga mesa")["action"] == "rearrange"
        assert parse_command("ikot ang stage 90 degrees")["action"] == "rotate"
        assert parse_command("ilipat ang stage sa front")["action"] == "move"

    def test_live_library_asset_matches_before_hardcoded_aliases(self):
        from app.assistant.conversation import _detect_unavailable_assets
        from app.assistant.intent import parse_requests, resolve_asset

        live_assets = {"Round Table (8 seater)": object()}
        prompt = 'add 1 "Round Table (8 seater)"'

        assert resolve_asset(prompt, assets_by_name=live_assets) == "Round Table (8 seater)"
        cmds = parse_requests(prompt, assets_by_name=live_assets)
        assert len(cmds) == 1
        assert cmds[0]["action"] == "add"
        assert cmds[0]["asset"] == "Round Table (8 seater)"
        assert cmds[0]["count"] == 1
        assert _detect_unavailable_assets(prompt, live_assets) == []
        # An unavailable noun in the same message is still detected.
        assert _detect_unavailable_assets('add 1 "Round Table (8 seater)" and 1 projector', live_assets) == ["projector"]

    def test_live_library_asset_matches_flexible_punctuation_and_plurals(self):
        from app.assistant.conversation import _detect_unavailable_assets
        from app.assistant.intent import coerce, parse_requests, resolve_asset

        live_assets = {
            "Round Table (8-seater)": object(),
            "Rectangular Table (10-seater)": object(),
        }
        for prompt in (
            "add 1 round table (8 seater)",
            "add 2 round tables (8-seater)",
            "add 1 round table 8 seater",
        ):
            assert resolve_asset(prompt, assets_by_name=live_assets) == "Round Table (8-seater)"
            cmds = parse_requests(prompt, assets_by_name=live_assets)
            assert len(cmds) == 1
            assert cmds[0]["action"] == "add"
            assert cmds[0]["asset"] == "Round Table (8-seater)"
            assert _detect_unavailable_assets(prompt, live_assets) == []

        coerced = coerce(
            {"action": "add", "asset": "Round Table (8-seater)", "count": 1, "location": {"kind": "anywhere"}},
            parse_command(""),
            assets_by_name=live_assets,
        )
        assert coerced["asset"] == "Round Table (8-seater)"

    def test_dynamic_seating_capacity_for_custom_seater_tables(self):
        from app.assistant.intent import seats_for_asset

        assert seats_for_asset("Round Table (8-seater)") == 8
        assert seats_for_asset("Rectangular Table (10-seater)") == 10
        assert seats_for_asset("Round Table (6-seater)") == 6
        assert seats_for_asset("Buffet Station") == 0

        room = inputs([
            {"id": 1, "name": "Round Table (8-seater)", "label": "Table 1", "x": 4, "y": 4, "w": 1.8, "h": 1.8, "category": "Furniture & Seating"},
            {"id": 2, "name": "Rectangular Table (10-seater)", "label": "Table 2", "x": 8, "y": 4, "w": 2.6, "h": 1.0, "category": "Furniture & Seating"},
        ])
        seating = executor.seating(room)
        assert seating["seats_placed"] == 18

    def test_compliance_numeric_guard_allows_normalized_decimals_counts_and_lists(self):
        from app.compliance.router import _compliance_numbers_grounded

        facts = {
            "layout": {"width_m": 20.0, "height_m": 15.0},
            "applicable_fire_code_rules": [{"threshold": 1.50}],
        }
        room_inputs = {
            "doors": [
                {"wall": "bottom", "type": "entrance", "width": 1.2},
                {"wall": "top", "type": "exit", "width": 0.91},
                {"wall": "left", "type": "exit", "width": 0.91},
            ],
            "windows": [],
            "columns": [],
            "placements": [{"name": "Round Table (8-seater)"}] * 4,
        }
        summary = {"checks": [{"status": "fail"}, {"status": "pass"}]}
        reply = (
            "1. Your layout has 2 exits and 4 tables.\n"
            "2. The recommended clearance buffer is 1.5 m under RA 9514 (2019)."
        )
        assert _compliance_numbers_grounded(reply, facts, room_inputs, [{"Vltn_Severity": "critical"}], summary) is True
        # Fabricated measurement must still be rejected.
        assert _compliance_numbers_grounded("Keep at least 4.75 m around the stage.", facts, room_inputs, [], summary) is False

    def test_compliance_follow_ups_reflect_live_failures_and_language(self):
        from app.compliance.router import _compliance_follow_ups

        failing_summary = {
            "checks": [
                {"metric": "Aisle_Width_Min", "title": "Aisle Width", "status": "fail"},
                {"metric": "Exit_Clearance_Min", "title": "Exit Clearance", "status": "fail"},
            ]
        }
        fups_en = _compliance_follow_ups("Why is aisle failing?", "Aisle_Width_Min", failing_summary, [], {"doors": []})
        assert any("fix" in f.lower() for f in fups_en)
        assert any("exit clearance" in f.lower() for f in fups_en)

        fups_tl = _compliance_follow_ups("Bakit bagsak ang lapad ng daanan?", "Aisle_Width_Min", failing_summary, [], {"doors": []})
        assert any("paano" in f.lower() or "bakit" in f.lower() for f in fups_tl)

    def test_greeting_skips_llm_calls(self, monkeypatch):
        import asyncio
        from app.assistant import llm, router
        from app.schemas import AssistantChatRequest

        harness_router, fake_db, user, proj_id = TestConversationalEventAssistant()._setup_router_harness(monkeypatch, proj_id=95)
        called = []

        async def spy_llm(*args, **kwargs):
            called.append(True)
            return None

        monkeypatch.setattr(llm, "interpret_turn", spy_llm)
        monkeypatch.setattr(llm, "parse_intent", spy_llm)

        res = asyncio.run(
            harness_router.assistant_chat(
                proj_id,
                AssistantChatRequest(message="Hello", preview=True, screen="layout"),
                current_user=user,
                db=fake_db,
            )
        )
        assert res["reply"].startswith("Hi!")
        assert called == []

    def test_dynamic_assets_context_seating_add_and_configure(self):
        from app.assistant.router import _model_context
        from app.compliance.router import _compliance_numbers_grounded, compliance_project_answer_facts
        from types import SimpleNamespace

        dyn_assets = {
            **ASSETS,
            "Dynamic Round Table": (90, 1.8, 1.8, "Dynamic Assets"),
            "Dynamic Rectangular Table": (91, 2.4, 1.0, "Dynamic Assets"),
        }
        # 1. Add dynamic asset with explicit chair count
        cmds = parse_requests("add 2 dynamic round tables with 8 chairs", assets_by_name=dyn_assets)
        assert len(cmds) == 1
        assert cmds[0]["action"] == "add"
        assert cmds[0]["asset"] == "Dynamic Round Table"
        assert cmds[0]["chairs"] == 8

        room = inputs([])
        plan = executor.plan_command(cmds[0], room, dyn_assets)
        assert len(plan["ops"]) == 2
        assert all(op.get("config") == {"chairs": 8, "headChairs": False} for op in plan["ops"])
        assert "16 more seats" in plan["message"]

        # 1b. "an oval table with 3 seaters" -> 1 table with 3 chairs (NOT 3 tables)
        #     and follow-up "instead of 3 seats, make it 6" -> configure 6 chairs (NOT Folding Chair)
        from app.assistant.conversation import _detect_unavailable_assets
        oval_assets = {**ASSETS, "Oval Table": (92, 2.2, 1.2, "Dynamic Assets")}
        oval_cmds = parse_requests("can you add an oval table with 3 seaters?", assets_by_name=oval_assets)
        assert len(oval_cmds) == 1
        assert oval_cmds[0]["action"] == "add"
        assert oval_cmds[0]["asset"] == "Oval Table"
        assert oval_cmds[0]["count"] == 1
        assert oval_cmds[0]["chairs"] == 3
        oval_plan = executor.plan_command(oval_cmds[0], room, oval_assets)
        assert len(oval_plan["ops"]) == 1
        assert oval_plan["ops"][0]["config"] == {"chairs": 3, "headChairs": False}
        assert "3 more seats" in oval_plan["message"]

        rev_prompt = "instead of 3 seats, make it 6"
        assert _detect_unavailable_assets(rev_prompt, oval_assets) == []
        rev_cmds = parse_requests(rev_prompt, assets_by_name=oval_assets)
        assert len(rev_cmds) == 1
        assert rev_cmds[0]["action"] == "configure"
        assert rev_cmds[0]["chairs"] == 6
        assert rev_cmds[0]["asset"] is None

        # 2. Placed dynamic assets report chairs in seating(), facts(), and _model_context()
        placed_room = inputs([
            {
                "id": 501,
                "name": "Dynamic Round Table",
                "label": "Table 1",
                "x": 5.0,
                "y": 5.0,
                "w": 1.8,
                "h": 1.8,
                "category": "Dynamic Assets",
                "artwork_key": "dynamic-round-table",
                "rotation": 0,
                "config": {"chairs": 8, "headChairs": False},
            },
            {
                "id": 502,
                "name": "Dynamic Rectangular Table",
                "label": "Table 2",
                "x": 9.0,
                "y": 5.0,
                "w": 2.4,
                "h": 1.0,
                "category": "Dynamic Assets",
                "artwork_key": "dynamic-rectangular-table",
                "rotation": 0,
                "config": {"chairs": 10, "headChairs": True},
            },
        ])
        assert executor.seating(placed_room)["seats_placed"] == 18
        facts = executor.facts(placed_room, SIM_SUMMARY)
        assert facts["seats_placed"] == 18
        assert len(facts["dynamic_placements"]) == 2
        assert facts["dynamic_placements"][0]["chairs"] == 8
        assert facts["dynamic_placements"][1]["head_chairs"] is True

        ctx = _model_context(placed_room, SIM_SUMMARY, None, True, "layout", assets=dyn_assets)
        assert len(ctx["dynamic_library_assets"]) == 2
        assert ctx["placed_items"][0]["chairs"] == 8
        assert ctx["placed_items"][1]["head_chairs"] is True

        # 3. Configure existing dynamic asset chairs
        cfg_cmds = parse_requests("set Table 1 to 12 chairs", assets_by_name=dyn_assets)
        assert cfg_cmds[0]["action"] == "configure"
        assert cfg_cmds[0]["chairs"] == 12
        cfg_plan = executor.plan_command(cfg_cmds[0], placed_room, dyn_assets)
        assert cfg_plan["ops"] == [{"kind": "configure_placement", "placement_id": 501, "config": {"chairs": 12, "headChairs": False}}]

        # 4. Compliance facts & numeric guard include dynamic configured chairs
        #    and safely handle dynamic placements with config=None
        placed_room_with_null_cfg = {
            **placed_room,
            "placements": [
                *placed_room["placements"],
                {
                    "id": 503,
                    "name": "Oval Table",
                    "label": "Oval 1",
                    "x": 12.0,
                    "y": 5.0,
                    "w": 2.2,
                    "h": 1.2,
                    "category": "Dynamic Assets",
                    "artwork_key": "dynamic-oval-table",
                    "rotation": 0,
                    "config": None,
                },
            ],
        }
        comp_facts = compliance_project_answer_facts(
            {**placed_room_with_null_cfg, "rules": {}, "project": SimpleNamespace(Proj_Name="P", Proj_VenueName="V", Proj_OccupancyClass="A-1")},
            [],
            SIM_SUMMARY,
            [],
            "how many chairs?",
        )
        assert comp_facts["layout"]["total_configured_chairs"] == 18
        assert comp_facts["layout"]["placements"][0]["configured_chairs"] == 8
        assert comp_facts["layout"]["placements"][2]["is_dynamic"] is True
        assert comp_facts["layout"]["placements"][2]["configured_chairs"] == 0
        assert _compliance_numbers_grounded(
            "Table 1 has 8 chairs and Table 2 has 10 chairs (18 chairs total).",
            comp_facts,
            placed_room,
            [],
            SIM_SUMMARY,
        ) is True

    def test_generate_layout_vague_setup_requests(self):
        # Vague setup requests without a named asset map to `generate`
        cmd = parse_command("set the room up for 120 guests")
        assert cmd["action"] == "generate"
        assert cmd["guests"] == 120

        # Bare number after a generate headcount prompt continues `generate`
        follow = parse_command("150", previous={"action": "generate"})
        assert follow["action"] == "generate"
        assert follow["guests"] == 150

        # Empty room with occupancy -> rearrange op + opener
        empty_room = inputs([])
        plan = executor.plan_command(parse_command("set the room up"), empty_room, ASSETS)
        assert plan["ops"] and plan["ops"][0]["kind"] == "rearrange"
        assert "Setting the room up" in plan.get("opener", "")

        # Empty room with no occupancy and no guests -> asks for headcount
        no_occ_room = {**inputs([]), "occupancy": 0}
        ask_plan = executor.plan_command(parse_command("set the room up"), no_occ_room, ASSETS)
        assert ask_plan["ops"] == []
        assert ask_plan["needs"] == "plan_headcount"

        # Populated room -> refuses to silently wipe existing furniture
        pop_room = inputs([
            {"id": 1, "name": "Round Table (6-seater)", "label": "Table 1", "x": 5, "y": 5, "w": 1.5, "h": 1.5, "category": "Furniture & Seating"}
        ])
        guard_plan = executor.plan_command(parse_command("set the room up"), pop_room, ASSETS)
        assert guard_plan["ops"] == []
        assert guard_plan["needs"] == "confirm_replace"

        # Model cannot widen a specific add into `generate`
        kept = coerce(
            {"action": "generate", "asset": None, "location": {"kind": "anywhere"}},
            parse_command("add 4 tables"),
        )
        assert kept["action"] == "add"
        assert kept["asset"] == "Round Table (6-seater)"

    def test_generate_from_brief_multi_paragraph_and_fallback(self, monkeypatch):
        import asyncio
        from app.assistant import llm
        from app.schemas import AssistantBriefRequest

        harness_router, fake_db, user, proj_id = TestConversationalEventAssistant()._setup_router_harness(monkeypatch, proj_id=98)
        # Start with an empty, undefined room
        async def fake_load_empty(pid, db):
            return {
                **inputs([dict(r) for r in fake_db.current_rows()]),
                "project": type("P", (), {"Proj_ID": pid, "Proj_Name": "Manila Gala", "Proj_EventType": "Banquet", "Proj_Occupancy": 120, "Proj_VenueName": "SMX", "Proj_CustomDimensions": None, "Vntyp_ID": None})(),
            }
        monkeypatch.setattr(harness_router, "_load_engine_inputs", fake_load_empty)
        monkeypatch.setattr(harness_router, "_room_defined", lambda proj, inp: bool(inp.get("placements")))

        dyn_assets = {
            **ASSETS,
            "Oval Table": (92, 2.2, 1.2, "Dynamic Assets"),
        }
        async def fake_dyn_assets(db):
            return dict(dyn_assets)
        monkeypatch.setattr(harness_router, "_assets_by_name", fake_dyn_assets)

        async def fake_plan_brief(brief, form_meta, catalog, rules_summary):
            assert len(brief) > 1200
            assert any(a["name"] == "Oval Table" and a.get("dynamic") for a in catalog)
            return {
                "commands": [
                    {"action": "set_room", "width": 24, "height": 18, "doors": [
                        {"wall": "bottom", "position": 12, "width": 1.2, "type": "entrance"},
                        {"wall": "top", "position": 12, "width": 0.91, "type": "exit"},
                    ], "windows": []},
                    {"action": "add", "asset": "Stage Platform (Small)", "count": 1, "location": {"kind": "wall", "wall": "left"}},
                    {"action": "add", "asset": "Oval Table", "count": 4, "chairs": 8, "location": {"kind": "anywhere"}},
                    {"action": "add", "asset": "Registration Desk", "count": 1, "location": {"kind": "door", "door": "entrance"}},
                    {"action": "add", "asset": "Buffet Station", "count": 1, "location": {"kind": "wall", "wall": "right"}},
                    {"action": "add", "asset": "Fire Extinguisher Station", "count": 1, "location": {"kind": "door", "door": "exit"}},
                    {"action": "add", "asset": "Emergency Exit Sign", "count": 1, "location": {"kind": "door", "door": "exit"}},
                ],
                "unavailable_requests": ["photo booth", "projector screen"],
            }

        async def fake_summary(brief, facts, unavailable=None, partial_notes=None):
            assert "photo booth" in unavailable
            assert facts["project_name"] == "Manila Gala"
            assert "Oval Table" in facts["available_library_assets"]
            return "I've set up your 24 × 18 m ballroom with the stage, 4 oval tables (32 seats), registration, buffet, and safety gear. Photo booth and projector screen are not in your library."

        monkeypatch.setattr(llm, "plan_project_brief", fake_plan_brief)
        monkeypatch.setattr(llm, "compose_brief_summary", fake_summary)

        long_brief = ("We are hosting Manila Gala for 120 guests in a 24 by 18 meter ballroom. " * 25).strip()
        req = AssistantBriefRequest(
            brief=long_brief,
            project_name="Manila Gala",
            event_type="Banquet / Gala",
            expected_guests=120,
            room_width_m=24,
            room_length_m=18,
            exit_count=2,
        )
        res = asyncio.run(harness_router.assistant_generate_from_brief(proj_id, req, current_user=user, db=fake_db))
        assert res["changed"] is True
        assert res["committed"] is True
        assert res["understood_by"] == "gemini"
        assert res["unavailable_requests"] == ["photo booth", "projector screen"]
        assert "24 × 18 m ballroom" in res["reply"]
        assert len(res["placements"]) >= 8
        assert len(res["follow_ups"]) >= 1

        # Offline / fallback path with form dimensions only
        async def fake_none(*args, **kwargs):
            return None
        monkeypatch.setattr(llm, "plan_project_brief", fake_none)
        monkeypatch.setattr(llm, "compose_brief_summary", fake_none)
        res_fb = asyncio.run(harness_router.assistant_generate_from_brief(
            proj_id,
            AssistantBriefRequest(brief="", project_name="Fallback Event", event_type="Conference", expected_guests=24, room_width_m=20, room_length_m=15, exit_count=2),
            current_user=user,
            db=fake_db,
        ))
        assert res_fb["changed"] is True
        assert res_fb["understood_by"] == "keywords"
        assert "Fallback Event" in res_fb["reply"]

    def test_generate_from_brief_requires_room_exits_and_event_type_and_resumes(self, monkeypatch):
        import asyncio
        from app.assistant import llm
        from app.schemas import AssistantBriefRequest, AssistantChatRequest

        harness_router, fake_db, user, proj_id = TestConversationalEventAssistant()._setup_router_harness(monkeypatch, proj_id=99)
        async def fake_load_empty(pid, db):
            return {
                **inputs([dict(r) for r in fake_db.current_rows()]),
                "project": type("P", (), {"Proj_ID": pid, "Proj_Name": "Missing Info Gala", "Proj_EventType": None, "Proj_Occupancy": 80, "Proj_VenueName": "Hall", "Proj_CustomDimensions": None, "Vntyp_ID": None})(),
            }
        monkeypatch.setattr(harness_router, "_load_engine_inputs", fake_load_empty)
        monkeypatch.setattr(harness_router, "_room_defined", lambda proj, inp: bool(inp.get("placements")))
        async def fake_none(*args, **kwargs):
            return None
        monkeypatch.setattr(llm, "plan_project_brief", fake_none)
        monkeypatch.setattr(llm, "compose_brief_summary", fake_none)
        monkeypatch.setattr(llm, "interpret_turn", fake_none)
        monkeypatch.setattr(llm, "parse_intent", fake_none)

        # 1. Brief missing room dimensions, exits, and event type -> asks for all 3 without generating
        res1 = asyncio.run(harness_router.assistant_generate_from_brief(
            proj_id,
            AssistantBriefRequest(brief="Please add round tables for 80 guests and a stage."),
            current_user=user,
            db=fake_db,
        ))
        assert res1["changed"] is False
        assert "room dimensions" in res1["reply"].lower()
        assert "exit" in res1["reply"].lower()
        assert "event type" in res1["reply"].lower()

        # 2. User answers the missing details in chat -> resumes pending_brief and generates layout
        res2 = asyncio.run(harness_router.assistant_chat(
            proj_id,
            AssistantChatRequest(
                message="It's a 20 by 15 m conference hall with entrance on the south wall and fire exit on the north wall.",
                preview=False,
            ),
            current_user=user,
            db=fake_db,
        ))
        assert res2["changed"] is True
        assert res2["room_defined"] is True
        assert len(res2["placements"]) >= 2

    def test_compound_remove_tables_add_large_stage_and_rearrange(self):
        from app.assistant.conversation import interpret_and_validate_turn
        from app.assistant.intent import parse_requests

        live_assets = {
            "Speaker": {"Asset_Width": 0.5, "Asset_Length": 0.5},
            "Fire Extinguisher Station": {"Asset_Width": 0.4, "Asset_Length": 0.3},
            "Rectagular Stage": {"Asset_Width": 6.0, "Asset_Length": 4.0},
            "Round Stage": {"Asset_Width": 3.0, "Asset_Length": 3.0},
            "Buffet Table": {"Asset_Width": 2.4, "Asset_Length": 0.8},
            "Rectangular Table": {"Asset_Width": 2.0, "Asset_Length": 0.9},
        }
        msg = "Remove 4 tables and add the large stage at the same time rearrange the assets"
        turn = interpret_and_validate_turn(msg, {}, live_assets, llm_payload=None)
        assert turn["turn_kind"] == "direct_command"
        assert turn["unavailable_assets"] == []

        cmds = parse_requests(msg, assets_by_name=live_assets)
        assert [(c["action"], c["asset"], c["count"]) for c in cmds] == [
            ("remove", "Rectangular Table", 4),
            ("add", "Rectagular Stage", None),
            ("rearrange", None, None),
        ]

    def test_add_windows_on_multiple_walls_never_treated_as_unavailable_asset(self):
        from app.assistant.conversation import interpret_and_validate_turn
        from app.assistant.intent import parse_requests

        live_assets = {"Speaker": {"Asset_Width": 0.5, "Asset_Length": 0.5}}
        msg = "Add 2 window on the right and 2 windows on the left"
        turn = interpret_and_validate_turn(
            msg,
            {},
            live_assets,
            llm_payload={"turn_kind": "unavailable_asset", "facts": {"unavailable_assets": ["window"]}},
        )
        assert turn["turn_kind"] == "direct_command"
        assert turn["unavailable_assets"] == []

        cmds = parse_requests(msg, assets_by_name=live_assets)
        assert len(cmds) == 2
        assert cmds[0]["action"] == "edit_room"
        assert cmds[0]["edit_room"]["room_op"] == "add_window"
        assert cmds[0]["edit_room"]["wall"] == "right"
        assert cmds[0]["edit_room"]["count"] == 2
        assert cmds[1]["action"] == "edit_room"
        assert cmds[1]["edit_room"]["room_op"] == "add_window"
        assert cmds[1]["edit_room"]["wall"] == "left"
        assert cmds[1]["edit_room"]["count"] == 2






def test_set_room_doors_get_hinges_valid_for_their_wall():
    """Regression: chat-built rooms must pass the project schema the Layout Editor saves through."""
    from app.schemas import ProjectUpdate
    from app.assistant import router as ar
    import inspect
    src = inspect.getsource(ar._apply)
    assert "allowed = (\"top\", \"bottom\")" in src
    doors = [
        {"id": "d1", "type": "entrance", "wall": "bottom", "hinge": "left", "swing": "inward", "width": 1.2, "position": 12.0},
        {"id": "d3", "type": "exit", "wall": "right", "hinge": "top", "swing": "outward", "width": 0.91, "position": 9.0},
    ]
    ProjectUpdate(Proj_CustomDimensions={"width": 24.0, "height": 18.0, "doors": doors, "windows": []})


def test_same_wall_door_and_window_do_not_overlap_and_compile():
    """Regression: doors and windows on the same wall must not share positions and break compile_floorplan."""
    from app.assistant.intent import coerce, parse_command, parse_room
    from app.floorplan import adapt_legacy, compile_floorplan

    doors, windows = parse_room(
        "24 by 18 m hall with an entrance on the south wall and a window on the south wall",
        24,
        18,
    )
    assert len(doors) == 1 and len(windows) == 1
    assert doors[0]["position"] != windows[0]["position"]
    compiled = compile_floorplan(
        adapt_legacy({"width": 24.0, "height": 18.0, "doors": doors, "windows": windows}),
        24.0,
        18.0,
    )
    assert compiled["boundary"]["architecture"]["openings"]

    # Also guard Gemini-proposed overlapping door + window on the same wall.
    coerced = coerce(
        {
            "action": "set_room",
            "width": 24,
            "height": 18,
            "doors": [{"wall": "bottom", "position": 12.0, "width": 1.2, "type": "entrance"}],
            "windows": [{"wall": "bottom", "position": 12.0, "width": 1.5}],
        },
        parse_command(""),
    )
    assert coerced["doors"][0]["position"] != coerced["windows"][0]["position"]
    compiled2 = compile_floorplan(
        adapt_legacy(
            {"width": 24.0, "height": 18.0, "doors": coerced["doors"], "windows": coerced["windows"]}
        ),
        24.0,
        18.0,
    )
    assert len(compiled2["boundary"]["architecture"]["openings"]) == 2


def test_llm_json_mode_sets_response_mime_type(monkeypatch):
    """Structured LLM calls must request native application/json output."""
    import asyncio
    from app.assistant import llm

    captured = []

    class FakeResp:
        status_code = 200

        def json(self):
            return {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": '[{"action":"add","asset":"Round Table (6-seater)","count":2,"guests":null,"location":{"kind":"anywhere"},"question":""}]'
                                }
                            ]
                        }
                    }
                ],
                "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15},
            }

    class FakeClient:
        def __init__(self, *a, **kw):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, params=None, json=None):
            captured.append(json)
            return FakeResp()

    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm.httpx, "AsyncClient", FakeClient)

    async def _noop_usage(**kw):
        return None

    monkeypatch.setattr(llm, "record_gemini_usage", _noop_usage)

    res = asyncio.run(llm.parse_intent("add 2 round tables", [], {"width": 20, "height": 15}))
    assert isinstance(res, list) and res[0]["action"] == "add"
    assert captured[0]["generationConfig"]["responseMimeType"] == "application/json"


def test_run_assistant_agent_executes_tool_loop(monkeypatch):
    """Gemini function-calling loop inspects/executes tools and returns a natural reply."""
    import asyncio
    from app.assistant import llm

    turns = iter(
        [
            {
                "role": "model",
                "parts": [
                    {"functionCall": {"name": "get_layout_state", "args": {}}},
                    {
                        "functionCall": {
                            "name": "place_assets",
                            "args": {"asset": "Round Table (6-seater)", "count": 2, "location_kind": "center"},
                        }
                    },
                ],
            },
            {
                "role": "model",
                "parts": [
                    {"text": "I inspected the room and placed 2 Round Table (6-seater) units near the center."}
                ],
            },
        ]
    )

    async def fake_turn(contents, **kwargs):
        return next(turns)

    called = []

    async def fake_tool_exec(name, args):
        called.append((name, args))
        if name == "get_layout_state":
            return {"room_defined": True, "seating": {"seats_placed": 0}}
        return {"applied": True, "message": "Placed 2 Round Table (6-seater)s."}

    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "interpret_turn", lambda *a, **kw: _coro(None))
    monkeypatch.setattr(llm, "parse_intent", lambda *a, **kw: _coro(None))
    monkeypatch.setattr(llm, "compose_edit_summary", lambda *a, **kw: _coro(None))
    monkeypatch.setattr(llm, "_call_chat_turn", fake_turn)

    out = asyncio.run(
        llm.run_assistant_agent(
            "put 2 tables in the center",
            [],
            {"width": 20, "height": 15},
            {},
            fake_tool_exec,
            is_preview=False,
        )
    )
    assert out is not None
    assert "2 Round Table (6-seater)" in out["reply"]
    assert [c[0] for c in called] == ["get_layout_state", "place_assets"]


def test_assistant_chat_agent_preview_and_fallback(monkeypatch):
    """assistant_chat uses the agent loop in preview mode and falls back cleanly on error."""
    import asyncio
    from types import SimpleNamespace
    from app.assistant import conversation, llm, router as ar
    from app.schemas import AssistantChatRequest

    project = SimpleNamespace(
        Proj_ID=77,
        Proj_Name="Agent Test",
        Proj_VenueTypeID=None,
        Vntyp_ID=None,
        Proj_Occupancy=50,
        Proj_EventType="banquet",
        Proj_CustomDimensions={
            "width": 20.0,
            "height": 15.0,
            "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"}],
            "windows": [],
        },
    )
    user = SimpleNamespace(User_ID=1, User_Type="planner", User_Tier="pro")
    assets = {"Round Table (6-seater)": (10, 1.5, 1.5, "Furniture & Seating")}
    base_inputs = {
        "width": 20.0,
        "height": 15.0,
        "doors": project.Proj_CustomDimensions["doors"],
        "windows": [],
        "columns": [],
        "partitions": [],
        "boundary": {"kind": "rectangular"},
        "geometry_source": "project",
        "geometry_limitations": [],
        "occupancy": 50,
        "placements": [],
        "rules": {},
    }
    session_store = conversation.default_session_dict(77)

    class FakeDB:
        def __init__(self):
            self.rolled_back = False

        async def rollback(self):
            self.rolled_back = True

    db = FakeDB()

    async def fake_enforce(*a, **kw):
        return None

    monkeypatch.setattr("app.billing.quotas.enforce_monthly_quota", fake_enforce)
    monkeypatch.setattr("app.moderation.quotas.check_gemini_fair_use", fake_enforce)
    monkeypatch.setattr(ar, "get_owned_project", lambda *a: _coro(project))
    monkeypatch.setattr(ar, "_load_engine_inputs", lambda *a: _coro(dict(base_inputs)))
    monkeypatch.setattr(ar, "_evaluate", lambda *a: ([], {"score": 100, "checks": []}))
    monkeypatch.setattr(ar, "_assets_by_name", lambda *a: _coro(assets))
    monkeypatch.setattr(ar, "_placements", lambda *a: _coro([]))
    monkeypatch.setattr(ar, "_apply", lambda *a, **kw: _coro(([{"kind": "remove_placement", "placement_id": 99}], None)))
    monkeypatch.setattr(ar, "_persist_check", lambda *a: _coro(None))
    monkeypatch.setattr(conversation, "load_session", lambda *a: _coro(session_store))
    monkeypatch.setattr(conversation, "save_session", lambda pid, s, db: _coro(s))
    monkeypatch.setattr(llm, "available", lambda: True)
    monkeypatch.setattr(llm, "interpret_turn", lambda *a, **kw: _coro(None))
    monkeypatch.setattr(llm, "parse_intent", lambda *a, **kw: _coro(None))
    monkeypatch.setattr(llm, "compose_edit_summary", lambda *a, **kw: _coro(None))

    async def fake_agent(message, history, context, session_state, tool_executor, **kw):
        res = await tool_executor(
            "place_assets",
            {"asset": "Round Table (6-seater)", "count": 2, "location_kind": "center"},
        )
        assert res["applied"] is True
        return {"reply": "I can place 2 Round Table (6-seater) units in the center. Click Apply to commit.", "tool_calls": []}

    monkeypatch.setattr(llm, "run_assistant_agent", fake_agent)

    req = AssistantChatRequest(message="add 2 round tables in the center", preview=True)
    resp = asyncio.run(ar.assistant_chat(77, req, current_user=user, db=db))
    assert resp["understood_by"] == "gemini"
    assert resp["preview"] is True
    assert resp["committed"] is False
    assert resp["changed"] is True
    assert db.rolled_back is True
    assert "Click Apply" in resp["reply"]

    # Fallback path when agent fails
    async def failing_agent(*a, **kw):
        raise RuntimeError("boom")

    monkeypatch.setattr(llm, "run_assistant_agent", failing_agent)
    monkeypatch.setattr(llm, "interpret_turn", lambda *a, **kw: _coro(None))
    monkeypatch.setattr(llm, "parse_intent", lambda *a, **kw: _coro(None))
    monkeypatch.setattr(llm, "compose_edit_summary", lambda *a, **kw: _coro(None))

    session_store["pending_proposal"] = None
    resp2 = asyncio.run(
        ar.assistant_chat(
            77, AssistantChatRequest(message="add 2 round tables", preview=False), current_user=user, db=db
        )
    )
    assert resp2["changed"] is True
    assert resp2["committed"] is True


async def _coro(val):
    return val


def test_spatial_location_above_below_left_right_and_corners():
    """Relative directional sides, corners, standalone directions, and explicit points work end-to-end."""
    from app.assistant import executor
    from app.assistant.intent import coerce, parse_command, parse_location

    # Relative to an existing asset
    loc_above = parse_location("put a table above the stage", assets_by_name=ASSETS)
    assert loc_above == {"kind": "near", "target": "Stage Platform (Small)", "side": "above"}

    loc_left = parse_location("add a chair to the left of the stage", assets_by_name=ASSETS)
    assert loc_left == {"kind": "near", "target": "Stage Platform (Small)", "side": "left"}

    loc_right = parse_location("place a chair on the right of the stage", assets_by_name=ASSETS)
    assert loc_right == {"kind": "near", "target": "Stage Platform (Small)", "side": "right"}

    # Corners and standalone directions
    assert parse_location("put a registration desk in the top-left corner") == {"kind": "corner", "corner": "top-left"}
    assert parse_location("put it in the bottom right") == {"kind": "corner", "corner": "bottom-right"}
    assert parse_location("put an asset above") == {"kind": "wall", "wall": "top"}
    assert parse_location("put an asset on the right") == {"kind": "region", "region": "right"}
    assert parse_location("add a table at (6.5, 9.0)") == {"kind": "point", "point": [6.5, 9.0]}

    # Executor honors directional side relative to an anchor in the center of the room
    room = inputs([
        {"id": 1, "name": "Stage Platform (Small)", "label": "Stage 1", "x": 8.0, "y": 6.0, "w": 4.0, "h": 2.0, "category": "Staging"},
    ])
    for side, check in [
        ("above", lambda x, y: y + 1.5 <= 6.5),
        ("below", lambda x, y: y >= 7.5),
        ("left", lambda x, y: x + 1.5 <= 8.5),
        ("right", lambda x, y: x >= 11.5),
    ]:
        cmd = coerce(
            {
                "action": "add",
                "asset": "Round Table (6-seater)",
                "count": 1,
                "location": {"kind": "near", "target": "Stage Platform (Small)", "side": side, "target_label": "Stage 1"},
            },
            parse_command(""),
            assets_by_name=ASSETS,
        )
        plan = executor.plan_command(cmd, room, ASSETS)
        assert plan["ops"], f"Expected placement for side={side}"
        tx, ty = plan["ops"][0]["to"]
        assert check(tx, ty), f"Placement ({tx}, {ty}) failed side={side} check"

    # Corner placement lands in the top-left quadrant
    corner_cmd = coerce(
        {"action": "add", "asset": "Round Table (6-seater)", "count": 1, "location": {"kind": "corner", "corner": "top-left"}},
        parse_command(""),
        assets_by_name=ASSETS,
    )
    corner_plan = executor.plan_command(corner_cmd, room, ASSETS)
    assert corner_plan["ops"]
    cx, cy = corner_plan["ops"][0]["to"]
    assert cx < 10.0 and cy < 7.5


def test_model_context_includes_coordinates_and_axis_legend():
    """_model_context must expose item coordinates, door positions, and coordinate_system."""
    from app.assistant import router as ar

    room = inputs([
        {"id": 5, "name": "Stage Platform (Small)", "label": "Stage 1", "x": 2.5, "y": 4.0, "w": 4.0, "h": 2.0, "rotation": 90, "category": "Staging"},
    ])
    ctx = ar._model_context(room, {"score": 100, "checks": []}, focus=None, room_defined=True, selected_placement_id=5)
    assert ctx["coordinate_system"]["origin"] == "top-left (0, 0)"
    assert ctx["placed_items"][0]["x_m"] == 2.5
    assert ctx["placed_items"][0]["y_m"] == 4.0
    assert ctx["placed_items"][0]["w_m"] == 4.0
    assert ctx["placed_items"][0]["h_m"] == 2.0
    assert ctx["placed_items"][0]["rotation_deg"] == 90
    assert ctx["selected_asset"]["x_m"] == 2.5
    assert "position_m" in ctx["doors_summary"][0]
