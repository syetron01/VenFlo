"""
Preliminary RA 9514 Fire Safety Compliance Report.

Renders the compliance engine's output as a structured, printable PDF document
for layout planners. Evaluates layout geometry against Republic Act No. 9514
(Fire Code of the Philippines of 2008) and its 2019 Revised Implementing Rules
and Regulations (RIRR).

Deliberately NOT included:
  * ASET / survivability margin — a placeholder linear function of floor area,
    not a fire model (see SIMULATION-ENGINE.md). Printing it on a document an
    inspector may act on would be indefensible.
  * a pass/fail certification — VenFlo is a preliminary design aid. Only the
    Bureau of Fire Protection (BFP) certifies legal fire safety compliance.
"""

import io
from datetime import datetime, timezone

from app.pdf_branding import brand_header
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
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
AMBER = colors.HexColor("#D97706")
GREEN = colors.HexColor("#1F9D55")
GREY = colors.HexColor("#6B7280")
LIGHT = colors.HexColor("#F3F4F6")
AMBER_BG = colors.HexColor("#FEF3C7")
AMBER_BORDER = colors.HexColor("#F59E0B")


def _styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle("t", parent=base["Title"], fontSize=15, textColor=NAVY,
                                spaceAfter=2, alignment=TA_CENTER),
        "subtitle": ParagraphStyle("st", parent=base["Normal"], fontSize=8.5, textColor=GREY,
                                   alignment=TA_CENTER, spaceAfter=8),
        "h2": ParagraphStyle("h2", parent=base["Heading2"], fontSize=10.5, textColor=NAVY,
                             spaceBefore=8, spaceAfter=4),
        "body": ParagraphStyle("b", parent=base["Normal"], fontSize=8.5, leading=11.5),
        "disclaimer": ParagraphStyle("disc", parent=base["Normal"], fontSize=7.5, leading=10.5,
                                     textColor=colors.HexColor("#78350F")),
        "small": ParagraphStyle("s", parent=base["Normal"], fontSize=7.5, leading=10,
                                textColor=GREY),
        "cell": ParagraphStyle("c", parent=base["Normal"], fontSize=7.5, leading=9.5),
        "bullet": ParagraphStyle("bl", parent=base["Normal"], fontSize=7.5, leading=10,
                                 textColor=colors.HexColor("#1F2937")),
    }


def _kv_table(rows, widths):
    t = Table(rows, colWidths=widths, hAlign="LEFT")
    t.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("TEXTCOLOR", (0, 0), (0, -1), GREY),
        ("FONTNAME", (1, 0), (1, -1), "Helvetica-Bold"),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("LINEBELOW", (0, 0), (-1, -2), 0.3, LIGHT),
    ]))
    return t


def build_audit_pdf(data) -> bytes:
    """Render the preliminary RA 9514 report. `data` comes from app/compliance/audit.py."""
    if isinstance(data, (tuple, list)) and len(data) == 2 and isinstance(data[0], dict):
        data = data[0]
    st = _styles()
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=16 * mm, rightMargin=16 * mm,
        topMargin=14 * mm, bottomMargin=16 * mm,
        title=f"Preliminary RA 9514 Report — {data['project']['name']}",
        author="VenFlo",
    )

    project = data["project"]
    summary = data["summary"]
    checks = data.get("checks", [])
    violations = data.get("violations", [])
    exits = data.get("exits", [])
    assumptions = data.get("assumptions", [])
    unchecked = data.get("unchecked_requirements", [])

    story = []

    # ---------------------------------------------------------------- header
    story.extend(brand_header(
        "PRELIMINARY FIRE SAFETY COMPLIANCE REPORT (RA 9514)",
        "Preliminary layout evaluation against Republic Act No. 9514 (Fire Code of the Philippines) "
        "and its Revised IRR (2019) · Not an official BFP inspection, certificate, or filing",
        st["title"],
        st["subtitle"],
    ))

    # ------------------------------------------------ disclaimer banner
    disclaimer_p = Paragraph(
        "<b>PRE-INSPECTION DISCLAIMER:</b> This report is a computer-assisted preliminary layout check "
        "evaluating digital spatial geometry against specific provisions of Republic Act No. 9514 and its 2019 "
        "Revised Implementing Rules and Regulations (RIRR). <b>It does NOT constitute an official Bureau of "
        "Fire Protection (BFP) inspection, Fire Safety Evaluation Clearance (FSEC), Fire Safety Inspection "
        "Certificate (FSIC), or regulatory approval.</b> Legal compliance and occupancy clearances are "
        "solely issued by the BFP following mandatory on-site physical inspection.",
        st["disclaimer"],
    )
    disclaimer_table = Table([[disclaimer_p]], colWidths=[178 * mm])
    disclaimer_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), AMBER_BG),
        ("BOX", (0, 0), (-1, -1), 0.8, AMBER_BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.append(disclaimer_table)
    story.append(Spacer(1, 4))

    # ------------------------------------------------ 1. Project identification
    story.append(Paragraph("1. Project identification", st["h2"]))
    story.append(_kv_table([
        ["Project", project["name"]],
        ["Venue", project.get("venue_name") or "—"],
        ["Event date", project.get("event_date") or "—"],
        ["Room dimensions", f"{project['width']} m × {project['height']} m "
                            f"(available floor: {project.get('floor_area', project['width'] * project['height']):.1f} m²)"],
        ["Assessed on", datetime.now(timezone.utc).strftime("%d %B %Y, %H:%M UTC")],
        ["Legal basis", "Republic Act No. 9514 & 2019 Revised IRR (Rule 10)"],
        ["Active parameters", f"{data.get('rule_count', 0)} evaluated rules"],
    ], [38 * mm, 140 * mm]))

    # ------------------------------------------------------------ assessment
    score = summary.get("score")
    has_check_warnings = any(c.get("status") == "warn" for c in checks)
    incomplete = summary.get('assessment_complete') is False or any(c.get('status') == 'not_evaluated' for c in checks)
    critical = sum(1 for v in violations if v.get("severity") == "critical")
    warning = sum(1 for v in violations if v.get("severity") == "warning")
    has_advisories = warning > 0 or has_check_warnings
    verdict_color = RED if critical else (AMBER if (has_advisories or incomplete) else GREEN)
    verdict_text = ("STATUTORY BREACHES DETECTED — critical non-compliance" if critical
                    else "ASSESSMENT INCOMPLETE — room and route checks outstanding" if incomplete
                    else "CONDITIONAL — advisory design recommendations or items requiring verification" if has_advisories
                    else "NO STATUTORY BREACHES DETECTED IN EVALUATED SCOPE")

    story.append(Paragraph("2. Preliminary evaluation result", st["h2"]))
    result = Table([[
        Paragraph(f"<b>{verdict_text}</b>", ParagraphStyle(
            "v", parent=st["body"], fontSize=9, textColor=verdict_color)),
        Paragraph(f"<b>{score if score is not None else '—'}</b> / 100",
                   ParagraphStyle("sc", parent=st["body"], fontSize=13,
                                  textColor=verdict_color, alignment=TA_CENTER)),
    ]], colWidths=[138 * mm, 40 * mm])
    result.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 0.8, verdict_color),
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FAFAFB")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(result)
    story.append(Spacer(1, 2))
    warn_checks_count = sum(1 for c in checks if c.get("status") == "warn")
    adv_detail = f"{critical} statutory critical breach(es), {warning} advisory item(s) / design recommendation(s)"
    if warn_checks_count > 0:
        adv_detail += f", {warn_checks_count} parameter(s) requiring verification"
    story.append(Paragraph(
        f"{adv_detail}. "
        "Preliminary score = 100 − (critical × 15 + advisory × 5), floored at 0.", st["small"]))
    space_syntax = summary.get("space_syntax")
    if isinstance(space_syntax, dict) and space_syntax.get("walkable_cells", 0) > 0:
        vis_pct = space_syntax.get("exit_visibility_pct", 0.0)
        integ_pct = round((space_syntax.get("mean_integration") or 0.0) * 100)
        iso_pct = space_syntax.get("isolated_area_pct", 0.0)
        story.append(Spacer(1, 2))
        story.append(Paragraph(
            f"<b>Space Syntax (advisory visibility &amp; connectivity):</b> "
            f"Exit sightline visibility {vis_pct:.1f}% · Spatial integration {integ_pct}% · "
            f"Isolated pockets {iso_pct:.1f}%.",
            st["small"],
        ))

    # --------------------------------------------------------- occupant load
    story.append(Paragraph("3. RA 9514 occupant-load check", st["h2"]))
    occ = summary.get("occupant_load")
    max_occ = summary.get("max_occupant_load")
    load_factor = data.get("load_factor")
    occ_label = summary.get("occupancy_class_label")
    multi_space = data.get("multi_space", False) or any(
        c.get("rule_id") == "fr4" and "room" in c.get("detail", "").lower() for c in checks
    )

    if not summary.get("occupancy_class"):
        load_factor_str = "Not assessed"
        status_str = "NOT ASSESSED — SELECT AN OCCUPANCY CLASSIFICATION"
    elif multi_space:
        load_factor_str = "Per-room assessment required (RA 9514 RIRR 2019 §10.2.8.1)"
        status_str = "REQUIRES ROOM-BY-ROOM OCCUPANT LOAD VERIFICATION"
    elif summary.get("occupancy_class_confirmed") is False:
        load_factor_str = f"{load_factor:.2f} m² per person net (RA 9514 RIRR 2019 §10.2.8.1)" if load_factor is not None else "Requires verification"
        status_str = "REQUIRES VERIFICATION / UNCONFIRMED DEFAULT"
    else:
        load_factor_str = f"{load_factor:.2f} m² per person net (RA 9514 RIRR 2019 §10.2.8.1)" if load_factor is not None else "Not assessed"
        if max_occ and occ and occ > 0 and occ <= max_occ:
            status_str = "WITHIN PERMITTED CAPACITY"
        elif max_occ and occ and occ > 0 and occ > max_occ:
            status_str = "EXCEEDS MAXIMUM CAPACITY"
        else:
            status_str = "REQUIRES VERIFICATION OF HEADCOUNT"

    story.append(_kv_table([
        ["Occupancy Classification", occ_label or "Not assessed—select an occupancy classification"],
        ["Prescribed load factor", load_factor_str],
        ["Expected attendance", f"{occ} persons" if occ is not None and occ > 0 else "Not specified (0)"],
        ["Permitted maximum", f"{max_occ} persons" if max_occ is not None else "—"],
        ["Status", status_str],
    ], [38 * mm, 140 * mm]))

    # ------------------------------------------------------- means of egress
    story.append(Paragraph("4. Means of egress (RA 9514 RIRR 2019 §10.2.5.3 para E)", st["h2"]))
    if exits:
        rows = [["#", "Wall", "Type", "Clear width", "Statutory / Rec", "Result"]]
        for i, e in enumerate(exits, 1):
            w_status = e.get("width_status") or ("pass" if e.get("meets_min_width") else "fail")
            result_label = "FAIL" if w_status == "fail" else ("WARN" if w_status == "warn" else "PASS")
            stat_min = e.get("statutory_min", 0.71)
            rows.append([
                str(i), (e.get("wall") or "—").title(), (e.get("type") or "—").title(),
                f"{e['width_m']:.2f} m", f"{stat_min:.2f} m / {e['min_required']:.2f} m",
                result_label,
            ])
        t = Table(rows, colWidths=[10 * mm, 26 * mm, 28 * mm, 28 * mm, 36 * mm, 50 * mm],
                  hAlign="LEFT", repeatRows=1)
        style = [
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.3, LIGHT),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]
        for i, e in enumerate(exits, 1):
            w_status = e.get("width_status") or ("pass" if e.get("meets_min_width") else "fail")
            color = RED if w_status == "fail" else (AMBER if w_status == "warn" else GREEN)
            style.append(("TEXTCOLOR", (5, i), (5, i), color))
            style.append(("FONTNAME", (5, i), (5, i), "Helvetica-Bold"))
        t.setStyle(TableStyle(style))
        story.append(t)
    else:
        story.append(Paragraph("No egress doors recorded for this venue.", st["body"]))

    # ------------------------------------------------------- rule-by-rule
    story.append(Paragraph("5. Provision-by-provision evaluation", st["h2"]))
    rows = [["Rule ID / Title", "Metric", "Status", "Evaluation Details & Statutory Basis"]]
    for c in checks:
        rows.append([
            Paragraph(f"<b>{c.get('rule_id', '').upper()}</b><br/>{c.get('title', '')}", st["cell"]),
            Paragraph(c.get("metric", "").replace("_", " "), st["cell"]),
            Paragraph('NOT<br/>ASSESSED' if c.get('status') == 'not_evaluated' else (c.get("status") or "").upper(), st['cell']),
            Paragraph(c.get("detail", ""), st["cell"]),
        ])
    t = Table(rows, colWidths=[36 * mm, 32 * mm, 18 * mm, 92 * mm], hAlign="LEFT", repeatRows=1)
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("GRID", (0, 0), (-1, -1), 0.3, LIGHT),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]
    for i, c in enumerate(checks, 1):
        s = c.get("status")
        style.append(("TEXTCOLOR", (2, i), (2, i),
                      RED if s == "fail" else AMBER if s in ("warn", "not_evaluated") else GREEN))
        style.append(("FONTNAME", (2, i), (2, i), "Helvetica-Bold"))
    t.setStyle(TableStyle(style))
    story.append(t)

    # ------------------------------------------------------------ findings
    story.append(Paragraph("6. Findings & design recommendations", st["h2"]))
    if not violations:
        story.append(Paragraph("No unresolved statutory breaches or design warnings detected in evaluated layout.", st["body"]))
    else:
        rows = [["Classification", "Location", "Description", "Statutory Citation"]]
        for v in violations:
            loc = ("—" if v.get("x") is None or v.get("y") is None
                   else f"{v['x']:.1f}, {v['y']:.1f} m")
            sev = v.get("severity")
            if sev == "critical":
                sev_label = "CRITICAL BREACH"
            elif v.get("acknowledged"):
                sev_label = "DESIGN REC\n(Acknowledged)"
            else:
                sev_label = "DESIGN REC"
            rows.append([
                sev_label,
                loc,
                Paragraph(v.get("description", ""), st["cell"]),
                Paragraph(v.get("citation") or "RA 9514 RIRR 2019", st["cell"]),
            ])
        t = Table(rows, colWidths=[26 * mm, 20 * mm, 88 * mm, 44 * mm],
                  hAlign="LEFT", repeatRows=1)
        style = [
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.5),
            ("GRID", (0, 0), (-1, -1), 0.3, LIGHT),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]
        for i, v in enumerate(violations, 1):
            style.append(("TEXTCOLOR", (0, i), (0, i),
                          RED if v.get("severity") == "critical" else AMBER))
            style.append(("FONTNAME", (0, i), (0, i), "Helvetica-Bold"))
        t.setStyle(TableStyle(style))
        story.append(t)

    # ------------------------------------------------ 7. Assumptions & Scope
    if assumptions:
        story.append(Paragraph("7. Baseline assumptions & evaluated scope", st["h2"]))
        for asm in assumptions:
            story.append(Paragraph(f"• {asm}", st["bullet"]))
            story.append(Spacer(1, 1))

    # ------------------------------------------------ 8. Unchecked Requirements
    if unchecked:
        story.append(Paragraph("8. Statutory requirements requiring field verification (unchecked by software)", st["h2"]))
        for unk in unchecked:
            story.append(Paragraph(f"• {unk}", st["bullet"]))
            story.append(Spacer(1, 1))

    # ------------------------------------------------------------ evacuation
    evac = data.get("evacuation")
    if evac and evac.get("rset_seconds") is not None:
        story.append(Paragraph("9. Evacuation simulation context", st["h2"]))
        story.append(_kv_table([
            ["Required Safe Egress Time", f"{evac['rset_seconds']:.1f} s"],
            ["Scenario phase", evac.get("phase") or "—"],
            ["Simulation model", evac.get("engine") or "Social Force Model (RiMEA validated)"],
            ["Occupants simulated", str(evac.get("agent_count") or "—")],
        ], [46 * mm, 132 * mm]))
        story.append(Spacer(1, 2))
        story.append(Paragraph(
            "RSET is an engineering simulation estimate derived from an agent-based crowd dynamics model. "
            "<b>No ASET (Available Safe Egress Time) or survivability margin is claimed:</b> VenFlo does not model "
            "fire dynamics, heat release, toxic gas production, or smoke movement, and simulation results do not "
            "substitute for statutory compliance.", st["small"]))

    # --------------------------------------------------------------- footing
    story.append(Spacer(1, 6))
    story.append(KeepTogether([
        Paragraph("Compliance limitations and legal declaration", st["h2"]),
        Paragraph(
            "This document is a computer-generated preliminary layout report produced by VenFlo solely from "
            "the digital floor plan named above. It is NOT an official certification of compliance, a Fire Safety "
            "Inspection Certificate (FSIC), or a Fire Safety Evaluation Clearance (FSEC). Republic Act No. 9514 "
            "(Fire Code of the Philippines of 2008) mandates that official compliance certificates and occupancy permits "
            "are issued exclusively by the Bureau of Fire Protection (BFP) following physical on-site inspection. "
            "Evaluated parameters reflect the provisions active in VenFlo at the stated assessment timestamp.",
            st["small"]),
    ]))

    def _chrome(canvas, doc_):
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(GREY)
        canvas.drawString(16 * mm, 10 * mm, f"VenFlo · {project['name']} · Preliminary RA 9514 Layout Check")
        canvas.drawRightString(A4[0] - 16 * mm, 10 * mm, f"Page {doc_.page}")
        canvas.setStrokeColor(LIGHT)
        canvas.line(16 * mm, 13 * mm, A4[0] - 16 * mm, 13 * mm)
        canvas.restoreState()

    doc.build(story, onFirstPage=_chrome, onLaterPages=_chrome)
    return buf.getvalue()
