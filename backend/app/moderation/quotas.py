"""
Fair-use & tier-bypass anomaly trackers feeding VenFlo's automated strike ladder.

Tracks:
  - Repeated tier-bypass attempts (e.g., free user POSTing Pro asset IDs or
    exceeding project caps via direct API calls).
  - Simulation submission bursts (hourly rate cap).
  - Per-user daily Gemini AI request quota enforcement.
"""

from __future__ import annotations

from collections import deque
from datetime import datetime, timedelta, timezone
import time
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import GeminiUsageLog, User
from app.moderation.service import record_strike


class _UserEventWindow:
    def __init__(self, *, threshold: int, window_seconds: int):
        self.threshold = threshold
        self.window_seconds = window_seconds
        self._events: dict[int, deque[float]] = {}

    def record(self, user_id: int) -> int:
        now = time.monotonic()
        dq = self._events.setdefault(user_id, deque())
        cutoff = now - self.window_seconds
        while dq and dq[0] <= cutoff:
            dq.popleft()
        dq.append(now)
        return len(dq)

    def clear(self, user_id: int | None = None) -> None:
        if user_id is None:
            self._events.clear()
        else:
            self._events.pop(user_id, None)


tier_bypass_window = _UserEventWindow(threshold=3, window_seconds=900)
simulation_burst_window = _UserEventWindow(threshold=20, window_seconds=3600)


async def note_tier_bypass_attempt(
    db: AsyncSession,
    user: User,
    *,
    action: str,
    detail: str | None = None,
) -> None:
    """Record a tier-bypass probe; after 3 probes in 15 minutes, issue a policy strike."""
    count = tier_bypass_window.record(user.User_ID)
    if count >= tier_bypass_window.threshold:
        tier_bypass_window.clear(user.User_ID)
        await record_strike(
            db,
            user,
            trigger="tier_bypass",
            reason=f"Repeated attempts to bypass Free-tier restrictions ({action}).",
            detail=detail,
        )


async def check_simulation_fair_use(db: AsyncSession, user: User) -> None:
    """Enforce hourly simulation submission fair-use cap for non-admin users."""
    if user.User_Type == "admin":
        return
    count = simulation_burst_window.record(user.User_ID)
    if count > simulation_burst_window.threshold:
        await record_strike(
            db,
            user,
            trigger="simulation_abuse",
            reason="Exceeded fair-use simulation submission rate limit.",
            detail=f"{count} submissions in 60 minutes (limit {simulation_burst_window.threshold})",
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Fair-use limit reached for crowd simulations. Please wait before starting another run.",
            headers={"Retry-After": "600"},
        )


async def check_gemini_fair_use(db: AsyncSession, user: User) -> None:
    """Enforce per-user daily Gemini AI request quota configured in Admin Settings."""
    if user.User_Type == "admin":
        return
    from app.admin.router import _admin_settings_store

    daily_limit = int(_admin_settings_store.get("geminiDailyRequestLimit") or 0)
    if daily_limit <= 0:
        return
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    res = await db.execute(
        select(func.count(GeminiUsageLog.GemU_ID)).where(
            GeminiUsageLog.User_ID == user.User_ID,
            GeminiUsageLog.GemU_CreatedAt >= since,
        )
    )
    used_today = int(res.scalar() or 0)
    if used_today >= daily_limit:
        await record_strike(
            db,
            user,
            trigger="ai_quota_abuse",
            reason="Exceeded daily AI (Gemini) fair-use request quota.",
            detail=f"{used_today}/{daily_limit} requests in the last 24 hours",
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Daily AI fair-use quota reached. Please try again tomorrow.",
        )
