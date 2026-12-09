"""Tests for RFC 6238 Authenticator App (TOTP) 2FA on System Admin."""

import asyncio
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.router import (  # noqa: E402
    TwoFACodeBody,
    TwoFAVerifyBody,
    _user_to_response,
    confirm_totp_2fa,
    disable_totp_2fa,
    setup_totp_2fa,
    two_factor_status,
    verify_time_code,
)
from app.auth.security import (  # noqa: E402
    accepted_time_codes,
    generate_totp_secret,
    issue_challenge,
    totp_code,
    totp_provisioning_uri,
    verify_totp,
)
from app.models import SystemLog, User  # noqa: E402


class _FakeResult:
    def __init__(self, row):
        self._row = row

    def scalar_one_or_none(self):
        return self._row


class _FakeDB:
    def __init__(self, user=None):
        self.user = user
        self.added = []
        self.committed = False

    def add(self, obj):
        self.added.append(obj)

    async def execute(self, _stmt):
        return _FakeResult(self.user)

    async def commit(self):
        self.committed = True

    async def refresh(self, _obj):
        return None


def _fake_request():
    return SimpleNamespace(headers={}, client=SimpleNamespace(host="127.0.0.1"))


def _make_admin(prefs=None):
    return User(
        User_ID=1,
        User_FirebaseUID="admin-uid",
        User_FirstName="System",
        User_LastName="Admin",
        User_Email="admin@venflo.com",
        User_Type="admin",
        User_Tier="premium",
        User_Status="active",
        User_2FAEnabled=True,
        User_Preferences=prefs or {},
    )


def test_totp_rfc6238_generation_and_window():
    secret = generate_totp_secret()
    assert len(secret) == 32
    now = int(time.time())
    code = totp_code(secret, for_time=now)
    assert len(code) == 6 and code.isdigit()
    assert verify_totp(secret, code, for_time=now) is True
    # +-30s clock skew tolerated
    assert verify_totp(secret, code, for_time=now + 30) is True
    assert verify_totp(secret, code, for_time=now - 30) is True
    # Invalid / wrong-length code rejected
    assert verify_totp(secret, "000000" if code != "000000" else "999999", for_time=now) is False
    assert verify_totp(secret, "1234", for_time=now) is False

    uri = totp_provisioning_uri(secret, "admin@venflo.com", issuer="VenFlo")
    assert uri.startswith("otpauth://totp/VenFlo%3Aadmin%40venflo.com?")
    assert f"secret={secret}" in uri
    assert "issuer=VenFlo" in uri


def test_full_totp_setup_confirm_enforce_and_reset_lifecycle():
    admin = _make_admin()
    db = _FakeDB(user=admin)

    # 1. Initially fallback mode
    st0 = asyncio.run(two_factor_status(current_user=admin))
    assert st0["enabled"] is False
    assert st0["mode"] == "fallback"

    # 2. Setup creates pending secret (not yet active, stripped from public user response)
    setup_res = asyncio.run(setup_totp_2fa(current_user=admin, db=db))
    secret = setup_res["secret"]
    assert "otpauth://totp/" in setup_res["otpauth_uri"]
    assert "admin_totp_pending_secret" not in _user_to_response(admin)["User_Preferences"]

    # Wrong code cannot confirm
    with pytest.raises(HTTPException) as exc_bad:
        asyncio.run(confirm_totp_2fa(
            TwoFACodeBody(code="000000" if totp_code(secret) != "000000" else "999999"),
            request=_fake_request(),
            current_user=admin,
            db=db,
        ))
    assert exc_bad.value.status_code == 400

    # 3. Valid 6-digit code confirms and activates TOTP
    valid_code = totp_code(secret)
    confirm_res = asyncio.run(confirm_totp_2fa(
        TwoFACodeBody(code=valid_code),
        request=_fake_request(),
        current_user=admin,
        db=db,
    ))
    assert confirm_res["enabled"] is True
    assert confirm_res["mode"] == "totp"
    assert "admin_totp_secret" not in _user_to_response(admin)["User_Preferences"]
    assert any(isinstance(o, SystemLog) and "enabled" in o.SysLog_Event.lower() for o in db.added)

    # 4. Login 2FA verify now strictly enforces TOTP and rejects the old clock code
    challenge = issue_challenge(admin.User_ID)
    old_clock_code = next(iter(accepted_time_codes()))
    if old_clock_code != valid_code:
        with pytest.raises(HTTPException) as exc_old:
            asyncio.run(verify_time_code(
                TwoFAVerifyBody(challenge_token=challenge, code=old_clock_code),
                request=_fake_request(),
                db=db,
            ))
        assert exc_old.value.status_code == 401

    token_res = asyncio.run(verify_time_code(
        TwoFAVerifyBody(challenge_token=challenge, code=totp_code(secret)),
        request=_fake_request(),
        db=db,
    ))
    assert token_res.token

    # 5. Disable/reset requires current valid 6-digit TOTP code
    reset_res = asyncio.run(disable_totp_2fa(
        TwoFACodeBody(code=totp_code(secret)),
        request=_fake_request(),
        current_user=admin,
        db=db,
    ))
    assert reset_res["enabled"] is False
    assert reset_res["mode"] == "fallback"
