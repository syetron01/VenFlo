"""Failed-passcode throttling for public share links.

The public share-layout endpoint accepts guesses at a short passcode, so
repeated failures from one viewer must stop being free. This is a deliberately
small in-memory sliding window:

  * keyed by (token, client IP), so one attacker cannot lock every viewer out
    of a venue's layout and IP rotation does not reset a token's counter for
    every other address;
  * per process, which matches the single uvicorn worker this deploys as
    (render.yaml) — counters reset on deploy, which only removes a penalty;
  * no dependency and no migration, unlike a database-backed counter.

Behind a proxy `request.client.host` may be the proxy address; the key is
still namespaced per token, so the failure mode is a tighter shared bucket,
never a less protected one.
"""

import math
import time
from collections import deque


class PasscodeThrottle:
    """Sliding-window failure counter with a bounded number of keys."""

    def __init__(self, *, max_failures=5, window_seconds=900,
                 max_keys=10_000, clock=time.monotonic):
        self._max_failures = max_failures
        self._window = window_seconds
        self._max_keys = max_keys
        self._clock = clock
        self._failures: dict[str, deque[float]] = {}

    def retry_after(self, key: str) -> int | None:
        """Seconds the caller must wait, or None when under the threshold."""
        now = self._clock()
        entries = self._prune(key, now)
        if entries is None or len(entries) < self._max_failures:
            return None
        return max(1, math.ceil(entries[0] + self._window - now))

    def record_failure(self, key: str) -> None:
        now = self._clock()
        entries = self._prune(key, now)
        if entries is None:
            # Bound memory against token sweeps: drop the oldest key.
            if len(self._failures) >= self._max_keys:
                self._failures.pop(next(iter(self._failures)))
            entries = self._failures[key] = deque()
        entries.append(now)

    def reset(self, key: str) -> None:
        """Clear a key after a successful unlock."""
        self._failures.pop(key, None)

    def _prune(self, key: str, now: float) -> deque[float] | None:
        entries = self._failures.get(key)
        if entries is None:
            return None
        cutoff = now - self._window
        while entries and entries[0] <= cutoff:
            entries.popleft()
        if not entries:
            del self._failures[key]
            return None
        return entries


# One shared instance for the process. Tests construct their own.
throttle = PasscodeThrottle()
