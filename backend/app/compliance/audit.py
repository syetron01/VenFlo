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
    payload = load_run_payload(sim.Sim_ID)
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
    }


def assemble_audit_data(project, inputs, violations, summary, evacuation):
    """Build the build_audit_pdf payload plus the traceability snapshot."""
    width, height = inputs["width"], inputs["height"]
    rules = inputs["rules"]

    # Per-door egress widths against the live rule value.
    exit_rule = rules.get("Exit_Width_Min")
    min_width = float(exit_rule.Frcode_Value) if exit_rule else 0.91
    exits = []
    for door in inputs["doors"]:
        if str(door.get("type", "")).lower() not in ("entrance", "exit"):
            continue
        dw = float(door.get("width") or 0.0)
        exits.append({
            "wall": door.get("wall") or f"Edge {int(door.get('edge', 0)) + 1}", "type": door.get("type"),
            "width_m": dw, "min_required": min_width,
            "meets_min_width": dw >= min_width,
        })

    lf_rule = rules.get("Occupant_Load_Factor")
    load_factor = float(lf_rule.Frcode_Value) if lf_rule else 0.65

    # Map each violation back to the citation on its rule, so every finding in
    # the document is traceable to a clause.
    rules_by_id = {r.Frcode_ID: r for r in rules.values()}
    findings = []
    for v in violations:
        rule = rules_by_id.get(v.get("Frcode_ID"))
        findings.append({
            "severity": v.get("Vltn_Severity"),
            "description": v.get("Vltn_Description"),
            "x": float(v["Vltn_X"]) if v.get("Vltn_X") is not None else None,
            "y": float(v["Vltn_Y"]) if v.get("Vltn_Y") is not None else None,
            # Frcode_Section carries the clause reference (there is no separate
            # citation column); migration 004 backfilled these.
            "citation": (getattr(rule, "Frcode_Section", None) or "RA 9514 RIRR 2019"),
        })

    assumptions = [
        "Evaluation is a preliminary digital layout check against evaluated provisions of Republic Act No. 9514 and its 2019 Revised IRR. It is NOT an official Bureau of Fire Protection (BFP) inspection, clearance, or certification.",
        f"Occupancy classification evaluated as {summary.get('occupancy_class_label') or 'Assembly (A-1)'} with load factor {load_factor:.2f} m²/person (RA 9514 RIRR §10.2.8.1.A).",
        "Layout evaluated under non-sprinklered baseline requirements (46 m travel distance maximum, 1/2 diagonal exit separation). Extended limits require verified automatic fire suppression.",
        "Door opening dimensions represent nominal clear opening as modeled by user; net clear width at 90° swing must be field-verified.",
        "Portable fire extinguishers evaluated for 15 m outer ceiling walk distance; physical UL ratings, hazard classification, and mounting heights require on-site verification.",
    ]
    unchecked_requirements = [
        "Fire alarm and detection systems (smoke/heat detectors, manual pull stations, alarm notification appliances) under RA 9514 RIRR §10.2.6.6.",
        "Automatic fire suppression / sprinkler hydraulic calculations, pipe sizing, and head coverage under RA 9514 RIRR §10.2.6.7.",
        "Emergency lighting levels (minimum 10.7 lux / 1 foot-candle along path of egress) and emergency power backup under RA 9514 RIRR §10.2.5.11.",
        "Exit sign illumination, tactile signage, directional signs, and continuous battery/generator power under RA 9514 RIRR §10.2.5.12.",
        "Door hardware, panic hardware latching, self-closing devices, and door swing direction under RA 9514 RIRR §10.2.5.3.B.",
        "Interior finish flame-spread ratings, curtain fire-retardancy certifications, and stage drapery flammability under RA 9514 RIRR §10.2.8.3.",
        "Fire extinguisher physical inspection tags, hydrostatic test dates, nozzle condition, and wall mounting bracket heights under RA 9514 RIRR §10.2.6.9.",
    ]

    pdf_data = {
        "project": {
            "name": project.Proj_Name,
            "venue_name": project.Proj_VenueName,
            "event_date": project.Proj_EventDate.isoformat() if project.Proj_EventDate else None,
            "width": width, "height": height,
            "floor_area": summary.get("floor_area", width * height),
        },
        "summary": {
            "score": summary.get("score"),
            "assessment_complete": summary.get('assessment_complete', True),
            "occupant_load": summary.get("occupant_load"),
            "max_occupant_load": summary.get("max_occupant_load", int(summary.get("floor_area", width * height) / load_factor) if load_factor else None),
            # Without the classification, the maximum occupant load is a number
            # an inspector cannot check. It is the input that produced it.
            "occupancy_class": summary.get("occupancy_class"),
            "occupancy_class_label": summary.get("occupancy_class_label"),
        },
        "checks": summary.get("checks", []),
        "violations": findings,
        "exits": exits,
        "load_factor": load_factor,
        "rule_count": len(rules),
        "evacuation": evacuation,
        "assumptions": assumptions,
        "unchecked_requirements": unchecked_requirements,
    }
    return pdf_data, summarize_audit_meta(project, summary, findings)


async def collect_audit_data(project, proj_id, db):
    from app.compliance.router import _load_engine_inputs, _run_engine

    inputs = await _load_engine_inputs(proj_id, db)
    violations, summary = await _run_engine(proj_id, db)
    evacuation = await _latest_evacuation(proj_id, db)
    return assemble_audit_data(project, inputs, violations, summary, evacuation)
