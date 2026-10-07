"""Failed-passcode throttling for public share links.

Pure accounting with an injectable clock, so the window is tested without
sleeping. Run with:  .venv/Scripts/python.exe -m pytest tests/test_share_throttle.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.share.throttle import PasscodeThrottle  # noqa: E402

KEY = "tok:203.0.113.7"


class FakeClock:
    def __init__(self, now=1000.0):
        self.now = now

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


def test_allows_attempts_below_the_threshold():
    throttle = PasscodeThrottle(clock=FakeClock())
    for _ in range(4):
        throttle.record_failure(KEY)
    assert throttle.retry_after(KEY) is None


def test_locks_out_at_the_threshold():
    throttle = PasscodeThrottle(clock=FakeClock())
    for _ in range(5):
        throttle.record_failure(KEY)
    assert throttle.retry_after(KEY) == 900


def test_lockout_counts_down_and_expires():
    clock = FakeClock()
    throttle = PasscodeThrottle(clock=clock)
    for _ in range(5):
        throttle.record_failure(KEY)

    clock.advance(300)
    assert throttle.retry_after(KEY) == 600

    clock.advance(600)
    assert throttle.retry_after(KEY) is None


def test_success_resets_the_window():
    clock = FakeClock()
    throttle = PasscodeThrottle(clock=clock)
    for _ in range(5):
        throttle.record_failure(KEY)

    throttle.reset(KEY)
    assert throttle.retry_after(KEY) is None


def test_keys_are_isolated():
    throttle = PasscodeThrottle(clock=FakeClock())
    for _ in range(5):
        throttle.record_failure(KEY)
    assert throttle.retry_after("tok:198.51.100.9") is None


def test_stale_windows_do_not_lock_after_the_window_passes():
    clock = FakeClock()
    throttle = PasscodeThrottle(clock=clock)
    for _ in range(3):
        throttle.record_failure(KEY)
    clock.advance(901)
    for _ in range(3):
        throttle.record_failure(KEY)
    # Only the last three failures count: three < five.
    assert throttle.retry_after(KEY) is None


def test_max_keys_evicts_the_oldest_key():
    throttle = PasscodeThrottle(max_keys=2, clock=FakeClock())
    throttle.record_failure("a")
    throttle.record_failure("b")
    throttle.record_failure("c")   # evicts "a"
    for _ in range(4):
        throttle.record_failure("a")
    # If "a" had survived, 1 + 4 failures would lock it out.
    assert throttle.retry_after("a") is None
