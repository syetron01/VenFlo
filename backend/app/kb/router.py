"""
Knowledge Base endpoints — Fire Code Articles, Compliance Guidelines.
Prefix: /kb
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.models import User, FireCodeArticle, FireCodeRule, ComplianceGuideline, GuidelineItem
from app.schemas import (
    FireCodeArticleOut, GuidelineStageOut, GuidelineItemOut, OccupancyFactorOut,
)
from app.auth.middleware import get_current_user
from app.occupancy import OCCUPANCY_CLASSES
from database import get_db

router = APIRouter(prefix="/kb", tags=["kb"])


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
            (FireCodeArticle.FrcA_Title.ilike(q)) |
            (FireCodeArticle.FrcA_Section.ilike(q)) |
            (FireCodeArticle.FrcA_PlainText.ilike(q)) |
            (FireCodeArticle.FrcA_Why.ilike(q)) |
            (FireCodeArticle.FrcA_RuleTag.ilike(q))
        )
    if chapter:
        query = query.where(FireCodeArticle.FrcA_Chapter == chapter)
    # Curated order first: the library reads as a walk through egress design,
    # not as an alphabetical list that opens on whatever starts with 'A'.
    result = await db.execute(
        query.order_by(FireCodeArticle.FrcA_Order, FireCodeArticle.FrcA_Title)
    )
    return [_article_to_response(a) for a in result.scalars().all()]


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
    return _article_to_response(article)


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
        rows.append(OccupancyFactorOut(
            code=meta["code"],
            label=meta["label"],
            description=meta["description"],
            areaPerPerson=float(rule.Frcode_Value),
            exitWidthMm=exit_width_mm,
            section=rule.Frcode_Section,
            complianceLevel=rule.Frcode_ComplianceLevel,
            ruleVersion=rule.Frcode_Version,
        ))
    rows.sort(key=lambda r: r.code)
    return rows


# ========================================================================
# GUIDELINES
# ========================================================================
@router.get("/guidelines", response_model=list[GuidelineStageOut])
async def list_guidelines(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(ComplianceGuideline)
        .options(selectinload(ComplianceGuideline.items).selectinload(GuidelineItem.article))
        .order_by(ComplianceGuideline.CmpG_Order)
    )
    stages = result.scalars().all()
    return [
        GuidelineStageOut(
            CmpG_ID=s.CmpG_ID,
            CmpG_Stage=s.CmpG_Stage,
            CmpG_Description=s.CmpG_Description,
            # Rolled up rather than read from the column: a stored status can
            # drift from its items, and a stage reading "Complete" over three
            # open items is worse than no status at all.
            CmpG_Status=_rollup_status(s.items),
            CmpG_Order=s.CmpG_Order,
            items=[_item_to_response(i) for i in sorted(s.items, key=lambda x: x.CmpI_Order)],
        )
        for s in stages
    ]


@router.patch("/guidelines/{stage_id}/items/{item_id}", response_model=GuidelineItemOut)
async def toggle_guideline_item(
    stage_id: int,
    item_id: int,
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

    item.CmpI_Done = not item.CmpI_Done

    # Keep the stored stage status in step with its items in the same
    # transaction, so anything reading the column directly (admin views, the
    # audit export) sees the same answer the API rolls up.
    stage_result = await db.execute(
        select(ComplianceGuideline)
        .options(selectinload(ComplianceGuideline.items))
        .where(ComplianceGuideline.CmpG_ID == stage_id)
    )
    stage = stage_result.scalar_one_or_none()
    if stage is not None:
        stage.CmpG_Status = _rollup_status(stage.items)

    # No refresh(): the session keeps attributes alive past commit
    # (expire_on_commit=False), and refreshing would expire the eagerly loaded
    # article relationship into a lazy load the async session cannot service.
    await db.commit()
    return _item_to_response(item)


# ========================================================================
# Serialisation helpers
# ========================================================================
def _rollup_status(items) -> str:
    """todo / progress / complete, derived from the item done-flags."""
    if not items:
        return "todo"
    done = sum(1 for i in items if i.CmpI_Done)
    if done == len(items):
        return "complete"
    return "progress" if done else "todo"


def _article_to_response(a: FireCodeArticle) -> dict:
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
        "FrcA_Verification": a.FrcA_Verification,
        "FrcA_SourceUrl": a.FrcA_SourceUrl,
        "FrcA_Order": a.FrcA_Order,
        # Live threshold, not a number retyped into the article body.
        "FrcA_Threshold": float(rule.Frcode_Value) if rule else None,
        "FrcA_ThresholdUnit": rule.Frcode_Unit if rule else None,
        "FrcA_ThresholdOperator": rule.Frcode_Operator if rule else None,
        "FrcA_RuleVersion": rule.Frcode_Version if rule else None,
    }


def _item_to_response(i: GuidelineItem) -> GuidelineItemOut:
    return GuidelineItemOut(
        CmpI_ID=i.CmpI_ID,
        CmpG_ID=i.CmpG_ID,
        CmpI_Text=i.CmpI_Text,
        CmpI_Done=i.CmpI_Done,
        CmpI_Order=i.CmpI_Order,
        CmpI_Detail=i.CmpI_Detail,
        CmpI_Owner=i.CmpI_Owner,
        FrcA_ID=i.FrcA_ID,
        FrcA_Title=i.article.FrcA_Title if i.article else None,
    )
