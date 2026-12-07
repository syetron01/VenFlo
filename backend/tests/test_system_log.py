"""System log writing and creation-mode labels.

The per-account audit trail depends on two easy-to-get-wrong pieces: the log
writer must record the subject (the account an event concerns) separately from
the source (who acted), and the creation-mode mapping must match the labels the
dashboard showed the planner.

Run with:  .venv/Scripts/python.exe -m pytest tests/ -v
"""

import sys
from pathlib import Path

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.platform_health import record_health_transition, reset_health_transition_state  # noqa: E402
from app.system_log import (  # noqa: E402
    AI_ENGINE_MODULES,
    OPERATIONAL_MODULES,
    ROUTINE_USER_MODULES,
    SECURITY_ADMIN_MODULES,
    SYSTEM_INFRA_MODULES,
    client_ip_from_request,
    creation_mode_label,
    write_log,
)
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


class TestOperationalCategorization:
    def test_operational_and_routine_modules_do_not_overlap(self):
        assert set(SYSTEM_INFRA_MODULES).isdisjoint(ROUTINE_USER_MODULES)
        assert set(AI_ENGINE_MODULES).isdisjoint(ROUTINE_USER_MODULES)
        assert set(SECURITY_ADMIN_MODULES).isdisjoint(ROUTINE_USER_MODULES)
        assert set(OPERATIONAL_MODULES) == (
            set(SYSTEM_INFRA_MODULES) | set(AI_ENGINE_MODULES) | set(SECURITY_ADMIN_MODULES)
        )

    def test_client_ip_prefers_x_forwarded_for(self):
        req = SimpleNamespace(
            headers={"x-forwarded-for": "203.0.113.9, 10.0.0.1"},
            client=SimpleNamespace(host="127.0.0.1"),
        )
        assert client_ip_from_request(req) == "203.0.113.9"

        direct_req = SimpleNamespace(headers={}, client=SimpleNamespace(host="10.0.0.4"))
        assert client_ip_from_request(direct_req) == "10.0.0.4"

    def test_health_transition_deduplicates_repeated_degraded_reports(self):
        import asyncio

        reset_health_transition_state()
        report = {
            "status": "degraded",
            "checks": [{"id": "fire_code_rules", "status": "degraded"}],
        }
        with patch("app.system_log.write_system_log_standalone", new=AsyncMock()) as writer:
            asyncio.run(record_health_transition(report))
            asyncio.run(record_health_transition(report))
            assert writer.await_count == 1

            asyncio.run(record_health_transition({"status": "healthy", "checks": []}))
            asyncio.run(record_health_transition(report))
            assert writer.await_count == 2
        reset_health_transition_state()
