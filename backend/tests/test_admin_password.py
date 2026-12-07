"""Tests for System Admin password change (dev mode PBKDF2 + Firebase audit)."""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.router import (  # noqa: E402
    AdminPasswordChangeBody,
    _user_to_response,
    change_admin_password,
)
from app.auth.security import hash_admin_password, password_matches  # noqa: E402
from app.config import settings  # noqa: E402
from app.models import SystemLog, User  # noqa: E402


class _FakeDB:
    def __init__(self):
        self.added = []
        self.committed = False

    def add(self, obj):
        self.added.append(obj)

    async def commit(self):
        self.committed = True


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


def test_pbkdf2_hash_and_fallback():
    stored = hash_admin_password("CustomPass2026!")
    assert password_matches("CustomPass2026!", stored) is True
    assert password_matches("WrongPass!", stored) is False
    assert password_matches(settings.ADMIN_PASSWORD, None) is True


def test_change_admin_password_dev_mode_validates_hashes_and_hides_from_response(monkeypatch):
    monkeypatch.setattr("app.auth.router.is_firebase_configured", lambda: False)
    admin = _make_admin()

    # Wrong current password -> 401
    with pytest.raises(HTTPException) as exc_401:
        asyncio.run(change_admin_password(
            AdminPasswordChangeBody(current_password="wrong", new_password="NewPassword123"),
            request=_fake_request(),
            current_user=admin,
            db=_FakeDB(),
        ))
    assert exc_401.value.status_code == 401

    # Weak new password -> 422
    with pytest.raises(HTTPException) as exc_422:
        asyncio.run(change_admin_password(
            AdminPasswordChangeBody(current_password=settings.ADMIN_PASSWORD, new_password="weak"),
            request=_fake_request(),
            current_user=admin,
            db=_FakeDB(),
        ))
    assert exc_422.value.status_code == 422

    # Valid change -> stores PBKDF2 hash, logs Security entry, and strips hash from API response
    db = _FakeDB()
    res = asyncio.run(change_admin_password(
        AdminPasswordChangeBody(current_password=settings.ADMIN_PASSWORD, new_password="RotatedPass2026!"),
        request=_fake_request(),
        current_user=admin,
        db=db,
    ))
    assert res == {"status": "ok"}
    assert db.committed is True
    stored_hash = admin.User_Preferences.get("admin_password_hash")
    assert stored_hash and stored_hash.startswith("pbkdf2_sha256$")
    assert password_matches("RotatedPass2026!", stored_hash) is True
    assert any(isinstance(o, SystemLog) and o.SysLog_Module == "Security" for o in db.added)

    public_user = _user_to_response(admin)
    assert "admin_password_hash" not in public_user["User_Preferences"]


def test_change_admin_password_firebase_mode_records_audit_log(monkeypatch):
    monkeypatch.setattr("app.auth.router.is_firebase_configured", lambda: True)
    admin = _make_admin()
    db = _FakeDB()

    res = asyncio.run(change_admin_password(
        AdminPasswordChangeBody(firebase_updated=True),
        request=_fake_request(),
        current_user=admin,
        db=db,
    ))
    assert res == {"status": "ok"}
    assert db.committed is True
    assert any(isinstance(o, SystemLog) and "password changed" in o.SysLog_Event.lower() for o in db.added)
