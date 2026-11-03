"""
Auth endpoints — register, login, profile, preferences.
Prefix: /auth
"""

import json
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models import User
from app.schemas import (
    UserOut, UserUpdate, PreferencesUpdate,
)
from app.auth.middleware import get_current_user, require_admin
from app.auth.security import (
    accepted_time_codes, issue_challenge, issue_session,
    password_matches, read_challenge,
)
from app.config import settings
from app.system_log import write_log
from database import get_db

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterBody(BaseModel):
    firebase_uid: str
    first_name: str
    last_name: str
    email: EmailStr


class LoginBody(BaseModel):
    firebase_uid: str


class DevLoginBody(BaseModel):
    email: str
    password: str | None = None


class DevLoginResponse(BaseModel):
    token: str | None = None
    requires_2fa: bool = False
    challenge_token: str | None = None
    user: UserOut


class TwoFAVerifyBody(BaseModel):
    challenge_token: str
    code: str


class TokenResponse(BaseModel):
    token: str
    user: UserOut


# ---- Register ----
@router.post("/register", response_model=UserOut, status_code=201)
async def register(
    body: RegisterBody,
    db: AsyncSession = Depends(get_db),
):
    """Create a new planner account. The Firebase UID comes from the client after Firebase sign-up."""
    existing = await db.execute(select(User).where(User.User_Email == str(body.email)))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    user = User(
        User_FirebaseUID=body.firebase_uid,
        User_FirstName=body.first_name,
        User_LastName=body.last_name,
        User_Email=str(body.email),
        User_Type="planner",
        User_Tier="free",
        User_Status="active",
        User_Preferences={
            "language": "en", "timezone": "Asia/Manila",
            "dateFormat": "Mon D, YYYY", "units": "metric",
            "realTimeAuditor": True,
            "notifications": {"push": True, "sms": False},
            "theme": "navy",
        },
    )
    db.add(user)
    # Flush so the new row has an ID the audit entry can point at as its subject.
    await db.flush()
    write_log(db, severity="info", module="Account", event="Account created",
              source=user.User_ID, subject=user.User_ID,
              detail="Self-registered via web as Event Planner")
    await db.commit()
    await db.refresh(user)
    return _user_to_response(user)


# ---- Login ----
@router.post("/login", response_model=UserOut)
async def login(
    body: LoginBody,
    db: AsyncSession = Depends(get_db),
):
    """Verify the user exists after Firebase authentication."""
    result = await db.execute(select(User).where(User.User_FirebaseUID == body.firebase_uid))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found. Please register first.")
    if user.User_Status == "blocked":
        raise HTTPException(status_code=403, detail="Account is blocked.")
    return _user_to_response(user)


# ---- Dev Login (no Firebase required) ----
@router.post("/dev-login", response_model=DevLoginResponse)
async def dev_login(
    body: DevLoginBody,
    db: AsyncSession = Depends(get_db),
):
    """Sign in without Firebase.

    Non-admin accounts keep the original email-only path. The admin account
    requires the configured password and then a second step: the clock code
    derived from the current Asia/Manila time.
    """
    if settings.ENV == "production":
        raise HTTPException(
            status_code=404, detail="Not found."
        )
    result = await db.execute(select(User).where(User.User_Email == body.email))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found. Please register first.")
    if user.User_Status == "blocked":
        raise HTTPException(status_code=403, detail="Account is blocked.")

    if user.User_Type == "admin":
        if not password_matches(body.password):
            raise HTTPException(status_code=401, detail="Incorrect email or password.")
        return DevLoginResponse(
            requires_2fa=True,
            challenge_token=issue_challenge(user.User_ID),
            user=_user_to_response(user),
        )

    # Update last login
    user.User_LastLogin = datetime.now(timezone.utc)
    await db.commit()

    return DevLoginResponse(token=user.User_FirebaseUID, user=_user_to_response(user))


@router.post("/2fa/verify", response_model=TokenResponse)
async def verify_time_code(
    body: TwoFAVerifyBody,
    db: AsyncSession = Depends(get_db),
):
    """Second step for admin sign-in: validate the current clock code."""
    if settings.ENV == "production":
        raise HTTPException(status_code=404, detail="Not found.")

    user_id = read_challenge(body.challenge_token)
    if user_id is None:
        raise HTTPException(
            status_code=401,
            detail="This sign-in attempt expired. Enter your password again.",
        )

    result = await db.execute(select(User).where(User.User_ID == user_id))
    user = result.scalar_one_or_none()
    if user is None or user.User_Status == "blocked" or user.User_Type != "admin":
        raise HTTPException(
            status_code=401,
            detail="This sign-in attempt expired. Enter your password again.",
        )

    if body.code.strip() not in accepted_time_codes():
        raise HTTPException(
            status_code=401,
            detail="That code is incorrect or has expired.",
        )

    user.User_LastLogin = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(user)

    return TokenResponse(token=issue_session(user.User_ID), user=_user_to_response(user))


@router.get("/2fa/info")
async def two_factor_info(current_user: User = Depends(require_admin)):
    """Admin-only description of the clock-code derivation.

    Kept out of the public web bundle so the challenge screen reads as an
    ordinary one-time code to anyone without an administrator session.
    """
    return {
        "timezone": "Asia/Manila",
        "rule": "hour + minutes + day, 12-hour clock without AM/PM",
        "example": "3:56 on Nov 3 is 3563",
    }


# ---- Profile ----
@router.get("/me", response_model=UserOut)
async def get_profile(current_user: User = Depends(get_current_user)):
    return _user_to_response(current_user)


@router.put("/me", response_model=UserOut)
async def update_profile(
    data: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    changed = []
    if 'User_Avatar' in data.model_fields_set and data.User_Avatar != current_user.User_Avatar:
        current_user.User_Avatar = data.User_Avatar
        changed.append('avatar')
    if data.User_FirstName is not None and data.User_FirstName != current_user.User_FirstName:
        current_user.User_FirstName = data.User_FirstName
        changed.append("first name")
    if data.User_LastName is not None and data.User_LastName != current_user.User_LastName:
        current_user.User_LastName = data.User_LastName
        changed.append("last name")
    if data.User_Email is not None and data.User_Email != current_user.User_Email:
        existing = await db.execute(
            select(User).where(User.User_Email == data.User_Email, User.User_ID != current_user.User_ID)
        )
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Email already in use")
        current_user.User_Email = data.User_Email
        changed.append("email")
    if data.User_Company is not None and data.User_Company != current_user.User_Company:
        current_user.User_Company = data.User_Company
        changed.append("company")
    if changed:
        write_log(db, severity="info", module="Account", event="Profile updated",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=f"Fields: {', '.join(changed)}")
    await db.commit()
    await db.refresh(current_user)
    return _user_to_response(current_user)


# ---- Password (server-configured for the admin) ----
@router.put("/me/password")
async def change_password():
    """The admin password is configuration in this build, not database state."""
    raise HTTPException(
        status_code=501,
        detail="The admin password is set with the ADMIN_PASSWORD environment variable. Change it there and redeploy.",
    )


# ---- Preferences ----
@router.get("/me/preferences")
async def get_preferences(current_user: User = Depends(get_current_user)):
    return parse_json(current_user.User_Preferences)


@router.put("/me/preferences")
async def update_preferences(
    data: PreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # dict(...) matters: parse_json hands back the ORM's own dict object for a
    # JSONB column, so mutating it and reassigning the same object leaves
    # SQLAlchemy seeing "no change" and silently skips the UPDATE. A copy gives
    # the attribute a new object to record.
    prefs = dict(parse_json(current_user.User_Preferences))
    for key, val in data.model_dump(exclude_unset=True).items():
        if val is not None:
            prefs[key] = val
    current_user.User_Preferences = prefs
    await db.commit()
    return prefs


# ---- Tier ----
@router.post("/me/upgrade-tier")
async def upgrade_tier(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upgrade the current user from free to premium.

    DEV-ONLY self-service. There is no payment or approval step, so in
    production this would let any free account defeat every `require_premium`
    gate and the free-tier project cap with a single POST. Real billing must
    land before this can be enabled outside development.
    """
    if settings.ENV == "production":
        raise HTTPException(
            status_code=501,
            detail="Self-service upgrade is not available. Billing integration pending.",
        )
    current_user.User_Tier = "premium"
    write_log(db, severity="info", module="Account", event="Upgraded to Premium",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail="Self-service upgrade (development mode; no billing)")
    await db.commit()
    return {"detail": "Upgraded to premium", "tier": "premium"}


# ---- Sessions (not implemented — needs real session tracking via Firebase) ----
# These previously returned a fabricated device and location ("Chrome on
# Windows", "Mandaue City, PH") and a success message for a revoke that did
# nothing. Inventing session data in a security surface is worse than having
# none, so both now report their true state.
@router.get("/me/sessions")
async def list_sessions(current_user: User = Depends(get_current_user)):
    raise HTTPException(
        status_code=501,
        detail="Session tracking is not implemented yet.",
    )


@router.delete("/me/sessions")
async def revoke_sessions(current_user: User = Depends(get_current_user)):
    raise HTTPException(
        status_code=501,
        detail="Session revocation is not implemented yet.",
    )


# ---- Helper ----
def parse_json(value, default=None):
    """Tolerate both JSONB (asyncpg returns dict) and TEXT (str) columns."""
    if value is None:
        return default if default is not None else {}
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default if default is not None else {}


def _user_to_response(user: User) -> dict:
    """Convert ORM User to dict matching mockData.js shape."""
    return {
        "User_ID": user.User_ID,
        "User_FirebaseUID": user.User_FirebaseUID,
        "User_FirstName": user.User_FirstName,
        "User_LastName": user.User_LastName,
        "User_Email": user.User_Email,
        "User_Type": user.User_Type,
        "User_Tier": user.User_Tier,
        "User_Company": user.User_Company,
        "User_Status": user.User_Status,
        "User_2FAEnabled": user.User_2FAEnabled,
        "User_Avatar": user.User_Avatar,
        "User_CreatedAt": user.User_CreatedAt.isoformat() if user.User_CreatedAt else None,
        "User_LastLogin": user.User_LastLogin.isoformat() if user.User_LastLogin else None,
        "User_Preferences": parse_json(user.User_Preferences),
    }
