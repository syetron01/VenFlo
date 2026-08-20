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

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.assistant import executor  # noqa: E402
from app.assistant.intent import coerce, parse_command, resolve_asset  # noqa: E402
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


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-v"]))
