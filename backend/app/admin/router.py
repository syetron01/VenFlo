"""
Admin endpoints — user management, system logs, admin settings, rule versioning.
Prefix: /admin — all guarded with require_admin.
"""

import json
from datetime import datetime, timedelta, timezone
from uuid import uuid4
import anyio
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update, delete, or_
from typing import Literal
from app.models import User, SystemLog, FireCodeRule, FireCodeRuleVersion, FireCodeSourceVerification, FireCodeArticle
from app.auth.email_validation import validate_strict_email
from app.auth.middleware import (
    build_blocked_payload,
    get_current_user,
    get_firebase_auth_module,
    require_admin,
)
from app.auth.security import read_session
from app.config import settings
from app.gemini_usage import get_gemini_usage_summary, get_user_gemini_usage_summary
from app.notifications.service import notify_regulatory_update
from app.platform_health import run_platform_health_checks
from app.system_log import OPERATIONAL_MODULES, write_log
from app.realtime import rules_watchers
from database import AsyncSessionLocal, get_db

router = APIRouter(prefix="/admin", tags=["admin"])
_health_bearer = HTTPBearer(auto_error=False)


from app.compliance.custom_rules import BUILTIN_METRICS, CUSTOM_METRIC_MAP, CUSTOM_METRIC_REGISTRY
# ========================================================================
# ========================================================================
# SCHEMAS
# ========================================================================
class RuleCreateBody(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    section: str = Field(..., min_length=2, max_length=100)
    category: str = Field(..., min_length=2, max_length=100)
    metric: str
    value: float = Field(..., gt=0, le=999999, allow_inf_nan=False)
    compliance_level: Literal["mandatory", "advisory", "recommended"] = "mandatory"
    description: str | None = None
    occupancy_class: str | None = None


@router.get("/rules/metrics")
async def list_custom_rule_metrics(current_user: User = Depends(require_admin)):
    """Return measurable 2D metrics supported by the declarative compliance engine."""
    return CUSTOM_METRIC_REGISTRY


@router.post("/rules", status_code=201)
async def create_custom_rule(
    body: RuleCreateBody,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    spec = CUSTOM_METRIC_MAP.get(body.metric)
    if not spec:
        raise HTTPException(status_code=422, detail=f"Unsupported rule metric: {body.metric}")

    title = body.title.strip()
    section = body.section.strip()
    category = body.category.strip()
    if len(title) < 2 or len(section) < 2 or len(category) < 2:
        raise HTTPException(status_code=422, detail="Title, section, and category must each be at least 2 characters.")

    # FireCodeRule and FireCodeArticle enforce CHECK constraints for operators
    # ('>=', '<=', '=', '>', '<') and levels ('mandatory', 'recommended').
    db_operator = None if spec["operator"] == "info" else spec["operator"]
    db_compliance_level = (
        "recommended" if body.compliance_level in ("advisory", "recommended") else "mandatory"
    )
    desc_text = (body.description or spec["description"]).strip()

    rule = FireCodeRule(
        Frcode_Title=title,
        Frcode_Section=section,
        Frcode_Category=category,
        Frcode_Metric=body.metric,
        Frcode_Value=float(body.value),
        Frcode_Unit=spec["unit"],
        Frcode_Operator=db_operator,
        Frcode_Description=desc_text,
        Frcode_ComplianceLevel=db_compliance_level,
        Frcode_Version=1,
        Frcode_UpdatedBy=current_user.User_ID,
        Frcode_UpdatedAt=datetime.now(timezone.utc),
        Frcode_IsActive=True,
        Frcode_OccupancyClass=body.occupancy_class.strip() if body.occupancy_class and body.occupancy_class.strip() else None,
    )
    db.add(rule)
    await db.flush()
    db.add(FireCodeArticle(
        Frcode_ID=rule.Frcode_ID,
        FrcA_Chapter=rule.Frcode_Category,
        FrcA_Section=rule.Frcode_Section,
        FrcA_Title=rule.Frcode_Title,
        FrcA_PlainText=desc_text,
        FrcA_Compliance=db_compliance_level,
        FrcA_RuleTag="Checklist" if rule.Frcode_Metric == "Advisory_Checklist" else "Custom Rule",
        FrcA_Metric=None if rule.Frcode_Metric == "Advisory_Checklist" else rule.Frcode_Metric,
        FrcA_Why=desc_text,
        FrcA_HowChecked=(
            "Manual inspection item — VenFlo does not evaluate this automatically."
            if rule.Frcode_Metric == "Advisory_Checklist"
            else spec["description"]
        ),
        FrcA_Verification="confirmed" if db_compliance_level == "mandatory" else "design-rule",
        FrcA_Order=200,
    ))
    write_log(
        db,
        severity="warning",
        module="Fire Code Module",
        event=f"Custom fire code rule '{rule.Frcode_Title}' added ({rule.Frcode_Value} {rule.Frcode_Unit})",
        source=current_user.User_ID,
        detail=f"{rule.Frcode_Section} · {rule.Frcode_Metric}",
    )
    await notify_regulatory_update(
        db,
        [{
            "rule_id": rule.Frcode_ID,
            "title": rule.Frcode_Title,
            "unit": None if rule.Frcode_Metric == "Advisory_Checklist" else rule.Frcode_Unit,
            "old": None,
            "new": float(rule.Frcode_Value),
            "action": "added",
        }],
    )
    await db.commit()
    await db.refresh(rule)
    await rules_watchers.changed()
    return {
        "Frcode_ID": rule.Frcode_ID,
        "Frcode_Title": rule.Frcode_Title,
        "Frcode_Section": rule.Frcode_Section,
        "Frcode_Category": rule.Frcode_Category,
        "Frcode_Metric": rule.Frcode_Metric,
        "Frcode_CurrentValue": float(rule.Frcode_Value),
        "Frcode_Unit": rule.Frcode_Unit,
        "Frcode_Operator": rule.Frcode_Operator,
        "Frcode_Description": rule.Frcode_Description,
        "Frcode_ComplianceLevel": rule.Frcode_ComplianceLevel,
        "Frcode_Version": rule.Frcode_Version,
    }


@router.delete("/rules/{rule_id}", status_code=204)
async def deactivate_custom_rule(
    rule_id: int,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_ID == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")
    if rule.Frcode_Metric in BUILTIN_METRICS:
        raise HTTPException(status_code=400, detail="Core RA 9514 rules cannot be removed; edit their threshold instead.")

    rule.Frcode_IsActive = False
    rule.Frcode_UpdatedBy = current_user.User_ID
    rule.Frcode_UpdatedAt = datetime.now(timezone.utc)
    await db.execute(delete(FireCodeArticle).where(FireCodeArticle.Frcode_ID == rule_id))
    write_log(
        db,
        severity="warning",
        module="Fire Code Module",
        event=f"Custom fire code rule '{rule.Frcode_Title}' deactivated",
        source=current_user.User_ID,
    )
    await notify_regulatory_update(
        db,
        [{
            "rule_id": rule.Frcode_ID,
            "title": rule.Frcode_Title,
            "unit": rule.Frcode_Unit,
            "old": float(rule.Frcode_Value),
            "new": None,
            "action": "removed",
        }],
    )
    await db.commit()
    await rules_watchers.changed()


class RuleStatusBody(BaseModel):
    is_active: bool
    reason: str | None = Field(None, max_length=300)


@router.patch("/rules/{rule_id}/status")
async def set_rule_active_status(
    rule_id: int,
    body: RuleStatusBody,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Archive (soft-deactivate) or restore a Fire Code rule without deleting history."""
    result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_ID == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")

    if bool(rule.Frcode_IsActive) == body.is_active:
        return {
            "Frcode_ID": rule.Frcode_ID,
            "Frcode_Title": rule.Frcode_Title,
            "Frcode_Metric": rule.Frcode_Metric,
            "Frcode_IsActive": bool(rule.Frcode_IsActive),
            "Frcode_CurrentValue": float(rule.Frcode_Value),
            "Frcode_Version": rule.Frcode_Version,
        }

    reason = (body.reason or "").strip()
    if not body.is_active:
        if len(reason) < 5:
            raise HTTPException(
                status_code=422,
                detail="Provide a brief reason (at least 5 characters) when archiving a rule.",
            )
        if rule.Frcode_Metric == "Occupant_Load_Factor":
            remaining_res = await db.execute(
                select(func.count(FireCodeRule.Frcode_ID)).where(
                    FireCodeRule.Frcode_Metric == "Occupant_Load_Factor",
                    FireCodeRule.Frcode_IsActive == True,
                    FireCodeRule.Frcode_ID != rule_id,
                )
            )
            remaining = remaining_res.scalar() or 0
            if remaining < 1:
                raise HTTPException(
                    status_code=400,
                    detail="At least one Occupant Load Factor rule must remain active so occupancy classifications stay available.",
                )

        rule.Frcode_IsActive = False
        rule.Frcode_UpdatedBy = current_user.User_ID
        rule.Frcode_UpdatedAt = datetime.now(timezone.utc)
        write_log(
            db,
            severity="warning",
            module="Fire Code Module",
            event=f"Fire code rule '{rule.Frcode_Title}' archived",
            source=current_user.User_ID,
            detail=reason,
        )
        await notify_regulatory_update(
            db,
            [{
                "rule_id": rule.Frcode_ID,
                "title": rule.Frcode_Title,
                "unit": rule.Frcode_Unit,
                "old": float(rule.Frcode_Value),
                "new": None,
                "action": "archived",
            }],
        )
    else:
        rule.Frcode_IsActive = True
        rule.Frcode_UpdatedBy = current_user.User_ID
        rule.Frcode_UpdatedAt = datetime.now(timezone.utc)
        write_log(
            db,
            severity="warning",
            module="Fire Code Module",
            event=f"Fire code rule '{rule.Frcode_Title}' restored",
            source=current_user.User_ID,
            detail=reason or None,
        )
        await notify_regulatory_update(
            db,
            [{
                "rule_id": rule.Frcode_ID,
                "title": rule.Frcode_Title,
                "unit": rule.Frcode_Unit,
                "old": None,
                "new": float(rule.Frcode_Value),
                "action": "restored",
            }],
        )

    await db.commit()
    await db.refresh(rule)
    await rules_watchers.changed()
    return {
        "Frcode_ID": rule.Frcode_ID,
        "Frcode_Title": rule.Frcode_Title,
        "Frcode_Metric": rule.Frcode_Metric,
        "Frcode_IsActive": bool(rule.Frcode_IsActive),
        "Frcode_CurrentValue": float(rule.Frcode_Value),
        "Frcode_Version": rule.Frcode_Version,
    }


class RuleMetadataBody(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    section: str = Field(..., min_length=2, max_length=100)
    description: str | None = Field(None, max_length=2000)


@router.patch("/rules/{rule_id}/metadata")
async def update_rule_metadata(
    rule_id: int,
    body: RuleMetadataBody,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Update a rule's title, statutory section citation, and description.

    Keeps Frcode_Metric immutable so compliance engine calculations stay intact,
    and syncs linked FireCodeArticle rows so Planner references match.
    """
    result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_ID == rule_id))
    rule = result.scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")

    title = body.title.strip()
    section = body.section.strip()
    description = body.description.strip() if body.description and body.description.strip() else None
    if len(title) < 2 or len(section) < 2:
        raise HTTPException(status_code=422, detail="Title and RA 9514 section must each be at least 2 characters.")

    old_title = rule.Frcode_Title
    old_section = rule.Frcode_Section
    old_desc = rule.Frcode_Description
    if title == old_title and section == old_section and description == old_desc:
        return {
            "Frcode_ID": rule.Frcode_ID,
            "Frcode_Title": rule.Frcode_Title,
            "Frcode_Section": rule.Frcode_Section,
            "Frcode_Description": rule.Frcode_Description,
            "Frcode_Metric": rule.Frcode_Metric,
            "Frcode_CurrentValue": float(rule.Frcode_Value),
            "Frcode_Version": rule.Frcode_Version,
        }

    rule.Frcode_Title = title
    rule.Frcode_Section = section
    rule.Frcode_Description = description
    rule.Frcode_UpdatedBy = current_user.User_ID
    rule.Frcode_UpdatedAt = datetime.now(timezone.utc)

    article_values = {"FrcA_Title": title, "FrcA_Section": section}
    if description is not None:
        article_values["FrcA_PlainText"] = description
    await db.execute(
        update(FireCodeArticle)
        .where(FireCodeArticle.Frcode_ID == rule_id)
        .values(**article_values)
    )

    write_log(
        db,
        severity="info",
        module="Fire Code Module",
        event=f"Fire code rule details updated: '{title}'",
        source=current_user.User_ID,
        detail=f"{old_title} ({old_section}) → {title} ({section})",
    )
    await db.commit()
    await db.refresh(rule)
    await rules_watchers.changed()
    return {
        "Frcode_ID": rule.Frcode_ID,
        "Frcode_Title": rule.Frcode_Title,
        "Frcode_Section": rule.Frcode_Section,
        "Frcode_Description": rule.Frcode_Description,
        "Frcode_Metric": rule.Frcode_Metric,
        "Frcode_CurrentValue": float(rule.Frcode_Value),
        "Frcode_Version": rule.Frcode_Version,
    }


class AdminUserUpdate(BaseModel):
    User_Status: Literal["active", "blocked", "flagged"] | None = None
    User_Type: Literal["planner", "admin"] | None = None
    User_Tier: Literal["free", "premium"] | None = None
    block_reason: str | None = None
    block_duration_hours: int | None = None
    block_notes: str | None = None
    unblock_reason: str | None = None


class AdminUserCreate(BaseModel):
    first_name: str
    last_name: str
    email: EmailStr
    role: Literal["planner", "admin"] = "planner"

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: EmailStr) -> str:
        return validate_strict_email(str(value))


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
    if user.User_ID == current_user.User_ID:
        if body.User_Status in ("blocked", "flagged"):
            raise HTTPException(status_code=400, detail="You cannot block or flag your own account.")
        if body.User_Type is not None and body.User_Type != "admin":
            raise HTTPException(status_code=400, detail="You cannot demote your own admin account.")
    just_blocked = False
    if body.User_Status is not None and body.User_Status != user.User_Status:
        old_status = user.User_Status
        user.User_Status = body.User_Status
        verb = {"active": "marked active", "blocked": "blocked", "flagged": "flagged"}.get(
            body.User_Status, f"set to {body.User_Status}")

        detail_parts = [f"Status {old_status} → {body.User_Status}"]
        if body.User_Status == "blocked":
            just_blocked = True
            now_utc = datetime.now(timezone.utc)
            user.User_BlockReason = (body.block_reason or "").strip()[:500] or "Suspended by an administrator."
            user.User_BlockNotes = (body.block_notes or "").strip()[:1000] or None
            user.User_BlockedAt = now_utc
            user.User_BlockedBy = current_user.User_ID
            if body.block_duration_hours is not None and body.block_duration_hours > 0:
                user.User_BlockedUntil = now_utc + timedelta(hours=int(body.block_duration_hours))
                detail_parts.append(f"Duration: {int(body.block_duration_hours)}h")
            else:
                user.User_BlockedUntil = None
                detail_parts.append("Duration: Permanent")
            detail_parts.append(f"Reason: {user.User_BlockReason}")
        elif body.User_Status == "active":
            from app.moderation.service import clear_active_strikes

            user.User_BlockReason = None
            user.User_BlockNotes = None
            user.User_BlockedAt = None
            user.User_BlockedUntil = None
            user.User_BlockedBy = None
            cleared_count = await clear_active_strikes(db, user.User_ID, cleared_by=current_user.User_ID)
            if cleared_count:
                detail_parts.append(f"Cleared {cleared_count} active strike(s)")
            if body.unblock_reason and body.unblock_reason.strip():
                detail_parts.append(f"Note: {body.unblock_reason.strip()[:500]}")

        write_log(db, severity="warning" if body.User_Status in ("blocked", "flagged") else "info",
                  module="Manage Accounts", event=f"Account {verb} — '{user.User_Email}'",
                  source=current_user.User_ID, subject=user.User_ID,
                  detail=" · ".join(detail_parts))
        fb_auth = get_firebase_auth_module()
        if fb_auth is not None:
            def _sync_fb_status(uid: str, is_blocked: bool) -> None:
                if is_blocked:
                    # Revoke active refresh tokens without setting disabled=True so
                    # the backend's /auth/login can still return full suspension details
                    # (reason, duration, notes) and auto-expire timed blocks.
                    fb_auth.revoke_refresh_tokens(uid)
                else:
                    fb_auth.update_user(uid, disabled=False)

            try:
                await anyio.to_thread.run_sync(
                    _sync_fb_status, user.User_FirebaseUID, body.User_Status == "blocked"
                )
            except Exception:
                # Best-effort sync: DB status remains authoritative if the Firebase user is not provisioned yet.
                pass
    if body.User_Type is not None and body.User_Type != user.User_Type:
        old_type = user.User_Type
        user.User_Type = body.User_Type
        write_log(db, severity="info", module="Manage Accounts",
                  event=f"Role changed for '{user.User_Email}' to {body.User_Type}",
                  source=current_user.User_ID, subject=user.User_ID,
                  detail=f"Role {old_type} → {body.User_Type}")
    if body.User_Tier is not None and body.User_Tier != user.User_Tier:
        old_tier = user.User_Tier
        user.User_Tier = body.User_Tier
        # Until billing exists, an administrator is the only way into Premium
        # besides the development self-service endpoint.
        write_log(db, severity="info", module="Manage Accounts",
                  event=f"Tier changed for '{user.User_Email}' to {body.User_Tier}",
                  source=current_user.User_ID, subject=user.User_ID,
                  detail=f"Tier {old_tier} → {body.User_Tier}")
    await db.commit()
    await db.refresh(user)
    if just_blocked:
        await rules_watchers.notify_account_blocked(user.User_ID, build_blocked_payload(user))
    return _user_to_response(user)


def _provision_firebase_uid(email: str, first_name: str, last_name: str) -> str:
    """Create or look up the Firebase Auth user when Firebase Admin SDK is configured."""
    fb_auth = get_firebase_auth_module()
    if fb_auth is None:
        return f"invite-{uuid4().hex[:12]}"
    try:
        return fb_auth.get_user_by_email(str(email)).uid
    except Exception:
        fb_user = fb_auth.create_user(
            email=str(email),
            display_name=f"{first_name} {last_name}".strip(),
            email_verified=False,
        )
        return fb_user.uid


@router.post("/users", status_code=201)
async def create_user(
    body: AdminUserCreate,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    normalized_email = str(body.email).strip().lower()
    existing = await db.execute(select(User).where(func.lower(User.User_Email) == normalized_email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    firebase_uid = await anyio.to_thread.run_sync(
        _provision_firebase_uid, normalized_email, body.first_name, body.last_name
    )
    user = User(
        User_FirebaseUID=firebase_uid,
        User_FirstName=body.first_name.strip(),
        User_LastName=body.last_name.strip(),
        User_Email=normalized_email,
        User_Type=body.role,
        User_Tier="free",
        User_Status="active",
        User_Preferences={},
    )
    db.add(user)
    # Flush so the new row has an ID the log can point at as its subject.
    await db.flush()
    write_log(db, severity="info", module="Manage Accounts",
              event=f"Account created for '{user.User_Email}' ({body.role})",
              source=current_user.User_ID, subject=user.User_ID)
    await db.commit()
    await db.refresh(user)
    return _user_to_response(user)


@router.get("/users/{user_id}/strikes")
async def get_user_strikes(
    user_id: int,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Return moderation strike history and active strike count for a user."""
    from app.moderation.service import count_active_strikes, list_user_strikes

    exists = await db.execute(select(User.User_ID).where(User.User_ID == user_id))
    if exists.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="User not found")
    strikes = await list_user_strikes(db, user_id)
    active_count = await count_active_strikes(db, user_id)
    return {"user_id": user_id, "active_strikes": active_count, "strikes": strikes}


# ========================================================================
# SYSTEM LOGS
# ========================================================================
@router.get("/logs")
async def list_logs(
    severity: str | None = Query(None),
    module: str | None = Query(None),
    date_range: str | None = Query(None, alias="dateRange"),
    user_id: int | None = Query(None, alias="userId"),
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    query = select(SystemLog)
    if severity:
        query = query.where(SystemLog.SysLog_Severity == severity)
    if module:
        query = query.where(SystemLog.SysLog_Module == module)
    if user_id is not None:
        # Everything about this account: actions it took, plus actions other
        # accounts (administrators) took on it.
        query = query.where(or_(
            SystemLog.SysLog_Source == user_id,
            SystemLog.SysLog_Subject == user_id,
        ))
    else:
        # System Logs console: operational events only (routine planner activity
        # stays in Manage Accounts -> Audit Trail).
        query = (
            query.where(or_(
                SystemLog.SysLog_Module.in_(OPERATIONAL_MODULES),
                SystemLog.SysLog_Severity.in_(("error", "critical")),
            ))
            .where(SystemLog.SysLog_Event != "Safety rule set version acknowledged")
            .where(SystemLog.SysLog_Event != "Regulatory update applied")
            .where(~SystemLog.SysLog_Event.like("Role changed for %"))
            .where(~SystemLog.SysLog_Event.like("Tier changed for %"))
        )
    now_utc = datetime.now(timezone.utc)
    if date_range == "today":
        query = query.where(SystemLog.SysLog_Timestamp >= now_utc.replace(hour=0, minute=0, second=0, microsecond=0))
    elif date_range == "7d":
        query = query.where(SystemLog.SysLog_Timestamp >= now_utc - timedelta(days=7))
    elif date_range == "30d":
        query = query.where(SystemLog.SysLog_Timestamp >= now_utc - timedelta(days=30))
    result = await db.execute(query.order_by(SystemLog.SysLog_Timestamp.desc()).limit(200))
    logs = result.scalars().all()
    return [_log_to_response(l) for l in logs]


@router.post("/logs")
async def create_log_entry(
    severity: str,
    module: str,
    event: str,
    detail: str | None = None,
    ip: str | None = None,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Write a system log entry (called by admin actions)."""
    write_log(db, severity=severity, module=module, event=event,
              source=current_user.User_ID, detail=detail, ip=ip)
    await db.commit()
    return {"detail": "Log entry written."}


@router.post("/logs/flush")
async def flush_logs(
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(delete(SystemLog))
    write_log(
        db,
        severity="warning",
        module="System Logs",
        event="System logs flushed",
        source=current_user.User_ID,
        detail="Cleared all prior system log records",
    )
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
    "geminiDailyRequestLimit": settings.GEMINI_DAILY_REQUEST_LIMIT,
    "geminiMonthlyTokenLimit": settings.GEMINI_MONTHLY_TOKEN_LIMIT,
}

# In-memory settings store — NOT persisted. Resets on restart and is not shared
# across worker processes; move to a settings table before relying on it.
_admin_settings_store = {**_DEFAULT_ADMIN_SETTINGS}


def get_maintenance_mode() -> bool:
    return bool(_admin_settings_store.get("maintenanceMode", False))


@router.get("/settings")
async def get_admin_settings(current_user: User = Depends(require_admin)):
    return _admin_settings_store


@router.put("/settings")
async def update_admin_settings(
    body: AdminSettingsBody,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    _admin_settings_store.update(body.settings)
    changed_keys = ", ".join(sorted(body.settings.keys())) if body.settings else "none"
    write_log(
        db,
        severity="info",
        module="Admin Settings",
        event="Admin settings updated",
        source=current_user.User_ID,
        detail=f"Keys: {changed_keys}",
    )
    await db.commit()
    return _admin_settings_store


# ========================================================================
# PLATFORM HEALTH (admin diagnostics)
# ========================================================================
async def _require_admin_for_health(
    credentials: HTTPAuthorizationCredentials | None = Depends(_health_bearer),
) -> int:
    """Verify admin access for /admin/health without requiring PostgreSQL.

    Signed 2FA admin session JWTs are verified in memory so /admin/health can
    still return a structured report (with Database=unavailable) when the
    database itself is unreachable.
    """
    if credentials is None or not credentials.credentials:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    session_uid = read_session(credentials.credentials)
    if session_uid is not None:
        return session_uid
    async with AsyncSessionLocal() as db:
        user = await get_current_user(credentials=credentials, db=db)
        await require_admin(current_user=user)
        return user.User_ID


@router.get("/health")
async def platform_health(
    response: Response,
    _admin_id: int = Depends(_require_admin_for_health),
):
    """Detailed, read-only platform health for the System Command Center.

    Admin-only — the public `/health` endpoint remains a bare liveness check.
    Always returns 200 with a `status` field so the diagnostics UI can render
    degraded/unavailable results instead of treating them as request errors.
    """
    response.headers["Cache-Control"] = "no-store"
    async with AsyncSessionLocal() as db:
        return await run_platform_health_checks(db)


@router.get("/users/{user_id}/gemini-usage")
async def user_gemini_usage(
    user_id: int,
    response: Response,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Return Gemini API consumption for a single account (for the Audit Trail)."""
    response.headers["Cache-Control"] = "no-store"
    return await get_user_gemini_usage_summary(db, user_id)


@router.get("/gemini-usage")
async def gemini_usage(
    response: Response,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Return Gemini API consumed requests/tokens and optional remaining quota."""
    response.headers["Cache-Control"] = "no-store"
    daily_limit = _admin_settings_store.get("geminiDailyRequestLimit")
    if daily_limit is None:
        daily_limit = settings.GEMINI_DAILY_REQUEST_LIMIT
    monthly_limit = _admin_settings_store.get("geminiMonthlyTokenLimit")
    if monthly_limit is None:
        monthly_limit = settings.GEMINI_MONTHLY_TOKEN_LIMIT
    return await get_gemini_usage_summary(
        db,
        daily_request_limit=daily_limit,
        monthly_token_limit=monthly_limit,
    )


# ========================================================================
# FIRE CODE RULE VERSIONING (commit / rollback)
# ========================================================================
class RuleCommitBody(BaseModel):
    new_value: float = Field(..., gt=0, allow_inf_nan=False)


class RuleUpdateItem(BaseModel):
    rule_id: int
    new_value: float = Field(..., gt=0, allow_inf_nan=False)


class RulesBulkCommitBody(BaseModel):
    updates: list[RuleUpdateItem]


async def _apply_rule_commit(db, rule, new_value, actor):
    """Archive the current value and move the rule to the new one.

    Shared by the single-rule and bulk endpoints so both leave identical
    history rows and system logs. The caller owns the transaction.
    """
    db.add(FireCodeRuleVersion(
        Frcode_ID=rule.Frcode_ID,
        FrcV_Version=rule.Frcode_Version,
        FrcV_Value=rule.Frcode_Value,
        FrcV_UpdatedBy=actor.User_ID,
    ))
    rule.Frcode_Value = new_value
    rule.Frcode_Version += 1
    rule.Frcode_UpdatedBy = actor.User_ID
    rule.Frcode_UpdatedAt = datetime.now(timezone.utc)
    prev_val = float(rule.Frcode_Value) if rule.Frcode_Value is not None else None
    write_log(db, severity="warning", module="Fire Code Module",
              event=f"Fire code rule '{rule.Frcode_Title}' committed to v{rule.Frcode_Version} ({new_value})",
              source=actor.User_ID,
              detail=f"Section: {rule.Frcode_Section or 'RA 9514'} · New value: {new_value} {rule.Frcode_Unit or ''}".strip())


@router.put("/rules")
async def commit_rules(
    body: RulesBulkCommitBody,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Commit one or more rule changes atomically and notify every active user.

    The Admin UI stages several edits and commits them together; a partial
    commit would leave a ruleset nobody chose, so every update lands in one
    transaction. Each recipient gets a regulatory notification — planners to
    apply it to their projects, administrators to review the rules they now
    enforce.
    """
    if not body.updates:
        raise HTTPException(status_code=400, detail="No rule updates supplied")

    ids = [u.rule_id for u in body.updates]
    result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_ID.in_(ids)))
    rules_by_id = {r.Frcode_ID: r for r in result.scalars().all()}
    missing = [i for i in ids if i not in rules_by_id]
    if missing:
        raise HTTPException(status_code=404, detail=f"Rule(s) not found: {missing}")

    committed, changes = [], []
    for update in body.updates:
        rule = rules_by_id[update.rule_id]
        changes.append({
            "rule_id": rule.Frcode_ID,
            "title": rule.Frcode_Title,
            "unit": rule.Frcode_Unit,
            "old": float(rule.Frcode_Value),
            "new": float(update.new_value),
        })
        await _apply_rule_commit(db, rule, update.new_value, current_user)
        committed.append({
            "Frcode_ID": rule.Frcode_ID,
            "Frcode_Version": rule.Frcode_Version,
            "Frcode_Value": float(rule.Frcode_Value),
        })

    notified = await notify_regulatory_update(db, changes)
    await db.commit()
    await rules_watchers.changed()
    return {"rules": committed, "changes": changes, "notified": notified}


class RuleVerificationBody(BaseModel):
    status: Literal["verified", "outdated"] | None = None
    edition: str | None = None
    review_interval_days: int | None = None
    note: str | None = None


def _verification_to_response(ver: FireCodeSourceVerification) -> dict:
    from app.platform_health import evaluate_source_verification

    effective_status, warning = evaluate_source_verification(
        ver.FrcSrc_Status,
        ver.FrcSrc_LastVerifiedAt,
        ver.FrcSrc_ReviewIntervalDays or 90,
    )
    return {
        "edition": ver.FrcSrc_Edition,
        "url": ver.FrcSrc_Url,
        "lastVerifiedAt": ver.FrcSrc_LastVerifiedAt.isoformat() if ver.FrcSrc_LastVerifiedAt else None,
        "verifiedBy": ver.FrcSrc_VerifiedBy,
        "reviewIntervalDays": ver.FrcSrc_ReviewIntervalDays,
        "status": ver.FrcSrc_Status,
        "effectiveStatus": effective_status,
        "warning": warning,
        "note": ver.FrcSrc_Note,
    }


@router.get("/rules/verification")
async def get_rule_verification(
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(FireCodeSourceVerification).where(FireCodeSourceVerification.FrcSrc_ID == 1)
    )
    ver = result.scalar_one_or_none()
    if ver is None:
        ver = FireCodeSourceVerification(
            FrcSrc_ID=1,
            FrcSrc_Edition="RA 9514 — 2019 RIRR",
            FrcSrc_Url="https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/",
            FrcSrc_LastVerifiedAt=datetime.now(timezone.utc),
            FrcSrc_ReviewIntervalDays=90,
            FrcSrc_Status="verified",
        )
        db.add(ver)
        await db.commit()
        await db.refresh(ver)
    return _verification_to_response(ver)


@router.put("/rules/verification")
async def update_rule_verification(
    body: RuleVerificationBody,
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(FireCodeSourceVerification).where(FireCodeSourceVerification.FrcSrc_ID == 1)
    )
    ver = result.scalar_one_or_none()
    if ver is None:
        ver = FireCodeSourceVerification(FrcSrc_ID=1)
        db.add(ver)

    if body.status is not None:
        ver.FrcSrc_Status = body.status
    elif ver.FrcSrc_Status is None:
        ver.FrcSrc_Status = "verified"

    if body.edition is not None and body.edition.strip():
        ver.FrcSrc_Edition = body.edition.strip()[:120]
    if body.review_interval_days is not None:
        ver.FrcSrc_ReviewIntervalDays = max(1, min(365, int(body.review_interval_days)))
    if body.note is not None:
        ver.FrcSrc_Note = body.note.strip() if body.note.strip() else None

    if body.status == "verified":
        ver.FrcSrc_LastVerifiedAt = datetime.now(timezone.utc)
        ver.FrcSrc_VerifiedBy = current_user.User_ID
        await db.execute(
            update(FireCodeArticle)
            .where(FireCodeArticle.FrcA_Verification.in_(("partial", "unverified", "design-rule")))
            .values(FrcA_Verification="confirmed")
        )
        write_log(
            db,
            severity="info",
            module="Fire Code Module",
            event=f"Fire code rules verified against BFP ({ver.FrcSrc_Edition})",
            source=current_user.User_ID,
            detail=f"Reminder every {ver.FrcSrc_ReviewIntervalDays} days",
        )
    elif body.status == "outdated":
        await db.execute(
            update(FireCodeArticle)
            .where(FireCodeArticle.FrcA_Verification != "reference")
            .values(FrcA_Verification="unverified")
        )
        write_log(
            db,
            severity="warning",
            module="Fire Code Module",
            event="Fire code rules flagged outdated against BFP",
            source=current_user.User_ID,
            detail=ver.FrcSrc_Note,
        )
    elif body.review_interval_days is not None:
        write_log(
            db,
            severity="info",
            module="Fire Code Module",
            event=f"BFP verification reminder set to {ver.FrcSrc_ReviewIntervalDays} days",
            source=current_user.User_ID,
        )

    await db.commit()
    await db.refresh(ver)
    return _verification_to_response(ver)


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

    await _apply_rule_commit(db, rule, body.new_value, current_user)
    await db.commit()
    await db.refresh(rule)
    # Tell every planner looking at a compliance screen that the ruleset moved.
    await rules_watchers.changed()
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

    write_log(db, severity="warning", module="Fire Code Module",
              event=f"Fire code rule '{rule.Frcode_Title}' rolled back to v{latest.FrcV_Version}",
              source=current_user.User_ID,
              detail=f"Section: {rule.Frcode_Section or 'RA 9514'} · Restored value: {float(latest.FrcV_Value)} {rule.Frcode_Unit or ''}".strip())
    await db.commit()
    await db.refresh(rule)
    # A rollback moves thresholds too, so watchers must hear about it.
    await rules_watchers.changed()
    return {
        "Frcode_ID": rule.Frcode_ID,
        "Frcode_Version": rule.Frcode_Version,
        "Frcode_Value": float(rule.Frcode_Value),
    }


@router.get("/rules/history")
async def all_rules_history(
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Return real archived rule versions across all Fire Code rules."""
    result = await db.execute(
        select(FireCodeRuleVersion, FireCodeRule, User)
        .join(FireCodeRule, FireCodeRuleVersion.Frcode_ID == FireCodeRule.Frcode_ID)
        .outerjoin(User, FireCodeRuleVersion.FrcV_UpdatedBy == User.User_ID)
        .order_by(FireCodeRuleVersion.FrcV_UpdatedAt.desc(), FireCodeRuleVersion.FrcV_ID.desc())
        .limit(100)
    )
    rows = []
    for v, rule, editor in result.all():
        editor_name = (
            "System Admin"
            if not editor or editor.User_Type == "admin"
            else f"{editor.User_FirstName} {editor.User_LastName}".strip()
        )
        rows.append({
            "FrcV_ID": v.FrcV_ID,
            "Frcode_ID": rule.Frcode_ID,
            "Frcode_Title": rule.Frcode_Title,
            "Frcode_Unit": rule.Frcode_Unit,
            "FrcV_Version": v.FrcV_Version,
            "FrcV_Value": float(v.FrcV_Value),
            "FrcV_UpdatedBy": v.FrcV_UpdatedBy,
            "FrcV_EditorName": editor_name,
            "FrcV_UpdatedAt": v.FrcV_UpdatedAt.isoformat() if v.FrcV_UpdatedAt else None,
        })
    return rows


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
            "FrcV_UpdatedBy": v.FrcV_UpdatedBy,
            "FrcV_UpdatedAt": v.FrcV_UpdatedAt.isoformat() if v.FrcV_UpdatedAt else None,
        }
        for v in versions
    ]


# ========================================================================
# HELPERS
# ========================================================================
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
        "User_BlockReason": getattr(u, "User_BlockReason", None),
        "User_BlockNotes": getattr(u, "User_BlockNotes", None),
        "User_BlockedAt": u.User_BlockedAt.isoformat() if getattr(u, "User_BlockedAt", None) else None,
        "User_BlockedUntil": u.User_BlockedUntil.isoformat() if getattr(u, "User_BlockedUntil", None) else None,
        "User_TermsVersion": getattr(u, "User_TermsVersion", None),
        "User_TermsAcceptedAt": u.User_TermsAcceptedAt.isoformat() if getattr(u, "User_TermsAcceptedAt", None) else None,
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
        "SysLog_Subject": l.SysLog_Subject,
        "SysLog_IPAddress": l.SysLog_IPAddress,
        "SysLog_Timestamp": l.SysLog_Timestamp.isoformat() if l.SysLog_Timestamp else None,
    }
