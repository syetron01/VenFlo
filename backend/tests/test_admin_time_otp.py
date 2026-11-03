"""Admin password and the time-derived second factor (no database state)."""

from datetime import datetime, timedelta, timezone

from app.auth.security import (
    accepted_time_codes,
    issue_challenge,
    issue_session,
    password_matches,
    read_challenge,
    read_session,
    time_code,
)


def test_code_is_hour_minutes_day_in_manila():
    # 07:56 UTC is 15:56 in Manila on 3 November -> 3 + 56 + 3.
    moment = datetime(2026, 11, 3, 7, 56, tzinfo=timezone.utc)
    assert time_code(moment) == "3563"


def test_midnight_uses_the_twelve_hour_clock():
    # 16:05 UTC on 2 November is 00:05 on 3 November in Manila.
    moment = datetime(2026, 11, 2, 16, 5, tzinfo=timezone.utc)
    assert time_code(moment) == "12053"


def test_codes_are_accepted_for_one_minute_either_side():
    moment = datetime(2026, 11, 3, 7, 56, tzinfo=timezone.utc)
    codes = accepted_time_codes(moment)
    assert "3563" in codes   # 15:56
    assert "3553" in codes   # 15:55
    assert "3573" in codes   # 15:57


def test_password_matches_only_the_configured_value(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "ADMIN_PASSWORD", "test-only-secret")
    assert password_matches("test-only-secret")
    assert not password_matches("wrong")
    assert not password_matches("")
    assert not password_matches(None)


def test_challenge_and_session_tokens_are_scoped(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "JWT_SECRET", "test-secret")
    challenge = issue_challenge(7)
    session = issue_session(7)

    assert read_challenge(challenge) == 7
    assert read_session(session) == 7
    # A challenge cannot be used as a session, or the reverse.
    assert read_session(challenge) is None
    assert read_challenge(session) is None
    assert read_session("not-a-token") is None
    assert read_challenge("not-a-token") is None


def test_expired_challenge_is_rejected(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "JWT_SECRET", "test-secret")
    monkeypatch.setattr(settings, "ADMIN_2FA_TTL_MINUTES", -1)
    assert read_challenge(issue_challenge(7)) is None


def test_time_code_window_crosses_midnight():
    # 23:59 on 2 November Manila -> 11592; one minute later is 12:00 on the 3rd.
    moment = datetime(2026, 11, 2, 15, 59, tzinfo=timezone.utc)
    assert time_code(moment) == "11592"
    assert time_code(moment + timedelta(minutes=1)) == "12003"
