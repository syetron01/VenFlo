"""Regulatory update notifications.

When an administrator commits Fire Code Rule changes, every active planner gets
a notification offering the Acknowledge / Apply actions. Administrators get
none: the module specification gives them System Logs, not a notification
centre. The copy is a pure function, so it is tested here without a database;
the fan-out and the apply endpoint are exercised against the live API.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.notifications.service import (  # noqa: E402
    critical_layout_message,
    in_app_enabled,
    regulatory_message,
    simulation_message,
)


class TestInAppEnabled:
    """The in-app toggle gates non-critical notifications only.

    Stored under the legacy `push` key (the channel was renamed in the UI), and
    only an explicit False turns it off — missing keys, legacy empty payloads
    and admin-created accounts all default to on.
    """

    def test_defaults_on_with_no_preferences(self):
        assert in_app_enabled({}) is True

    def test_defaults_on_when_notifications_are_missing(self):
        assert in_app_enabled({"timezone": "Asia/Manila"}) is True

    def test_explicit_off(self):
        assert in_app_enabled({"notifications": {"push": False}}) is False

    def test_explicit_on(self):
        assert in_app_enabled({"notifications": {"push": True}}) is True

    def test_empty_notifications_dict_is_on(self):
        assert in_app_enabled({"notifications": {}}) is True

    def test_malformed_notifications_fail_open(self):
        # Never silence a planner because a preference payload is junk.
        assert in_app_enabled({"notifications": "nonsense"}) is True
        assert in_app_enabled(None) is True



class TestCriticalLayoutMessage:
    """One alert per editor session, summarising the criticals that remain."""

    def test_singular_copy(self):
        title, body = critical_layout_message("Gala Night", [{"description": "Exit blocked"}])
        assert title == "1 critical violation in Gala Night"
        assert "Exit blocked" in body

    def test_plural_and_overflow(self):
        findings = [{"description": f"Finding {i}"} for i in range(5)]
        title, body = critical_layout_message("Gala Night", findings)
        assert title == "5 critical violations in Gala Night"
        # The body lists three and says how many more, so a long list stays one line.
        assert "Finding 0" in body and "Finding 2" in body
        assert "Finding 3" not in body
        assert "(+2 more)" in body

    def test_missing_description_is_not_printed_as_None(self):
        _, body = critical_layout_message("Gala", [{"x": 1}])
        assert "None" not in body


class TestSimulationMessage:
    """A finished run reports what it measured, not just that it finished."""

    def test_includes_scenario_people_and_metrics(self):
        title, body = simulation_message(
            "Evacuation", 300, {"rset": 210.4, "crowd_reach_percent": 97.2})
        assert title == "Simulation complete"
        assert "Evacuation" in body and "300 people" in body
        assert "RSET 210s" in body and "97%" in body

    def test_omits_absent_metrics_rather_than_printing_none(self):
        _, body = simulation_message("Disperse", 40, {})
        assert "None" not in body
        assert "RSET" not in body


def test_regulatory_fanout_targets_planners_only():
    """Admins have no notification centre, so the fan-out must not write to them."""
    import inspect

    from app.notifications import service

    source = inspect.getsource(service.notify_regulatory_update)
    assert 'User_Type == "planner"' in source
    assert "else \"/admin/fire-code-rules\"" not in source


def change(title="Minimum Aisle Width", unit="meters", old=1.12, new=1.2):
    return {"rule_id": 1, "title": title, "unit": unit, "old": old, "new": new}


class TestRegulatoryMessage:
    def test_title_names_the_update(self):
        title, _ = regulatory_message([change()])
        assert title == "Fire Code Rules Updated"

    def test_single_change_reads_back_the_value_move(self):
        _, message = regulatory_message([change()])
        assert "1 parameter changed" in message
        assert "Minimum Aisle Width 1.12 meters → 1.2 meters" in message

    def test_multiple_changes_are_counted_and_listed(self):
        _, message = regulatory_message([
            change(),
            change(title="Exit Clearance Zone", old=1.5, new=1.8),
        ])
        assert "2 parameters changed" in message
        assert "Minimum Aisle Width" in message
        assert "Exit Clearance Zone" in message

    def test_a_missing_unit_is_omitted(self):
        _, message = regulatory_message([change(unit=None, old=30.0, new=25.0)])
        assert "30 → 25" in message

    def test_trailing_float_noise_is_trimmed(self):
        _, message = regulatory_message([change(old=1.1000000000000001, new=2.0)])
        assert "1.1 meters" in message
