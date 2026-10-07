"""Share router shaping helpers.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_share_router_helpers.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.share.router import passcode_change_detail  # noqa: E402


def test_count_tables_matches_names_case_insensitively():
    from app.share.router import count_tables

    placements = [
        {"name": "Round Table (6-seater)"},
        {"name": "Rect Table (8-seater)"},
        {"name": "Stage"},
        {"name": None},
    ]
    assert count_tables(placements) == 2


def test_declared_seats_sums_parsed_rules():
    from app.share.router import declared_seats

    rows = [
        ('{"seats": 6}', "Round Table (6-seater)"),
        ('{"seats": 8, "seat_radius": 0.3}', "Rect Table (8-seater)"),
        (None, "Barrier"),
    ]
    assert declared_seats(rows) == 14


def test_adding_a_passcode_reads_as_added():
    assert passcode_change_detail(False, True) == "Passcode added"


def test_replacing_a_passcode_reads_as_changed():
    assert passcode_change_detail(True, True) == "Passcode changed"


def test_removing_a_passcode_names_the_consequence():
    detail = passcode_change_detail(True, False)
    assert "removed" in detail
    assert "open to anyone" in detail


def test_no_op_update_says_so():
    assert passcode_change_detail(False, False).startswith("Passcode unchanged")
