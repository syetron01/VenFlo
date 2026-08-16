"""
Knowledge Base endpoints — Fire Code Articles, Compliance Guidelines.
Prefix: /kb
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.models import User, FireCodeArticle, ComplianceGuideline, GuidelineItem
from app.schemas import FireCodeArticleOut, GuidelineStageOut, GuidelineItemOut
from app.auth.middleware import get_current_user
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
    query = select(FireCodeArticle)
    if search:
        q = f"%{search}%"
        query = query.where(
            (FireCodeArticle.FrcA_Title.ilike(q)) |
            (FireCodeArticle.FrcA_Section.ilike(q)) |
            (FireCodeArticle.FrcA_PlainText.ilike(q))
        )
    if chapter:
        query = query.where(FireCodeArticle.FrcA_Chapter == chapter)
    result = await db.execute(query.order_by(FireCodeArticle.FrcA_Chapter, FireCodeArticle.FrcA_Title))
    return [_article_to_response(a) for a in result.scalars().all()]


@router.put("/articles/{article_id}/pin", response_model=FireCodeArticleOut)
async def toggle_pin(
    article_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(FireCodeArticle).where(FireCodeArticle.FrcA_ID == article_id))
    article = result.scalar_one_or_none()
    if not article:
        raise HTTPException(status_code=404, detail="Article not found")
    article.FrcA_IsPinned = not article.FrcA_IsPinned
    await db.commit()
    await db.refresh(article)
    return _article_to_response(article)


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
        .options(selectinload(ComplianceGuideline.items))
        .order_by(ComplianceGuideline.CmpG_Order)
    )
    stages = result.scalars().all()
    return [
        GuidelineStageOut(
            CmpG_ID=s.CmpG_ID,
            CmpG_Stage=s.CmpG_Stage,
            CmpG_Description=s.CmpG_Description,
            CmpG_Status=s.CmpG_Status,
            CmpG_Order=s.CmpG_Order,
            items=[
                GuidelineItemOut(
                    CmpI_ID=i.CmpI_ID,
                    CmpG_ID=i.CmpG_ID,
                    CmpI_Text=i.CmpI_Text,
                    CmpI_Done=i.CmpI_Done,
                    CmpI_Order=i.CmpI_Order,
                )
                for i in sorted(s.items, key=lambda x: x.CmpI_Order)
            ],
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
    result = await db.execute(select(GuidelineItem).where(GuidelineItem.CmpI_ID == item_id))
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Guideline item not found")
    item.CmpI_Done = not item.CmpI_Done
    await db.commit()
    await db.refresh(item)
    return GuidelineItemOut(
        CmpI_ID=item.CmpI_ID,
        CmpG_ID=item.CmpG_ID,
        CmpI_Text=item.CmpI_Text,
        CmpI_Done=item.CmpI_Done,
        CmpI_Order=item.CmpI_Order,
    )


def _article_to_response(a: FireCodeArticle) -> dict:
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
    }
