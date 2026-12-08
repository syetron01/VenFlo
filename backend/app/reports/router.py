"""Generated report history: list, generate, and re-download.

Downloads serve the frozen bytes written at generation time, so an existing
report never changes when the layout, rules, or simulation data change.
"""

import io

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.middleware import get_current_user, require_premium
from app.models import Project, Report, User
from app.ownership import get_owned_project, get_owned_report
from app.reports import storage
from app.reports.format import slug
from app.reports.service import generate_report
from app.schemas import ReportCreate, ReportOut
from database import get_db

router = APIRouter(prefix="/reports", tags=["reports"])

TYPE_LABELS = {
    "Project Statistics": "Project-Statistics",
    "Compliance Audit": "Compliance-Audit",
    "Flow Analytics": "Heat-Map",
}


def download_filename(report, project) -> str:
    label = TYPE_LABELS.get(report.Rprt_Type, "Report")
    extension = storage.report_extension(report.Rprt_Format)
    return f"{slug(getattr(project, 'Proj_Name', None))}-{label}.{extension}"


def _report_to_response(report) -> dict:
    return {
        "Rprt_ID": report.Rprt_ID,
        "Proj_ID": report.Proj_ID,
        "Rprt_Type": report.Rprt_Type,
        "Rprt_Format": report.Rprt_Format,
        "Rprt_FileURL": report.Rprt_FileURL,
        "Rprt_GeneratedAt": report.Rprt_GeneratedAt,
        "Rprt_SourceVersion": report.Rprt_SourceVersion,
        "Rprt_SourceRun": report.Rprt_SourceRun,
        "Rprt_Meta": report.Rprt_Meta,
    }


@router.get("/projects/{proj_id}", response_model=list[ReportOut])
async def list_reports(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(Report)
        .where(Report.Proj_ID == proj_id)
        .order_by(Report.Rprt_GeneratedAt.desc(), Report.Rprt_ID.desc())
    )
    return [_report_to_response(r) for r in result.scalars().all()]


@router.post("/projects/{proj_id}", response_model=ReportOut, status_code=201)
async def create_report(
    proj_id: int,
    body: ReportCreate,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    from app.billing.quotas import enforce_monthly_quota, record_quota_event

    project = await get_owned_project(proj_id, current_user.User_ID, db)
    is_pdf = (body.Rprt_Format or "").strip().lower() == "pdf"
    if is_pdf:
        await enforce_monthly_quota(db, current_user, "pdf_exports")
    report = await generate_report(
        project, body.Rprt_Type, body.Rprt_Format, current_user, db, sim_id=body.Sim_ID)
    if is_pdf:
        await record_quota_event(db, current_user.User_ID, "pdf_exports", commit=True)
    return _report_to_response(report)


@router.get("/{rprt_id}/download")
async def download_report(
    rprt_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    report = await get_owned_report(rprt_id, current_user.User_ID, db)
    project = await db.get(Project, report.Proj_ID)
    try:
        data = storage.read_report_bytes(storage.report_path(rprt_id, report.Rprt_Format))
    except (FileNotFoundError, OSError):
        raise HTTPException(
            status_code=410,
            detail="The stored file for this report is no longer available. Generate a new report.",
        )
    filename = download_filename(report, project)
    return StreamingResponse(
        io.BytesIO(data),
        media_type=storage.report_media_type(report.Rprt_Format),
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
