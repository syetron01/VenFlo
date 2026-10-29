"""
BFP-compliant audit export.

Renders the compliance engine's output as a printable PDF a planner can hand
to a Bureau of Fire Protection inspector. Mirrors the structure of BFP Form
BFP-QSF-FSED-061 (Fire Safety Inspection Checklist): identification, occupant
load, means of egress, then a findings table.

Every finding carries the rule it breached, the measured value, the required
value and the RA 9514 citation, because an audit document whose numbers cannot
be traced back to a clause is not useful to an inspector.

Deliberately NOT included:
  * ASET / survivability margin — a placeholder linear function of floor area,
    not a fire model (see SIMULATION-ENGINE.md). Printing it on a document an
    inspector may act on would be indefensible.
  * a pass/fail certification — VenFlo is a design aid. Only the BFP certifies.
"""

import io
from datetime import datetime, timezone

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
RED = colors.HexColor("#D33B3B")
AMBER = colors.HexColor("#E8A317")
GREEN = colors.HexColor("#1F9D55")
GREY = colors.HexColor("#6B7280")
LIGHT = colors.HexColor("#F3F4F6")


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


def build_audit_pdf(data: dict) -> bytes:
    """Render the audit. `data` comes from app/compliance/router.py."""
    st = _styles()
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=16 * mm, rightMargin=16 * mm,
        topMargin=14 * mm, bottomMargin=16 * mm,
        title=f"BFP Fire Safety Audit — {data['project']['name']}",
        author="VenFlo",
    )

    project = data["project"]
    summary = data["summary"]
    checks = data.get("checks", [])
    violations = data.get("violations", [])
    exits = data.get("exits", [])

    story = []

    # ---------------------------------------------------------------- header
    story.append(Paragraph("FIRE SAFETY COMPLIANCE AUDIT", st["title"]))
    story.append(Paragraph(
        "Assessed against Republic Act No. 9514 (Fire Code of the Philippines) "
        "and its Revised IRR (2019)", st["subtitle"]))

    story.append(Paragraph("1. Project identification", st["h2"]))
    story.append(_kv_table([
        ["Project", project["name"]],
        ["Venue", project.get("venue_name") or "—"],
        ["Event date", project.get("event_date") or "—"],
        ["Room dimensions", f"{project['width']} m × {project['height']} m "
                            f"(available floor: {project.get('floor_area', project['width'] * project['height']):.1f} m²)"],
        ["Assessed on", datetime.now(timezone.utc).strftime("%d %B %Y, %H:%M UTC")],
        ["Rule set", f"{data.get('rule_count', 0)} active RA 9514 parameters"],
    ], [38 * mm, 130 * mm]))

    # ------------------------------------------------------------ assessment
    score = summary.get("score")
    incomplete=summary.get('assessment_complete') is False or any(c.get('status')=='not_evaluated' for c in checks)
    critical = sum(1 for v in violations if v.get("severity") == "critical")
    warning = sum(1 for v in violations if v.get("severity") == "warning")
    verdict_color = RED if critical else (AMBER if warning or incomplete else GREEN)
    verdict_text = ("NON-COMPLIANT — critical breaches present" if critical
                    else "CONDITIONAL — advisory items present" if warning
                    else "ASSESSMENT INCOMPLETE — room and route checks outstanding" if incomplete
                    else "NO BREACHES DETECTED")

    story.append(Paragraph("2. Assessment result", st["h2"]))
    result = Table([[
        Paragraph(f"<b>{verdict_text}</b>", ParagraphStyle(
            "v", parent=st["body"], fontSize=10, textColor=verdict_color)),
        Paragraph(f"<b>{score if score is not None else '—'}</b> / 100",
                  ParagraphStyle("sc", parent=st["body"], fontSize=13,
                                 textColor=verdict_color, alignment=TA_CENTER)),
    ]], colWidths=[128 * mm, 40 * mm])
    result.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 0.8, verdict_color),
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FAFAFB")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.append(result)
    story.append(Spacer(1, 3))
    story.append(Paragraph(
        f"{critical} critical breach(es), {warning} advisory item(s). "
        "Score = 100 − (critical × 15 + advisory × 5), floored at 0.", st["small"]))

    # --------------------------------------------------------- occupant load
    story.append(Paragraph("3. Occupant load", st["h2"]))
    occ = summary.get("occupant_load")
    max_occ = summary.get("max_occupant_load")
    # The classification is what makes the code maximum verifiable — the same
    # room legitimately allows 461 or 214 people depending on it — so it is
    # stated above the number it produced.
    story.append(_kv_table([
        ["Occupancy classification", summary.get("occupancy_class_label") or "—"],
        ["Load factor", f"{data.get('load_factor', 0.65)} m² per person"],
        ["Expected occupancy", f"{occ} persons" if occ is not None else "—"],
        ["Code maximum", f"{max_occ} persons" if max_occ is not None else "—"],
        ["Status", "WITHIN LIMIT" if (max_occ and occ and occ <= max_occ) else
                   "EXCEEDS LIMIT" if (max_occ and occ) else "—"],
    ], [38 * mm, 130 * mm]))

    # ------------------------------------------------------- means of egress
    story.append(Paragraph("4. Means of egress", st["h2"]))
    if exits:
        rows = [["#", "Wall", "Type", "Clear width", "Minimum", "Result"]]
        for i, e in enumerate(exits, 1):
            rows.append([
                str(i), (e.get("wall") or "—").title(), (e.get("type") or "—").title(),
                f"{e['width_m']:.2f} m", f"{e['min_required']:.2f} m",
                "PASS" if e["meets_min_width"] else "FAIL",
            ])
        t = Table(rows, colWidths=[10 * mm, 26 * mm, 30 * mm, 30 * mm, 30 * mm, 42 * mm],
                  hAlign="LEFT", repeatRows=1)
        style = [
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.3, LIGHT),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]
        for i, e in enumerate(exits, 1):
            style.append(("TEXTCOLOR", (5, i), (5, i), GREEN if e["meets_min_width"] else RED))
            style.append(("FONTNAME", (5, i), (5, i), "Helvetica-Bold"))
        t.setStyle(TableStyle(style))
        story.append(t)
    else:
        story.append(Paragraph("No egress doors recorded for this venue.", st["body"]))

    # ------------------------------------------------------- rule-by-rule
    story.append(Paragraph("5. Rule-by-rule inspection", st["h2"]))
    rows = [["Rule", "Requirement", "Result", "Finding"]]
    for c in checks:
        rows.append([
            Paragraph(f"<b>{c.get('rule_id', '').upper()}</b><br/>{c.get('title', '')}", st["cell"]),
            Paragraph(c.get("metric", "").replace("_", " "), st["cell"]),
            Paragraph('NOT<br/>ASSESSED' if c.get('status')=='not_evaluated' else (c.get("status") or "").upper(),st['cell']),
            Paragraph(c.get("detail", ""), st["cell"]),
        ])
    t = Table(rows, colWidths=[36 * mm, 34 * mm, 16 * mm, 82 * mm], hAlign="LEFT", repeatRows=1)
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("GRID", (0, 0), (-1, -1), 0.3, LIGHT),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]
    for i, c in enumerate(checks, 1):
        s = c.get("status")
        style.append(("TEXTCOLOR", (2, i), (2, i),
                      RED if s == "fail" else AMBER if s in ("warn","not_evaluated") else GREEN))
        style.append(("FONTNAME", (2, i), (2, i), "Helvetica-Bold"))
    t.setStyle(TableStyle(style))
    story.append(t)

    # ------------------------------------------------------------ violations
    story.append(Paragraph("6. Findings requiring correction", st["h2"]))
    if not violations:
        story.append(Paragraph("No unresolved breaches were detected in this layout.", st["body"]))
    else:
        rows = [["Severity", "Location", "Finding", "Citation"]]
        for v in violations:
            loc = ("—" if v.get("x") is None or v.get("y") is None
                   else f"{v['x']:.1f}, {v['y']:.1f} m")
            rows.append([
                (v.get("severity") or "").upper(),
                loc,
                Paragraph(v.get("description", ""), st["cell"]),
                Paragraph(v.get("citation") or "RA 9514", st["cell"]),
            ])
        t = Table(rows, colWidths=[20 * mm, 24 * mm, 84 * mm, 40 * mm],
                  hAlign="LEFT", repeatRows=1)
        style = [
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.5),
            ("GRID", (0, 0), (-1, -1), 0.3, LIGHT),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]
        for i, v in enumerate(violations, 1):
            style.append(("TEXTCOLOR", (0, i), (0, i),
                          RED if v.get("severity") == "critical" else AMBER))
            style.append(("FONTNAME", (0, i), (0, i), "Helvetica-Bold"))
        t.setStyle(TableStyle(style))
        story.append(t)

    # ------------------------------------------------------------ evacuation
    evac = data.get("evacuation")
    if evac and evac.get("rset_seconds") is not None:
        story.append(Paragraph("7. Evacuation modelling", st["h2"]))
        story.append(_kv_table([
            ["Required Safe Egress Time", f"{evac['rset_seconds']:.1f} s"],
            ["Scenario", evac.get("phase") or "—"],
            ["Model", evac.get("engine") or "Social Force Model"],
            ["Occupants simulated", str(evac.get("agent_count") or "—")],
        ], [46 * mm, 122 * mm]))
        story.append(Spacer(1, 2))
        story.append(Paragraph(
            "RSET is derived from an agent-based Social Force Model validated against "
            "RiMEA Tests 6 and 12 and the Wuppertal 2018 bottleneck experiment. "
            "<b>No ASET (Available Safe Egress Time) is stated:</b> VenFlo does not model "
            "fire growth or smoke movement, so no survivability margin is implied or "
            "should be inferred.", st["small"]))

    # --------------------------------------------------------------- footing
    story.append(Spacer(1, 10))
    story.append(KeepTogether([
        Paragraph("Declaration", st["h2"]),
        Paragraph(
            "This document is a computer-generated design aid produced by VenFlo from the "
            "layout named above. It is not a certification of compliance. Fire safety "
            "certification is issued solely by the Bureau of Fire Protection following "
            "inspection. Rule thresholds are administrator-maintained and versioned; the "
            "values applied are those active at the assessment time stated in section 1.",
            st["small"]),
    ]))

    def _chrome(canvas, doc_):
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(GREY)
        canvas.drawString(16 * mm, 10 * mm, f"VenFlo · {project['name']} · RA 9514 audit")
        canvas.drawRightString(A4[0] - 16 * mm, 10 * mm, f"Page {doc_.page}")
        canvas.setStrokeColor(LIGHT)
        canvas.line(16 * mm, 13 * mm, A4[0] - 16 * mm, 13 * mm)
        canvas.restoreState()

    doc.build(story, onFirstPage=_chrome, onLaterPages=_chrome)
    return buf.getvalue()
