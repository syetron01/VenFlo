"""
Sliding-window authentication rate limiter for login, 2FA, and block-status probes.

Raises HTTP 429 with Retry-After during cooldown and reports repeated lockouts
so the automated moderation engine can flag brute-force targets/abusers.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
import time
from fastapi import HTTPException, status


@dataclass
class _WindowCounter:
    attempts: deque[float] = field(default_factory=deque)
    lockouts: deque[float] = field(default_factory=deque)


class AuthThrottle:
    def __init__(
        self,
        *,
        max_attempts: int = 5,
        window_seconds: int = 900,
        lockout_window_seconds: int = 86400,
        lockouts_for_strike: int = 2,
    ):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self.lockout_window_seconds = lockout_window_seconds
        self.lockouts_for_strike = lockouts_for_strike
        self._buckets: dict[tuple[str, str], _WindowCounter] = {}

    def _prune(self, bucket: _WindowCounter, now: float) -> None:
        cutoff = now - self.window_seconds
        while bucket.attempts and bucket.attempts[0] <= cutoff:
            bucket.attempts.popleft()
        lock_cutoff = now - self.lockout_window_seconds
        while bucket.lockouts and bucket.lockouts[0] <= lock_cutoff:
            bucket.lockouts.popleft()

    def check(self, scope: str, key: str) -> None:
        """Raise 429 if the key is currently in cooldown."""
        if not key:
            return
        now = time.monotonic()
        bucket = self._buckets.get((scope, key.lower()))
        if not bucket:
            return
        self._prune(bucket, now)
        if len(bucket.attempts) >= self.max_attempts:
            retry_after = max(1, int(self.window_seconds - (now - bucket.attempts[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please wait before trying again.",
                headers={"Retry-After": str(retry_after)},
            )

    def record_failure(self, scope: str, key: str) -> bool:
        """Record a failed attempt. Returns True if this hit the strike threshold."""
        if not key:
            return False
        now = time.monotonic()
        k = (scope, key.lower())
        bucket = self._buckets.setdefault(k, _WindowCounter())
        self._prune(bucket, now)
        bucket.attempts.append(now)
        if len(bucket.attempts) == self.max_attempts:
            bucket.lockouts.append(now)
            return len(bucket.lockouts) >= self.lockouts_for_strike
        return False

    def record_success(self, scope: str, key: str) -> None:
        """Clear recent failed attempts after a valid authentication."""
        if not key:
            return
        bucket = self._buckets.get((scope, key.lower()))
        if bucket:
            bucket.attempts.clear()

    def reset(self) -> None:
        """Clear all state (for tests)."""
        self._buckets.clear()


auth_throttle = AuthThrottle(max_attempts=5, window_seconds=900)
block_status_throttle = AuthThrottle(max_attempts=15, window_seconds=300)
