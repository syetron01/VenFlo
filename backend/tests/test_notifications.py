"""Regulatory update notifications.

When an administrator commits Fire Code Rule changes, every active user gets a
notification offering the Acknowledge / Apply actions. The copy is a pure
function, so it is tested here without a database; the fan-out and the apply
endpoint are exercised against the live API.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.notifications.service import in_app_enabled, regulatory_message  # noqa: E402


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
