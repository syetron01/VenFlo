"""
Knowledge Base endpoints — Fire Code Articles, Compliance Guidelines, Source Documents.
Prefix: /kb
"""

import io
from pathlib import Path

import anyio
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.middleware import get_current_user
from app.kb.checklist_pdf import build_checklist_pdf
from app.models import (
    ComplianceGuideline,
    FireCodeArticle,
    FireCodeRule,
    FireCodeSourceVerification,
    GuidelineItem,
    Project,
    ProjectGuidelineItem,
    User,
    UserGuidelineItem,
)
from app.occupancy import OCCUPANCY_CLASSES
from app.ownership import get_owned_project
from app.platform_health import evaluate_source_verification
from app.schemas import (
    FireCodeArticleOut,
    GuidelineItemOut,
    GuidelineStageOut,
    OccupancyFactorOut,
)
from database import get_db

router = APIRouter(prefix="/kb", tags=["kb"])

RA9514_SOURCE_PATH = "https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/"
_BUNDLED_RA9514 = Path(__file__).resolve().parents[2] / "reference" / "ra-9514-rirr-2019.pdf"


def _ra9514_pdf_path() -> Path | None:
    if _BUNDLED_RA9514.exists():
        return _BUNDLED_RA9514
    return None


def resolve_source_url(raw_url: str | None) -> str:
    """Return the official BFP RA 9514 RIRR page URL when external URLs are missing/stale."""
    if not raw_url or not str(raw_url).strip():
        return RA9514_SOURCE_PATH
    text = str(raw_url).strip()
    if (
        text == "/kb/source-documents/ra-9514"
        or "bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf" in text
    ):
        return RA9514_SOURCE_PATH
    return text


# ========================================================================
# SOURCE DOCUMENTS
# ========================================================================
@router.get("/source-documents/ra-9514")
async def get_ra9514_source_document():
    """Serve the bundled RA 9514 statutory PDF directly so links never 404/403."""
    path = _ra9514_pdf_path()
    if not path:
        raise HTTPException(status_code=404, detail="RA 9514 source document not found on server.")
    return FileResponse(
        path,
        media_type="application/pdf",
        headers={"Content-Disposition": 'inline; filename="RA-9514-RIRR-2019.pdf"'},
    )


async def _global_verification_status(db: AsyncSession) -> str:
    """Evaluate the global BFP verification state ('verified' | 'review_due' | 'outdated')."""
    try:
        res = await db.execute(
            select(FireCodeSourceVerification).where(FireCodeSourceVerification.FrcSrc_ID == 1)
        )
        ver = res.scalar_one_or_none()
        if ver is None:
            return "verified"
        effective, _ = evaluate_source_verification(
            ver.FrcSrc_Status,
            ver.FrcSrc_LastVerifiedAt,
            ver.FrcSrc_ReviewIntervalDays or 90,
        )
        return effective
    except Exception:
        return "verified"


def effective_article_verification(stored: str | None, global_status: str) -> str:
    """Degrade confirmed articles to 'partial' when the reminder interval expires."""
    if stored == "reference":
        return "reference"
    if global_status == "outdated" and stored in ("confirmed", "partial", "design-rule"):
        return "unverified"
    if global_status == "review_due" and stored == "confirmed":
        return "partial"
    return stored or "reference"


# ========================================================================
# ARTICLES
# ========================================================================
@router.get("/articles", response_model=list[FireCodeArticleOut])
async def list_articles(
    search: str | None = Query(None),
    chapter: str | None = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    query = select(FireCodeArticle).options(selectinload(FireCodeArticle.rule))
    if search:
        q = f"%{search}%"
        query = query.where(
            (FireCodeArticle.FrcA_Title.ilike(q))
            | (FireCodeArticle.FrcA_Section.ilike(q))
            | (FireCodeArticle.FrcA_PlainText.ilike(q))
            | (FireCodeArticle.FrcA_Why.ilike(q))
            | (FireCodeArticle.FrcA_RuleTag.ilike(q))
        )
    if chapter:
        query = query.where(FireCodeArticle.FrcA_Chapter == chapter)
    # Curated order first: the library reads as a walk through egress design,
    # not as an alphabetical list that opens on whatever starts with 'A'.
    result = await db.execute(
        query.order_by(FireCodeArticle.FrcA_Order, FireCodeArticle.FrcA_Title)
    )
    active_rule_metrics = {
        row[0]
        for row in (
            await db.execute(select(FireCodeRule.Frcode_Metric).where(FireCodeRule.Frcode_IsActive.is_(True)))
        ).all()
    }
    mep_trigger_metrics = {
        "FDAS_Auto_Occupancy_Max",
        "Sprinkler_Assembly_Occupancy_Max",
        "Sprinkler_Exhibit_Area_Max",
        "Standpipe_Assembly_Occupancy_Max",
    }
    mep_active = bool(active_rule_metrics & mep_trigger_metrics)
    global_status = await _global_verification_status(db)
    return [
        _article_to_response(a, global_status=global_status)
        for a in result.scalars().all()
        if not (a.rule is not None and not a.rule.Frcode_IsActive)
        and not (a.FrcA_Metric == "Fire_Protection_Triggers" and not mep_active)
    ]


@router.put("/articles/{article_id}/pin", response_model=FireCodeArticleOut)
async def toggle_pin(
    article_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(FireCodeArticle)
        .options(selectinload(FireCodeArticle.rule))
        .where(FireCodeArticle.FrcA_ID == article_id)
    )
    article = result.scalar_one_or_none()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")
    article.FrcA_IsPinned = not article.FrcA_IsPinned
    # See toggle_guideline_item: refreshing here would drop the eagerly loaded
    # rule and leave _article_to_response lazy-loading inside async code.
    await db.commit()
    global_status = await _global_verification_status(db)
    return _article_to_response(article, global_status=global_status)


# ========================================================================
# OCCUPANCY QUICK REFERENCE
# ========================================================================
@router.get("/occupancy-factors", response_model=list[OccupancyFactorOut])
async def list_occupancy_factors(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """The occupant-load quick reference, built from the rules in force.

    The figures a planner reads here are the same rows the compliance engine
    loads, so an admin who edits a load factor moves the reference table with
    it. A classification with no active rule behind it is omitted rather than
    shown with a placeholder — offering a number nothing enforces is how the
    original Constraint Analysis dropdown ended up inert.
    """
    result = await db.execute(
        select(FireCodeRule).where(FireCodeRule.Frcode_IsActive.is_(True))
    )
    rules = result.scalars().all()

    width_rule = next((r for r in rules if r.Frcode_Metric == "Exit_Width_Min"), None)
    exit_width_mm = int(round(float(width_rule.Frcode_Value) * 1000)) if width_rule else None

    rows = []
    for rule in rules:
        if rule.Frcode_Metric != "Occupant_Load_Factor":
            continue
        meta = OCCUPANCY_CLASSES.get(rule.Frcode_OccupancyClass)
        if meta is None:
            continue
        rows.append(
            OccupancyFactorOut(
                code=meta["code"],
                label=meta["label"],
                description=meta["description"],
                areaPerPerson=float(rule.Frcode_Value),
                exitWidthMm=exit_width_mm,
                section=rule.Frcode_Section,
                complianceLevel=rule.Frcode_ComplianceLevel,
                ruleVersion=rule.Frcode_Version,
            )
        )
    rows.sort(key=lambda r: r.code)
    return rows


# ========================================================================
# GUIDELINES
# ========================================================================
async def _load_guidelines(
    db: AsyncSession,
    current_user: User,
    proj_id: int | None = None,
) -> tuple[list[GuidelineStageOut], Project | None]:
    project: Project | None = None
    if proj_id is not None:
        project = await get_owned_project(proj_id, current_user.User_ID, db)
        progress_rows = await db.execute(
            select(ProjectGuidelineItem).where(ProjectGuidelineItem.Proj_ID == proj_id)
        )
        done_map = {r.CmpI_ID: bool(r.PrjGI_Done) for r in progress_rows.scalars().all()}
    else:
        progress_rows = await db.execute(
            select(UserGuidelineItem).where(UserGuidelineItem.User_ID == current_user.User_ID)
        )
        done_map = {r.CmpI_ID: bool(r.UsrGI_Done) for r in progress_rows.scalars().all()}

    result = await db.execute(
        select(ComplianceGuideline)
        .options(selectinload(ComplianceGuideline.items).selectinload(GuidelineItem.article))
        .order_by(ComplianceGuideline.CmpG_Order)
    )
    stages = result.scalars().all()
    stage_outs: list[GuidelineStageOut] = []
    for stage in stages:
        ordered_items = sorted(stage.items, key=lambda x: x.CmpI_Order)
        item_outs = [
            _item_to_response(item, done=done_map.get(item.CmpI_ID, False))
            for item in ordered_items
        ]
        stage_outs.append(
            GuidelineStageOut(
                CmpG_ID=stage.CmpG_ID,
                CmpG_Stage=stage.CmpG_Stage,
                CmpG_Description=stage.CmpG_Description,
                CmpG_Status=_rollup_status([i.CmpI_Done for i in item_outs]),
                CmpG_Order=stage.CmpG_Order,
                items=item_outs,
            )
        )
    return stage_outs, project


@router.get("/guidelines", response_model=list[GuidelineStageOut])
async def list_guidelines(
    proj_id: int | None = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stages, _ = await _load_guidelines(db, current_user, proj_id)
    return stages


@router.get("/guidelines/export")
async def export_guidelines_pdf(
    proj_id: int | None = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Download the RA 9514 BFP compliance checklist as a formatted PDF."""
    stages, project = await _load_guidelines(db, current_user, proj_id)
    stage_dicts = [s.model_dump() for s in stages]
    project_meta = (
        {
            "name": project.Proj_Name,
            "venue": project.Proj_VenueName,
            "event_date": project.Proj_EventDate.isoformat() if project.Proj_EventDate else None,
        }
        if project is not None
        else None
    )
    pdf_bytes = await anyio.to_thread.run_sync(build_checklist_pdf, stage_dicts, project_meta)
    slug = (
        "".join(c if (c.isalnum() or c in "-_") else "-" for c in (project.Proj_Name or "project")).strip("-")[:50]
        if project is not None
        else "account"
    ) or "checklist"
    filename = f"venflo-compliance-checklist-{slug}.pdf"
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.patch("/guidelines/{stage_id}/items/{item_id}", response_model=GuidelineItemOut)
async def toggle_guideline_item(
    stage_id: int,
    item_id: int,
    proj_id: int | None = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(GuidelineItem)
        .options(selectinload(GuidelineItem.article))
        .where(GuidelineItem.CmpI_ID == item_id)
    )
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Guideline item not found")
    # The stage id is part of the route, so honour it: toggling item 12 through
    # stage 3's URL must not silently succeed when item 12 belongs to stage 4.
    if item.CmpG_ID != stage_id:
        raise HTTPException(status_code=404, detail="Guideline item not found in this stage")

    if proj_id is not None:
        await get_owned_project(proj_id, current_user.User_ID, db)
        existing = await db.execute(
            select(ProjectGuidelineItem).where(
                ProjectGuidelineItem.Proj_ID == proj_id,
                ProjectGuidelineItem.CmpI_ID == item_id,
            )
        )
        row = existing.scalar_one_or_none()
        if row is None:
            new_done = True
            db.add(ProjectGuidelineItem(Proj_ID=proj_id, CmpI_ID=item_id, PrjGI_Done=True))
        else:
            row.PrjGI_Done = not row.PrjGI_Done
            new_done = row.PrjGI_Done
    else:
        existing = await db.execute(
            select(UserGuidelineItem).where(
                UserGuidelineItem.User_ID == current_user.User_ID,
                UserGuidelineItem.CmpI_ID == item_id,
            )
        )
        row = existing.scalar_one_or_none()
        if row is None:
            new_done = True
            db.add(UserGuidelineItem(User_ID=current_user.User_ID, CmpI_ID=item_id, UsrGI_Done=True))
        else:
            row.UsrGI_Done = not row.UsrGI_Done
            new_done = row.UsrGI_Done

    await db.commit()
    return _item_to_response(item, done=new_done)


# ========================================================================
# Serialisation helpers
# ========================================================================
def _rollup_status(done_flags) -> str:
    """todo / progress / complete, derived from the item done-flags."""
    flags = [bool(f.CmpI_Done if hasattr(f, "CmpI_Done") else f) for f in (done_flags or [])]
    if not flags:
        return "todo"
    done = sum(1 for f in flags if f)
    if done == len(flags):
        return "complete"
    return "progress" if done else "todo"


def _article_to_response(a: FireCodeArticle, *, global_status: str = "verified") -> dict:
    rule = a.rule
    return {
        "FrcA_ID": a.FrcA_ID,
        "Frcode_ID": a.Frcode_ID,
        "FrcA_Chapter": a.FrcA_Chapter,
        "FrcA_Section": a.FrcA_Section,
        "FrcA_Title": a.FrcA_Title,
        "FrcA_PlainText": a.FrcA_PlainText,
        "FrcA_Compliance": a.FrcA_Compliance,
        "FrcA_RuleTag": a.FrcA_RuleTag,
        "FrcA_IsPinned": a.FrcA_IsPinned,
        "FrcA_Metric": a.FrcA_Metric,
        "FrcA_Why": a.FrcA_Why,
        "FrcA_HowChecked": a.FrcA_HowChecked,
        "FrcA_Verification": effective_article_verification(a.FrcA_Verification, global_status),
        "FrcA_SourceUrl": resolve_source_url(a.FrcA_SourceUrl),
        "FrcA_Order": a.FrcA_Order,
        # Live threshold, not a number retyped into the article body.
        "FrcA_Threshold": float(rule.Frcode_Value) if rule else None,
        "FrcA_ThresholdUnit": rule.Frcode_Unit if rule else None,
        "FrcA_ThresholdOperator": rule.Frcode_Operator if rule else None,
        "FrcA_RuleVersion": rule.Frcode_Version if rule else None,
    }


def _item_to_response(i: GuidelineItem, *, done: bool | None = None) -> GuidelineItemOut:
    return GuidelineItemOut(
        CmpI_ID=i.CmpI_ID,
        CmpG_ID=i.CmpG_ID,
        CmpI_Text=i.CmpI_Text,
        CmpI_Done=bool(i.CmpI_Done if done is None else done),
        CmpI_Order=i.CmpI_Order,
        CmpI_Detail=i.CmpI_Detail,
        CmpI_Owner=i.CmpI_Owner,
        FrcA_ID=i.FrcA_ID,
        FrcA_Title=i.article.FrcA_Title if i.article else None,
    )
