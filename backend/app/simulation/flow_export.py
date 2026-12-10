"""Heat map exports: raw CSV and the formatted PDF report.

Both read the stored run payload written by app/simulation/router.py. The PDF
carries the full post-run snapshot — venue shell, placed assets and the heat
overlay, rendered by app/simulation/flow_canvas.py when a layout is supplied
and falling back to the bare heat grid otherwise. Missing measurements are
rendered as "Not measured" rather than zero. Full RSET and ASET are not
modelled; travel time and run integrity are reported separately.
"""

import csv
import io
from html import escape
from datetime import datetime, timezone

from reportlab.graphics.charts.linecharts import HorizontalLineChart
from reportlab.graphics.shapes import Circle, Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (KeepTogether, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)

from app.pdf_branding import brand_header
from app.reports.format import csv_cell, display_metric
from app.simulation.flow_canvas import flow_snapshot_drawing, heat_color
from app.simulation.quality import qualify_legacy_payload
from app.simulation.trials import TRIAL_METRICS


def calibration_rows(payload):
    provenance = payload.get("reproducibility") or {}
    config = payload.get("config") or provenance.get("config") or {}
    parameters = provenance.get("parameters") or {}
    rows = [
        ["Seed", config.get("seed", parameters.get("seed", "Not recorded"))],
        ["Trials requested", (payload.get("trials") or {}).get("count", config.get("trial_count", 1))],
        ["Walking speed centre (m/s)", config.get("desired_speed_mps", "Not recorded")],
        ["Speed standard deviation (m/s)", config.get("speed_std_mps", "Not recorded")],
        ["Personal-space response multiplier", config.get("personal_space_scale", "Not recorded")],
        ["Input basis", {"observations": "Venue observations (not independently validated)",
                        "assumptions": "Planning assumptions"}.get(config.get("calibration_source"), "Not recorded")],
    ]
    if config.get("calibration_notes"):
        rows.append(["Observation source and notes", config["calibration_notes"]])
    return rows

NAVY = colors.HexColor("#1A2B6D")
RED = colors.HexColor("#D33B3B")
GREY = colors.HexColor("#6B7280")
LIGHT = colors.HexColor("#F3F4F6")

# Activities whose availability depends on placed assets (keep in sync with
# router.py ASSET_GATED_ZONES): a `fallback` source means the distribution's
# share used the geometric default rather than where the layout points.
ASSET_GATED_ZONES = ("food", "booth", "stage")

METRIC_ROWS = [
    ("Venue Occupancy (requested)", "requested_occupancy", ""),
    ("Agents Simulated", "agent_count", ""),
    ("Occupant Load (seated + walking)", "occupant_load", ""),
    ("Seat Capacity (placed assets)", "seat_capacity", ""),
    ("Occupants Without a Seat", "unseated_count", ""),
    ("Occupants Who Stayed Seated", "seated_static_count", ""),
    ("Occupants Taking Part in the Phase", "participant_count", ""),
    ("Agents Not Placed", "spawn_failed_count", ""),
    ("Agents Lost to Geometry", "ejected_count", ""),
    ("Crowd Reached Zone (%) - of participants", "crowd_reach_percent", "%"),
    ("Average Time to Zone (s)", "avg_time_to_zone", ""),
    ("Max Crowd Count in Zone", "max_crowd_count", ""),
    ("Average Distance to Nearest Exit (m)", "nearest_exit_dist", ""),
    ("RSET (s)", "rset", ""),
    ("Complete Evacuation Travel Time (s)", "evacuation_travel_time", ""),
    ("Last Observed Exit (s)", "last_exit_time", ""),
    ("Occupants Not Confirmed Outside", "not_evacuated_count", ""),
    ("ASET (s)", "aset", ""),
    ("ASET Model", "aset_model", ""),
    ("Simulation Duration (s)", "sim_seconds", ""),
]


def arrival_rows(payload):
    arrival = payload.get("arrival")
    if not arrival:
        return []
    return [[label, arrival.get(key)] for label, key in (
        ("Arrival - admitted", "admitted"), ("Arrival - seated", "seated"),
        ("Arrival - standing at destination", "standing"),
        ("Arrival - still settling inside", "settling"),
        ("Arrival - waiting to enter", "waiting_to_enter"),
        ("Arrival - lost through geometry", "lost"),
        ("Arrival - no standing destination", "without_standing_target"))]


def build_flow_csv(payload: dict, run_id: int) -> bytes:
    """Raw metric dump; preserved from the original export for compatibility."""
    payload = qualify_legacy_payload(payload)
    metrics = payload.get("metrics", {})
    config = payload.get("config", {})

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["VenFlo Heat Map Report"])
    writer.writerow(["Run ID", run_id])
    writer.writerow(["Event Phase", csv_cell(payload.get("phase", ""))])
    writer.writerow(["Engine", csv_cell(payload.get("engine", "unknown"))])
    writer.writerow(["Run Integrity", (payload.get("quality") or {}).get("status", "unverified")])
    writer.writerow(["Input SHA256", (payload.get("reproducibility") or {}).get("input_sha256", "")])
    writer.writerow(["Speed Multiplier", config.get("speed_multiplier", "")])
    for label, value in calibration_rows(payload):
        writer.writerow([label, csv_cell(value)])
    trials = payload.get("trials")
    if trials:
        writer.writerow(["Trial interpretation", trials["interpretation"]])
        writer.writerow(["Complete trials", trials["complete_count"]])
        writer.writerow(["Trial", "Seed", "Engine", "Status", "Not placed", "Lost",
                         "Not confirmed outside", "Evacuation elapsed (s)", "Input SHA256", "Warnings"])
        for trial in trials["records"]:
            m = trial["metrics"]
            writer.writerow([trial["index"], trial["seed"], csv_cell(trial["engine"]), trial["quality"]["status"],
                             m.get("spawn_failed_count"), m.get("ejected_count"), m.get("not_evacuated_count"),
                             m.get("evacuation_elapsed_time"), trial["input_sha256"],
                             csv_cell("; ".join(trial["quality"].get("warnings") or []))])
        writer.writerow(["Complete-trial metric", "Sample count", "Mean", "Minimum", "Maximum", "Sample p95"])
        for key, stats in trials["summary"].items():
            writer.writerow([TRIAL_METRICS[key], stats["n"], stats["mean"], stats["min"], stats["max"], stats["p95"]])
    writer.writerow([])
    writer.writerow(["Metric", "Value"])
    writer.writerows(arrival_rows(payload))
    if payload.get("arrival"):
        writer.writerow(["Destination completion denominator (requested people)", metrics.get("reach_denominator")])
    writer.writerow(["Venue Occupancy (requested)", metrics.get("requested_occupancy", "")])
    writer.writerow(["Agents Simulated", metrics.get("agent_count", 0)])
    writer.writerow(["Occupant Load (seated + walking)", metrics.get("occupant_load", "")])
    writer.writerow(["Seat Capacity (placed assets)", metrics.get("seat_capacity", "")])
    writer.writerow(["Occupants Without a Seat", metrics.get("unseated_count", 0)])
    writer.writerow(["Occupants Who Stayed Seated", metrics.get("seated_static_count", 0)])
    writer.writerow(["Occupants Taking Part in the Phase", metrics.get("participant_count", "")])
    writer.writerow(["Agents Not Placed", metrics.get("spawn_failed_count", 0)])
    writer.writerow(["Agents Lost to Geometry", metrics.get("ejected_count", 0)])
    writer.writerow(["Requested arrivals reaching destination (%)" if payload.get("arrival") else "Crowd Reached Zone (%) - of participants",
                     metrics.get("crowd_reach_percent", "")])
    writer.writerow(["Average Time to Zone (s)", metrics.get("avg_time_to_zone", "")])
    writer.writerow(["Max Crowd Count in Zone", metrics.get("max_crowd_count", 0)])
    writer.writerow(["Average Distance to Nearest Exit (m)", metrics.get("nearest_exit_dist", "")])
    writer.writerow(["RSET (s)", metrics.get("rset", "")])
    writer.writerow(["Complete Evacuation Travel Time (s)", metrics.get("evacuation_travel_time", "")])
    writer.writerow(["Last Observed Exit (s)", metrics.get("last_exit_time", "")])
    writer.writerow(["Occupants Not Confirmed Outside", metrics.get("not_evacuated_count", "")])
    writer.writerow(["ASET (s)", metrics.get("aset", "")])
    writer.writerow(["ASET Model", csv_cell(metrics.get("aset_model", ""))])
    writer.writerow(["Simulation Duration (s)", metrics.get("sim_seconds", "")])
    if payload.get("bottleneck"):
        b = payload["bottleneck"]
        writer.writerow([
            "Peak Bottleneck",
            csv_cell(f"{b['count']} agents at ({b['cell'][0]}, {b['cell'][1]}) "
                     f"near {b['zone']} zone"),
        ])
    writer.writerow([])
    writer.writerow(["Time (s)", "Walking Crowd", "Seated",
                     "Food", "Booth", "Stage", "Comfort", "Registration", "Exit"])
    for row in payload.get("per_minute", []):
        z = row.get("zones", {})
        writer.writerow([
            row.get("t", ""), row.get("active", ""), row.get("seated", 0),
            z.get("food", 0), z.get("booth", 0), z.get("stage", 0),
            z.get("comfort", 0), z.get("registration", 0), z.get("exit", 0),
        ])
    writer.writerow([])
    writer.writerow(["Note", "Zone counts are exclusive; exits appear only in an evacuation run."])
    shares = payload.get("zone_shares") or {}
    if shares:
        writer.writerow(["Zone Crowd-Time Shares", "Share %", "Average walking", "Peak walking",
                         "Peak time (s)", "Source", "Default position"])
        for zone, info in shares.items():
            writer.writerow([
                csv_cell(zone), info.get("share_pct", ""), info.get("avg_count", ""),
                info.get("peak_count", ""), info.get("peak_t", ""),
                csv_cell(info.get("source", "")),
                "yes" if info.get("default_position") else "no",
            ])
        writer.writerow([
            "Circulation / in transit", payload.get("circulation_share_pct", ""),
            "", "", "", "", "",
        ])
        writer.writerow(["Share basis", csv_cell(payload.get("share_basis") or "not recorded")])
        writer.writerow([])
    if payload.get("arrival"):
        writer.writerow(["Arrival time (s)", "Admitted", "Seated", "Standing at destination", "Still settling", "Waiting to enter"])
        for row in payload.get("per_minute", []):
            state = row.get("arrival") or {}
            writer.writerow([row.get("t"), *[state.get(key, "") for key in
                             ("admitted", "seated", "standing", "settling", "waiting_to_enter")]])
        writer.writerow([])
    writer.writerow(["Zone Distribution (%)", "Value"])
    for k, v in (config.get("zone_distribution") or {}).items():
        writer.writerow([csv_cell(k), v])

    writer.writerow([])
    writer.writerow(["Limitations"])
    for line in flow_limitations(payload):
        writer.writerow([csv_cell(line)])

    return buf.getvalue().encode("utf-8")


def flow_meta(payload: dict, run) -> dict:
    payload = qualify_legacy_payload(payload)
    metrics = payload.get("metrics", {})
    return {
        "sim_id": getattr(run, "Sim_ID", None),
        "phase": payload.get("phase") or getattr(run, "Sim_EventPhase", None),
        "engine": payload.get("engine") or "builtin-sfm",
        "agent_count": metrics.get("agent_count"),
        "rset": metrics.get("rset"),
        "aset": metrics.get("aset"),
        "aset_model": metrics.get("aset_model"),
        "evacuation_travel_time": metrics.get("evacuation_travel_time"),
        "quality": payload.get("quality"),
        "input_sha256": (payload.get("reproducibility") or {}).get("input_sha256"),
    }


def flow_limitations(payload: dict) -> list:
    metrics = payload.get("metrics", {})
    requested = metrics.get("requested_occupancy") or 0
    simulated = metrics.get("agent_count") or 0
    limitations = []
    if requested and simulated < requested:
        limitations.append(
            f"Only {simulated} of {requested} occupants were simulated.")
    ejected = metrics.get("ejected_count") or 0
    if ejected:
        limitations.append(f"{ejected} agent(s) were lost to the venue geometry.")
    failed = metrics.get("spawn_failed_count") or 0
    if failed:
        limitations.append(f"{failed} agent(s) could not be placed in the venue.")
    unseated = metrics.get("unseated_count") or 0
    if unseated:
        limitations.append(
            f"{unseated} occupant(s) had no assigned seat; arrival counts show who entered and settled."
            if payload.get("arrival") else
            f"{unseated} occupant(s) had no seat and were simulated standing "
            f"(seating plan holds {metrics.get('seat_capacity') or 0}).")
    # A gated activity resolved to its geometric default means the layout had
    # no asset for the share the planner assigned it; the export must not
    # present that as where the distribution pointed.
    zone_sources = payload.get("zone_sources") or {}
    distribution = (payload.get("config") or {}).get("zone_distribution") or {}
    for zone in ASSET_GATED_ZONES:
        if zone_sources.get(zone) != "fallback":
            continue
        try:
            share = float(distribution.get(zone) or 0)
        except (TypeError, ValueError):
            share = 0.0
        if share > 0:
            limitations.append(
                f"No {zone} asset placed — the {zone} zone used the default position.")
    if metrics.get("aset") is not None:
        model = metrics.get("aset_model") or "unspecified"
        limitations.append(
            f"ASET uses the '{model}' model, a placeholder function of floor area, "
            "not a fire or smoke model.")
    quality = payload.get("quality") or {}
    limitations.extend(quality.get("warnings") or [])
    limitations.extend(quality.get("limitations") or [])
    return list(dict.fromkeys(limitations))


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
    }


def _kv_table(rows, widths, repeat_rows=0):
    style = _styles()["body"]
    rows = [[Paragraph(escape(str(value if value is not None else "Not recorded")).replace("\n", "<br/>"), style)
             for value in row] for row in rows]
    t = Table(rows, colWidths=widths, hAlign="LEFT", repeatRows=repeat_rows)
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


def _heat_color(fraction):
    return heat_color(fraction)


def _heatmap_drawing(heatmap, width_pt=None, max_height_pt=None):
    grid = heatmap.get("grid") or []
    gx = int(heatmap.get("gx") or 0)
    gy = int(heatmap.get("gy") or 0)
    cell = float(heatmap.get("cell") or 0)
    if not grid or gx <= 0 or gy <= 0 or cell <= 0:
        return None
    width_pt = width_pt or 160 * mm
    max_height_pt = max_height_pt or 95 * mm
    ppt = min(width_pt / (gx * cell), max_height_pt / (gy * cell))
    drawing = Drawing(width_pt, ppt * gy * cell)
    vmax = heatmap.get("max") or 0
    for i, value in enumerate(grid):
        color = _heat_color(value / vmax if vmax > 0 else 0)
        if color is None:
            continue
        cx, cy = i % gx, i // gx
        drawing.add(Rect(
            cx * cell * ppt, (gy - 1 - cy) * cell * ppt,
            cell * ppt, cell * ppt, fillColor=color, strokeColor=None,
        ))
    drawing.add(Rect(0, 0, gx * cell * ppt, gy * cell * ppt,
                     fillColor=None, strokeColor=NAVY, strokeWidth=0.8))
    bottleneck = heatmap.get("bottleneck")
    if bottleneck and bottleneck.get("cell"):
        bx, by = bottleneck["cell"][0], bottleneck["cell"][1]
        drawing.add(Circle(bx * ppt, ppt * gy * cell - by * ppt, 4,
                           fillColor=RED, strokeColor=colors.white, strokeWidth=1))
    return drawing


def _per_minute_drawing(per_minute):
    if not per_minute:
        return None
    drawing = Drawing(160 * mm, 50 * mm)
    chart = HorizontalLineChart()
    chart.x = 14 * mm
    chart.y = 8 * mm
    chart.width = 140 * mm
    chart.height = 36 * mm
    active = [row.get("active") or 0 for row in per_minute]
    seated = [row.get("seated") or 0 for row in per_minute]
    chart.data = [active, seated]
    chart.categoryNames = [str(row.get("t", "")) for row in per_minute]
    chart.lines[0].strokeColor = NAVY
    chart.lines[1].strokeColor = GREY
    chart.categoryAxis.labels.fontSize = 6
    chart.valueAxis.labels.fontSize = 7
    chart.valueAxis.valueMin = 0
    drawing.add(chart)
    return drawing


def _run_config_rows(payload, run) -> list:
    config = payload.get("config", {})
    distribution = config.get("zone_distribution") or {}
    dist_text = ", ".join(f"{k}: {v}%" for k, v in distribution.items()) or "Not recorded"
    run_at = getattr(run, "Sim_RunAt", None)
    if isinstance(run_at, datetime):
        run_at = run_at.strftime("%d %b %Y, %H:%M UTC")
    return [
        ["Run ID", str(getattr(run, "Sim_ID", "Not recorded"))],
        ["Event phase", payload.get("phase") or getattr(run, "Sim_EventPhase", None) or "Not recorded"],
        ["Run at", run_at or "Not recorded"],
        ["Engine", payload.get("engine") or "builtin-sfm"],
        ["Run integrity", (payload.get("quality") or {}).get("status", "unverified")],
        ["Model revision", (payload.get("reproducibility") or {}).get("model_revision", "Not recorded")],
        ["Speed multiplier", config.get("speed_multiplier", "Not recorded")],
        ["Zone distribution", dist_text],
        ["Spawn points", str(len(config.get("spawn_points") or []))],
    ] + calibration_rows(payload)


def _metric_number(value):
    """Trimmed dimension for the snapshot caption (no 'Not measured')."""
    try:
        return f"{float(value):g}"
    except (TypeError, ValueError):
        return "?"


def build_flow_pdf(payload: dict, run, project, layout=None, generated_at=None) -> bytes:
    """Render the heat-map report.

    ``layout`` carries the drawn canvas — resolved geometry plus the
    placements the app's snapshot shows (see flow_canvas.layout_from_inputs).
    Without it the report falls back to the heat-grid-only drawing.
    """
    st = _styles()
    generated_at = generated_at or datetime.now(timezone.utc)
    payload = qualify_legacy_payload(payload)
    metrics = payload.get("metrics", {})
    project_name = getattr(project, "Proj_Name", None) or "Untitled project"

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=16 * mm, rightMargin=16 * mm,
        topMargin=14 * mm, bottomMargin=16 * mm,
        title=f"Heat Map - {project_name}",
        author="VenFlo",
    )
    story = [
        *brand_header(
            "HEAT MAP REPORT",
            f"{escape(str(project_name))} · {escape(str(getattr(project, 'Proj_VenueName', None) or 'Venue'))} · "
            f"generated {generated_at.strftime('%d %B %Y, %H:%M UTC')}",
            st["title"],
            st["subtitle"],
        ),
        Paragraph("1. Simulation configuration", st["h2"]),
        _kv_table(_run_config_rows(payload, run), [42 * mm, 126 * mm]),
    ]

    trials = payload.get("trials")
    if trials:
        story.append(Paragraph("Repeat-trial results", st["h2"]))
        story.append(Paragraph(f"{trials['complete_count']} of {trials['count']} trials complete. "
                               + escape(trials["interpretation"]), st["body"]))
        if not trials["same_engine"]:
            story.append(Paragraph("Solvers differ across trials. Pooled ranges are unavailable.", st["body"]))
        rows = [["Trial", "Seed", "Solver", "Status", "Not placed", "Lost", "Evacuation elapsed (s)"]]
        for trial in trials["records"]:
            m = trial["metrics"]
            rows.append([trial["index"], trial["seed"], trial["engine"], trial["quality"]["status"],
                         m.get("spawn_failed_count"), m.get("ejected_count"), m.get("evacuation_elapsed_time")])
        story.append(_kv_table(rows, [value * mm for value in (16, 25, 30, 24, 21, 16, 36)], repeat_rows=1))
        for key, stats in trials["summary"].items():
            story.append(Paragraph(f"{TRIAL_METRICS[key]}: {stats['min']} - {stats['max']}; "
                                   f"mean {stats['mean']}; sample p95 {stats['p95']}; n={stats['n']}.", st["small"]))
        for trial in trials["records"]:
            for warning in trial["quality"].get("warnings") or []:
                story.append(Paragraph(f"Trial {trial['index']}: {escape(warning)}", st["small"]))

    story.append(Paragraph("2. Measured metrics", st["h2"]))
    if trials:
        story.append(Paragraph("The following metrics, snapshot and chart describe trial 1.", st["body"]))
    if not metrics:
        story.append(Paragraph(
            "The stored run data is missing, so no metrics can be shown for this run.",
            st["body"]))
    else:
        rows = [["Metric", "Value"]]
        rows.extend([[label, display_metric(value)] for label, value in arrival_rows(payload)])
        if payload.get("arrival"):
            story.append(Paragraph("Arrival counts describe the end of the run. Destination completion uses all "
                                   "requested people, including those still waiting to enter. Separate standing "
                                   "spots are a planning assumption, not a permitted-capacity assessment.", st["body"]))
        for label, key, suffix in METRIC_ROWS:
            if payload.get("arrival") and key == "crowd_reach_percent":
                label = "Requested arrivals reaching destination (%)"
            value = metrics.get(key)
            if key == "aset" and value is not None:
                model = metrics.get("aset_model") or "unspecified model"
                value = f"{value} ({model})"
            rows.append([label, display_metric(value, suffix)])
        t = Table(rows, colWidths=[110 * mm, 58 * mm], hAlign="LEFT", repeatRows=1)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTNAME", (1, 1), (1, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.3, LIGHT),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(t)

    story.append(Paragraph("3. Evacuation interpretation", st["h2"]))
    story.append(Paragraph(
        "Travel time measures movement only. Full RSET and ASET are not measured; "
        "this report does not establish a safe-egress margin or a fire-safety pass.", st["body"]))

    heatmap = payload.get("heatmap")
    bottleneck = payload.get("bottleneck")
    geometry = (layout or {}).get("geometry") or {}
    drawing = None
    snapshot_used = False
    if layout:
        drawing = flow_snapshot_drawing(geometry, layout.get("placements") or [],
                                        heatmap=heatmap, bottleneck=bottleneck)
        snapshot_used = drawing is not None
    if drawing is None and heatmap:
        drawing = _heatmap_drawing({**heatmap, "bottleneck": bottleneck})
    if drawing is None:
        story.append(Paragraph("4. Heat map", st["h2"]))
        story.append(Paragraph("Heat map data is not available for this run.", st["body"]))
    else:
        story.append(KeepTogether([Paragraph("4. Heat map snapshot", st["h2"]), drawing]))
        if snapshot_used:
            story.append(Paragraph(
                f"{_metric_number(geometry.get('width'))} × {_metric_number(geometry.get('height'))} m "
                "venue · 1 m heat-grid cells · walls, openings, columns and placed assets.",
                st["small"]))
        if bottleneck:
            story.append(Paragraph(
                f"Peak bottleneck: {bottleneck.get('count')} agents in a single cell near the "
                f"{escape(str(bottleneck.get('zone') or ''))} zone.", st["small"]))

    shares = payload.get("zone_shares") or {}
    if shares:
        story.append(Paragraph("5. Crowd-time by area", st["h2"]))
        rows = [["Area", "Share", "Peak walking", "Peak time", "Source"]]
        zone_names = {
            "food": "Food Area", "comfort": "Comfort Room", "registration": "Registration",
            "stage": "Stage", "booth": "Exhibition Booths", "exit": "Exit",
        }
        for zone, info in shares.items():
            peak_t = info.get("peak_t")
            rows.append([
                zone_names.get(zone, zone),
                f"{info.get('share_pct', 0):g}%",
                str(info.get("peak_count", "")),
                f"{peak_t} s" if peak_t is not None else "—",
                ("Doors" if zone == "exit" else str(info.get("source") or "—"))
                + (" (default position)" if info.get("default_position") else ""),
            ])
        circulation = payload.get("circulation_share_pct")
        rows.append(["Circulation / in transit", f"{circulation:g}%" if circulation is not None else "—", "", "", ""])
        story.append(_kv_table(rows, [55 * mm, 22 * mm, 25 * mm, 24 * mm, 42 * mm], repeat_rows=1))
        story.append(Paragraph(
            "Shares are walking crowd-time, the same accumulation as the heat map. "
            "Heat colours are relative to the busiest cell, not a percentage.", st["small"]))

    story.append(Paragraph("6. Walking crowd over time", st["h2"]))
    per_minute = payload.get("per_minute") or []
    chart = _per_minute_drawing(per_minute)
    if chart is None:
        story.append(Paragraph("No time-series data was recorded for this run.", st["body"]))
    else:
        story.append(chart)
        story.append(Paragraph("Dark line: walking crowd. Grey line: seated occupants.", st["small"]))

    limitations = flow_limitations(payload)
    story.append(Spacer(1, 6))
    story.append(KeepTogether([
        Paragraph("7. Limitations", st["h2"]),
        Paragraph(
            "<br/>".join(escape(str(line)) for line in limitations) if limitations else
            "No integrity caveats were recorded for this run.",
            st["small"]),
    ]))

    def _chrome(canvas, doc_):
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(GREY)
        canvas.drawString(16 * mm, 10 * mm, f"VenFlo · {project_name} · Heat Map")
        canvas.drawRightString(A4[0] - 16 * mm, 10 * mm, f"Page {doc_.page}")
        canvas.setStrokeColor(LIGHT)
        canvas.line(16 * mm, 13 * mm, A4[0] - 16 * mm, 13 * mm)
        canvas.restoreState()

    doc.build(story, onFirstPage=_chrome, onLaterPages=_chrome)
    return buf.getvalue()
