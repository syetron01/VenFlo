import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException

from app.auth import router as auth_router
from app.schemas import UserUpdate


def _make_user(**overrides):
    defaults = {
        "User_ID": 7,
        "User_FirebaseUID": "fb-uid-7",
        "User_FirstName": "Alex",
        "User_LastName": "Reyes",
        "User_Email": "alex@example.com",
        "User_Type": "planner",
        "User_Tier": "free",
        "User_Company": "Events",
        "User_Status": "active",
        "User_2FAEnabled": False,
        "User_Avatar": "planner-director",
        "User_Preferences": {},
        "User_CreatedAt": datetime.now(timezone.utc),
        "User_LastLogin": datetime.now(timezone.utc),
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


def test_update_profile_blocks_direct_email_change_when_firebase_configured(monkeypatch):
    monkeypatch.setattr(auth_router, "is_firebase_configured", lambda: True)
    user = _make_user()
    db = AsyncMock()

    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            auth_router.update_profile(
                UserUpdate(User_Email="new@example.com"),
                current_user=user,
                db=db,
            )
        )
    assert exc.value.status_code == 400
    assert "verification" in exc.value.detail.lower()
    assert user.User_Email == "alex@example.com"


def test_update_profile_allows_other_fields_with_same_email_when_firebase_configured(monkeypatch):
    monkeypatch.setattr(auth_router, "is_firebase_configured", lambda: True)
    monkeypatch.setattr(auth_router, "write_log", lambda *args, **kwargs: None)
    user = _make_user()
    db = AsyncMock()

    res = asyncio.run(
        auth_router.update_profile(
            UserUpdate(User_FirstName="Alexa", User_Email="alex@example.com"),
            current_user=user,
            db=db,
        )
    )
    assert res["User_FirstName"] == "Alexa"
    assert res["User_Email"] == "alex@example.com"
