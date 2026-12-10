"""Firebase authentication & user-sync tests (no live Firebase project required).

Run with:  .venv/Scripts/python.exe -m pytest tests/test_firebase_auth.py -v
"""

import asyncio
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.security import HTTPAuthorizationCredentials  # noqa: E402

from app.auth import router as auth_router  # noqa: E402
from app.auth.security import accepted_time_codes  # noqa: E402
from app.config import settings  # noqa: E402
from scripts.sync_firebase_users import sync_users_with_firebase  # noqa: E402


class FakeResult:
    def __init__(self, row):
        self._row = row

    def scalar_one_or_none(self):
        return self._row


class FakeDB:
    def __init__(self, responses):
        self._responses = list(responses)
        self.added = []
        self.committed = False
        self.flushed = False

    async def execute(self, _query):
        row = self._responses.pop(0) if self._responses else None
        return FakeResult(row)

    def add(self, obj):
        if getattr(obj, "User_ID", None) is None and hasattr(obj, "User_Email"):
            obj.User_ID = 99
        self.added.append(obj)

    async def flush(self):
        self.flushed = True

    async def commit(self):
        self.committed = True

    async def refresh(self, _obj):
        return None


def make_user(**overrides):
    defaults = {
        "User_ID": 1,
        "User_FirebaseUID": "firebase-uid-maria",
        "User_FirstName": "Maria",
        "User_LastName": "Santos",
        "User_Email": "planner@venflo.com",
        "User_Type": "planner",
        "User_Tier": "premium",
        "User_Company": "Elite Events PH",
        "User_Status": "active",
        "User_2FAEnabled": False,
        "User_Avatar": None,
        "User_CreatedAt": datetime(2026, 6, 15, tzinfo=timezone.utc),
        "User_LastLogin": None,
        "User_Preferences": {"language": "en"},
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


@pytest.mark.parametrize("body", [None, auth_router.LoginBody(id_token="fb-id-token-1")])
def test_firebase_login_links_existing_placeholder_account(monkeypatch, body):
    user = make_user(User_ID=4, User_Email="hanmal@gmail.com", User_FirebaseUID="dev-uid-1789475122174")
    db = FakeDB([None, user])

    monkeypatch.setattr(auth_router, "is_firebase_configured", lambda: True)

    def verify_token(token, check_revoked=True):
        assert token == "fb-id-token-1"
        assert check_revoked is True
        return {
            "uid": "real-fb-uid-4",
            "email": "hanmal@gmail.com",
            "email_verified": False,
        }

    monkeypatch.setattr(auth_router, "verify_firebase_token", verify_token)

    creds = HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials="stale-session-token" if body else "fb-id-token-1",
    )
    res = asyncio.run(auth_router.login(body=body, credentials=creds, db=db))

    assert res.requires_2fa is False
    assert res.token == "fb-id-token-1"
    assert user.User_FirebaseUID == "real-fb-uid-4"
    assert db.committed is True


def test_firebase_admin_login_requires_clock_2fa_and_works_in_production(monkeypatch):
    admin = make_user(
        User_ID=3,
        User_Email="admin@venflo.com",
        User_FirebaseUID="firebase-uid-carlos",
        User_Type="admin",
        User_2FAEnabled=True,
    )
    db_login = FakeDB([admin])

    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "JWT_SECRET", "prod-test-secret")
    monkeypatch.setattr(auth_router, "is_firebase_configured", lambda: True)
    monkeypatch.setattr(
        auth_router,
        "verify_firebase_token",
        lambda token, check_revoked=True: {
            "uid": "firebase-uid-carlos",
            "email": "admin@venflo.com",
            "email_verified": True,
        },
    )

    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="admin-fb-token")
    login_res = asyncio.run(auth_router.login(body=None, credentials=creds, db=db_login))

    assert login_res.requires_2fa is True
    assert login_res.token is None
    assert login_res.challenge_token

    code = next(iter(accepted_time_codes()))
    db_verify = FakeDB([admin])
    verify_res = asyncio.run(
        auth_router.verify_time_code(
            auth_router.TwoFAVerifyBody(challenge_token=login_res.challenge_token, code=code),
            db=db_verify,
        )
    )
    assert verify_res.token
    assert verify_res.user.User_Email == "admin@venflo.com"


def test_firebase_register_uses_verified_uid_and_rejects_mismatched_email(monkeypatch):
    monkeypatch.setattr(auth_router, "is_firebase_configured", lambda: True)

    def verify_token(token, check_revoked=False):
        assert token == "fb-new-token"
        return {
            "uid": "fb-new-user-1",
            "email": "someone@example.com",
        }

    monkeypatch.setattr(auth_router, "verify_firebase_token", verify_token)
    stale_credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="stale-session-token")

    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            auth_router.register(
                auth_router.RegisterBody(
                    firebase_uid="forged-uid",
                    id_token="fb-new-token",
                    first_name="Test",
                    last_name="User",
                    email="other@example.com",
                ),
                credentials=None,
                db=FakeDB([]),
            )
        )
    assert exc.value.status_code == 403

    db_ok = FakeDB([None, None])
    created = asyncio.run(
        auth_router.register(
            auth_router.RegisterBody(
                firebase_uid="forged-uid",
                id_token="fb-new-token",
                first_name="Test",
                last_name="User",
                email="someone@example.com",
            ),
            credentials=stale_credentials,
            db=db_ok,
        )
    )
    assert created["User_FirebaseUID"] == "fb-new-user-1"
    assert db_ok.committed is True


def test_revoke_sessions_calls_firebase_admin(monkeypatch):
    revoked = []

    class FakeFbAuth:
        def revoke_refresh_tokens(self, uid):
            revoked.append(uid)

    monkeypatch.setattr(auth_router, "get_firebase_auth_module", lambda: FakeFbAuth())
    user = make_user(User_FirebaseUID="fb-uid-123")
    db = FakeDB([])

    res = asyncio.run(auth_router.revoke_sessions(current_user=user, db=db))
    assert revoked == ["fb-uid-123"]
    assert db.committed is True
    assert "revoked" in res["detail"].lower()


def test_account_creation_schemas_reject_invalid_emails():
    from pydantic import ValidationError
    from app.admin import router as admin_router

    invalid_emails = [
        "a@b.c",
        "user@domain.123",
        "user..name@example.com",
        ".user@example.com",
        "user@-example.com",
        "user@example",
    ]
    for bad in invalid_emails:
        with pytest.raises(ValidationError):
            auth_router.RegisterBody(
                firebase_uid="uid-1",
                first_name="Ana",
                last_name="Lim",
                email=bad,
            )
        with pytest.raises(ValidationError):
            admin_router.AdminUserCreate(
                first_name="Ana",
                last_name="Lim",
                email=bad,
            )

    ok_reg = auth_router.RegisterBody(
        firebase_uid="uid-1",
        first_name="Ana",
        last_name="Lim",
        email="ana.lim+work@venflo.com",
    )
    ok_admin = admin_router.AdminUserCreate(
        first_name="Ana",
        last_name="Lim",
        email="ana.lim+work@venflo.com",
    )
    assert ok_reg.email == "ana.lim+work@venflo.com"
    assert ok_admin.email == "ana.lim+work@venflo.com"


def test_sync_users_with_firebase_provisions_demo_and_existing_accounts():
    class FakeFirebaseClient:
        def __init__(self):
            self.by_uid = {}
            self.by_email = {}
            self.claims = {}

        def get_user(self, uid):
            if uid not in self.by_uid:
                raise KeyError(uid)
            return self.by_uid[uid]

        def get_user_by_email(self, email):
            if email.lower() not in self.by_email:
                raise KeyError(email)
            return self.by_email[email.lower()]

        def create_user(self, **kwargs):
            rec = SimpleNamespace(**kwargs)
            self.by_uid[rec.uid] = rec
            self.by_email[rec.email.lower()] = rec
            return rec

        def update_user(self, uid, **kwargs):
            rec = self.by_uid[uid]
            for k, v in kwargs.items():
                setattr(rec, k, v)
            return rec

        def set_custom_user_claims(self, uid, claims):
            self.claims[uid] = claims

        def generate_password_reset_link(self, email):
            return f"https://reset.example/{email}"

    demo_planner = make_user(User_ID=1, User_Email="planner@venflo.com", User_FirebaseUID="firebase-uid-maria")
    demo_admin = make_user(User_ID=3, User_Email="admin@venflo.com", User_FirebaseUID="firebase-uid-carlos", User_Type="admin")
    existing_user = make_user(
        User_ID=6,
        User_Email="darielflores@protonmail.com",
        User_FirebaseUID="dev-uid-1789479840937",
        User_Tier="premium",
    )
    blocked_user = make_user(
        User_ID=9,
        User_Email="blocked@example.com",
        User_FirebaseUID="dev-uid-blocked",
        User_Status="blocked",
    )

    fb = FakeFirebaseClient()
    actions = sync_users_with_firebase(
        [demo_planner, demo_admin, existing_user, blocked_user],
        fb,
        demo_password="password123",
        admin_password="VenFloAdmin!2026",
        existing_password=None,
        emit_reset_links=True,
    )

    assert [a.kind for a in actions] == ["demo", "demo", "existing", "existing"]
    assert fb.by_uid["firebase-uid-maria"].password == "password123"
    assert fb.by_uid["firebase-uid-carlos"].password == "VenFloAdmin!2026"
    assert fb.by_uid["dev-uid-1789479840937"].email == "darielflores@protonmail.com"
    assert fb.by_uid["dev-uid-blocked"].disabled is True
    assert fb.claims["firebase-uid-carlos"] == {"role": "admin", "tier": "premium"}
    assert actions[2].reset_link == "https://reset.example/darielflores@protonmail.com"


def test_verify_firebase_token_tolerates_clock_skew(monkeypatch):
    from app.auth import middleware as auth_middleware

    captured = {}

    class FakeFirebaseAuth:
        RevokedIdTokenError = type("RevokedIdTokenError", (Exception,), {})

        @staticmethod
        def verify_id_token(token, check_revoked=False, clock_skew_seconds=0):
            captured["token"] = token
            captured["check_revoked"] = check_revoked
            captured["clock_skew_seconds"] = clock_skew_seconds
            return {"uid": "fb-uid-1"}

    monkeypatch.setattr(auth_middleware, "get_firebase_auth_module", lambda: FakeFirebaseAuth)

    claims = auth_middleware.verify_firebase_token("tok-123", check_revoked=True)
    assert claims == {"uid": "fb-uid-1"}
    assert captured == {
        "token": "tok-123",
        "check_revoked": True,
        "clock_skew_seconds": 60,
    }
