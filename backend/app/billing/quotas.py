"""
Calendar-month Premium quota tracking and enforcement (Asia/Manila, UTC+8).

Quotas reset on the 1st of each calendar month at 00:00 Asia/Manila time
and do not roll over. Normal quota exhaustion returns HTTP 429 cleanly without
issuing a moderation strike; only repeated post-limit hammering (5+ rejected
requests in 10 minutes) escalates into the automated strike ladder.
"""

from __future__ import annotations

from collections import deque
from datetime import datetime, timedelta, timezone
import time
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.billing.plans import PREMIUM_MONTHLY_QUOTAS
from app.models import GeminiUsageLog, User, UserQuotaEvent
from app.moderation.service import record_strike

PH_TZ = timezone(timedelta(hours=8))

# Tracks rejected post-limit requests per (user_id, quota_key) to detect hammering.
_HAMMER_WINDOW_SECONDS = 600
_HAMMER_STRIKE_THRESHOLD = 5
_hammer_events: dict[tuple[int, str], deque[float]] = {}


def current_month_bounds(now: datetime | None = None) -> tuple[datetime, datetime, str]:
    """Return (period_start_utc, resets_at_utc, human_reset_label) for Asia/Manila."""
    base = (now or datetime.now(timezone.utc)).astimezone(PH_TZ)
    start_ph = base.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if start_ph.month == 12:
        next_ph = start_ph.replace(year=start_ph.year + 1, month=1)
    else:
        next_ph = start_ph.replace(month=start_ph.month + 1)
    return (
        start_ph.astimezone(timezone.utc),
        next_ph.astimezone(timezone.utc),
        next_ph.strftime("%b %d, %Y"),
    )


def _record_hammer(user_id: int, key: str) -> int:
    now = time.monotonic()
    dq = _hammer_events.setdefault((user_id, key), deque())
    cutoff = now - _HAMMER_WINDOW_SECONDS
    while dq and dq[0] <= cutoff:
        dq.popleft()
    dq.append(now)
    return len(dq)


def reset_hammer_state() -> None:
    """Clear in-memory hammering counters (for tests)."""
    _hammer_events.clear()


async def _get_monthly_counts(db: AsyncSession, user_id: int, period_start_utc: datetime) -> dict[str, int]:
    token_res = await db.execute(
        select(func.coalesce(func.sum(GeminiUsageLog.GemU_TotalTokens), 0)).where(
            GeminiUsageLog.User_ID == user_id,
            GeminiUsageLog.GemU_CreatedAt >= period_start_utc,
        )
    )
    ai_tokens = int(token_res.scalar() or 0)

    ev_res = await db.execute(
        select(
            UserQuotaEvent.QuotaEv_Key,
            func.coalesce(func.sum(UserQuotaEvent.QuotaEv_Amount), 0),
        )
        .where(
            UserQuotaEvent.User_ID == user_id,
            UserQuotaEvent.QuotaEv_CreatedAt >= period_start_utc,
        )
        .group_by(UserQuotaEvent.QuotaEv_Key)
    )
    counts: dict[str, int] = {"ai_tokens": ai_tokens}
    for key, total in ev_res.all():
        counts[str(key)] = int(total or 0)
    return counts


async def get_monthly_usage_summary(db: AsyncSession, user: User) -> dict:
    """Return calendar-month usage & limits for all 6 Premium quotas."""
    period_start, resets_at, reset_label = current_month_bounds()
    counts = await _get_monthly_counts(db, user.User_ID, period_start)

    items = []
    quotas_map: dict[str, dict] = {}
    for key, spec in PREMIUM_MONTHLY_QUOTAS.items():
        used = counts.get(key, 0)
        limit = int(spec["limit"])
        remaining = max(0, limit - used)
        entry = {
            "key": key,
            "label": spec["label"],
            "unit": spec["unit"],
            "used": used,
            "limit": limit,
            "remaining": remaining,
        }
        items.append(entry)
        quotas_map[key] = entry

    return {
        "period_start": period_start.isoformat(),
        "resets_at": resets_at.isoformat(),
        "reset_label": reset_label,
        "quotas": quotas_map,
        "items": items,
    }


async def enforce_monthly_quota(db: AsyncSession, user: User, key: str) -> None:
    """Enforce a calendar-month Premium quota. Admins bypass."""
    if user.User_Type == "admin":
        return
    spec = PREMIUM_MONTHLY_QUOTAS.get(key)
    if spec is None:
        return

    period_start, _resets_at, reset_label = current_month_bounds()
    if key == "ai_tokens":
        res = await db.execute(
            select(func.coalesce(func.sum(GeminiUsageLog.GemU_TotalTokens), 0)).where(
                GeminiUsageLog.User_ID == user.User_ID,
                GeminiUsageLog.GemU_CreatedAt >= period_start,
            )
        )
    else:
        res = await db.execute(
            select(func.coalesce(func.sum(UserQuotaEvent.QuotaEv_Amount), 0)).where(
                UserQuotaEvent.User_ID == user.User_ID,
                UserQuotaEvent.QuotaEv_Key == key,
                UserQuotaEvent.QuotaEv_CreatedAt >= period_start,
            )
        )
    used = int(res.scalar() or 0)
    limit = int(spec["limit"])
    if used >= limit:
        hits = _record_hammer(user.User_ID, key)
        if hits >= _HAMMER_STRIKE_THRESHOLD:
            _hammer_events.pop((user.User_ID, key), None)
            await record_strike(
                db,
                user,
                trigger="quota_hammering",
                reason=f"Repeated requests after reaching monthly {spec['label']} limit.",
                detail=f"{used}/{limit} {spec['unit']} used; {hits} rejected requests in 10 minutes",
            )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Monthly {spec['label']} limit reached ({used:,} / {limit:,} {spec['unit']}). "
                f"Resets on {reset_label}."
            ),
        )


async def record_quota_event(
    db: AsyncSession,
    user_id: int,
    key: str,
    amount: int = 1,
    *,
    commit: bool = False,
) -> None:
    """Record a countable Premium quota event."""
    if key not in PREMIUM_MONTHLY_QUOTAS or key == "ai_tokens":
        return
    db.add(
        UserQuotaEvent(
            User_ID=user_id,
            QuotaEv_Key=key,
            QuotaEv_Amount=max(1, int(amount)),
        )
    )
    if commit:
        await db.commit()
    else:
        await db.flush()
