"""Gemini API usage tracking and admin summary aggregation.

Every outbound call to Google's Gemini API (layout/compliance assistant and
venue/blueprint capture) records a row in `geminiusagelog` with token counts
from `usageMetadata`, HTTP status, and duration.

Google's Gemini Developer API does not expose remaining quota or billing
credits via an API key. When an administrator configures optional quota caps
(`geminiDailyRequestLimit` or `geminiMonthlyTokenLimit` in Admin Settings),
this module computes remaining requests/tokens against those limits; otherwise
remaining values are returned as `None` with `quotaSource="unavailable"`.
"""

from __future__ import annotations

import logging
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import GeminiUsageLog
from database import AsyncSessionLocal

logger = logging.getLogger("venflo.gemini_usage")

_current_user_id: ContextVar[int | None] = ContextVar("gemini_current_user_id", default=None)


def set_gemini_user_id(user_id: int | None) -> None:
    """Bind the authenticated user ID to the current async request context."""
    _current_user_id.set(user_id)


def extract_token_usage(payload: dict | None) -> tuple[int, int, int]:
    """Return (prompt_tokens, candidates_tokens, total_tokens) from Gemini JSON."""
    if not isinstance(payload, dict):
        return 0, 0, 0
    meta = payload.get("usageMetadata")
    if not isinstance(meta, dict):
        return 0, 0, 0
    prompt = int(meta.get("promptTokenCount") or 0)
    candidates = int(meta.get("candidatesTokenCount") or 0)
    total = int(meta.get("totalTokenCount") or (prompt + candidates))
    return max(0, prompt), max(0, candidates), max(0, total)


async def record_gemini_usage(
    *,
    model: str,
    feature: str,
    operation: str,
    status: str,
    http_status: int | None = None,
    prompt_tokens: int = 0,
    candidates_tokens: int = 0,
    total_tokens: int = 0,
    duration_ms: int = 0,
    user_id: int | None = None,
) -> None:
    """Persist one Gemini API call record in its own best-effort session."""
    resolved_user_id = user_id if user_id is not None else _current_user_id.get()
    try:
        async with AsyncSessionLocal() as session:
            session.add(
                GeminiUsageLog(
                    User_ID=resolved_user_id,
                    GemU_Model=model[:100],
                    GemU_Feature=feature[:50],
                    GemU_Operation=operation[:80],
                    GemU_Status=status[:30],
                    GemU_HttpStatus=http_status,
                    GemU_PromptTokens=max(0, int(prompt_tokens)),
                    GemU_CandidatesTokens=max(0, int(candidates_tokens)),
                    GemU_TotalTokens=max(0, int(total_tokens)),
                    GemU_DurationMs=max(0, int(duration_ms)),
                )
            )
            if status == "rate_limited" or http_status == 429:
                from app.system_log import write_log

                write_log(
                    session,
                    severity="critical",
                    module="Gemini AI",
                    event="Gemini API rate limit (HTTP 429)",
                    detail=f"{feature}/{operation} ({model})",
                    subject=resolved_user_id,
                )
            elif status != "success":
                from app.system_log import write_log

                write_log(
                    session,
                    severity="error",
                    module="Gemini AI",
                    event=f"Gemini API call failed ({status})",
                    detail=f"{feature}/{operation} ({model})",
                    subject=resolved_user_id,
                )
            await session.commit()
    except Exception as exc:  # pragma: no cover - never break user calls on telemetry
        logger.debug("Could not record Gemini usage: %s", exc)


async def _aggregate_window(
    db: AsyncSession,
    since: datetime | None = None,
    *,
    user_id: int | None = None,
) -> dict:
    stmt = select(
        func.count(GeminiUsageLog.GemU_ID),
        func.coalesce(func.sum(case((GeminiUsageLog.GemU_Status == "success", 1), else_=0)), 0),
        func.coalesce(func.sum(case((GeminiUsageLog.GemU_Status == "rate_limited", 1), else_=0)), 0),
        func.coalesce(func.sum(case((GeminiUsageLog.GemU_Status == "error", 1), else_=0)), 0),
        func.coalesce(func.sum(GeminiUsageLog.GemU_PromptTokens), 0),
        func.coalesce(func.sum(GeminiUsageLog.GemU_CandidatesTokens), 0),
        func.coalesce(func.sum(GeminiUsageLog.GemU_TotalTokens), 0),
    )
    if since is not None:
        stmt = stmt.where(GeminiUsageLog.GemU_CreatedAt >= since)
    if user_id is not None:
        stmt = stmt.where(GeminiUsageLog.User_ID == user_id)
    row = (await db.execute(stmt)).one()
    return {
        "requests": int(row[0] or 0),
        "successRequests": int(row[1] or 0),
        "rateLimitedRequests": int(row[2] or 0),
        "failedRequests": int(row[3] or 0),
        "promptTokens": int(row[4] or 0),
        "candidatesTokens": int(row[5] or 0),
        "totalTokens": int(row[6] or 0),
    }


async def _aggregate_by_feature(
    db: AsyncSession,
    since: datetime | None = None,
    *,
    user_id: int | None = None,
) -> list[dict]:
    stmt = select(
        GeminiUsageLog.GemU_Feature,
        func.count(GeminiUsageLog.GemU_ID),
        func.coalesce(func.sum(GeminiUsageLog.GemU_TotalTokens), 0),
    ).group_by(GeminiUsageLog.GemU_Feature)
    if since is not None:
        stmt = stmt.where(GeminiUsageLog.GemU_CreatedAt >= since)
    if user_id is not None:
        stmt = stmt.where(GeminiUsageLog.User_ID == user_id)
    rows = (await db.execute(stmt)).all()
    return [
        {
            "feature": str(feature),
            "requests": int(reqs or 0),
            "totalTokens": int(tokens or 0),
        }
        for feature, reqs, tokens in sorted(rows, key=lambda r: int(r[1] or 0), reverse=True)
    ]


async def get_gemini_usage_summary(
    db: AsyncSession,
    *,
    daily_request_limit: int | None = None,
    monthly_token_limit: int | None = None,
) -> dict:
    """Return consumed Gemini API requests/tokens and optional remaining budget."""
    now = datetime.now(timezone.utc)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = day_start.replace(day=1)
    one_hour_ago = now - timedelta(hours=1)

    today = await _aggregate_window(db, day_start)
    month = await _aggregate_window(db, month_start)
    all_time = await _aggregate_window(db, None)
    by_feature_month = await _aggregate_by_feature(db, month_start)

    latest_row = (
        await db.execute(
            select(
                GeminiUsageLog.GemU_CreatedAt,
                GeminiUsageLog.GemU_Status,
                GeminiUsageLog.GemU_Model,
            )
            .order_by(GeminiUsageLog.GemU_CreatedAt.desc())
            .limit(1)
        )
    ).first()

    recent_429_count = (
        await db.execute(
            select(func.count(GeminiUsageLog.GemU_ID)).where(
                GeminiUsageLog.GemU_Status == "rate_limited",
                GeminiUsageLog.GemU_CreatedAt >= one_hour_ago,
            )
        )
    ).scalar_one()

    daily_limit = int(daily_request_limit) if daily_request_limit and int(daily_request_limit) > 0 else None
    monthly_limit = int(monthly_token_limit) if monthly_token_limit and int(monthly_token_limit) > 0 else None

    remaining_daily_requests = max(0, daily_limit - today["requests"]) if daily_limit is not None else None
    remaining_monthly_tokens = max(0, monthly_limit - month["totalTokens"]) if monthly_limit is not None else None

    key_configured = bool((settings.GEMINI_API_KEY or "").strip())
    has_configured_limits = daily_limit is not None or monthly_limit is not None

    return {
        "configured": key_configured,
        "model": latest_row[2] if latest_row else "gemini-3.7-flash",
        "quotaSource": "configured" if has_configured_limits else "unavailable",
        "checkedAt": now.isoformat(),
        "lastCallAt": latest_row[0].isoformat() if latest_row and latest_row[0] else None,
        "lastStatus": latest_row[1] if latest_row else None,
        "rateLimitedRecently": int(recent_429_count or 0) > 0,
        "consumed": {
            "today": today,
            "month": month,
            "allTime": all_time,
            "byFeatureMonth": by_feature_month,
        },
        "limits": {
            "dailyRequests": daily_limit,
            "monthlyTokens": monthly_limit,
        },
        "remaining": {
            "dailyRequests": remaining_daily_requests,
            "monthlyTokens": remaining_monthly_tokens,
        },
    }


async def get_user_gemini_usage_summary(db: AsyncSession, user_id: int) -> dict:
    """Return Gemini API consumption (requests and tokens) for a single user."""
    now = datetime.now(timezone.utc)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = day_start.replace(day=1)

    today = await _aggregate_window(db, day_start, user_id=user_id)
    month = await _aggregate_window(db, month_start, user_id=user_id)
    all_time = await _aggregate_window(db, None, user_id=user_id)
    by_feature = await _aggregate_by_feature(db, None, user_id=user_id)

    latest_row = (
        await db.execute(
            select(GeminiUsageLog.GemU_CreatedAt, GeminiUsageLog.GemU_Status)
            .where(GeminiUsageLog.User_ID == user_id)
            .order_by(GeminiUsageLog.GemU_CreatedAt.desc())
            .limit(1)
        )
    ).first()

    return {
        "userId": user_id,
        "lastCallAt": latest_row[0].isoformat() if latest_row and latest_row[0] else None,
        "lastStatus": latest_row[1] if latest_row else None,
        "today": today,
        "month": month,
        "allTime": all_time,
        "byFeature": by_feature,
    }
