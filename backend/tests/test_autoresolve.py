"""Auto-resolve planning.

Auto-resolve can reach 100% on essentially any layout — every violation the
engine raises has a mechanical fix. The safety-critical property is that fixes
which assert something about the real venue or the real event are tiered
`venue`/`event`, carry an `asserts` string, and are never selected by default.
Silently widening a doorway to make a score read 100% would hand the planner a
compliance report describing a building that does not exist.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.autoresolve import (  # noqa: E402
    _candidates,
    _clears_doors,
    _clears_neighbours,
    _find_spot,
    _free_run_on_wall,
    _plan_extinguisher_moves,
    _plan_extinguishers,
    _plan_moves,
    _plan_venue_changes,
    apply_to_inputs,
    extinguisher_blocks_approach,
    extinguisher_blocks_doorway,
    safe_wall_spot,
)

W, H = 20.0, 15.0
DOORS = [
    {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance"},
    {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91, "type": "exit"},
]
AISLE, CLEAR = 1.12, 1.5


def table(pid, x, y, w=1.5, h=1.5, label=None, rot=0):
    return {"id": pid, "x": x, "y": y, "w": w, "h": h, "rotation": rot,
            "label": label or f"Table {pid}", "category": "Furniture & Seating",
            "name": "Round Table (6-seater)"}


class TestRotationAwareConstraints:
    """Auto-resolve must judge the same rotated footprint the rule engine does,
    or it will 'fix' a layout by moving a turned asset into a smaller gap."""

    def test_rotated_stage_narrows_the_aisle(self):
        stage = table(1, 2.0, 2.0, w=4.0, h=0.8, label="Stage", rot=0)
        neighbour = table(2, 2.0, 4.0)                    # 1.2 m below
        assert _clears_neighbours(stage["x"], stage["y"], stage, [neighbour], AISLE)
        stage["rotation"] = 90                            # swings down to y=4.4
        assert not _clears_neighbours(stage["x"], stage["y"], stage, [neighbour], AISLE)

    def test_rotated_bench_enters_the_door_clearance(self):
        bench = table(1, 10.0, 13.0, w=3.0, h=0.5, label="Bench", rot=0)
        assert _clears_doors(bench["x"], bench["y"], bench, DOORS, W, H, CLEAR)
        bench["rotation"] = 90
        assert not _clears_doors(bench["x"], bench["y"], bench, DOORS, W, H, CLEAR)

    def test_candidates_use_the_rotated_bounding_box(self):
        # A 4x0.8 stage turned 90 deg has a 0.8 m-wide footprint, so its
        # top-left may sit closer to the top wall than an unrotated one could.
        stage = table(1, 0.0, 0.0, w=4.0, h=0.8, label="Stage", rot=90)
        cands = _candidates(stage, W, H)
        # Rotated half-height is 2.0 -> top-left y must leave the corners
        # inside: y >= WALL_MARGIN + (2.0 - 0.4).
        assert min(c[2] for c in cands) == pytest.approx(0.1 + 2.0 - 0.4)


class TestConstraints:
    def test_asset_in_the_doorway_fails_clearance(self):
        t = table(1, 9.5, 13.2)
        assert not _clears_doors(t["x"], t["y"], t, DOORS, W, H, CLEAR)

    def test_asset_across_the_room_clears_the_doorway(self):
        t = table(1, 2.0, 2.0)
        assert _clears_doors(t["x"], t["y"], t, DOORS, W, H, CLEAR)

    def test_tight_pair_fails_the_aisle_rule(self):
        a, b = table(1, 5.0, 5.0), table(2, 6.8, 5.0)   # 0.3 m apart
        assert not _clears_neighbours(a["x"], a["y"], a, [b], AISLE)

    def test_legal_pair_passes(self):
        a, b = table(1, 5.0, 5.0), table(2, 7.7, 5.0)   # 1.2 m apart
        assert _clears_neighbours(a["x"], a["y"], a, [b], AISLE)

    def test_overlap_is_rejected_even_though_it_forms_no_aisle(self):
        # _rect_gap returns None for overlapping rects, so the aisle rule alone
        # would let two tables occupy the same floor.
        a, b = table(1, 5.0, 5.0), table(2, 5.5, 5.0)
        assert _clears_neighbours(a["x"], a["y"], a, [b], AISLE) is False


class TestFindSpot:
    def test_finds_a_legal_position_in_an_empty_room(self):
        spot = _find_spot(table(1, 9.5, 13.2), [], DOORS, W, H, AISLE, CLEAR)
        assert spot is not None
        t = table(1, *spot)
        assert _clears_doors(spot[0], spot[1], t, DOORS, W, H, CLEAR)

    def test_prefers_the_nearest_legal_position(self):
        # An asset just inside the clearance zone should step out of it, not
        # get relocated across the room — the planner's intent is the layout.
        t = table(1, 9.5, 12.6)
        spot = _find_spot(t, [], DOORS, W, H, AISLE, CLEAR)
        assert spot is not None
        moved = ((spot[0] - t["x"]) ** 2 + (spot[1] - t["y"]) ** 2) ** 0.5
        assert moved < 3.0

    def test_returns_none_when_the_room_is_full(self):
        # A 30 m asset does not fit in a 20 m room.
        assert _find_spot(table(1, 1.0, 1.0, w=30.0, h=2.0), [], DOORS, W, H,
                          AISLE, CLEAR) is None


class TestPlanMoves:
    def test_resolves_a_pile_of_tables_in_the_doorway(self):
        piled = [table(i, 9.0 + (i % 3) * 0.6, 13.4 + (i // 3) * 0.6) for i in range(6)]
        actions, stuck, work = _plan_moves(piled, DOORS, W, H, AISLE, CLEAR)
        assert actions and not stuck
        # Every asset ends up legal.
        for p in work:
            others = [o for o in work if o["id"] != p["id"]]
            assert _clears_doors(p["x"], p["y"], p, DOORS, W, H, CLEAR)
            assert _clears_neighbours(p["x"], p["y"], p, others, AISLE)

    def test_leaves_a_compliant_layout_alone(self):
        fine = [table(1, 2.0, 2.0), table(2, 6.0, 2.0), table(3, 10.0, 2.0)]
        actions, stuck, _ = _plan_moves(fine, DOORS, W, H, AISLE, CLEAR)
        assert actions == [] and stuck == []

    def test_does_not_mutate_the_caller_s_placements(self):
        piled = [table(i, 9.0 + (i % 3) * 0.6, 13.4) for i in range(3)]
        before = [(p["x"], p["y"]) for p in piled]
        _plan_moves(piled, DOORS, W, H, AISLE, CLEAR)
        assert [(p["x"], p["y"]) for p in piled] == before

    def test_reports_what_it_could_not_place(self):
        oversized = [table(1, 1.0, 1.0, w=30.0, h=2.0), table(2, 1.0, 1.2, w=30.0, h=2.0)]
        _, stuck, _ = _plan_moves(oversized, DOORS, W, H, AISLE, CLEAR)
        assert stuck  # named, not silently dropped


class TestSafeWallSpot:
    """Extinguishers must never be mounted in a doorway or on occupied space."""

    UNIT = {"w": 0.4, "h": 0.3}

    def test_never_lands_in_a_doorway(self):
        doors = [{"id": "d1", "wall": "bottom", "position": 10.0,
                  "width": 1.2, "type": "entrance", "swing": "inward", "hinge": "left"}]
        spot, unverified = safe_wall_spot(self.UNIT, [], doors, W, H, [])
        assert spot is not None
        assert unverified == []
        assert not extinguisher_blocks_doorway(spot[0], spot[1], self.UNIT, doors, W, H)

    def test_reports_missing_swing_geometry_instead_of_assuming_it(self):
        doors = [{"id": "d1", "wall": "bottom", "position": 10.0,
                  "width": 1.2, "type": "entrance"}]
        _spot, unverified = safe_wall_spot(self.UNIT, [], doors, W, H, [])
        assert unverified == ["d1"]

    def test_skips_a_wall_fully_blocked_by_a_placement(self):
        blocker = {"id": 1, "x": 0.0, "y": 0.0, "w": 1.0, "h": H,
                   "rotation": 0, "category": "Structures", "name": "Booth"}
        spot, _ = safe_wall_spot(self.UNIT, [], DOORS, W, H, [blocker])
        assert spot is not None
        assert spot[0] >= 1.0        # not inside the occupied left run

    def test_returns_none_when_every_wall_is_occupied(self):
        blocker = {"id": 1, "x": 0.0, "y": 0.0, "w": W, "h": H,
                   "rotation": 0, "category": "Structures", "name": "Stage"}
        spot, _ = safe_wall_spot(self.UNIT, [], DOORS, W, H, [blocker])
        assert spot is None

    def test_stays_inside_the_room(self):
        for doors in ([], DOORS):
            spot, _ = safe_wall_spot(self.UNIT, [], doors, W, H, [])
            assert spot is not None
            x, y, _wall = spot
            assert 0 <= x <= W - self.UNIT["w"]
            assert 0 <= y <= H - self.UNIT["h"]


def _ext_unit(pid=1, x=9.8, y=14.6):
    return {"id": pid, "x": x, "y": y, "w": 0.4, "h": 0.3, "rotation": 0,
            "label": "Fire Ext. 1", "category": "Signage & Safety",
            "name": "Fire Extinguisher Station"}


class TestAutoResolveExtinguishers:
    """Auto Resolve uses the same safe-wall rules as the solver."""

    def test_added_units_never_land_in_a_doorway(self):
        added, unplaceable = _plan_extinguishers([], DOORS, W, H, 10.0, asset_id=12)
        assert added
        assert unplaceable is None
        for action in added:
            x, y = action["to"]
            unit = {"w": action["width"], "h": action["height"]}
            assert not extinguisher_blocks_doorway(x, y, unit, DOORS, W, H)
            assert not extinguisher_blocks_approach(x, y, unit, DOORS, W, H)

    def test_reports_when_no_safe_wall_remains(self):
        blocker = {"id": 90, "x": 0.0, "y": 0.0, "w": W, "h": H, "rotation": 0,
                   "label": "Stage", "category": "Structures", "name": "Stage Platform"}
        added, unplaceable = _plan_extinguishers([blocker], DOORS, W, H, 10.0, asset_id=12)
        assert added == []
        assert unplaceable and "safe wall" in unplaceable

    def test_moves_a_unit_out_of_the_doorway(self):
        work = [_ext_unit()]        # the old solver's entrance position
        actions = _plan_extinguisher_moves(work, DOORS, W, H, [])
        assert actions
        action = actions[0]
        assert action["placement_id"] == 1
        assert action["rules"] == ["fr6"]
        x, y = action["to"]
        unit = {"w": 0.4, "h": 0.3}
        assert not extinguisher_blocks_doorway(x, y, unit, DOORS, W, H)
        assert not extinguisher_blocks_approach(x, y, unit, DOORS, W, H)


class TestFreeRunOnWall:
    def test_finds_the_gap_beside_a_single_door(self):
        run, start, end = _free_run_on_wall("bottom", DOORS, W, H)
        assert run > 9.0                      # 0 -> 9.4 is the wider side
        assert start <= 0.1 and end <= 9.5

    def test_empty_wall_is_one_full_run(self):
        run, start, end = _free_run_on_wall("left", DOORS, W, H)
        assert (run, start, end) == (H, 0.0, H)


class _Rule:
    def __init__(self, value):
        self.Frcode_Value = value


def venue_inputs(doors=None, **kw):
    base = {"width": W, "height": H, "doors": doors or DOORS,
            "rules": {"Exit_Width_Min": _Rule(0.91)}, "placements": [],
            "occupancy": 250}
    base.update(kw)
    return base


class TestTiering:
    """The safety property: consequential fixes are opt-in and self-declaring."""

    SUMMARY = {"occupant_load": 250, "max_occupant_load": 214, "load_factor": 1.4}

    def test_narrow_door_becomes_an_opt_in_venue_action(self):
        doors = [dict(DOORS[0]), {**DOORS[1], "width": 0.8}]
        out = _plan_venue_changes(
            [{"rule_id": "fr1", "status": "fail", "detail": "1 door below minimum"}],
            venue_inputs(doors), self.SUMMARY, AISLE)
        assert len(out) == 1
        a = out[0]
        assert a["tier"] == "venue" and a["kind"] == "set_door_width"
        assert a["to"] == 0.91
        assert a["asserts"]                      # states what applying it claims

    def test_occupant_load_becomes_an_opt_in_event_action(self):
        out = _plan_venue_changes(
            [{"rule_id": "fr4", "status": "fail", "detail": "250 vs 214"}],
            venue_inputs(), self.SUMMARY, AISLE)
        assert [a["tier"] for a in out] == ["event"]
        assert out[0]["to"] == 214
        assert "36 fewer than planned" in out[0]["asserts"]

    def test_every_venue_and_event_action_declares_what_it_asserts(self):
        checks = [{"rule_id": r, "status": "fail", "detail": "x"}
                  for r in ("fr1", "fr4", "d1")]
        doors = [dict(DOORS[0]), {**DOORS[1], "width": 0.8}]
        out = _plan_venue_changes(checks, venue_inputs(doors), self.SUMMARY, AISLE)
        assert out, "expected actions for fr1/fr4/d1"
        for a in out:
            assert a["tier"] in ("venue", "event")
            assert a["asserts"], f"{a['id']} has no asserts string"
            assert a["id"] and a["label"]

    def test_missing_exit_proposes_a_door_on_a_clear_wall(self):
        out = _plan_venue_changes(
            [{"rule_id": "d1", "status": "fail", "detail": "1 of 2"}],
            venue_inputs(), self.SUMMARY, AISLE)
        adds = [a for a in out if a["kind"] == "add_door"]
        assert len(adds) == 1
        assert adds[0]["wall"] in ("left", "right")   # furthest from both doors
        assert "missing" in adds[0]["asserts"]

    def test_a_passing_layout_proposes_nothing(self):
        out = _plan_venue_changes(
            [{"rule_id": "fr1", "status": "pass", "detail": "ok"}],
            venue_inputs(), self.SUMMARY, AISLE)
        assert out == []

    def test_sealed_area_does_not_propose_a_door(self):
        # That half of fr5 is a layout problem the relocation pass handles.
        out = _plan_venue_changes(
            [{"rule_id": "fr5", "status": "fail",
              "detail": "Max walking distance 9m; 7.6 sqm unreachable"}],
            venue_inputs(), self.SUMMARY, AISLE)
        assert out == []


class TestApplyToInputs:
    def test_moves_are_reflected(self):
        inp = venue_inputs(placements=[table(1, 5.0, 5.0)])
        out = apply_to_inputs(inp, [{"kind": "move_placement", "placement_id": 1,
                                     "to": [8.0, 9.0]}])
        assert (out["placements"][0]["x"], out["placements"][0]["y"]) == (8.0, 9.0)

    def test_door_width_and_occupancy_are_reflected(self):
        inp = venue_inputs()
        out = apply_to_inputs(inp, [
            {"kind": "set_door_width", "door_id": "d2", "to": 0.91},
            {"kind": "set_occupancy", "to": 214},
        ])
        assert next(d for d in out["doors"] if d["id"] == "d2")["width"] == 0.91
        assert out["occupancy"] == 214

    def test_added_door_is_egress(self):
        out = apply_to_inputs(venue_inputs(), [
            {"kind": "add_door", "wall": "left", "position": 7.0, "width": 0.91}])
        assert len(out["doors"]) == len(DOORS) + 1
        assert out["doors"][-1]["type"] == "exit"

    def test_original_inputs_are_untouched(self):
        inp = venue_inputs(placements=[table(1, 5.0, 5.0)])
        before_doors = [dict(d) for d in inp["doors"]]
        apply_to_inputs(inp, [
            {"kind": "move_placement", "placement_id": 1, "to": [8.0, 9.0]},
            {"kind": "set_door_width", "door_id": "d2", "to": 0.91},
            {"kind": "set_occupancy", "to": 1},
        ])
        assert (inp["placements"][0]["x"], inp["placements"][0]["y"]) == (5.0, 5.0)
        assert inp["doors"] == before_doors
        assert inp["occupancy"] == 250

    def test_empty_selection_changes_nothing(self):
        inp = venue_inputs(placements=[table(1, 5.0, 5.0)])
        out = apply_to_inputs(inp, [])
        assert out["placements"][0]["x"] == 5.0
        assert out["occupancy"] == inp["occupancy"]
