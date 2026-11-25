"""Unit tests for Gemini API usage tracking and /admin/gemini-usage."""

import asyncio
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi import HTTPException, Response  # noqa: E402

from app.admin import router as admin_router  # noqa: E402
from app.auth.middleware import require_admin  # noqa: E402
from app.gemini_usage import (  # noqa: E402
    extract_token_usage,
    get_gemini_usage_summary,
    get_user_gemini_usage_summary,
)


class FakeResult:
    def __init__(self, *, one=None, all_rows=None, first=None, scalar=None):
        self._one = one
        self._all = all_rows if all_rows is not None else []
        self._first = first
        self._scalar = scalar

    def one(self):
        return self._one

    def all(self):
        return self._all

    def first(self):
        return self._first

    def scalar_one(self):
        return self._scalar


class FakeUsageDB:
    """Returns canned query results in the exact order get_gemini_usage_summary executes them."""

    def __init__(self, results):
        self._results = list(results)
        self._idx = 0

    async def execute(self, _stmt):
        res = self._results[self._idx]
        self._idx += 1
        return res


def _summary_db(
    *,
    today=(4, 3, 1, 0, 1200, 400, 1600),
    month=(18, 17, 1, 0, 5000, 2000, 7000),
    all_time=(42, 40, 1, 1, 12000, 4500, 16500),
    by_feature=(("assistant", 12, 4200), ("capture", 6, 2800)),
    latest=(datetime(2026, 11, 25, 3, 45, tzinfo=timezone.utc), "success", "gemini-3.7-flash"),
    recent_429=0,
):
    return FakeUsageDB([
        FakeResult(one=today),
        FakeResult(one=month),
        FakeResult(one=all_time),
        FakeResult(all_rows=by_feature),
        FakeResult(first=latest),
        FakeResult(scalar=recent_429),
    ])


class TestExtractTokenUsage:
    def test_extracts_prompt_candidates_and_total(self):
        payload = {
            "usageMetadata": {
                "promptTokenCount": 320,
                "candidatesTokenCount": 85,
                "totalTokenCount": 405,
            }
        }
        assert extract_token_usage(payload) == (320, 85, 405)

    def test_falls_back_to_sum_when_total_missing(self):
        payload = {"usageMetadata": {"promptTokenCount": 100, "candidatesTokenCount": 50}}
        assert extract_token_usage(payload) == (100, 50, 150)

    def test_handles_missing_metadata(self):
        assert extract_token_usage({}) == (0, 0, 0)
        assert extract_token_usage(None) == (0, 0, 0)


class TestGeminiUsageSummary:
    def test_reports_consumed_and_unavailable_remaining_when_no_limits(self, monkeypatch):
        monkeypatch.setattr("app.gemini_usage.settings.GEMINI_API_KEY", "test-key")
        db = _summary_db()
        report = asyncio.run(get_gemini_usage_summary(db))

        assert report["configured"] is True
        assert report["quotaSource"] == "unavailable"
        assert report["consumed"]["today"]["requests"] == 4
        assert report["consumed"]["today"]["totalTokens"] == 1600
        assert report["consumed"]["month"]["requests"] == 18
        assert report["consumed"]["month"]["totalTokens"] == 7000
        assert report["consumed"]["allTime"]["requests"] == 42
        assert report["consumed"]["byFeatureMonth"][0]["feature"] == "assistant"
        assert report["remaining"]["dailyRequests"] is None
        assert report["remaining"]["monthlyTokens"] is None
        assert report["rateLimitedRecently"] is False

    def test_computes_remaining_when_limits_configured(self, monkeypatch):
        monkeypatch.setattr("app.gemini_usage.settings.GEMINI_API_KEY", "test-key")
        db = _summary_db(today=(4, 4, 0, 0, 1000, 500, 1500), month=(20, 20, 0, 0, 6000, 2500, 8500))
        report = asyncio.run(
            get_gemini_usage_summary(db, daily_request_limit=50, monthly_token_limit=10000)
        )

        assert report["quotaSource"] == "configured"
        assert report["limits"]["dailyRequests"] == 50
        assert report["limits"]["monthlyTokens"] == 10000
        assert report["remaining"]["dailyRequests"] == 46
        assert report["remaining"]["monthlyTokens"] == 1500

    def test_clamps_remaining_at_zero_when_exceeded(self, monkeypatch):
        monkeypatch.setattr("app.gemini_usage.settings.GEMINI_API_KEY", "test-key")
        db = _summary_db(today=(60, 58, 2, 0, 1000, 500, 1500), month=(100, 98, 2, 0, 9000, 3000, 12000), recent_429=2)
        report = asyncio.run(
            get_gemini_usage_summary(db, daily_request_limit=50, monthly_token_limit=10000)
        )

        assert report["remaining"]["dailyRequests"] == 0
        assert report["remaining"]["monthlyTokens"] == 0
        assert report["rateLimitedRecently"] is True


class TestAdminEndpoint:
    def test_requires_admin_user(self):
        planner = SimpleNamespace(User_Type="planner", User_Status="active")
        with pytest.raises(HTTPException) as exc:
            asyncio.run(require_admin(current_user=planner))
        assert exc.value.status_code == 403

    def test_endpoint_uses_admin_settings_limits(self, monkeypatch):
        monkeypatch.setattr("app.gemini_usage.settings.GEMINI_API_KEY", "test-key")
        monkeypatch.setitem(admin_router._admin_settings_store, "geminiDailyRequestLimit", 100)
        monkeypatch.setitem(admin_router._admin_settings_store, "geminiMonthlyTokenLimit", 50000)

        admin_user = SimpleNamespace(User_ID=1, User_Type="admin", User_Status="active")
        resp = Response()
        db = _summary_db()
        result = asyncio.run(admin_router.gemini_usage(response=resp, current_user=admin_user, db=db))

        assert resp.headers.get("Cache-Control") == "no-store"
        assert result["limits"]["dailyRequests"] == 100
        assert result["remaining"]["dailyRequests"] == 96
        assert result["remaining"]["monthlyTokens"] == 43000

    def test_user_gemini_usage_endpoint(self):
        admin_user = SimpleNamespace(User_ID=1, User_Type="admin", User_Status="active")
        resp = Response()
        db = FakeUsageDB([
            FakeResult(one=(2, 2, 0, 0, 400, 150, 550)),
            FakeResult(one=(8, 8, 0, 0, 2100, 700, 2800)),
            FakeResult(one=(15, 14, 0, 1, 4500, 1500, 6000)),
            FakeResult(all_rows=(("assistant", 10, 3800), ("capture", 5, 2200))),
            FakeResult(first=(datetime(2026, 11, 25, 4, 0, tzinfo=timezone.utc), "success")),
        ])
        result = asyncio.run(
            admin_router.user_gemini_usage(user_id=7, response=resp, current_user=admin_user, db=db)
        )

        assert resp.headers.get("Cache-Control") == "no-store"
        assert result["userId"] == 7
        assert result["today"]["requests"] == 2
        assert result["month"]["totalTokens"] == 2800
        assert result["allTime"]["requests"] == 15
        assert result["allTime"]["totalTokens"] == 6000
        assert result["byFeature"][0]["feature"] == "assistant"
