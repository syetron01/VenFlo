"""
Tests for VenFlo's monthly Premium quotas (venflo-pricing.md),
calendar-month reset logic, quota-hammering strike escalation, and
Premium gating on compliance Q&A (/nlp-query).
"""

import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException
from fastapi.routing import APIRoute

from app.billing.plans import PLANS, PREMIUM_MONTHLY_QUOTAS
from app.billing.quotas import (
    current_month_bounds,
    enforce_monthly_quota,
    get_monthly_usage_summary,
    reset_hammer_state,
)
from app.compliance.router import router as compliance_router


def test_pricing_plan_quotas_match_spec():
    assert PREMIUM_MONTHLY_QUOTAS["ai_tokens"]["limit"] == 1_000_000
    assert PREMIUM_MONTHLY_QUOTAS["venue_captures"]["limit"] == 10
    assert PREMIUM_MONTHLY_QUOTAS["blueprint_generations"]["limit"] == 5
    assert PREMIUM_MONTHLY_QUOTAS["auto_fix_runs"]["limit"] == 100
    assert PREMIUM_MONTHLY_QUOTAS["simulations"]["limit"] == 30
    assert PREMIUM_MONTHLY_QUOTAS["pdf_exports"]["limit"] == 25

    monthly = PLANS["premium_monthly"].to_dict()
    annual = PLANS["premium_annual"].to_dict()
    assert monthly["amount"] == 499.0
    assert annual["amount"] == 4790.0
    assert monthly["monthly_quotas"] == annual["monthly_quotas"]


def test_current_month_bounds_december_rollover_asia_manila():
    # Dec 7, 2026 23:30 UTC+8 -> resets Jan 1, 2027 00:00 UTC+8 (Dec 31 16:00 UTC)
    moment = datetime(2026, 12, 7, 15, 30, tzinfo=timezone.utc)
    start_utc, resets_utc, label = current_month_bounds(moment)
    assert start_utc == datetime(2026, 11, 30, 16, 0, tzinfo=timezone.utc)
    assert resets_utc == datetime(2026, 12, 31, 16, 0, tzinfo=timezone.utc)
    assert label == "Jan 01, 2027"


def test_enforce_monthly_quota_429_then_hammer_strike(monkeypatch):
    async def _run():
        reset_hammer_state()
        user = SimpleNamespace(
            User_ID=99,
            User_Email="pro@example.com",
            User_Type="planner",
            User_Tier="premium",
        )
        res = MagicMock()
        res.scalar.return_value = 30  # simulations limit is 30
        db = MagicMock()
        db.execute = AsyncMock(return_value=res)

        strike_mock = AsyncMock()
        monkeypatch.setattr("app.billing.quotas.record_strike", strike_mock)

        # Hits 1..4: clean 429, no strike
        for _ in range(4):
            with pytest.raises(HTTPException) as exc:
                await enforce_monthly_quota(db, user, "simulations")
            assert exc.value.status_code == 429
            assert "30 / 30" in exc.value.detail
        assert strike_mock.await_count == 0

        # Hit 5 within 10 minutes: triggers quota_hammering strike + still 429
        with pytest.raises(HTTPException) as exc:
            await enforce_monthly_quota(db, user, "simulations")
        assert exc.value.status_code == 429
        strike_mock.assert_awaited_once()
        assert strike_mock.call_args.kwargs["trigger"] == "quota_hammering"

    asyncio.run(_run())


def test_get_monthly_usage_summary_aggregates_tokens_and_events():
    async def _run():
        user = SimpleNamespace(User_ID=7, User_Type="planner", User_Tier="premium")
        token_res = MagicMock()
        token_res.scalar.return_value = 250_000
        ev_res = MagicMock()
        ev_res.all.return_value = [("simulations", 4), ("pdf_exports", 3)]

        db = MagicMock()
        db.execute = AsyncMock(side_effect=[token_res, ev_res])

        summary = await get_monthly_usage_summary(db, user)
        assert summary["quotas"]["ai_tokens"]["used"] == 250_000
        assert summary["quotas"]["ai_tokens"]["remaining"] == 750_000
        assert summary["quotas"]["simulations"]["used"] == 4
        assert summary["quotas"]["simulations"]["remaining"] == 26
        assert summary["quotas"]["pdf_exports"]["used"] == 3
        assert summary["quotas"]["pdf_exports"]["remaining"] == 22
        assert len(summary["items"]) == 6

    asyncio.run(_run())


def test_nlp_query_route_requires_premium():
    nlp_route = next(
        r for r in compliance_router.routes
        if isinstance(r, APIRoute) and r.path.endswith("/nlp-query")
    )
    dep_calls = [d.call for d in nlp_route.dependant.dependencies]
    from app.auth.middleware import require_premium

    assert require_premium in dep_calls
