"""System log writing and creation-mode labels.

The per-account audit trail depends on two easy-to-get-wrong pieces: the log
writer must record the subject (the account an event concerns) separately from
the source (who acted), and the creation-mode mapping must match the labels the
dashboard showed the planner.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.system_log import creation_mode_label, write_log  # noqa: E402
from app.models import SystemLog  # noqa: E402


class FakeDB:
    """Captures what a writer staged, without a session."""

    def __init__(self):
        self.added = []

    def add(self, obj):
        self.added.append(obj)


class TestCreationModeLabel:
    def test_each_mode_gets_the_label_the_dashboard_showed(self):
        assert creation_mode_label("manual") == "Custom"
        assert creation_mode_label("assist") == "AI-Assisted"
        assert creation_mode_label("capture") == "Snap-a-Photos"

    def test_unknown_and_missing_modes_have_no_label(self):
        assert creation_mode_label(None) is None
        assert creation_mode_label("") is None
        assert creation_mode_label("bogus") is None


class TestWriteLog:
    def test_source_and_subject_are_recorded_separately(self):
        db = FakeDB()
        write_log(db, severity="info", module="Manage Accounts",
                  event="Account blocked — 'planner@venflo.com'",
                  source=7, subject=42, detail="Status active → blocked")

        assert len(db.added) == 1
        log = db.added[0]
        assert isinstance(log, SystemLog)
        assert log.SysLog_Source == 7
        assert log.SysLog_Subject == 42
        assert log.SysLog_Module == "Manage Accounts"
        assert log.SysLog_Detail == "Status active → blocked"

    def test_subject_defaults_to_none_for_platform_events(self):
        db = FakeDB()
        write_log(db, severity="warning", module="Fire Code Module",
                  event="Fire code rule committed", source=7)

        assert db.added[0].SysLog_Subject is None
        assert db.added[0].SysLog_Source == 7

    def test_system_event_allows_none_source(self):
        db = FakeDB()
        write_log(
            db,
            severity="critical",
            module="API Server",
            event="Unhandled server error",
            detail="GET /projects (RuntimeError)",
        )

        assert db.added[0].SysLog_Source is None
        assert db.added[0].SysLog_Module == "API Server"
        assert db.added[0].SysLog_Severity == "critical"
