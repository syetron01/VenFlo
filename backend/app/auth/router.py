"""
Auth endpoints — register, login, profile, preferences, engine config.
Prefix: /auth
"""

import json
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models import User
from app.schemas import (
    UserOut, UserUpdate, PreferencesUpdate, EngineConfigUpdate,
)
from app.auth.middleware import get_current_user
from app.config import settings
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


class DevLoginResponse(BaseModel):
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
            "dateFormat": "MM/DD/YYYY", "units": "metric",
            "realTimeAuditor": True,
            "notifications": {"push": True, "email": True, "sms": False},
            "digestFrequency": "daily",
        },
        User_EngineConfig={
            "ruleSensitivity": "standard", "occupancyBuffer": 10,
            "simulationSpeed": 1.0, "defaultZoneDistribution": "uniform",
        },
    )
    db.add(user)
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
    """DEV-ONLY: log in with just an email. Returns the user's Firebase UID as
    the bearer token — the middleware accepts raw UIDs when Firebase is not
    configured. Disabled in production (enforced below, not just documented)."""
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

    # Update last login
    from datetime import datetime, timezone
    user.User_LastLogin = datetime.now(timezone.utc)
    await db.commit()

    return DevLoginResponse(token=user.User_FirebaseUID, user=_user_to_response(user))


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
    if data.User_FirstName is not None:
        current_user.User_FirstName = data.User_FirstName
    if data.User_LastName is not None:
        current_user.User_LastName = data.User_LastName
    if data.User_Email is not None:
        existing = await db.execute(
            select(User).where(User.User_Email == data.User_Email, User.User_ID != current_user.User_ID)
        )
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Email already in use")
        current_user.User_Email = data.User_Email
    if data.User_Company is not None:
        current_user.User_Company = data.User_Company
    await db.commit()
    await db.refresh(current_user)
    return _user_to_response(current_user)


# ---- Password (delegated to Firebase) ----
@router.put("/me/password")
async def change_password():
    """Password changes are handled client-side via Firebase Auth SDK.
    This endpoint exists as an API contract placeholder."""
    return {"detail": "Use Firebase Auth SDK to change your password."}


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
    prefs = parse_json(current_user.User_Preferences)
    for key, val in data.model_dump(exclude_unset=True).items():
        if val is not None:
            prefs[key] = val
    current_user.User_Preferences = prefs
    await db.commit()
    return prefs


# ---- Engine Config ----
@router.get("/me/engine-config")
async def get_engine_config(current_user: User = Depends(get_current_user)):
    return parse_json(current_user.User_EngineConfig)


@router.put("/me/engine-config")
async def update_engine_config(
    data: EngineConfigUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    config = parse_json(current_user.User_EngineConfig)
    for key, val in data.model_dump(exclude_unset=True).items():
        if val is not None:
            config[key] = val
    current_user.User_EngineConfig = config
    await db.commit()
    return config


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
        "User_EngineConfig": parse_json(user.User_EngineConfig),
    }
