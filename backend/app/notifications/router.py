"""
Notification endpoints — list, mark read, delete.
Prefix: /notifications
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from app.models import User, Notification
from app.schemas import NotificationOut
from app.auth.middleware import get_current_user
from database import get_db

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationOut])
async def list_notifications(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Notification)
        .where(Notification.User_ID == current_user.User_ID)
        .order_by(Notification.Notif_CreatedAt.desc())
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
    notif.Notif_ReadFlag = True
    await db.commit()
    await db.refresh(notif)
    return _notif_to_response(notif)


@router.patch("/read-all")
async def mark_all_read(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(
        update(Notification)
        .where(Notification.User_ID == current_user.User_ID)
        .values(Notif_ReadFlag=True)
    )
    await db.commit()
    return {"detail": "All notifications marked as read."}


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
    }
