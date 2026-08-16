"""
Admin endpoints — user management, system logs, admin settings, rule versioning.
Prefix: /admin — all guarded with require_admin.
"""

import json
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update, delete
from app.models import User, SystemLog, FireCodeRule, FireCodeRuleVersion
from app.auth.middleware import get_current_user, require_admin
from database import get_db

router = APIRouter(prefix="/admin", tags=["admin"])


# ========================================================================
# SCHEMAS
# ========================================================================
class AdminUserUpdate(BaseModel):
    User_Status: str | None = None   # active | blocked | flagged
    User_Type: str | None = None     # planner | admin
    User_Tier: str | None = None     # free | premium


class AdminUserCreate(BaseModel):
    first_name: str
    last_name: str
    email: EmailStr
    role: str = "planner"            # planner | admin


class AdminSettingsBody(BaseModel):
    settings: dict


# ========================================================================
# USER MANAGEMENT
# ========================================================================
@router.get("/users")
async def list_users(
    search: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    query = select(User)
    if search:
        q = f"%{search}%"
        query = query.where(
            (User.User_FirstName.ilike(q)) |
            (User.User_LastName.ilike(q)) |
            (User.User_Email.ilike(q))
        )
    if status_filter:
        query = query.where(User.User_Status == status_filter)
    result = await db.execute(query.order_by(User.User_CreatedAt.desc()))
    users = result.scalars().all()
    return [_user_to_response(u) for u in users]


@router.patch("/users/{user_id}")
async def update_user(
    user_id: int,
    body: AdminUserUpdate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.User_ID == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if body.User_Status is not None:
        user.User_Status = body.User_Status
        await _write_log(db, "warning", "Manage Accounts",
                         f"User account '{user.User_Email}' {body.User_Status}",
                         current_user.User_ID)
    if body.User_Type is not None:
        user.User_Type = body.User_Type
        await _write_log(db, "info", "Manage Accounts",
                         f"Role changed for '{user.User_Email}' to {body.User_Type}",
                         current_user.User_ID)
    if body.User_Tier is not None:
        user.User_Tier = body.User_Tier
    await db.commit()
    await db.refresh(user)
    return _user_to_response(user)


@router.post("/users", status_code=201)
async def create_user(
    body: AdminUserCreate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.execute(select(User).where(User.User_Email == str(body.email)))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    user = User(
        User_FirebaseUID=f"invite-{int(datetime.now().timestamp())}",
        User_FirstName=body.first_name,
        User_LastName=body.last_name,
        User_Email=str(body.email),
        User_Type=body.role,
        User_Tier="free",
        User_Status="active",
        User_Preferences="{}",
        User_EngineConfig="{}",
    )
    db.add(user)
    await _write_log(db, "info", "Manage Accounts",
                     f"Account created for '{user.User_Email}' ({body.role})",
                     current_user.User_ID)
    await db.commit()
    await db.refresh(user)
    return _user_to_response(user)


# ========================================================================
# SYSTEM LOGS
# ========================================================================
@router.get("/logs")
async def list_logs(
    severity: str | None = Query(None),
    module: str | None = Query(None),
    date_range: str | None = Query(None, alias="dateRange"),
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    query = select(SystemLog)
    if severity:
        query = query.where(SystemLog.SysLog_Severity == severity)
    if module:
        query = query.where(SystemLog.SysLog_Module == module)
    if date_range == "today":
        query = query.where(SystemLog.SysLog_Timestamp >= datetime.now().replace(hour=0, minute=0, second=0))
    elif date_range == "7d":
        query = query.where(SystemLog.SysLog_Timestamp >= datetime.now() - timedelta(days=7))
    elif date_range == "30d":
        query = query.where(SystemLog.SysLog_Timestamp >= datetime.now() - timedelta(days=30))
    result = await db.execute(query.order_by(SystemLog.SysLog_Timestamp.desc()).limit(200))
    logs = result.scalars().all()
    return [_log_to_response(l) for l in logs]


@router.post("/logs")
async def write_log(
    severity: str,
    module: str,
    event: str,
    detail: str | None = None,
    ip: str | None = None,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Write a system log entry (called by admin actions)."""
    log = SystemLog(
        SysLog_Severity=severity,
        SysLog_Module=module,
        SysLog_Event=event,
        SysLog_Detail=detail,
        SysLog_Source=current_user.User_ID,
        SysLog_IPAddress=ip,
    )
    db.add(log)
    await db.commit()
    return _log_to_response(log)


@router.post("/logs/flush")
async def flush_logs(
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(delete(SystemLog))
    await db.commit()
    return {"detail": "All system logs flushed."}


# ========================================================================
# ADMIN SETTINGS
# ========================================================================
# `engineHealth` and `backup` used to live here as static literals and were
# served as live system state — including a permanent "egressPath: degraded"
# alarm and a fixed backup timestamp. There is no health probe and no backup
# system behind them, so they have been removed rather than left to imply
# monitoring that does not exist. `mandatory2FA` is likewise gone: no 2FA is
# implemented anywhere, and advertising the toggle overstated the system's
# security posture.
_DEFAULT_ADMIN_SETTINGS = {
    "measurementUnits": "metric",
    "timezone": "Asia/Manila",
    "exportFormat": "PDF",
    "sessionTimeout": 30,
    "maintenanceMode": False,
    "constraintViolationAlerts": True,
    "ipAllowlisting": False,
    "alertThreshold": {"severity": "critical", "count": 5, "window": "Per hour", "notify": "Email + In-app"},
}

# In-memory settings store — NOT persisted. Resets on restart and is not shared
# across worker processes; move to a settings table before relying on it.
_admin_settings_store = {**_DEFAULT_ADMIN_SETTINGS}


@router.get("/settings")
async def get_admin_settings(current_user: User = Depends(require_admin)):
    return _admin_settings_store


@router.put("/settings")
async def update_admin_settings(
    body: AdminSettingsBody,
    current_user: User = Depends(require_admin),
):
    _admin_settings_store.update(body.settings)
    return _admin_settings_store


# ========================================================================
# FIRE CODE RULE VERSIONING (commit / rollback)
# ========================================================================
class RuleCommitBody(BaseModel):
    new_value: float


@router.put("/rules/{rule_id}")
async def commit_rule(
    rule_id: int,
    body: RuleCommitBody,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_ID == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")

    # Archive current version before bumping
    archive = FireCodeRuleVersion(
        Frcode_ID=rule.Frcode_ID,
        FrcV_Version=rule.Frcode_Version,
        FrcV_Value=rule.Frcode_Value,
        FrcV_UpdatedBy=current_user.User_ID,
    )
    db.add(archive)

    rule.Frcode_Value = body.new_value
    rule.Frcode_Version += 1
    rule.Frcode_UpdatedBy = current_user.User_ID
    rule.Frcode_UpdatedAt = datetime.now(timezone.utc)

    await _write_log(db, "warning", "Fire Code Module",
                     f"Fire code rule '{rule.Frcode_Title}' committed to v{rule.Frcode_Version} ({body.new_value})",
                     current_user.User_ID)
    await db.commit()
    await db.refresh(rule)
    return {
        "Frcode_ID": rule.Frcode_ID,
        "Frcode_Version": rule.Frcode_Version,
        "Frcode_Value": float(rule.Frcode_Value),
    }


@router.post("/rules/{rule_id}/rollback")
async def rollback_rule(
    rule_id: int,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_ID == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")

    # Find the most recent archived version
    hist = await db.execute(
        select(FireCodeRuleVersion)
        .where(FireCodeRuleVersion.Frcode_ID == rule_id)
        .order_by(FireCodeRuleVersion.FrcV_Version.desc())
        .limit(1)
    )
    latest = hist.scalar_one_or_none()
    if not latest:
        raise HTTPException(status_code=400, detail="No previous version to roll back to")

    rule.Frcode_Value = latest.FrcV_Value
    rule.Frcode_Version = latest.FrcV_Version
    rule.Frcode_UpdatedBy = current_user.User_ID
    rule.Frcode_UpdatedAt = datetime.now(timezone.utc)

    # Remove the archived row we just restored from
    await db.delete(latest)

    await _write_log(db, "warning", "Fire Code Module",
                     f"Fire code rule '{rule.Frcode_Title}' rolled back to v{latest.FrcV_Version}",
                     current_user.User_ID)
    await db.commit()
    await db.refresh(rule)
    return {
        "Frcode_ID": rule.Frcode_ID,
        "Frcode_Version": rule.Frcode_Version,
        "Frcode_Value": float(rule.Frcode_Value),
    }


@router.get("/rules/{rule_id}/history")
async def rule_history(
    rule_id: int,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(FireCodeRuleVersion)
        .where(FireCodeRuleVersion.Frcode_ID == rule_id)
        .order_by(FireCodeRuleVersion.FrcV_Version.desc())
    )
    versions = result.scalars().all()
    return [
        {
            "FrcV_Version": v.FrcV_Version,
            "FrcV_Value": float(v.FrcV_Value),
            "FrcV_UpdatedAt": v.FrcV_UpdatedAt.isoformat() if v.FrcV_UpdatedAt else None,
        }
        for v in versions
    ]


# ========================================================================
# HELPERS
# ========================================================================
async def _write_log(db: AsyncSession, severity: str, module: str, event: str, source_user_id: int | None, detail: str | None = None):
    log = SystemLog(
        SysLog_Severity=severity,
        SysLog_Module=module,
        SysLog_Event=event,
        SysLog_Detail=detail,
        SysLog_Source=source_user_id,
    )
    db.add(log)


def _user_to_response(u: User) -> dict:
    return {
        "User_ID": u.User_ID,
        "User_FirebaseUID": u.User_FirebaseUID,
        "User_FirstName": u.User_FirstName,
        "User_LastName": u.User_LastName,
        "User_Email": u.User_Email,
        "User_Type": u.User_Type,
        "User_Tier": u.User_Tier,
        "User_Company": u.User_Company,
        "User_Status": u.User_Status,
        "User_2FAEnabled": u.User_2FAEnabled,
        "User_Avatar": u.User_Avatar,
        "User_CreatedAt": u.User_CreatedAt.isoformat() if u.User_CreatedAt else None,
        "User_LastLogin": u.User_LastLogin.isoformat() if u.User_LastLogin else None,
    }


def _log_to_response(l: SystemLog) -> dict:
    return {
        "SysLog_ID": l.SysLog_ID,
        "SysLog_Severity": l.SysLog_Severity,
        "SysLog_Module": l.SysLog_Module,
        "SysLog_Event": l.SysLog_Event,
        "SysLog_Detail": l.SysLog_Detail,
        "SysLog_Source": l.SysLog_Source,
        "SysLog_IPAddress": l.SysLog_IPAddress,
        "SysLog_Timestamp": l.SysLog_Timestamp.isoformat() if l.SysLog_Timestamp else None,
    }
