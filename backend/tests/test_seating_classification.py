"""Unit tests for the shared row-seating classifier (fr2/d3/auto-resolve)."""

from app.compliance.seating import is_row_seating, is_seating_pair, seating_bounds


def _placement(name, behavior_rules=None, category="Furniture & Seating", **overrides):
    placement = {
        "id": 1,
        "x": 1.0,
        "y": 2.0,
        "w": 1.0,
        "h": 0.5,
        "rotation": 0,
        "label": name,
        "category": category,
        "name": name,
    }
    if behavior_rules is not None:
        placement["behavior_rules"] = behavior_rules
    placement.update(overrides)
    return placement


def test_declared_seats_classify_a_chair_or_sofa_as_row_seating():
    assert is_row_seating(_placement("Folding Chair", '{"seats":1,"seat_radius":0.2}'))
    assert is_row_seating(_placement("VIP Lounge Sofa", '{"seats":3,"seat_radius":0.5}'))
    assert is_row_seating(_placement("New Bench", "{\"type\":\"seating\",\"seats\":4}"))


def test_tables_keep_their_footprint_on_the_aisle_rule():
    assert not is_row_seating(_placement("Round Table", '{"seats":6,"seat_radius":0.55}'))
    assert not is_row_seating(_placement("Cocktail High Table", '{"seats":4}'))


def test_non_seat_roles_override_a_seat_name():
    assert not is_row_seating(_placement("Chair", '{"type":"barrier"}'))
    assert not is_row_seating(_placement("Chair Display", '{"type":"queue","zone":"registration","service_s":10}'))


def test_legacy_assets_fall_back_to_names():
    assert is_row_seating(_placement("Folding Chair"))
    assert is_row_seating(_placement("Church Pew"))
    assert not is_row_seating(_placement("Rectangular Table"))
    # "(6-seater)" must not be read as the "seat" keyword.
    assert not is_row_seating(_placement("Banquet Block (6-seater)"))


def test_explicit_arrangement_wins_over_the_name():
    assert is_row_seating(_placement("Round Table", '{"type":"seating","seats":6,"arrangement":"row"}'))
    assert not is_row_seating(_placement("Sofa", '{"type":"seating","seats":3,"arrangement":"table"}'))


def test_seating_pairs_require_both_sides():
    chair = _placement("Chair", '{"seats":1}')
    table = _placement("Round Table", '{"seats":6}')
    assert is_seating_pair(chair, _placement("Sofa", '{"seats":3}'))
    assert not is_seating_pair(chair, table)


def test_seating_bounds_normalise_quarter_turns():
    # 2.0 x 0.5 bench centred at (2.0, 2.25) turned 90 degrees occupies 0.5 x 2.0.
    assert seating_bounds(_placement("Bench", w=2.0, h=0.5)) == (1.0, 2.0, 3.0, 2.5)
    assert seating_bounds(_placement("Bench", w=2.0, h=0.5, rotation=90)) == (1.75, 1.25, 2.25, 3.25)
    assert seating_bounds(_placement("Bench", w=2.0, h=0.5, rotation=45)) is None
