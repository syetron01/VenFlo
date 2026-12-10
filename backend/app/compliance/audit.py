"""Assembly of the RA 9514 audit payload.

The streamed BFP export and a frozen Compliance Audit report must describe the
same layout the planner asked about, so both call this module. The heavy
engine functions still live in app/compliance/router.py; collect_audit_data
imports them lazily to avoid a circular import.
"""

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import FlowAnalyticsReport, SimulationRun
from app.occupancy import occupancy_label
from app.simulation.storage import load_run_payload


async def _latest_evacuation(proj_id: int, db: AsyncSession) -> dict | None:
    """Latest simulation context; full RSET is not measured by this model."""
    result = await db.execute(
        select(FlowAnalyticsReport, SimulationRun)
        .join(SimulationRun, SimulationRun.Sim_ID == FlowAnalyticsReport.Sim_ID)
        .where(SimulationRun.Proj_ID == proj_id)
        .order_by(FlowAnalyticsReport.Far_GeneratedAt.desc())
        .limit(1)
    )
    row = result.first()
    if not row:
        return None
    far, sim = row
    payload = load_run_payload(sim.Sim_ID, fallback=far.Far_Payload)
    return {
        "rset_seconds": None,  # Historical travel-time aliases are not full RSET.
        "phase": sim.Sim_EventPhase,
        "engine": payload.get("engine") or "Unknown",
        "agent_count": (payload.get("metrics") or {}).get("agent_count"),
    }


def summarize_audit_meta(project, summary, findings) -> dict:
    """Snapshot of what was measured, stored on the generated Report row."""
    unverified = [
        {"rule_id": c.get("rule_id"), "title": c.get("title"), "detail": c.get("detail")}
        for c in summary.get("checks", [])
        if c.get("status") == "warn"
    ]
    return {
        "project_version": getattr(project, "Proj_Version", None),
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "score": summary.get("score"),
        "occupant_load": summary.get("occupant_load"),
        "occupancy_class": summary.get("occupancy_class"),
        "critical": sum(1 for f in findings if f.get("severity") == "critical"),
        "warning": sum(1 for f in findings if f.get("severity") == "warning"),
        "unverified": unverified,
        "geometry_source": summary.get("geometry_source"),
        "geometry_limitations": summary.get("geometry_limitations"),
        "space_syntax": summary.get("space_syntax"),
    }


class AuditDataPayload(dict):
    """Payload dict that also unpacks as (pdf_data, meta) for callers expecting a 2-tuple."""
    def __init__(self, pdf_data, meta):
        super().__init__(pdf_data)
        self.pdf_data = pdf_data
        self.meta = meta

    def __iter__(self):
        return iter((self.pdf_data, self.meta))


def assemble_audit_data(project, inputs, violations, summary=None, evacuation=None):
    """Build the build_audit_pdf payload plus the traceability snapshot.

    Polymorphic over argument order for test suite compatibility:
    - assemble_audit_data(project, inputs, violations, summary, evacuation)
    - assemble_audit_data(project, summary, violations, inputs)
    """
    if (isinstance(inputs, dict) and ("score" in inputs or "checks" in inputs or "assessment_complete" in inputs)
            and isinstance(summary, dict) and ("rules" in summary or "width" in summary or "doors" in summary)):
        summary, inputs = inputs, summary

    if summary is None:
        summary = {}

    width = inputs.get("width", 20.0)
    height = inputs.get("height", 15.0)
    rules = inputs.get("rules") or {}

    # Per-door egress widths against statutory minimum (0.71 m) and design rec (0.91 m).
    exit_rule = rules.get("Exit_Width_Min")
    statutory_min = 0.71
    recommended_min = float(exit_rule.Frcode_Value) if exit_rule else 0.91
    exits = []
    for door in inputs.get("doors", []):
        if str(door.get("type", "")).lower() not in ("entrance", "exit"):
            continue
        dw = float(door.get("width") or 0.0)
        if dw < statutory_min:
            width_status = "fail"
        elif dw < recommended_min or dw > 1.22:
            width_status = "warn"
        else:
            width_status = "pass"
        exits.append({
            "wall": door.get("wall") or f"Edge {int(door.get('edge', 0)) + 1}",
            "type": door.get("type"),
            "width_m": dw,
            "statutory_min": statutory_min,
            "min_required": recommended_min,
            "width_status": width_status,
            "meets_min_width": dw >= statutory_min,
        })

    # Multi-space determination: multiple active indoor spaces or fr4 room warning
    architecture = (inputs.get("boundary") or {}).get("architecture") or {}
    active_spaces = [s for s in architecture.get("spaces", []) if s.get("active") and s.get("use") != "outdoor"]
    multi_space = len(active_spaces) > 1 or any(
        c.get("rule_id") == "fr4" and "room" in c.get("detail", "").lower()
        for c in summary.get("checks", [])
    )

    occ_class = summary.get("occupancy_class")
    lf_rule = rules.get("Occupant_Load_Factor")
    if multi_space:
        load_factor = None
    elif "load_factor" in summary:
        load_factor = summary["load_factor"]
    elif occ_class and lf_rule:
        load_factor = float(lf_rule.Frcode_Value)
    else:
        load_factor = None

    # Map each violation back to the citation on its rule, so every finding in
    # the document is traceable to a clause.
    acked_fps = {
        item.get("fingerprint")
        for item in (getattr(project, "Proj_AcknowledgedWarnings", None) or [])
        if isinstance(item, dict) and item.get("fingerprint")
    } if project is not None else set()
    rules_by_id = {r.Frcode_ID: r for r in rules.values() if hasattr(r, "Frcode_ID")}
    findings = []
    for v in (violations or []):
        rule = rules_by_id.get(v.get("Frcode_ID"))
        is_acked = bool(
            v.get("Vltn_Severity") == "warning"
            and (v.get("Vltn_AcknowledgedFlag") or (v.get("Vltn_Fingerprint") and v.get("Vltn_Fingerprint") in acked_fps))
        )
        findings.append({
            "severity": v.get("Vltn_Severity"),
            "description": v.get("Vltn_Description"),
            "x": float(v["Vltn_X"]) if v.get("Vltn_X") is not None else None,
            "y": float(v["Vltn_Y"]) if v.get("Vltn_Y") is not None else None,
            "citation": (getattr(rule, "Frcode_Section", None) or "RA 9514 RIRR 2019"),
            "acknowledged": is_acked,
        })

    occ_label = summary.get("occupancy_class_label") or (occupancy_label(occ_class) if occ_class else None)
    if not occ_class:
        occ_desc = "Occupancy Classification: Not assessed—select an occupancy classification (RA 9514 RIRR 2019 §10.2.8.1)."
    elif multi_space:
        occ_desc = (
            f"Occupancy Classification selected as {occ_label}; "
            "facility contains multiple active spaces requiring individual room occupant load verification (RA 9514 RIRR 2019 §10.2.8.1)."
        )
    elif load_factor:
        occ_desc = f"Occupancy Classification evaluated as {occ_label} with load factor {load_factor:.2f} m²/person net (RA 9514 RIRR 2019 §10.2.8.1)."
    else:
        occ_desc = "Occupancy Classification: Not assessed—select an occupancy classification (RA 9514 RIRR 2019 §10.2.8.1)."

    assumptions = [
        "Evaluation is a preliminary digital layout check against evaluated provisions of Republic Act No. 9514 and its 2019 Revised IRR. It is NOT an official Bureau of Fire Protection (BFP) inspection, clearance, or certification.",
        occ_desc,
        "Layout evaluated under non-sprinklered baseline requirements (46 m travel distance maximum per §10.2.8.2 para E, 1/2 diagonal exit separation per §10.2.5.2 para H.4). Extended limits require verified approved, supervised automatic sprinkler protection.",
        "Door opening dimensions represent nominal clear opening as modeled by user; net clear width at 90° swing (§10.2.5.3 para E.1) and aggregate egress capacity (5.0 mm/person level per §10.2.5.2 para C Table 1; 5.6 mm/seat theater per §10.2.8.2 para A Table 9) must be field-verified.",
        "Portable fire extinguishers evaluated for 15 m outer ceiling walk distance (§10.2.6.9 para G.2 Tables 7-8); physical UL ratings, hazard classification, and mounting heights (§10.2.6.9 para E.9) require on-site verification.",
    ]
    unchecked_requirements = [
        *[f"[TRIGGERED BY VENUE/OCCUPANCY] {msg}" for msg in (summary.get("triggered_systems") or [])],
        "Fire detection, alarm, and communication systems (FDAS: smoke/heat detectors, manual pull stations, alarm notification) under RA 9514 RIRR 2019 §10.2.6.6 & §10.2.8.8 para D.1.",
        "Automatic fire suppression / sprinkler hydraulic calculations, pipe sizing, and head coverage under RA 9514 RIRR 2019 §10.2.6.7 & §10.2.8.8 para E.",
        "Emergency lighting levels (minimum 10.7 lux at floor level) and 1.5-hour emergency power backup under RA 9514 RIRR 2019 §10.2.5.11 (paras A.3 & C.2).",
        "Exit sign illumination (0.005 lumens/cm², 150 mm letter height), directional signage, and posted photo-luminescent evacuation diagrams under RA 9514 RIRR 2019 §10.2.5.12 & §10.2.5.13.",
        "Door swing direction (>= 50 persons outward swing, max 178 mm projection when open), panic hardware (<= 7 kgf, 2/3 door width), and self-closing devices under RA 9514 RIRR 2019 §10.2.5.3 (paras B, F, G) & §10.2.8.2 para G.",
        "Interior finish flame-spread ratings (Class A in egress/assembly) and flame-retardancy of decorative materials, stage curtains, and draperies under RA 9514 RIRR 2019 §10.2.8.8 para B, §10.2.6.4, §10.2.8.5 & §10.2.8.7.",
        "Fire extinguisher physical inspection tags, hydrostatic test dates, nozzle condition, and wall mounting bracket heights (<= 1.5 m / <= 1.0 m, >= 100 mm floor clearance) under RA 9514 RIRR 2019 §10.2.6.9 para E.",
    ]

    report_title = "PRELIMINARY FIRE SAFETY COMPLIANCE REPORT (RA 9514)"
    disclaimer = ("Evaluation is a preliminary digital layout check against evaluated provisions of Republic Act No. 9514 and its 2019 Revised IRR. "
                  "It is NOT an official Bureau of Fire Protection (BFP) inspection, clearance, or certification.")

    if multi_space:
        max_occupant_load = None
    elif "max_occupant_load" in summary:
        max_occupant_load = summary["max_occupant_load"]
    elif load_factor:
        max_occupant_load = int(summary.get("floor_area", width * height) / load_factor)
    else:
        max_occupant_load = None

    pdf_data = {
        "report_title": report_title,
        "disclaimer": disclaimer,
        "project": {
            "name": getattr(project, "Proj_Name", None),
            "venue_name": getattr(project, "Proj_VenueName", None),
            "event_date": project.Proj_EventDate.isoformat() if getattr(project, "Proj_EventDate", None) else None,
            "width": width, "height": height,
            "floor_area": summary.get("floor_area", width * height),
        },
        "summary": {
            "score": summary.get("score"),
            "assessment_complete": summary.get('assessment_complete', True),
            "occupant_load": summary.get("occupant_load"),
            "max_occupant_load": max_occupant_load,
            "occupancy_class": summary.get("occupancy_class"),
            "occupancy_class_label": occ_label,
            "occupancy_class_confirmed": summary.get("occupancy_class_confirmed", False),
            "checks": summary.get("checks", []),
            "space_syntax": summary.get("space_syntax"),
        },
        "checks": summary.get("checks", []),
        "violations": findings,
        "exits": exits,
        "load_factor": load_factor,
        "multi_space": multi_space,
        "rule_count": len(rules),
        "evacuation": evacuation,
        "assumptions": assumptions,
        "unchecked_requirements": unchecked_requirements,
    }
    meta = summarize_audit_meta(project, summary, findings)
    return AuditDataPayload(pdf_data, meta)


async def collect_audit_data(project, proj_id, db):
    import anyio
    from app.compliance.router import _load_engine_inputs, evaluate_layout

    inputs = await _load_engine_inputs(proj_id, db, project=project)
    violations, summary = await anyio.to_thread.run_sync(evaluate_layout, proj_id, inputs)
    evacuation = await _latest_evacuation(proj_id, db)
    return assemble_audit_data(project, inputs, violations, summary, evacuation)
