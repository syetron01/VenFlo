"""Platform health probes behind the admin diagnostics screen.

Locks in the report contract (status, per-check duration, checked-at, generic
messages), the status derivation, timeout handling, and the admin guard.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_platform_health.py -v
"""

import asyncio
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from app.auth.middleware import require_admin  # noqa: E402
from app.platform_health import (  # noqa: E402
    DEFAULT_TIMEOUTS,
    _attach_provider_metadata,
    check_database,
    check_fire_code_rules,
    check_frontend,
    classify_api_lag,
    classify_rule_counts,
    derive_overall,
    evaluate_source_verification,
    run_platform_health_checks,
)


class FakeResult:
    def __init__(self, rows):
        self._rows = rows

    def all(self):
        return self._rows


class FakeDB:
    """Ignores the statement and returns canned category rows."""

    def __init__(self, rows=()):
        self.rows = list(rows)

    async def execute(self, _query):
        return FakeResult(self.rows)


def run_report(*, timeouts=None, probes=None):
    return asyncio.run(run_platform_health_checks(None, timeouts=timeouts, probes=probes))


async def ok_api():
    return "healthy", "Requests are being served; event loop responded in 0.1 ms.", None


async def ok_frontend():
    return "healthy", "Vercel frontend is online (HTTP 200).", {"provider": "Vercel", "configured": True, "httpStatus": 200}


async def ok_database():
    return "healthy", "Read-only ping (SELECT 1) succeeded.", None


async def ok_rules():
    return "healthy", "8 active rules loaded across 4 categories.", {
        "activeRuleCount": 8,
        "categoryCount": 4,
        "categories": {"Building Design": 3, "Egress": 2, "Occupancy": 2, "Fire Systems": 1},
    }


def healthy_probes():
    return {
        "api": ok_api,
        "frontend": ok_frontend,
        "database": ok_database,
        "fire_code_rules": ok_rules,
    }


class TestClassifiers:
    def test_default_timeout_budget_is_18_seconds(self):
        # The web client waits 20 s so this worst case is never aborted mid-probe.
        assert sum(DEFAULT_TIMEOUTS.values()) == 18.0

    def test_api_lag_thresholds(self):
        assert classify_api_lag(10.0)[0] == "healthy"
        assert classify_api_lag(300.0)[0] == "degraded"
        assert classify_api_lag(1500.0)[0] == "unavailable"

    def test_api_lag_messages_include_the_measurement(self):
        assert "12.0 ms" in classify_api_lag(12.0)[1]

    def test_rule_counts_zero_is_degraded(self):
        status, message = classify_rule_counts(0, 0)
        assert status == "degraded"
        assert "No active Fire Code rules" in message

    def test_rule_counts_positive_is_healthy(self):
        status, message = classify_rule_counts(8, 4)
        assert status == "healthy"
        assert "8 active rules" in message
        assert "4 categories" in message

    def test_rule_counts_singulars(self):
        _, message = classify_rule_counts(1, 1)
        assert "1 active rule " in message
        assert "1 category." in message

    def test_overall_takes_the_worst_status(self):
        assert derive_overall([{"status": "healthy"}]) == "healthy"
        assert derive_overall([{"status": "healthy"}, {"status": "degraded"}]) == "degraded"
        assert derive_overall([{"status": "degraded"}, {"status": "unavailable"}]) == "unavailable"


class TestDatabaseProbe:
    def test_read_only_ping_succeeds(self):
        status, message, details = asyncio.run(check_database(FakeDB()))
        assert status == "healthy"
        assert details is None
        assert "SELECT 1" in message


class TestFireCodeRuleProbe:
    def test_groups_active_rules_by_category(self):
        db = FakeDB([("Egress", 2), ("Occupancy", 1), (None, 1)])
        status, message, details = asyncio.run(check_fire_code_rules(db))
        assert status == "healthy"
        assert details["activeRuleCount"] == 4
        assert details["categoryCount"] == 3
        assert details["categories"]["Uncategorized"] == 1
        assert "4 active rules" in message

    def test_no_active_rules_is_degraded(self):
        status, message, details = asyncio.run(check_fire_code_rules(FakeDB()))
        assert status == "degraded"
        assert details["activeRuleCount"] == 0


class TestHealthyReport:
    def test_contract_and_overall_status(self):
        report = run_report(probes=healthy_probes())

        assert report["status"] == "healthy"
        datetime.fromisoformat(report["checkedAt"])

        assert [c["id"] for c in report["checks"]] == ["api", "frontend", "database", "fire_code_rules"]
        api_check = next(c for c in report["checks"] if c["id"] == "api")
        frontend_check = next(c for c in report["checks"] if c["id"] == "frontend")
        db_check = next(c for c in report["checks"] if c["id"] == "database")
        assert api_check["details"]["provider"] == "DigitalOcean"
        assert frontend_check["details"]["provider"] == "Vercel"
        assert db_check["details"]["provider"] in {"Supabase", "PostgreSQL"}
        for check in report["checks"]:
            assert check["status"] == "healthy"
            assert isinstance(check["durationMs"], (int, float))
            assert check["durationMs"] >= 0
            assert check["message"]
            datetime.fromisoformat(check["checkedAt"])

        not_measured = {item["id"] for item in report["notMeasured"]}
        assert not_measured == {"uptime", "api_latency", "queued_jobs", "rule_category_health"}
        # None of the unmeasured figures may influence the overall status.
        assert report["status"] == "healthy"

    def test_rule_details_are_included_when_measured(self):
        report = run_report(probes=healthy_probes())
        rules = next(c for c in report["checks"] if c["id"] == "fire_code_rules")
        assert rules["details"]["activeRuleCount"] == 8
        assert rules["details"]["categories"]["Egress"] == 2


class TestDegraded:
    def test_zero_active_rules_degrades_the_report(self):
        async def empty_rules():
            return "degraded", "No active Fire Code rules are loaded; compliance checks cannot run.", {
                "activeRuleCount": 0,
                "categoryCount": 0,
                "categories": {},
            }

        report = run_report(probes={**healthy_probes(), "fire_code_rules": empty_rules})
        assert report["status"] == "degraded"
        database = next(c for c in report["checks"] if c["id"] == "database")
        assert database["status"] == "healthy"

    def test_rules_timeout_is_degraded_not_unavailable(self):
        async def slow_rules():
            await asyncio.sleep(0.2)
            return "healthy", "too late", None

        report = run_report(
            timeouts={"fire_code_rules": 0.01},
            probes={**healthy_probes(), "fire_code_rules": slow_rules},
        )
        rules = next(c for c in report["checks"] if c["id"] == "fire_code_rules")
        assert rules["status"] == "degraded"
        assert "did not complete within 0.01 seconds" in rules["message"]
        assert rules["durationMs"] >= 10
        assert report["status"] == "degraded"


class TestUnavailable:
    def test_database_exception_is_unavailable_and_skips_rules(self):
        async def broken_database():
            raise RuntimeError("connection refused")

        report = run_report(probes={**healthy_probes(), "database": broken_database})

        database = next(c for c in report["checks"] if c["id"] == "database")
        rules = next(c for c in report["checks"] if c["id"] == "fire_code_rules")
        assert database["status"] == "unavailable"
        assert database["message"] == "Probe failed; see the server logs for details."
        assert rules["status"] == "unavailable"
        assert "Skipped" in rules["message"]
        assert report["status"] == "unavailable"

    def test_database_timeout_is_unavailable(self):
        async def slow_database():
            await asyncio.sleep(0.2)
            return "healthy", "too late", None

        report = run_report(
            timeouts={"database": 0.01},
            probes={**healthy_probes(), "database": slow_database},
        )
        database = next(c for c in report["checks"] if c["id"] == "database")
        assert database["status"] == "unavailable"
        assert "did not complete within 0.01 seconds" in database["message"]
        assert database["durationMs"] >= 10
        assert report["status"] == "unavailable"

    def test_api_exception_is_unavailable(self):
        async def broken_api():
            raise RuntimeError("loop exploded")

        report = run_report(probes={**healthy_probes(), "api": broken_api})
        api = next(c for c in report["checks"] if c["id"] == "api")
        assert api["status"] == "unavailable"
        assert report["status"] == "unavailable"


class TestErrorHygiene:
    def test_probe_exceptions_never_reach_the_report(self):
        async def leaky_database():
            raise RuntimeError(
                "connection to postgresql://venflo:supersecret@db.internal failed"
            )

        report = run_report(probes={**healthy_probes(), "database": leaky_database})
        dumped = json.dumps(report)
        assert "supersecret" not in dumped
        assert "postgresql://" not in dumped
        assert "RuntimeError" not in dumped


class TestFrontendAndProviderStatus:
    def test_unconfigured_frontend_url_reports_healthy_with_guidance(self):
        status, message, details = asyncio.run(check_frontend(""))
        assert status == "healthy"
        assert "FRONTEND_URL" in message
        assert details == {"provider": "Vercel", "configured": False}

    def test_major_provider_incident_degrades_healthy_check(self):
        entry = {"id": "api", "status": "healthy", "message": "Requests are being served."}
        _attach_provider_metadata(
            entry,
            "DigitalOcean",
            {"indicator": "major", "description": "Major Service Outage"},
        )
        assert entry["status"] == "degraded"
        assert entry["details"]["provider"] == "DigitalOcean"
        assert entry["details"]["providerStatus"]["indicator"] == "major"
        assert "Major Service Outage" in entry["message"]

    def test_source_verification_states(self):
        now = datetime(2026, 12, 7, tzinfo=timezone.utc)
        assert evaluate_source_verification("verified", now - timedelta(days=10), 90, now=now) == ("verified", None)

        outdated_status, outdated_msg = evaluate_source_verification("outdated", now, 90, now=now)
        assert outdated_status == "outdated"
        assert "outdated" in outdated_msg.lower()

        due_status, due_msg = evaluate_source_verification("verified", now - timedelta(days=91), 90, now=now)
        assert due_status == "review_due"
        assert "90 days" in due_msg


class TestAdminAccess:
    def test_planner_cannot_run_diagnostics(self):
        planner = SimpleNamespace(User_Type="planner", User_Status="active")
        with pytest.raises(HTTPException) as excinfo:
            asyncio.run(require_admin(current_user=planner))
        assert excinfo.value.status_code == 403

    def test_admin_passes_the_guard(self):
        admin = SimpleNamespace(User_Type="admin", User_Status="active")
        assert asyncio.run(require_admin(current_user=admin)) is admin
