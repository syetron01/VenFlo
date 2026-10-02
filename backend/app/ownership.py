"""
Project ownership guards.

Every project-scoped endpoint must resolve its `proj_id` through this module
rather than querying `Project` directly. Authenticating a request (knowing
*who* is calling) is not the same as authorizing it (knowing *what* they may
touch) — without these guards any planner can read, mutate, or destroy another
planner's floor plan by incrementing an integer in the URL.

A missing project and someone else's project both raise 404, never 403, so the
endpoints do not leak which project IDs exist.
"""

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Project, Report, SimulationRun


async def get_owned_project(proj_id: int, user_id: int, db: AsyncSession) -> Project:
    """Return the project only if `user_id` owns it, else 404."""
    result = await db.execute(
        select(Project).where(
            Project.Proj_ID == proj_id,
            Project.Owner_ID == user_id,
            Project.Proj_DeletedAt.is_(None),
        )
    )
    project = result.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


async def get_owned_run(run_id: int, user_id: int, db: AsyncSession) -> SimulationRun:
    """Return the simulation run only if `user_id` owns its parent project."""
    result = await db.execute(
        select(SimulationRun)
        .join(Project, Project.Proj_ID == SimulationRun.Proj_ID)
        .where(
            SimulationRun.Sim_ID == run_id,
            Project.Owner_ID == user_id,
            Project.Proj_DeletedAt.is_(None),
        )
    )
    run = result.scalar_one_or_none()
    if not run:
        raise HTTPException(status_code=404, detail="Simulation run not found")
    return run


async def get_owned_report(rprt_id: int, user_id: int, db: AsyncSession) -> Report:
    """Return the report only if `user_id` owns its parent project."""
    result = await db.execute(
        select(Report)
        .join(Project, Project.Proj_ID == Report.Proj_ID)
        .where(
            Report.Rprt_ID == rprt_id,
            Project.Owner_ID == user_id,
            Project.Proj_DeletedAt.is_(None),
        )
    )
    report = result.scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    return report
