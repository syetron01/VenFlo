"""Project version snapshots — frozen layout history.

The builders at the top are pure: they turn loaded project state into the
snapshot payload, the diff between two snapshots, the stored change text,
and the CSV export. The async writers at the bottom are the only parts that
touch the database.
"""

import csv
import io
from datetime import datetime, timezone
import json
import logging
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Asset, AssetPlacement, Project, ProjectVersion, VenueType
from app.system_log import write_log

logger = logging.getLogger(__name__)

SNAPSHOT_FORMAT = 1
MOVE_EPSILON = 0.01      # metres — below this a relocation is float noise
ROTATION_EPSILON = 1     # degrees
CSV_HEADER = ["Version", "Date", "Compliance", "Changes"]


def _fmt_metric(value):
    """CSV cell for a nullable metric: blank, never a fake zero."""
    return "" if value is None else f"{float(value):g}"


def _csv_cell(value):
    """Guard against spreadsheet formula injection from planner notes."""
    text = "" if value is None else str(value)
    return f"'{text}" if text[:1] in ("=", "+", "-", "@") else text


def _parsed(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (TypeError, ValueError):
            return None
    return value


def build_snapshot(project, inputs, summary, status):
    """Freeze the layout exactly as the engine measured it. Pure.

    `inputs` is `compliance.router.load_engine_inputs` output, so the frozen
    geometry is the resolved one (custom dimensions over template), and a
    snapshot cannot drift from what the checker saw.
    """
    return {
        "format": SNAPSHOT_FORMAT,
        "geometry": {
            "width": float(inputs["width"]),
            "height": float(inputs["height"]),
            "doors": inputs["doors"],
            "windows": inputs["windows"],
            # Additive since format 1: snapshots written before templates
            # carried structure simply lack these keys, and readers default.
            "columns": list(inputs.get("columns") or []),
            "partitions": list(inputs.get("partitions") or []),
            "boundary": inputs.get("boundary") or {"kind": "rectangular"},
            "floorplan": inputs.get("floorplan"),
            "geometry_source": inputs.get("geometry_source", "default"),
            "geometry_limitations": list(inputs.get("geometry_limitations") or []),
            "venue_type_id": project.Vntyp_ID,
        },
        "placements": [
            {
                "id": p["id"],
                "asset_id": p.get("asset_id"),
                "x": float(p["x"]),
                "y": float(p["y"]),
                "rotation": float(p["rotation"] or 0),
                "width": float(p["w"]),
                "height": float(p["h"]),
                "label": p["label"],
                "config": p.get("config"),
            }
            for p in inputs["placements"]
        ],
        "occupancy": inputs["occupancy"],
        "occupancy_class": (
            (summary or {}).get("occupancy_class")
            or inputs["project"].Proj_OccupancyClass
        ),
        "safety_score": (summary or {}).get("score"),
        "status": status,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
    }


def status_from_violations(violations,summary=None):
    """The same Safe / Warning / Violation derivation `_persist_check` uses."""
    if any(v.get("Vltn_Severity") == "critical" for v in violations):
        return "violation"
    return "warning" if violations or (summary or {}).get('assessment_complete') is False else "safe"


def _placement_index(snapshot):
    return {
        p["id"]: p
        for p in (snapshot.get("placements") or [])
        if isinstance(p, dict) and "id" in p
    }


def _moved(before, after):
    return (
        abs(float(before.get("x") or 0) - float(after.get("x") or 0)) > MOVE_EPSILON
        or abs(float(before.get("y") or 0) - float(after.get("y") or 0)) > MOVE_EPSILON
        or abs(float(before.get("rotation") or 0) - float(after.get("rotation") or 0)) > ROTATION_EPSILON
    )


def _opening_changes(kind, before, after):
    changes = []
    before_by_id = {o["id"]: o for o in (before or []) if isinstance(o, dict) and "id" in o}
    after_by_id = {o["id"]: o for o in (after or []) if isinstance(o, dict) and "id" in o}
    added = len(set(after_by_id) - set(before_by_id))
    removed = len(set(before_by_id) - set(after_by_id))
    if added:
        changes.append(f"added {added} {kind}{'s' if added != 1 else ''}")
    if removed:
        changes.append(f"removed {removed} {kind}{'s' if removed != 1 else ''}")
    for oid in set(before_by_id) & set(after_by_id):
        old_w = float(before_by_id[oid].get("width") or 0)
        new_w = float(after_by_id[oid].get("width") or 0)
        if abs(old_w - new_w) > MOVE_EPSILON:
            changes.append(
                f"{'widened' if new_w > old_w else 'narrowed'} {kind} {old_w:g} → {new_w:g} m")
    return changes


def diff_snapshots(previous, current):
    """Human phrases for what changed between two snapshots.

    `previous is None` describes the first version instead of an empty diff —
    the baseline row still has to say what it contains.
    """
    current = current if isinstance(current, dict) else {}
    if not isinstance(previous, dict):
        g = current.get("geometry") or {}
        n = len(current.get("placements") or [])
        w, h = g.get("width"), g.get("height")
        size_part = f" · {w:g}×{h:g} m" if (w is not None and h is not None) else ""
        return [f"Initial layout · {n} asset{'s' if n != 1 else ''}{size_part}"]

    changes = []
    before = _placement_index(previous)
    after = _placement_index(current)
    added = len(set(after) - set(before))
    removed = len(set(before) - set(after))
    moved = sum(1 for pid in set(before) & set(after) if _moved(before[pid], after[pid]))
    if added:
        changes.append(f"added {added} asset{'s' if added != 1 else ''}")
    if removed:
        changes.append(f"removed {removed} asset{'s' if removed != 1 else ''}")
    if moved:
        changes.append(f"moved {moved} asset{'s' if moved != 1 else ''}")

    pg = previous.get("geometry") if isinstance(previous.get("geometry"), dict) else {}
    cg = current.get("geometry") if isinstance(current.get("geometry"), dict) else {}
    pw, ph = pg.get("width"), pg.get("height")
    cw, ch = cg.get("width"), cg.get("height")
    if (
        pw is not None and ph is not None
        and cw is not None and ch is not None
        and (pw, ph) != (cw, ch)
    ):
        changes.append(
            f"resized room {pw:g}×{ph:g} → {cw:g}×{ch:g} m")
    changes.extend(_opening_changes("door", pg.get("doors", []), cg.get("doors", [])))
    changes.extend(_opening_changes("window", pg.get("windows", []), cg.get("windows", [])))
    if pg.get("boundary") != cg.get("boundary"):
        changes.append("walls, openings or named spaces changed" if cg.get('floorplan') else "venue outline changed")
    if pg.get("columns", []) != cg.get("columns", []):
        changes.append("structural columns changed")
    if pg.get("partitions", []) != cg.get("partitions", []):
        changes.append("fixed partitions changed")

    if previous.get("occupancy") != current.get("occupancy"):
        changes.append(f"expected guests {previous.get('occupancy')} → {current.get('occupancy')}")
    if previous.get("occupancy_class") != current.get("occupancy_class"):
        changes.append(
            "occupancy classification "
            f"{previous.get('occupancy_class')} → {current.get('occupancy_class')}")
    if pg.get("venue_type_id") != cg.get("venue_type_id"):
        changes.append("venue template changed")
    return changes


def compose_changes(changes, note=None):
    """The stored `ProjV_Changes` text: auto phrases plus the planner's note."""
    text = " · ".join(changes) if changes else "No layout changes"
    note = (note or "").strip()
    return f"{text} — Note: {note}" if note else text


def next_version_number(existing_versions):
    """The number the next snapshot receives — the first version is v1."""
    numbers = list(existing_versions)
    return max(numbers) + 1 if numbers else 1


def project_has_layout(project, placements):
    """True when there is something to snapshot.

    The engine always resolves *some* geometry (it falls back to a 20×15
    room), so "has layout" is judged on stored state instead: custom
    dimensions, a venue template, or at least one asset.
    """
    custom = _parsed(project.Proj_CustomDimensions) or {}
    return (
        bool(custom.get("width") or custom.get("height"))
        or project.Vntyp_ID is not None
        or bool(placements)
    )


def versions_to_csv(versions):
    """The export, matching the mobile columns exactly (nulls are blank)."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(CSV_HEADER)
    for v in versions:
        writer.writerow([
            v.ProjV_Version,
            v.ProjV_CreatedAt.date().isoformat() if v.ProjV_CreatedAt else "",
            _fmt_metric(v.ProjV_SafetyCompliance),
            _csv_cell(v.ProjV_Changes),
        ])
    return buf.getvalue()


async def evaluate_best_effort(proj_id, inputs):
    """Score the layout, or shrug.

    The score is a bonus on a snapshot — a computational hiccup must never
    block the save (or the placement) that triggered it.
    """
    from app.compliance.router import evaluate_layout

    try:
        violations, summary = evaluate_layout(proj_id, inputs)
        return summary, status_from_violations(violations,summary)
    except Exception:
        logger.exception("version evaluation failed for project %s", proj_id)
        return None, None


async def create_version(project, db, actor_id, note=None, *, initial=False,
                         initial_changes="Project created"):
    """Freeze the current layout as the next version. Commits.

    `initial=True` writes the creation-time v1: it is allowed before any
    layout exists, and its change text says how the project began. Every
    later version comes from an explicit Save version.

    The project row is locked for the duration so two concurrent saves can
    never pick the same `ProjV_Version` (the unique constraint would 500 one
    of them).
    """
    from app.compliance.router import apply_check_state, evaluate_layout, load_engine_inputs

    await db.execute(
        select(Project.Proj_ID)
        .where(Project.Proj_ID == project.Proj_ID)
        .with_for_update()
    )

    latest = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == project.Proj_ID)
        .order_by(ProjectVersion.ProjV_Version.desc())
        .limit(1))).scalar_one_or_none()

    inputs = await load_engine_inputs(project.Proj_ID, db)
    has_layout = project_has_layout(project, inputs["placements"])
    if not initial and not has_layout:
        raise HTTPException(status_code=422,
                            detail="Nothing to save yet — build a layout first.")

    # The creation-time v1 records the project's starting state, not a
    # compliance verdict: a brand-new project stays "Not measured" (and its v1
    # shows no score) until a check — or an explicit Save version — really
    # measures it.
    summary, status = None, None
    if not initial:
        try:
            violations, summary = evaluate_layout(project.Proj_ID, inputs)
        except Exception:
            logger.exception("version evaluation failed for project %s", project.Proj_ID)
            violations, summary = None, None
        if summary is not None:
            status = status_from_violations(violations,summary)
            # A saved version is a validated checkpoint: persist the same
            # verdict a compliance check would, so the project's score and
            # violation list describe this snapshot. This is not best-effort —
            # a failure here must roll the whole save back rather than commit
            # a partial verdict. Same transaction: the project row stays
            # locked until this function's commit.
            await apply_check_state(project.Proj_ID, violations, summary, db)

    snapshot = build_snapshot(project, inputs, summary, status)
    previous = latest.ProjV_Snapshot if latest else None
    if initial:
        changes = initial_changes
    else:
        changes = compose_changes(diff_snapshots(previous, snapshot), note)
    next_number = next_version_number([latest.ProjV_Version] if latest else [])

    row = ProjectVersion(
        Proj_ID=project.Proj_ID,
        ProjV_Version=next_number,
        ProjV_SafetyCompliance=summary.get("score") if summary else None,
        ProjV_Changes=changes,
        ProjV_Snapshot=snapshot,
    )
    project.Proj_Version = next_number
    db.add(row)
    write_log(db, severity="info", module="Projects", event="Project version saved",
              source=actor_id, subject=project.Owner_ID,
              detail=f"'{project.Proj_Name}' — v{next_number}: {changes}")
    await db.commit()
    await db.refresh(row)
    return row


def _format_check_note(violations: list[dict], summary: dict) -> str:
    score = summary.get("score")
    score_text = f"{round(float(score))}%" if score is not None else "—"
    count = len(violations or [])
    findings = f"{count} finding{'s' if count != 1 else ''}" if count else "no findings"
    return f"Compliance check ({score_text}, {findings})"


async def ensure_initial_version(
    project: Project,
    db: AsyncSession,
    commit: bool = True,
) -> ProjectVersion:
    """Backfill an initial v1 ProjectVersion row for legacy/unversioned projects."""
    from app.compliance.router import load_engine_inputs

    await db.execute(
        select(Project.Proj_ID)
        .where(Project.Proj_ID == project.Proj_ID)
        .with_for_update()
    )
    existing = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == project.Proj_ID)
        .order_by(ProjectVersion.ProjV_Version.asc())
        .limit(1)
    )).scalar_one_or_none()
    if existing is not None:
        return existing

    inputs = await load_engine_inputs(project.Proj_ID, db)
    score = project.Proj_SafetyScore
    summary = {"score": score} if score is not None else None
    snapshot = build_snapshot(project, inputs, summary, None)
    changes = (
        f"Project created · Initial compliance ({round(float(score))}%)"
        if score is not None
        else "Project created"
    )
    row = ProjectVersion(
        Proj_ID=project.Proj_ID,
        ProjV_Version=1,
        ProjV_SafetyCompliance=score,
        ProjV_Changes=changes,
        ProjV_Snapshot=snapshot,
    )
    project.Proj_Version = max(project.Proj_Version or 1, 1)
    db.add(row)
    if commit:
        await db.commit()
        await db.refresh(row)
    else:
        await db.flush()
    return row


async def record_compliance_version(
    project: Project,
    violations: list[dict],
    summary: dict,
    db: AsyncSession,
    inputs: dict | None = None,
) -> ProjectVersion:
    """Ensure v1 exists and record/update version history on a compliance check."""
    from app.compliance.router import load_engine_inputs

    latest = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == project.Proj_ID)
        .order_by(ProjectVersion.ProjV_Version.desc())
        .limit(1)
    )).scalar_one_or_none()

    if inputs is None:
        inputs = await load_engine_inputs(project.Proj_ID, db)
    status = summary.get("status")
    snapshot = build_snapshot(project, inputs, summary, status)
    score = summary.get("score")
    check_note = _format_check_note(violations, summary)

    if latest is None:
        row = ProjectVersion(
            Proj_ID=project.Proj_ID,
            ProjV_Version=1,
            ProjV_SafetyCompliance=score,
            ProjV_Changes=f"Project created · {check_note}",
            ProjV_Snapshot=snapshot,
        )
        project.Proj_Version = 1
        db.add(row)
        return row

    if latest.ProjV_Version == 1 and latest.ProjV_SafetyCompliance is None:
        latest.ProjV_SafetyCompliance = score
        latest.ProjV_Snapshot = snapshot
        base = (latest.ProjV_Changes or "Project created").strip()
        latest.ProjV_Changes = f"{base} · {check_note}"
        latest.ProjV_CreatedAt = datetime.now(timezone.utc)
        project.Proj_Version = max(project.Proj_Version or 1, 1)
        return latest

    diffs = diff_snapshots(latest.ProjV_Snapshot, snapshot)
    score_changed = latest.ProjV_SafetyCompliance != score
    if diffs or score_changed:
        next_number = next_version_number([latest.ProjV_Version])
        row = ProjectVersion(
            Proj_ID=project.Proj_ID,
            ProjV_Version=next_number,
            ProjV_SafetyCompliance=score,
            ProjV_Changes=compose_changes(diffs, check_note),
            ProjV_Snapshot=snapshot,
        )
        project.Proj_Version = next_number
        db.add(row)
        return row

    latest.ProjV_Snapshot = snapshot
    latest.ProjV_CreatedAt = datetime.now(timezone.utc)
    return latest


def custom_dimensions_from_snapshot(snapshot, existing_custom=None):
    """Build a Project.Proj_CustomDimensions payload from a frozen snapshot.

    Pure helper used by `restore_version`. Preserves non-geometric editor
    metadata (such as an uploaded underlay reference) while completely
    replacing geometric fields so stale floorplans or openings cannot linger.
    """
    geom = (snapshot or {}).get("geometry") or {}
    custom = {}
    if isinstance(existing_custom, dict) and existing_custom.get("underlay") is not None:
        custom["underlay"] = existing_custom["underlay"]
    custom.update({
        "width": float(geom["width"]),
        "height": float(geom["height"]),
        "doors": list(geom.get("doors") or []),
        "windows": list(geom.get("windows") or []),
        "columns": list(geom.get("columns") or []),
        "partitions": list(geom.get("partitions") or []),
        "boundary": geom.get("boundary") or {"kind": "rectangular"},
        "geometry_source": geom.get("geometry_source", "default"),
        "geometry_limitations": list(geom.get("geometry_limitations") or []),
    })
    if geom.get("floorplan") is not None:
        custom["floorplan"] = geom["floorplan"]
    return custom


async def restore_version(project, version_number, db, actor_id):
    """Restore a project's layout to a previously saved version snapshot.

    Non-destructive: replaces live geometry, occupancy, and placements with the
    target snapshot, re-evaluates compliance, and records a new version row
    (v{N+1}) noting which version was restored. Commits in one transaction.
    """
    from app.compliance.router import apply_check_state, evaluate_layout, load_engine_inputs

    await db.execute(
        select(Project.Proj_ID)
        .where(Project.Proj_ID == project.Proj_ID)
        .with_for_update()
    )

    target = (await db.execute(
        select(ProjectVersion)
        .where(
            ProjectVersion.Proj_ID == project.Proj_ID,
            ProjectVersion.ProjV_Version == version_number,
        )
        .limit(1)
    )).scalar_one_or_none()
    if target is None:
        raise HTTPException(
            status_code=404,
            detail=f"Version v{version_number} was not found for this project.",
        )

    target_snapshot = _parsed(target.ProjV_Snapshot)
    if not isinstance(target_snapshot, dict) or not isinstance(target_snapshot.get("geometry"), dict):
        raise HTTPException(
            status_code=422,
            detail=f"Version v{version_number} does not contain a restorable layout snapshot.",
        )

    geom = target_snapshot["geometry"]
    if geom.get("width") is None or geom.get("height") is None:
        raise HTTPException(
            status_code=422,
            detail=f"Version v{version_number} does not contain valid room dimensions.",
        )

    latest = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == project.Proj_ID)
        .order_by(ProjectVersion.ProjV_Version.desc())
        .limit(1)
    )).scalar_one_or_none()

    # Restore project-level geometry & metadata.
    existing_custom = _parsed(project.Proj_CustomDimensions)
    project.Proj_CustomDimensions = custom_dimensions_from_snapshot(target_snapshot, existing_custom)
    project.Proj_Occupancy = target_snapshot.get("occupancy")
    project.Proj_OccupancyClass = target_snapshot.get("occupancy_class")

    snap_vntyp = geom.get("venue_type_id")
    if snap_vntyp is not None:
        vt = await db.get(VenueType, snap_vntyp)
        project.Vntyp_ID = snap_vntyp if vt is not None else None
    else:
        project.Vntyp_ID = None

    # Replace asset placements with those frozen in the snapshot.
    snap_placements = list(target_snapshot.get("placements") or [])
    requested_asset_ids = {p.get("asset_id") for p in snap_placements if p.get("asset_id") is not None}
    valid_asset_ids = set()
    if requested_asset_ids:
        valid_asset_ids = set((await db.execute(
            select(Asset.Asset_ID).where(Asset.Asset_ID.in_(requested_asset_ids))
        )).scalars().all())

    await db.execute(
        delete(AssetPlacement).where(AssetPlacement.Proj_ID == project.Proj_ID)
    )
    skipped = 0
    for p in snap_placements:
        aid = p.get("asset_id")
        if aid is None or aid not in valid_asset_ids:
            skipped += 1
            continue
        db.add(AssetPlacement(
            Proj_ID=project.Proj_ID,
            Asset_ID=aid,
            AsstP_X=float(p["x"]),
            AsstP_Y=float(p["y"]),
            AsstP_Rotation=int(round(float(p.get("rotation") or 0))),
            AsstP_Width=float(p["width"]) if p.get("width") is not None else None,
            AsstP_Height=float(p["height"]) if p.get("height") is not None else None,
            AsstP_Label=p.get("label"),
            AsstP_Config=p.get("config"),
        ))

    await db.flush()

    inputs = await load_engine_inputs(project.Proj_ID, db)
    summary, status = None, None
    try:
        violations, summary = evaluate_layout(project.Proj_ID, inputs)
    except Exception:
        logger.exception("version restore evaluation failed for project %s", project.Proj_ID)
        violations, summary = None, None
    if summary is not None:
        status = status_from_violations(violations, summary)
        await apply_check_state(project.Proj_ID, violations, summary, db)

    new_snapshot = build_snapshot(project, inputs, summary, status)
    next_number = next_version_number([latest.ProjV_Version] if latest else [])
    changes = f"Restored from v{version_number}"
    if skipped:
        changes += f" · {skipped} unavailable catalog asset{'s' if skipped != 1 else ''} skipped"

    row = ProjectVersion(
        Proj_ID=project.Proj_ID,
        ProjV_Version=next_number,
        ProjV_SafetyCompliance=summary.get("score") if summary else None,
        ProjV_Changes=changes,
        ProjV_Snapshot=new_snapshot,
    )
    project.Proj_Version = next_number
    db.add(row)
    write_log(
        db,
        severity="info",
        module="Projects",
        event="Project version restored",
        source=actor_id,
        subject=project.Owner_ID,
        detail=f"'{project.Proj_Name}' — restored v{version_number} as v{next_number}",
    )
    await db.commit()
    await db.refresh(row)
    return row


def _format_check_note(violations: list[dict], summary: dict) -> str:
    score = summary.get("score")
    score_text = f"{round(float(score))}%" if score is not None else "—"
    count = len(violations or [])
    findings = f"{count} finding{'s' if count != 1 else ''}" if count else "no findings"
    return f"Compliance check ({score_text}, {findings})"


async def ensure_initial_version(
    project: Project,
    db: AsyncSession,
    commit: bool = True,
) -> ProjectVersion:
    """Backfill an initial v1 ProjectVersion row for legacy/unversioned projects."""
    from app.compliance.router import load_engine_inputs

    await db.execute(
        select(Project.Proj_ID)
        .where(Project.Proj_ID == project.Proj_ID)
        .with_for_update()
    )
    existing = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == project.Proj_ID)
        .order_by(ProjectVersion.ProjV_Version.asc())
        .limit(1)
    )).scalar_one_or_none()
    if existing is not None:
        return existing

    inputs = await load_engine_inputs(project.Proj_ID, db)
    score = project.Proj_SafetyScore
    summary = {"score": score} if score is not None else None
    snapshot = build_snapshot(project, inputs, summary, None)
    changes = (
        f"Project created · Initial compliance ({round(float(score))}%)"
        if score is not None
        else "Project created"
    )
    row = ProjectVersion(
        Proj_ID=project.Proj_ID,
        ProjV_Version=1,
        ProjV_SafetyCompliance=score,
        ProjV_Changes=changes,
        ProjV_Snapshot=snapshot,
    )
    project.Proj_Version = max(project.Proj_Version or 1, 1)
    db.add(row)
    if commit:
        await db.commit()
        await db.refresh(row)
    else:
        await db.flush()
    return row


async def record_compliance_version(
    project: Project,
    violations: list[dict],
    summary: dict,
    db: AsyncSession,
    inputs: dict | None = None,
) -> ProjectVersion:
    """Ensure v1 exists and record/update version history on a compliance check."""
    from app.compliance.router import load_engine_inputs

    latest = (await db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.Proj_ID == project.Proj_ID)
        .order_by(ProjectVersion.ProjV_Version.desc())
        .limit(1)
    )).scalar_one_or_none()

    if inputs is None:
        inputs = await load_engine_inputs(project.Proj_ID, db)
    status = summary.get("status")
    snapshot = build_snapshot(project, inputs, summary, status)
    score = summary.get("score")
    check_note = _format_check_note(violations, summary)

    if latest is None:
        row = ProjectVersion(
            Proj_ID=project.Proj_ID,
            ProjV_Version=1,
            ProjV_SafetyCompliance=score,
            ProjV_Changes=f"Project created · {check_note}",
            ProjV_Snapshot=snapshot,
        )
        project.Proj_Version = 1
        db.add(row)
        return row

    if latest.ProjV_Version == 1 and latest.ProjV_SafetyCompliance is None:
        latest.ProjV_SafetyCompliance = score
        latest.ProjV_Snapshot = snapshot
        base = (latest.ProjV_Changes or "Project created").strip()
        latest.ProjV_Changes = f"{base} · {check_note}"
        latest.ProjV_CreatedAt = datetime.now(timezone.utc)
        project.Proj_Version = max(project.Proj_Version or 1, 1)
        return latest

    diffs = diff_snapshots(latest.ProjV_Snapshot, snapshot)
    score_changed = latest.ProjV_SafetyCompliance != score
    if diffs or score_changed:
        next_number = next_version_number([latest.ProjV_Version])
        row = ProjectVersion(
            Proj_ID=project.Proj_ID,
            ProjV_Version=next_number,
            ProjV_SafetyCompliance=score,
            ProjV_Changes=compose_changes(diffs, check_note),
            ProjV_Snapshot=snapshot,
        )
        project.Proj_Version = next_number
        db.add(row)
        return row

    latest.ProjV_Snapshot = snapshot
    latest.ProjV_CreatedAt = datetime.now(timezone.utc)
    return latest
