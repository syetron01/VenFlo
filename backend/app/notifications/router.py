"""
Notification endpoints — list, mark read, apply regulatory updates, delete.
Prefix: /notifications
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import delete, select, update
from app.models import User, Notification, Project
from app.schemas import NotificationOut
from app.auth.middleware import get_current_user
from app.notifications.service import compact_duplicate_notifications, notify_critical_layout
from app.ownership import get_owned_project
from app.system_log import write_log
from database import get_db

logger = logging.getLogger("notifications")

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationOut])
async def list_notifications(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    removed = await compact_duplicate_notifications(db, current_user.User_ID)
    if removed:
        await db.commit()
    result = await db.execute(
        select(Notification)
        .where(Notification.User_ID == current_user.User_ID)
        .order_by(Notification.Notif_CreatedAt.desc(), Notification.Notif_ID.desc())
        .offset(offset)
        .limit(limit)
    )
    return [_notif_to_response(n) for n in result.scalars().all()]


@router.patch("/{notif_id}/read", response_model=NotificationOut)
async def mark_read(
    notif_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Notification).where(
            Notification.Notif_ID == notif_id,
            Notification.User_ID == current_user.User_ID,
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    was_unread = not notif.Notif_ReadFlag
    notif.Notif_ReadFlag = True
    # Acknowledging a regulatory update is a state change on the account, so
    # it belongs in the audit trail — but only once, not on every re-click.
    if was_unread and notif.Notif_Type == "regulatory":
        write_log(db, severity="info", module="Fire Code Module",
                  event="Safety rule set version acknowledged",
                  source=current_user.User_ID, subject=current_user.User_ID,
                  detail=notif.Notif_Title)
    await db.commit()
    await db.refresh(notif)
    return _notif_to_response(notif)


class ApplyUpdateBody(BaseModel):
    project_ids: list[int]


@router.post("/{notif_id}/apply")
async def apply_regulatory_update(
    notif_id: int,
    body: ApplyUpdateBody,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Re-check the selected projects against the rules now in force.

    Applying is the planner's half of an administrator's commit: the engine
    always reads the live FireCodeRule values, so re-running a project's check
    is what moves its stored violations and safety score onto the new
    thresholds. Ownership is enforced per project, and applying also marks the
    notification acknowledged — the planner has plainly seen it.
    """
    result = await db.execute(
        select(Notification).where(
            Notification.Notif_ID == notif_id,
            Notification.User_ID == current_user.User_ID,
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    if notif.Notif_Type != "regulatory":
        raise HTTPException(status_code=400, detail="This notification has nothing to apply.")
    if not body.project_ids:
        raise HTTPException(status_code=400, detail="Select at least one project.")

    owned = await db.execute(
        select(Project).where(
            Project.Proj_ID.in_(body.project_ids),
            Project.Owner_ID == current_user.User_ID,
            Project.Proj_DeletedAt.is_(None),
        )
    )
    # Capture names before the per-project commits expire the instances.
    selected = [(p.Proj_ID, p.Proj_Name) for p in owned.scalars().all()]
    if not selected:
        raise HTTPException(status_code=400, detail="None of the selected projects belong to your account.")

    from app.compliance.router import _persist_check, _run_engine

    results, critical_total, applied = [], 0, 0
    for proj_id, name in selected:
        try:
            violations, summary = await _run_engine(proj_id, db)
            await _persist_check(proj_id, violations, summary, db)
        except Exception:
            logger.exception("regulatory update: check failed for project %s", proj_id)
            results.append({"proj_id": proj_id, "name": name,
                            "error": "Compliance check failed."})
            continue
        critical = sum(1 for v in violations if v.get("Vltn_Severity") == "critical")
        critical_total += critical
        applied += 1
        results.append({
            "proj_id": proj_id,
            "name": name,
            "score": summary.get("score"),
            "status": summary.get("status"),
            "violations": len(violations),
            "critical": critical,
        })

    notif = await db.get(Notification, notif_id)
    notif.Notif_ReadFlag = True
    write_log(db, severity="info", module="Fire Code Module",
              event="Regulatory update applied",
              source=current_user.User_ID, subject=current_user.User_ID,
              detail=(f"{current_user.User_Email} re-checked {applied} project(s) against the "
                      f"updated fire code rules — {critical_total} critical violation(s) found."))
    await db.commit()
    await db.refresh(notif)

    return {
        "applied": applied,
        "results": results,
        "new_critical": critical_total,
        "notification": _notif_to_response(notif),
    }


@router.post("/projects/{proj_id}/layout-exit")
async def notify_on_layout_exit(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Check the saved layout as the planner leaves the editor, and alert on criticals.

    The editor autosaves continuously, so checking on every save would both
    waste a full engine run per keystroke and bury the planner in duplicate
    alerts. Leaving is the moment the verdict is useful and the layout is
    settled: this re-runs the engine so the stored violation set and score match
    what was just saved, then raises one notification when criticals remain.

    Idempotent per exit: the notification is only created when the layout still
    has criticals, and the response reports what happened so the caller can
    stay silent on failure.
    """
    from app.compliance.router import _persist_check, _run_engine

    project = await get_owned_project(proj_id, current_user.User_ID, db)
    try:
        violations, summary = await _run_engine(proj_id, db)
        await _persist_check(proj_id, violations, summary, db)
    except Exception:
        # A failed check must never block the planner from leaving the editor.
        logger.exception("layout-exit check failed for project %s", proj_id)
        return {"checked": False, "critical": 0, "notified": False}

    criticals = [
        {"description": v.get("Vltn_Description"), "x": v.get("Vltn_X"), "y": v.get("Vltn_Y")}
        for v in violations
        if v.get("Vltn_Severity") == "critical"
    ]
    notif = await notify_critical_layout(
        db, current_user.User_ID, proj_id, project.Proj_Name, criticals)
    await db.commit()
    return {
        "checked": True,
        "critical": len(criticals),
        "score": summary.get("score"),
        "status": summary.get("status"),
        "notified": notif is not None,
    }


@router.patch("/read-all")
async def mark_all_read(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    unread_reg = await db.execute(
        select(Notification).where(
            Notification.User_ID == current_user.User_ID,
            Notification.Notif_Type == "regulatory",
            Notification.Notif_ReadFlag.is_(False),
        )
    )
    for notif in unread_reg.scalars().all():
        write_log(
            db,
            severity="info",
            module="Fire Code Module",
            event="Safety rule set version acknowledged",
            source=current_user.User_ID,
            subject=current_user.User_ID,
            detail=notif.Notif_Title,
        )
    await db.execute(
        update(Notification)
        .where(Notification.User_ID == current_user.User_ID)
        .values(Notif_ReadFlag=True)
    )
    await db.commit()
    return {"detail": "All notifications marked as read."}


@router.delete("/read")
async def clear_read_notifications(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        delete(Notification).where(
            Notification.User_ID == current_user.User_ID,
            Notification.Notif_ReadFlag.is_(True),
        )
    )
    await db.commit()
    return {"deleted": res.rowcount or 0}


@router.delete("/{notif_id}", status_code=204)
async def delete_notification(
    notif_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Notification).where(
            Notification.Notif_ID == notif_id,
            Notification.User_ID == current_user.User_ID,
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    await db.delete(notif)
    await db.commit()


def _notif_to_response(n: Notification) -> dict:
    return {
        "Notif_ID": n.Notif_ID,
        "User_ID": n.User_ID,
        "Notif_Title": n.Notif_Title,
        "Notif_Type": n.Notif_Type,
        "Notif_Severity": n.Notif_Severity,
        "Notif_Message": n.Notif_Message,
        "Notif_Action": n.Notif_Action,
        "Notif_ActionLink": n.Notif_ActionLink,
        "Notif_ReadFlag": n.Notif_ReadFlag,
        "Notif_CreatedAt": n.Notif_CreatedAt.isoformat() if n.Notif_CreatedAt else None,
        "Notif_Meta": n.Notif_Meta,
    }
