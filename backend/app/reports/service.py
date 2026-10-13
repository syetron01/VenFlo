"""Report generation: renders one frozen snapshot per request.

Every generator reads the same data the domain endpoints read, then hands the
bytes to _freeze, which writes them to disk and records the traceability row.
Generation is synchronous: a failure rolls the transaction back and no
partial history row survives.
"""

from datetime import datetime, timezone
from functools import partial

import anyio
from fastapi import HTTPException
from sqlalchemy import select

from app.compliance.audit import collect_audit_data
from app.compliance.audit_pdf import build_audit_pdf
from app.models import AssetPlacement, FlowAnalyticsReport, ProjectVersion, Report
from app.ownership import get_owned_run
from app.reports import storage
from app.reports.statistics import (build_statistics_csv, build_statistics_pdf,
                                    statistics_meta)
from app.simulation.flow_canvas import layout_from_inputs
from app.simulation.flow_export import build_flow_csv, build_flow_pdf, flow_meta
from app.versions import project_has_layout

VALID_TYPES = ("Project Statistics", "Compliance Audit", "Flow Analytics")
VALID_FORMATS = ("PDF", "CSV")


def validate_report_request(rprt_type, rprt_format, sim_id=None) -> None:
    if rprt_type not in VALID_TYPES:
        raise HTTPException(
            status_code=400, detail=f"Rprt_Type must be one of {list(VALID_TYPES)}")
    if rprt_format not in VALID_FORMATS:
        raise HTTPException(
            status_code=400, detail=f"Rprt_Format must be one of {list(VALID_FORMATS)}")
    if rprt_type == "Compliance Audit" and rprt_format != "PDF":
        raise HTTPException(
            status_code=400, detail="Compliance Audit reports are PDF only.")
    if rprt_type == "Flow Analytics" and sim_id is None:
        raise HTTPException(
            status_code=400, detail="Sim_ID is required for Flow Analytics reports.")


async def generate_report(project, rprt_type, rprt_format, current_user, db,
                          sim_id=None) -> Report:
    validate_report_request(rprt_type, rprt_format, sim_id)

    if rprt_type == "Project Statistics":
        versions = await _load_versions(project.Proj_ID, db)
        if not versions:
            raise HTTPException(
                status_code=409,
                detail="Save a project version before generating a statistics report.",
            )
        data = (build_statistics_csv(project, versions) if rprt_format == "CSV"
                else build_statistics_pdf(project, versions))
        return await _freeze(db, project, rprt_type, rprt_format, data,
                             statistics_meta(versions),
                             source_version=project.Proj_Version)

    if rprt_type == "Compliance Audit":
        placements = await _load_placements(project.Proj_ID, db)
        if not project_has_layout(project, placements):
            raise HTTPException(
                status_code=409,
                detail="Save a venue layout before generating a compliance audit.",
            )
        pdf_data, meta = await collect_audit_data(project, project.Proj_ID, db)
        data = await anyio.to_thread.run_sync(build_audit_pdf, pdf_data)
        return await _freeze(db, project, rprt_type, rprt_format, data, meta,
                             source_version=project.Proj_Version)

    run = await get_owned_run(sim_id, current_user.User_ID, db)
    if run.Proj_ID != project.Proj_ID:
        raise HTTPException(status_code=404, detail="Simulation run not found for this project")
    far = await _load_far(sim_id, db)
    if not far:
        raise HTTPException(
            status_code=409,
            detail="This simulation run has no completed analytics. Run a simulation first.",
        )
    payload = _load_payload(sim_id)
    if rprt_format == "CSV":
        data = build_flow_csv(payload, sim_id)
    else:
        # The exported canvas measures the same room and placements the
        # engine ran against (see _load_canvas_layout).
        layout = await _load_canvas_layout(project, db)
        data = await anyio.to_thread.run_sync(
            partial(build_flow_pdf, payload, run, project, layout=layout))
    return await _freeze(db, project, rprt_type, rprt_format, data,
                         flow_meta(payload, run), source_run=sim_id)


async def _load_versions(proj_id, db):
    result = await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == proj_id)
        .order_by(ProjectVersion.ProjV_Version)
    )
    return result.scalars().all()


async def _load_placements(proj_id, db):
    result = await db.execute(
        select(AssetPlacement).where(AssetPlacement.Proj_ID == proj_id)
    )
    return result.scalars().all()


async def _load_far(sim_id, db):
    result = await db.execute(
        select(FlowAnalyticsReport).where(FlowAnalyticsReport.Sim_ID == sim_id)
    )
    return result.scalar_one_or_none()


def _load_payload(run_id):
    from app.simulation.router import _load_payload as load

    return load(run_id)


async def _load_canvas_layout(project, db):
    """Geometry + drawable placements for the PDF's snapshot section.

    Reuses the simulation input loader, so the exported canvas measures the
    same room (project > template > default) and the same placements the
    engine ran against. A layout that cannot be assembled degrades the PDF to
    the heat-grid-only drawing rather than failing the generation.
    """
    from app.simulation.router import _load_simulation_inputs

    try:
        inputs = await _load_simulation_inputs(project.Proj_ID, db)
    except Exception:  # noqa: BLE001 - missing layout must not kill the report
        return None
    return layout_from_inputs(inputs)


async def _freeze(db, project, rprt_type, rprt_format, data, meta,
                  source_version=None, source_run=None) -> Report:
    report = Report(
        Proj_ID=project.Proj_ID,
        Rprt_Type=rprt_type,
        Rprt_Format=rprt_format,
        Rprt_FileURL="",
        Rprt_GeneratedAt=datetime.now(timezone.utc),
        Rprt_SourceVersion=source_version,
        Rprt_SourceRun=source_run,
        Rprt_Meta=meta,
    )
    db.add(report)
    try:
        await db.flush()
        storage.save_report_bytes(report.Rprt_ID, rprt_format, data)
        report.Rprt_FileURL = f"/reports/{report.Rprt_ID}/download"
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    await db.refresh(report)
    return report
