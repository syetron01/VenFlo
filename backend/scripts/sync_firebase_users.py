"""Sync VenFlo demo accounts and existing PostgreSQL users into Firebase Authentication.

Reads every row from the PostgreSQL ``User`` table (ensuring the 3 seeded demo
accounts exist) and ensures a matching user exists in Firebase Auth with the
same ``uid`` (``User_FirebaseUID``), display name, disabled flag, and optional
custom claims.

Usage (from ``backend/``):
    .venv/Scripts/python scripts/sync_firebase_users.py --dry-run
    .venv/Scripts/python scripts/sync_firebase_users.py --existing-password "ChangeMe!2026"
    .venv/Scripts/python scripts/sync_firebase_users.py --emit-reset-links
"""

from __future__ import annotations

import argparse
import asyncio
from dataclasses import dataclass
from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy import func, select
from app.auth.middleware import get_firebase_auth_module
from app.config import settings
from app.models import User
from database import AsyncSessionLocal

DEMO_ACCOUNTS = [
    {
        "User_FirebaseUID": "firebase-uid-maria",
        "User_FirstName": "Maria",
        "User_LastName": "Santos",
        "User_Email": "planner@venflo.com",
        "User_Type": "planner",
        "User_Tier": "premium",
        "User_Company": "Elite Events PH",
    },
    {
        "User_FirebaseUID": "firebase-uid-juan",
        "User_FirstName": "Juan",
        "User_LastName": "Dela Cruz",
        "User_Email": "free@venflo.com",
        "User_Type": "planner",
        "User_Tier": "free",
        "User_Company": "Barangay Events Co.",
    },
    {
        "User_FirebaseUID": "firebase-uid-carlos",
        "User_FirstName": "Carlos",
        "User_LastName": "Reyes",
        "User_Email": "admin@venflo.com",
        "User_Type": "admin",
        "User_Tier": "premium",
        "User_Company": "VenFlo Systems",
    },
]

DEMO_EMAILS = {row["User_Email"].lower() for row in DEMO_ACCOUNTS}


@dataclass
class SyncAction:
    user_id: int
    email: str
    kind: str  # "demo" | "existing"
    action: str  # "create" | "link" | "update" | "skip"
    firebase_uid: str
    reset_link: str | None = None
    note: str = ""


def _resolve_initial_password(
    user: User,
    *,
    demo_password: str,
    admin_password: str,
    existing_password: str | None,
) -> str | None:
    email_lower = user.User_Email.strip().lower()
    if user.User_Type == "admin" or email_lower == "admin@venflo.com":
        return admin_password
    if email_lower in DEMO_EMAILS:
        return demo_password
    return existing_password


def _find_firebase_user(fb_auth, user: User):
    try:
        return fb_auth.get_user(user.User_FirebaseUID)
    except Exception:
        pass
    try:
        return fb_auth.get_user_by_email(user.User_Email)
    except Exception:
        return None


async def ensure_demo_accounts(session) -> int:
    """Insert any missing demo accounts into PostgreSQL and return count added."""
    added = 0
    for spec in DEMO_ACCOUNTS:
        res = await session.execute(
            select(User).where(func.lower(User.User_Email) == spec["User_Email"].lower())
        )
        if res.scalar_one_or_none() is not None:
            continue
        session.add(
            User(
                User_FirebaseUID=spec["User_FirebaseUID"],
                User_FirstName=spec["User_FirstName"],
                User_LastName=spec["User_LastName"],
                User_Email=spec["User_Email"],
                User_Type=spec["User_Type"],
                User_Tier=spec["User_Tier"],
                User_Company=spec["User_Company"],
                User_Status="active",
                User_2FAEnabled=(spec["User_Type"] == "admin"),
                User_Preferences={
                    "language": "en",
                    "timezone": "Asia/Manila",
                    "dateFormat": "MM/DD/YYYY",
                    "units": "metric",
                },
            )
        )
        added += 1
    if added:
        await session.commit()
    return added


def sync_users_with_firebase(
    users: list[User],
    fb_auth,
    *,
    demo_password: str,
    admin_password: str,
    existing_password: str | None = None,
    emit_reset_links: bool = False,
    sync_claims: bool = True,
    dry_run: bool = False,
) -> list[SyncAction]:
    """Synchronize DB users into Firebase Auth and return a report of actions."""
    actions: list[SyncAction] = []

    for user in users:
        email = user.User_Email.strip()
        kind = "demo" if email.lower() in DEMO_EMAILS else "existing"
        display_name = f"{user.User_FirstName} {user.User_LastName}".strip()
        disabled = user.User_Status == "blocked"
        password = _resolve_initial_password(
            user,
            demo_password=demo_password,
            admin_password=admin_password,
            existing_password=existing_password,
        )

        if dry_run or fb_auth is None:
            actions.append(
                SyncAction(
                    user_id=user.User_ID,
                    email=email,
                    kind=kind,
                    action="create" if password else "create (no password; reset link)",
                    firebase_uid=user.User_FirebaseUID,
                    note=f"role={user.User_Type}, tier={user.User_Tier}, disabled={disabled}",
                )
            )
            continue

        existing_fb = _find_firebase_user(fb_auth, user)
        if existing_fb is None:
            create_kwargs = {
                "uid": user.User_FirebaseUID,
                "email": email,
                "display_name": display_name,
                "email_verified": True,
                "disabled": disabled,
            }
            if password:
                create_kwargs["password"] = password
            created = fb_auth.create_user(**create_kwargs)
            target_uid = created.uid
            action_name = "create"
        else:
            target_uid = existing_fb.uid
            update_kwargs = {
                "email": email,
                "display_name": display_name,
                "disabled": disabled,
            }
            if kind == "demo" and password:
                update_kwargs["password"] = password
                update_kwargs["email_verified"] = True
            fb_auth.update_user(target_uid, **update_kwargs)
            if target_uid != user.User_FirebaseUID:
                user.User_FirebaseUID = target_uid
                action_name = "link"
            else:
                action_name = "update"

        if sync_claims:
            fb_auth.set_custom_user_claims(
                target_uid,
                {"role": user.User_Type, "tier": user.User_Tier},
            )

        reset_link = None
        if emit_reset_links and kind == "existing" and not password:
            reset_link = fb_auth.generate_password_reset_link(email)

        actions.append(
            SyncAction(
                user_id=user.User_ID,
                email=email,
                kind=kind,
                action=action_name,
                firebase_uid=target_uid,
                reset_link=reset_link,
                note=f"role={user.User_Type}, tier={user.User_Tier}, disabled={disabled}",
            )
        )

    return actions


async def _run(args: argparse.Namespace) -> int:
    async with AsyncSessionLocal() as session:
        added_demos = await ensure_demo_accounts(session)
        result = await session.execute(select(User).order_by(User.User_ID))
        users = list(result.scalars().all())

        fb_auth = None if args.dry_run else get_firebase_auth_module()
        if not args.dry_run and fb_auth is None:
            print(
                "ERROR: Firebase Admin SDK is not configured. "
                "Set FIREBASE_CREDENTIALS or FIREBASE_CREDENTIALS_JSON in backend/.env "
                "or pass --dry-run to preview.",
                file=sys.stderr,
            )
            return 1

        actions = sync_users_with_firebase(
            users,
            fb_auth,
            demo_password=args.demo_password,
            admin_password=args.admin_password,
            existing_password=args.existing_password,
            emit_reset_links=args.emit_reset_links,
            sync_claims=not args.no_claims,
            dry_run=args.dry_run,
        )

        if not args.dry_run:
            await session.commit()

    if added_demos:
        print(f"Seeded {added_demos} missing demo account(s) into PostgreSQL.")
    print(f"{'DRY RUN — ' if args.dry_run else ''}Processed {len(actions)} account(s):")
    for item in actions:
        print(
            f"  [{item.kind:8s}] #{item.user_id:<3d} {item.email:<34s} "
            f"action={item.action} uid={item.firebase_uid} ({item.note})"
        )
        if item.reset_link:
            print(f"             reset_link={item.reset_link}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Preview accounts without calling Firebase")
    parser.add_argument("--demo-password", default=settings.DEMO_USER_PASSWORD, help="Password for demo planner accounts")
    parser.add_argument("--admin-password", default=settings.ADMIN_PASSWORD, help="Password for admin@venflo.com")
    parser.add_argument("--existing-password", default=None, help="Optional initial password for existing non-demo accounts")
    parser.add_argument("--emit-reset-links", action="store_true", help="Generate password-reset links for existing accounts")
    parser.add_argument("--no-claims", action="store_true", help="Skip setting role/tier custom claims")
    args = parser.parse_args()
    return asyncio.run(_run(args))


if __name__ == "__main__":
    raise SystemExit(main())
