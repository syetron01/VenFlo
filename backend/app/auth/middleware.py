"""
Firebase Auth middleware for FastAPI.

Usage:
    @router.get("/protected")
    async def endpoint(current_user = Depends(get_current_user)):
        ...

    @router.delete("/admin-only")
    async def admin_endpoint(current_user = Depends(require_admin)):
        ...
"""

import os
import json
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models import User
from database import get_db

# Firebase Admin SDK — lazy init (works in dev without credentials for testing)
_firebase_app = None

def _get_firebase_auth():
    """Lazy-init Firebase Admin SDK. Falls back to no-op in dev mode."""
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app

    creds_path = os.getenv("FIREBASE_CREDENTIALS", "")
    if creds_path and os.path.exists(creds_path):
        import firebase_admin
        from firebase_admin import credentials, auth
        cred = credentials.Certificate(creds_path)
        _firebase_app = firebase_admin.initialize_app(cred)
        return _firebase_app

    # Dev fallback — no Firebase, tokens are accepted as-is
    return None


security = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> User:
    """
    Verify Firebase ID token from Authorization header and return the User ORM object.

    In dev mode (no FIREBASE_CREDENTIALS), accepts the token as the user's
    Firebase UID directly for local testing.
    """
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing authorization header")

    token = credentials.credentials
    firebase_uid: str | None = None

    try:
        fb = _get_firebase_auth()
        if fb is not None:
            from firebase_admin import auth as firebase_auth
            decoded = firebase_auth.verify_id_token(token)
            firebase_uid = decoded.get("uid")
        else:
            # Dev mode — treat token as the Firebase UID directly
            firebase_uid = token
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    if not firebase_uid:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Could not extract user from token")

    result = await db.execute(select(User).where(User.User_FirebaseUID == firebase_uid))
    user = result.scalar_one_or_none()

    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found in database")

    if user.User_Status == "blocked":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is blocked")

    return user


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Guard: only allow admin users."""
    if current_user.User_Type != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return current_user


def require_premium(current_user: User = Depends(get_current_user)) -> User:
    """Guard: only allow premium users. Raises 402 Payment Required."""
    if current_user.User_Tier != "premium":
        raise HTTPException(
            status_code=402,
            detail="Premium subscription required. Upgrade your plan to access this feature.",
        )
    return current_user
