"""
BFP RA 9514 Compliance Checklist PDF Export.

Renders the planner's five-stage compliance filing checklist (optionally scoped
to a specific project) into a clean, printable A4 PDF using ReportLab.
"""

import io
from datetime import datetime, timezone
from xml.sax.saxutils import escape

from app.pdf_branding import brand_header
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

NAVY = colors.HexColor("#1A2B6D")
GREEN = colors.HexColor("#0F6B43")
AMBER = colors.HexColor("#B45309")
GREY = colors.HexColor("#6B7280")
LIGHT = colors.HexColor("#F3F4F6")
BORDER = colors.HexColor("#DCE6F7")
AMBER_BG = colors.HexColor("#FEF3C7")
AMBER_BORDER = colors.HexColor("#F59E0B")

STATUS_LABELS = {
    "complete": "Complete",
    "progress": "In progress",
    "todo": "Not started",
}


def _styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "cl_title", parent=base["Title"], fontSize=15, textColor=NAVY,
            spaceAfter=2, alignment=TA_CENTER,
        ),
        "subtitle": ParagraphStyle(
            "cl_subtitle", parent=base["Normal"], fontSize=8.5, textColor=GREY,
            alignment=TA_CENTER, spaceAfter=8,
        ),
        "h2": ParagraphStyle(
            "cl_h2", parent=base["Heading2"], fontSize=10.5, textColor=NAVY,
            spaceBefore=8, spaceAfter=3,
        ),
        "body": ParagraphStyle("cl_body", parent=base["Normal"], fontSize=8.5, leading=11.5),
        "small": ParagraphStyle("cl_small", parent=base["Normal"], fontSize=7.5, leading=10, textColor=GREY),
        "cell": ParagraphStyle("cl_cell", parent=base["Normal"], fontSize=8, leading=10.5),
        "disclaimer": ParagraphStyle(
            "cl_disc", parent=base["Normal"], fontSize=7.5, leading=10.5,
            textColor=colors.HexColor("#78350F"),
        ),
    }


def build_checklist_pdf(stages: list[dict], project: dict | None = None) -> bytes:
    """Render the RA 9514 BFP compliance checklist as a formatted PDF."""
    st = _styles()
    buf = io.BytesIO()
    proj_name = (project or {}).get("name")
    doc_title = f"RA 9514 BFP Compliance Checklist — {proj_name}" if proj_name else "RA 9514 BFP Compliance Checklist"
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=14 * mm,
        bottomMargin=16 * mm,
        title=doc_title,
        author="VenFlo",
    )

    all_items = [item for stage in stages for item in (stage.get("items") or [])]
    done_count = sum(1 for item in all_items if item.get("CmpI_Done"))
    total_count = len(all_items)
    pct = round((done_count / total_count) * 100) if total_count else 0

    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    story = brand_header(
        "RA 9514 BFP Compliance Checklist",
        f"Republic Act No. 9514 (Fire Code of the Philippines) · Generated {generated}",
        st["title"],
        st["subtitle"],
    )

    meta_rows = []
    if project:
        meta_rows.append(["Project", escape(str(project.get("name") or "Untitled"))])
        if project.get("venue"):
            meta_rows.append(["Venue", escape(str(project["venue"]))])
        if project.get("event_date"):
            meta_rows.append(["Event Date", escape(str(project["event_date"]))])
    else:
        meta_rows.append(["Scope", "Account-Level Checklist"])
    meta_rows.append(["Completion", f"{done_count} of {total_count} steps complete ({pct}%)"])

    meta_table = Table(meta_rows, colWidths=[34 * mm, 144 * mm], hAlign="LEFT")
    meta_table.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("TEXTCOLOR", (0, 0), (0, -1), GREY),
        ("FONTNAME", (1, 0), (1, -1), "Helvetica-Bold"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("LINEBELOW", (0, 0), (-1, -2), 0.3, LIGHT),
    ]))
    story.extend([meta_table, Spacer(1, 4 * mm)])

    for idx, stage in enumerate(stages, start=1):
        items = stage.get("items") or []
        stage_done = sum(1 for i in items if i.get("CmpI_Done"))
        status_text = STATUS_LABELS.get(stage.get("CmpG_Status", "todo"), "Not started")
        heading = Paragraph(
            f"{idx}. {escape(str(stage.get('CmpG_Stage') or ''))} "
            f"<font size='8' color='#6B7280'>({stage_done}/{len(items)} · {escape(status_text)})</font>",
            st["h2"],
        )
        block = [heading]
        if stage.get("CmpG_Description"):
            block.append(Paragraph(escape(str(stage["CmpG_Description"])), st["small"]))
            block.append(Spacer(1, 2 * mm))

        rows = [["Status", "Step & Guidance", "Owner", "RA 9514 Ref."]]
        for item in items:
            mark = "[x] Done" if item.get("CmpI_Done") else "[ ] Open"
            step_html = f"<b>{escape(str(item.get('CmpI_Text') or ''))}</b>"
            if item.get("CmpI_Detail"):
                step_html += f"<br/><font color='#4B5563' size='7'>{escape(str(item['CmpI_Detail']))}</font>"
            owner = escape(str(item.get("CmpI_Owner") or "Planner"))
            ref = escape(str(item.get("FrcA_Title") or "—"))
            rows.append([
                Paragraph(mark, st["cell"]),
                Paragraph(step_html, st["cell"]),
                Paragraph(owner, st["cell"]),
                Paragraph(ref, st["small"]),
            ])

        table = Table(rows, colWidths=[18 * mm, 96 * mm, 26 * mm, 38 * mm], repeatRows=1)
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 7.5),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("GRID", (0, 0), (-1, -1), 0.3, BORDER),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ]))
        block.append(table)
        block.append(Spacer(1, 3 * mm))
        story.append(KeepTogether(block[:3]) if len(block) > 2 else heading)
        if len(block) > 3:
            story.extend(block[3:])

    disclaimer_box = Table(
        [[Paragraph(
            "<b>Preliminary Filing Aid Notice:</b> This checklist is a planning guide aligned with "
            "Republic Act No. 9514 and its 2019 RIRR. Official fire safety inspection, FSEC/FSIC issuance, "
            "and legal compliance certification remain the sole authority of the Bureau of Fire Protection (BFP).",
            st["disclaimer"],
        )]],
        colWidths=[178 * mm],
    )
    disclaimer_box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), AMBER_BG),
        ("BOX", (0, 0), (-1, -1), 0.6, AMBER_BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.extend([Spacer(1, 3 * mm), disclaimer_box])

    doc.build(story)
    return buf.getvalue()
