"""Project Statistics report: project/venue details plus saved-version history.

Only values the platform measures are reported. Versions saved before the
compliance engine ran carry no score, and the report says "Not measured"
rather than printing a zero. Layout accuracy and optimization have no
calculation in the engine and are deliberately omitted.
"""

import csv
import io
from datetime import datetime, timezone

from reportlab.graphics.charts.linecharts import HorizontalLineChart
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (KeepTogether, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)

from app.pdf_branding import brand_header
from app.reports.format import csv_cell, display_metric
from app.venue_types import resolve_geometry

NAVY = colors.HexColor("#1A2B6D")
GREY = colors.HexColor("#6B7280")
LIGHT = colors.HexColor("#F3F4F6")

CSV_COLUMNS = ["Version", "Date", "Compliance", "Changes"]


def _project_name(project):
    return getattr(project, "Proj_Name", None) or "Untitled project"


def _dimensions(project, venue_type=None):
    """The room the engine measures, resolved like every other screen.

    A project that inherits its venue template's dimensions has nothing in
    `Proj_CustomDimensions` until someone edits the geometry; reading only that
    column reported such a venue as "Not measured".
    """
    try:
        geometry = resolve_geometry(project, venue_type)
    except (ValueError, TypeError, IndexError, KeyError):
        return None
    width, height = geometry["width"], geometry["height"]
    return f"{width:.1f} m x {height:.1f} m ({width * height:.1f} m2)"


def _fmt_date(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.strftime("%d %b %Y, %H:%M UTC")
    return str(value)


def project_venue_rows(project, venue_type=None):
    """Label/value pairs shared by the CSV header and the PDF details table."""
    return [
        ["Project", _project_name(project)],
        ["Venue", getattr(project, "Proj_VenueName", None) or "Not recorded"],
        ["Event date", _fmt_date(getattr(project, "Proj_EventDate", None)) or "Not scheduled"],
        ["Room dimensions", _dimensions(project, venue_type) or "Not measured"],
        ["Expected occupancy",
         display_metric(getattr(project, "Proj_Occupancy", None), " persons")],
        ["Occupancy classification",
         getattr(project, "Proj_OccupancyClass", None) or "Not set"],
        ["Latest saved version",
         f"v{getattr(project, 'Proj_Version', 1)}"],
        ["Project status", getattr(project, "Proj_Status", None) or "active"],
    ]


def statistics_meta(versions):
    latest = max(versions, key=lambda v: v.ProjV_Version) if versions else None
    return {
        "version_count": len(versions),
        "latest_version": latest.ProjV_Version if latest else None,
        "latest_score": latest.ProjV_SafetyCompliance if latest else None,
        "measured_versions": sum(
            1 for v in versions if v.ProjV_SafetyCompliance is not None
        ),
    }


def build_statistics_csv(project, versions, venue_type=None) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["VenFlo Project Statistics Report"])
    writer.writerow(["Generated", datetime.now(timezone.utc).isoformat()])
    for label, value in project_venue_rows(project, venue_type):
        writer.writerow([csv_cell(label), csv_cell(value)])
    writer.writerow([])
    writer.writerow(CSV_COLUMNS)
    for v in sorted(versions, key=lambda item: item.ProjV_Version):
        writer.writerow([
            v.ProjV_Version,
            csv_cell(_fmt_date(v.ProjV_CreatedAt) or ""),
            "" if v.ProjV_SafetyCompliance is None else v.ProjV_SafetyCompliance,
            csv_cell(v.ProjV_Changes),
        ])
    writer.writerow([])
    writer.writerow([
        "Note",
        "Layout accuracy and optimization scores are not measured by the current engine.",
    ])
    return buf.getvalue().encode("utf-8")


def _styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle("t", parent=base["Title"], fontSize=16, textColor=NAVY,
                                spaceAfter=2, alignment=TA_CENTER),
        "subtitle": ParagraphStyle("st", parent=base["Normal"], fontSize=9, textColor=GREY,
                                   alignment=TA_CENTER, spaceAfter=10),
        "h2": ParagraphStyle("h2", parent=base["Heading2"], fontSize=11, textColor=NAVY,
                             spaceBefore=10, spaceAfter=4),
        "body": ParagraphStyle("b", parent=base["Normal"], fontSize=8.5, leading=11.5),
        "small": ParagraphStyle("s", parent=base["Normal"], fontSize=7.5, leading=10,
                                textColor=GREY),
        "cell": ParagraphStyle("c", parent=base["Normal"], fontSize=7.5, leading=9.5),
    }


def _kv_table(rows, widths):
    t = Table(rows, colWidths=widths, hAlign="LEFT")
    t.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("TEXTCOLOR", (0, 0), (0, -1), GREY),
        ("FONTNAME", (1, 0), (1, -1), "Helvetica-Bold"),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("LINEBELOW", (0, 0), (-1, -2), 0.3, LIGHT),
    ]))
    return t


def _trend_chart(versions):
    """Line chart of measured scores, or None when a trend cannot be plotted."""
    measured = [v for v in sorted(versions, key=lambda item: item.ProjV_Version)
                if v.ProjV_SafetyCompliance is not None]
    if len(measured) < 2:
        return None
    drawing = Drawing(170 * mm, 48 * mm)
    chart = HorizontalLineChart()
    chart.x = 14 * mm
    chart.y = 8 * mm
    chart.width = 150 * mm
    chart.height = 34 * mm
    chart.data = [[float(v.ProjV_SafetyCompliance) for v in measured]]
    chart.categoryNames = [f"v{v.ProjV_Version}" for v in measured]
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = 100
    chart.valueAxis.valueStep = 25
    chart.lines[0].strokeColor = NAVY
    chart.lines[0].strokeWidth = 1.6
    chart.categoryAxis.labels.fontSize = 7
    chart.valueAxis.labels.fontSize = 7
    drawing.add(chart)
    return drawing


def build_statistics_pdf(project, versions, generated_at=None, venue_type=None) -> bytes:
    st = _styles()
    generated_at = generated_at or datetime.now(timezone.utc)
    ordered = sorted(versions, key=lambda item: item.ProjV_Version)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=16 * mm, rightMargin=16 * mm,
        topMargin=14 * mm, bottomMargin=16 * mm,
        title=f"Project Statistics - {_project_name(project)}",
        author="VenFlo",
    )
    story = [
        *brand_header(
            "PROJECT STATISTICS REPORT",
            f"Saved-version history and compliance-score trend · generated "
            f"{generated_at.strftime('%d %B %Y, %H:%M UTC')}",
            st["title"],
            st["subtitle"],
        ),
        Paragraph("1. Project and venue", st["h2"]),
        _kv_table(project_venue_rows(project, venue_type), [42 * mm, 126 * mm]),
    ]

    story.append(Paragraph("2. Saved-version history", st["h2"]))
    if not ordered:
        story.append(Paragraph("No saved versions recorded for this project.", st["body"]))
    else:
        rows = [["Version", "Date", "Compliance", "Change summary"]]
        for v in ordered:
            rows.append([
                f"v{v.ProjV_Version}",
                _fmt_date(v.ProjV_CreatedAt) or "Not recorded",
                display_metric(v.ProjV_SafetyCompliance),
                Paragraph(v.ProjV_Changes or "No change summary recorded.", st["cell"]),
            ])
        t = Table(rows, colWidths=[18 * mm, 36 * mm, 24 * mm, 90 * mm],
                  hAlign="LEFT", repeatRows=1)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.5),
            ("GRID", (0, 0), (-1, -1), 0.3, LIGHT),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(t)

    story.append(Paragraph("3. Compliance-score trend", st["h2"]))
    chart = _trend_chart(ordered)
    if chart is None:
        measured = [v for v in ordered if v.ProjV_SafetyCompliance is not None]
        if not measured:
            story.append(Paragraph(
                "Compliance has not been measured yet. The initial version is saved "
                "before the rule engine runs; save a later version to record a score.",
                st["body"]))
        else:
            story.append(Paragraph(
                "Only one measured version exists, so a trend cannot be plotted yet.",
                st["body"]))
    else:
        story.append(chart)
        story.append(Paragraph(
            "Versions saved without a compliance evaluation (such as the initial "
            "version) are omitted from the trend.", st["small"]))

    story.append(Spacer(1, 10))
    story.append(KeepTogether([
        Paragraph("Notes", st["h2"]),
        Paragraph(
            "Compliance scores come from the RA 9514 rule engine at the moment each "
            "version was saved; they are a planning assessment, not BFP certification. "
            "Layout accuracy and optimization scores are not shown because the current "
            "engine does not compute them.", st["small"]),
    ]))

    name = _project_name(project)

    def _chrome(canvas, doc_):
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(GREY)
        canvas.drawString(16 * mm, 10 * mm, f"VenFlo · {name} · Project Statistics")
        canvas.drawRightString(A4[0] - 16 * mm, 10 * mm, f"Page {doc_.page}")
        canvas.setStrokeColor(LIGHT)
        canvas.line(16 * mm, 13 * mm, A4[0] - 16 * mm, 13 * mm)
        canvas.restoreState()

    doc.build(story, onFirstPage=_chrome, onLaterPages=_chrome)
    return buf.getvalue()
