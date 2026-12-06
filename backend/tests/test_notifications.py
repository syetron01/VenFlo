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

    def test_added_and_removed_custom_rule_entries_format_cleanly(self):
        _, added_msg = regulatory_message([{
            "rule_id": 10,
            "title": "Minimum Multiple Assembly Exits",
            "unit": "count",
            "old": None,
            "new": 3.0,
            "action": "added",
        }])
        assert "Minimum Multiple Assembly Exits: added (3 count)" in added_msg

        _, removed_msg = regulatory_message([{
            "rule_id": 10,
            "title": "Minimum Multiple Assembly Exits",
            "unit": "count",
            "old": 3.0,
            "new": None,
            "action": "removed",
        }])
        assert "Minimum Multiple Assembly Exits: removed" in removed_msg

        _, str_msg = regulatory_message(["Fallback notice"])
        assert "Fallback notice" in str_msg

        _, archived_msg = regulatory_message([{
            "rule_id": 2,
            "title": "Minimum Exit Width",
            "unit": "meters",
            "old": 0.91,
            "new": None,
            "action": "archived",
        }])
        assert "Minimum Exit Width: archived" in archived_msg

        _, restored_msg = regulatory_message([{
            "rule_id": 2,
            "title": "Minimum Exit Width",
            "unit": "meters",
            "old": None,
            "new": 0.91,
            "action": "restored",
        }])
        assert "Minimum Exit Width: restored (0.91 meters)" in restored_msg


class _FakeResult:
    def __init__(self, rows):
        self._rows = list(rows)

    def scalars(self):
        return self

    def all(self):
        return list(self._rows)


class _FakeSession:
    def __init__(self, user, rows=None):
        self._user = user
        self.rows = list(rows or [])
        self.deleted = []

    async def get(self, _model, _pk):
        return self._user

    async def execute(self, _stmt):
        # Return unread rows in newest-first order for service dedup queries.
        unread = [r for r in self.rows if not r.Notif_ReadFlag]
        unread.sort(key=lambda r: (r.Notif_ID or 0), reverse=True)
        return _FakeResult(unread)

    def add(self, obj):
        if getattr(obj, "Notif_ID", None) is None:
            obj.Notif_ID = len(self.rows) + 1
        if getattr(obj, "Notif_ReadFlag", None) is None:
            obj.Notif_ReadFlag = False
        self.rows.append(obj)

    async def delete(self, obj):
        self.deleted.append(obj)
        if obj in self.rows:
            self.rows.remove(obj)


class TestNotificationDeduplication:
    def test_critical_layout_upserts_and_auto_resolves(self):
        import asyncio
        from types import SimpleNamespace
        from app.notifications.service import notify_critical_layout

        user = SimpleNamespace(User_ID=7, User_Preferences={})
        db = _FakeSession(user)

        n1 = asyncio.run(notify_critical_layout(db, 7, 42, "Hall A", [{"description": "Exit blocked"}]))
        assert n1 is not None
        assert len(db.rows) == 1
        assert n1.Notif_Meta["repeat_count"] == 1

        # Second exit on same project updates in place instead of duplicating.
        n2 = asyncio.run(notify_critical_layout(
            db, 7, 42, "Hall A", [{"description": "Exit blocked"}, {"description": "Narrow aisle"}]))
        assert n2 is n1
        assert len(db.rows) == 1
        assert n2.Notif_Meta["repeat_count"] == 2
        assert "2 critical violations" in n2.Notif_Title

        # Leaving with 0 criticals auto-resolves the unread critical alert.
        n3 = asyncio.run(notify_critical_layout(db, 7, 42, "Hall A", []))
        assert n3 is None
        assert n1.Notif_ReadFlag is True

    def test_simulation_complete_collapses_per_project(self):
        import asyncio
        from types import SimpleNamespace
        from app.notifications.service import notify_simulation_complete

        user = SimpleNamespace(User_ID=7, User_Preferences={})
        db = _FakeSession(user)

        n1 = asyncio.run(notify_simulation_complete(db, 7, 10, "Expo", 101, "Evacuation", 200, {}))
        n2 = asyncio.run(notify_simulation_complete(db, 7, 10, "Expo", 102, "Evacuation", 250, {}))

        assert n2 is n1
        assert len(db.rows) == 1
        assert n2.Notif_ActionLink == "/planner/projects/10/heatmap?run=102"
        assert n2.Notif_Meta["run_id"] == 102
        assert n2.Notif_Meta["repeat_count"] == 2

    def test_compact_duplicate_notifications_collapses_legacy_flood(self):
        import asyncio
        from types import SimpleNamespace
        from app.models import Notification
        from app.notifications.service import compact_duplicate_notifications

        rows = [
            Notification(
                Notif_ID=i, User_ID=7, Notif_Title="Simulation complete",
                Notif_Type="simulation", Notif_Severity="info",
                Notif_Message="Expo: run done", Notif_Action="View Results",
                Notif_ActionLink=f"/planner/projects/10/heatmap?run={i}",
                Notif_ReadFlag=False, Notif_Meta={"project_id": 10, "run_id": i},
            )
            for i in range(1, 6)
        ]
        db = _FakeSession(SimpleNamespace(User_ID=7), rows=rows)
        removed = asyncio.run(compact_duplicate_notifications(db, 7))
        assert removed == 4
        assert len(db.rows) == 1
        assert db.rows[0].Notif_ID == 5
        assert db.rows[0].Notif_Meta["repeat_count"] == 5
