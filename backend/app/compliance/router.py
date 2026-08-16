"""
Compliance endpoints — Fire Code Rules, Violations, Rule Engine, NLP, BFP Audit.
Prefix: /compliance

The rule engine is deterministic and explainable (see COMPLIANCE-ENGINE.md):
every check reads the active FireCodeRule rows and the project's blueprint
(Proj_CustomDimensions) + placements, and emits violations with meter
coordinates on the floor plan.
"""

import io
import json
import math
from datetime import datetime, timezone

import anyio
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from app.compliance.audit_pdf import build_audit_pdf
from app.models import (User, FireCodeRule, ComplianceViolation, Project, VenueType,
                        AssetPlacement, Asset, FlowAnalyticsReport, SimulationRun)
from app.schemas import FireCodeRuleOut, ViolationOut, NlpQueryRequest, NlpQueryResponse
from app.auth.middleware import get_current_user, require_premium
from app.ownership import get_owned_project
from database import get_db

router = APIRouter(prefix="/compliance", tags=["compliance"])


def _parse_json(value, default):
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default


# ========================================================================
# RULES
# ========================================================================
@router.get("/rules", response_model=list[FireCodeRuleOut])
async def list_rules(
    active_only: bool = True,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(FireCodeRule)
    if active_only:
        query = query.where(FireCodeRule.Frcode_IsActive == True)
    result = await db.execute(query.order_by(FireCodeRule.Frcode_Category, FireCodeRule.Frcode_Title))
    return [_rule_to_response(r) for r in result.scalars().all()]


# ========================================================================
# VIOLATIONS
# ========================================================================
@router.get("/projects/{proj_id}/violations", response_model=list[ViolationOut])
async def list_violations(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_project(proj_id, current_user.User_ID, db)
    result = await db.execute(
        select(ComplianceViolation).where(ComplianceViolation.Proj_ID == proj_id)
        .order_by(ComplianceViolation.Vltn_DetectedAt.desc())
    )
    return [_violation_to_response(v) for v in result.scalars().all()]


# ========================================================================
# RULE ENGINE
# ========================================================================

def _dist_point_segment(px, py, ax, ay, bx, by):
    """Distance from point (px,py) to segment (ax,ay)-(bx,by)."""
    abx, aby = bx - ax, by - ay
    apx, apy = px - ax, py - ay
    denom = abx * abx + aby * aby
    t = 0.0 if denom == 0 else max(0.0, min(1.0, (apx * abx + apy * aby) / denom))
    cx, cy = ax + t * abx, ay + t * aby
    return math.hypot(px - cx, py - cy)


def _dist_point_rect(px, py, rx, ry, rw, rh):
    """Distance from point to axis-aligned rectangle."""
    dx = max(rx - px, 0.0, px - (rx + rw))
    dy = max(ry - py, 0.0, py - (ry + rh))
    return math.hypot(dx, dy)


def _door_center(door, w, h):
    return {
        "bottom": (door["position"], h),
        "top": (door["position"], 0.0),
        "left": (0.0, door["position"]),
        "right": (w, door["position"]),
    }.get(door.get("wall"), (w / 2, h / 2))


def _door_segment(door, w, h):
    """Segment endpoints of the door opening along its wall."""
    half = door["width"] / 2
    p = door["position"]
    wall = door.get("wall")
    if wall == "bottom":
        return (p - half, h, p + half, h)
    if wall == "top":
        return (p - half, 0.0, p + half, 0.0)
    if wall == "left":
        return (0.0, p - half, 0.0, p + half)
    return (w, p - half, w, p + half)


def _corner_positions(w, h):
    return [(0.0, 0.0), (w, 0.0), (0.0, h), (w, h)]


def _rect_gap(ax, ay, aw, ah, bx, by, bw, bh):
    """Width of the walkable aisle between two axis-aligned rectangles.

    Returns None when the two rects do not form an aisle at all:
      * they overlap on both axes (no gap), or
      * they are separated on BOTH axes — i.e. diagonal neighbours. Two rects
        offset diagonally have open floor between them on the diagonal, not a
        constrained passage, so measuring a "gap" there is meaningless.

    The previous version omitted the diagonal case and reported the smaller of
    the two axis separations for every pair, which flagged large numbers of
    diagonally-offset tables as aisle-width violations that a planner could
    never resolve.
    """
    gap_x = max(bx - (ax + aw), ax - (bx + bw))
    gap_y = max(by - (ay + ah), ay - (by + bh))

    # An aisle exists only when the rects overlap on one axis and are
    # separated on the other: that separation is the passage width.
    if gap_x > 0 and gap_y <= 0:
        return gap_x
    if gap_y > 0 and gap_x <= 0:
        return gap_y
    return None


async def _load_engine_inputs(proj_id, db):
    project_result = await db.execute(select(Project).where(Project.Proj_ID == proj_id))
    project = project_result.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    width, height = 20.0, 15.0
    if project.Vntyp_ID:
        vt_result = await db.execute(select(VenueType).where(VenueType.Vntyp_ID == project.Vntyp_ID))
        vt = vt_result.scalar_one_or_none()
        if vt:
            dims = _parse_json(vt.Vntyp_Dimensions, {})
            width = float(dims.get("width", 20.0) or 20.0)
            height = float(dims.get("height", 15.0) or 15.0)
    custom = _parse_json(project.Proj_CustomDimensions, {})
    if custom:
        if custom.get("width"):
            width = float(custom["width"])
        if custom.get("height"):
            height = float(custom["height"])

    doors = custom.get("doors", [])
    windows = custom.get("windows", [])
    if not doors and not windows:
        # Default blueprint (matches the editor defaults)
        doors = [
            {"id": "d1", "wall": "bottom", "position": width / 2, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "top", "position": width * 0.75, "width": 0.91, "type": "exit"},
        ]
        windows = [
            {"id": "w1", "wall": "left", "position": height * 0.25, "width": 1.5},
            {"id": "w2", "wall": "left", "position": height * 0.75, "width": 1.5},
            {"id": "w3", "wall": "right", "position": height * 0.25, "width": 1.5},
            {"id": "w4", "wall": "right", "position": height * 0.75, "width": 1.5},
        ]

    rules_result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_IsActive == True))
    rules = {r.Frcode_Metric: r for r in rules_result.scalars().all()}

    placements_result = await db.execute(
        select(AssetPlacement, Asset)
        .join(Asset, AssetPlacement.Asset_ID == Asset.Asset_ID)
        .where(AssetPlacement.Proj_ID == proj_id)
    )
    placements = []
    for p, a in placements_result.all():
        placements.append({
            "id": p.AsstP_ID,
            "x": float(p.AsstP_X),
            "y": float(p.AsstP_Y),
            "w": float(p.AsstP_Width or a.Asset_Width),
            "h": float(p.AsstP_Height or a.Asset_Length),
            "label": p.AsstP_Label or a.Asset_Name,
            "category": a.Asset_Category,
            "name": a.Asset_Name,
        })

    return {
        "project": project,
        "width": width,
        "height": height,
        "doors": doors,
        "windows": windows,
        "rules": rules,
        "placements": placements,
    }


async def _run_engine(proj_id, db):
    inputs = await _load_engine_inputs(proj_id, db)
    W = inputs["width"]
    H = inputs["height"]
    doors = inputs["doors"]
    rules = inputs["rules"]
    placements = inputs["placements"]
    occupancy = inputs["project"].Proj_Occupancy or 0

    violations = []  # dicts to insert
    checks = []      # summary entries
    diagonal = math.hypot(W, H)
    exit_doors = [d for d in doors if d.get("type") in ("entrance", "exit")]

    def emit(rule, severity, x, y, description, frcode_id=None):
        violations.append({
            "Proj_ID": proj_id,
            "Frcode_ID": frcode_id if frcode_id is not None else getattr(rule, "Frcode_ID", None),
            "Vltn_X": round(x, 2),
            "Vltn_Y": round(y, 2),
            "Vltn_Severity": severity,
            "Vltn_Description": description,
            "Vltn_ResolvedFlag": False,
        })

    def level_of(rule):
        return "critical" if rule.Frcode_ComplianceLevel == "mandatory" else "warning"

    # ---- 1. fr1 Exit Width ----
    rule = rules.get("Exit_Width_Min")
    if rule:
        fails = 0
        for door in doors:
            if door["width"] < float(rule.Frcode_Value):
                fails += 1
                cx, cy = _door_center(door, W, H)
                emit(rule, level_of(rule), cx, cy,
                     f"Door on the {door.get('wall')} wall is {door['width']}m wide — below the {float(rule.Frcode_Value)}m minimum ({rule.Frcode_Section}).")
        checks.append({"rule_id": "fr1", "metric": "Exit_Width_Min", "title": rule.Frcode_Title,
                       "status": "fail" if fails else "pass",
                       "detail": f"{fails} door(s) below minimum" if fails else "All doors meet the minimum width."})
    else:
        checks.append({"rule_id": "fr1", "metric": "Exit_Width_Min", "title": "Minimum Exit Width", "status": "pass", "detail": "Rule not configured."})

    # ---- 2. fr2 Aisle Width ----
    rule = rules.get("Aisle_Width_Min")
    # Wall-mounted signage & safety items don't form aisles — only furniture/structures count
    aisle_objects = [p for p in placements if p["category"] in ("Furniture & Seating", "Structures")]
    if rule:
        fails = 0
        required = float(rule.Frcode_Value)
        for i in range(len(aisle_objects)):
            for j in range(i + 1, len(aisle_objects)):
                a, b = aisle_objects[i], aisle_objects[j]
                gap = _rect_gap(a["x"], a["y"], a["w"], a["h"], b["x"], b["y"], b["w"], b["h"])
                if gap is not None and gap < required:
                    fails += 1
                    mx = (a["x"] + a["w"] / 2 + b["x"] + b["w"] / 2) / 2
                    my = (a["y"] + a["h"] / 2 + b["y"] + b["h"] / 2) / 2
                    emit(rule, level_of(rule), mx, my,
                         f"Aisle between '{a['label']}' and '{b['label']}' is {gap:.2f}m — below the {required}m minimum ({rule.Frcode_Section}).")
        checks.append({"rule_id": "fr2", "metric": "Aisle_Width_Min", "title": rule.Frcode_Title,
                       "status": "fail" if fails else "pass",
                       "detail": f"{fails} aisle gap(s) below minimum" if fails else "All aisles meet the minimum width."})
    else:
        checks.append({"rule_id": "fr2", "metric": "Aisle_Width_Min", "title": "Minimum Aisle Width", "status": "pass", "detail": "Rule not configured."})

    # ---- 3. fr3 Exit Clearance ----
    rule = rules.get("Exit_Clearance_Min")
    # Exit signage sits above doors by design — only furniture/structures obstruct the zone
    clearance_objects = [p for p in placements if p["category"] in ("Furniture & Seating", "Structures")]
    if rule:
        fails = 0
        required = float(rule.Frcode_Value)
        for door in doors:
            ax, ay, bx, by = _door_segment(door, W, H)
            for p in clearance_objects:
                d = _dist_point_rect((ax + bx) / 2, (ay + by) / 2, p["x"], p["y"], p["w"], p["h"])
                if d < required:
                    fails += 1
                    emit(rule, level_of(rule), p["x"] + p["w"] / 2, p["y"] + p["h"] / 2,
                         f"'{p['label']}' is {d:.2f}m from the door on the {door.get('wall')} wall — inside the {required}m exit clearance zone ({rule.Frcode_Section}).")
        checks.append({"rule_id": "fr3", "metric": "Exit_Clearance_Min", "title": rule.Frcode_Title,
                       "status": "fail" if fails else "pass",
                       "detail": f"{fails} obstruction(s) in exit clearance zones" if fails else "Exit clearance zones are clear."})
    else:
        checks.append({"rule_id": "fr3", "metric": "Exit_Clearance_Min", "title": "Exit Clearance Zone", "status": "pass", "detail": "Rule not configured."})

    # ---- 4. fr4 Occupant Load ----
    rule = rules.get("Occupant_Load_Factor")
    if rule:
        factor = float(rule.Frcode_Value)
        max_occupancy = int((W * H) / factor)
        if occupancy > max_occupancy:
            emit(rule, level_of(rule), W / 2, H / 2,
                 f"Occupant load of {occupancy} exceeds the maximum of {max_occupancy} for this floor area at {factor} sqm/person ({rule.Frcode_Section}).")
            checks.append({"rule_id": "fr4", "metric": "Occupant_Load_Factor", "title": rule.Frcode_Title,
                           "status": "fail", "detail": f"{occupancy} occupants vs max {max_occupancy}."})
        else:
            checks.append({"rule_id": "fr4", "metric": "Occupant_Load_Factor", "title": rule.Frcode_Title,
                           "status": "pass", "detail": f"{occupancy} occupants within max {max_occupancy}."})
    else:
        checks.append({"rule_id": "fr4", "metric": "Occupant_Load_Factor", "title": "Occupant Load Factor", "status": "pass", "detail": "Rule not configured."})

    # ---- 5. fr5 Travel Distance ----
    rule = rules.get("Travel_Dist_Max")
    travel_trace = None
    if rule:
        required = float(rule.Frcode_Value)
        worst, worst_pos, nearest_door = 0.0, (W / 2, H / 2), None
        door_centers = [_door_center(d, W, H) for d in doors]
        if door_centers:
            for cx, cy in _corner_positions(W, H):
                best_i = min(range(len(door_centers)), key=lambda i: math.hypot(cx - door_centers[i][0], cy - door_centers[i][1]))
                d = math.hypot(cx - door_centers[best_i][0], cy - door_centers[best_i][1])
                if d > worst:
                    worst, worst_pos, nearest_door = d, (cx, cy), door_centers[best_i]
            if worst > required:
                emit(rule, level_of(rule), worst_pos[0], worst_pos[1],
                     f"Farthest point is {worst:.1f}m from the nearest exit — exceeds the {required}m maximum travel distance ({rule.Frcode_Section}).")
        if nearest_door:
            travel_trace = {
                "from": [round(worst_pos[0], 2), round(worst_pos[1], 2)],
                "to": [round(nearest_door[0], 2), round(nearest_door[1], 2)],
                "distance": round(worst, 2),
                "max_allowed": required,
            }
        checks.append({"rule_id": "fr5", "metric": "Travel_Dist_Max", "title": rule.Frcode_Title,
                       "status": "fail" if worst > required else "pass",
                       "detail": f"Max travel distance {worst:.1f}m" if door_centers else "No doors placed."})
    else:
        checks.append({"rule_id": "fr5", "metric": "Travel_Dist_Max", "title": "Maximum Travel Distance", "status": "pass", "detail": "Rule not configured."})

    # ---- 6. fr6 Extinguisher Spacing ----
    rule = rules.get("Extinguisher_Spacing_Max")
    if rule:
        required = float(rule.Frcode_Value)
        extinguishers = [p for p in placements
                         if p["category"] == "Signage & Safety" and "extinguisher" in p["name"].lower()]
        if extinguishers:
            worst, worst_pos = 0.0, None
            for cx, cy in _corner_positions(W, H):
                d = min(math.hypot(cx - (e["x"] + e["w"] / 2), cy - (e["y"] + e["h"] / 2)) for e in extinguishers)
                if d > worst:
                    worst, worst_pos = d, (cx, cy)
            if worst > required:
                emit(rule, level_of(rule), worst_pos[0], worst_pos[1],
                     f"Fire extinguisher coverage gap: farthest corner is {worst:.1f}m from the nearest extinguisher (limit {required}m, {rule.Frcode_Section}).")
            checks.append({"rule_id": "fr6", "metric": "Extinguisher_Spacing_Max", "title": rule.Frcode_Title,
                           "status": "fail" if worst > required else "pass",
                           "detail": f"Worst coverage {worst:.1f}m"})
        else:
            emit(rule, level_of(rule), W / 2, H / 2,
                 f"No fire extinguishers placed — maximum {required}m travel distance cannot be met ({rule.Frcode_Section}).")
            checks.append({"rule_id": "fr6", "metric": "Extinguisher_Spacing_Max", "title": rule.Frcode_Title,
                           "status": "warn", "detail": "No extinguishers placed."})
    else:
        checks.append({"rule_id": "fr6", "metric": "Extinguisher_Spacing_Max", "title": "Fire Extinguisher Placement", "status": "pass", "detail": "Rule not configured."})

    # ---- 7. fr7 Dead-End (dormant — single room) ----
    checks.append({"rule_id": "fr7", "metric": "DeadEnd_Corridor_Max", "title": "Dead-End Corridor Limit",
                   "status": "pass", "detail": "No corridors in this layout — rule dormant."})

    # ---- 8. d1 Number of Exits (derived) ----
    required_exits = 2 if occupancy < 500 else 3 if occupancy < 1000 else 4
    exit_count = len(exit_doors)
    if exit_count < required_exits:
        emit(None, "critical", W / 2, H / 2,
             f"Only {exit_count} exit door(s) placed — occupant load of {occupancy} requires at least {required_exits} exits (RA 9514 RIRR 2019, Rule 10).", None)
        checks.append({"rule_id": "d1", "metric": "Number_Of_Exits", "title": "Number of Exits",
                       "status": "fail", "detail": f"{exit_count} of {required_exits} required exits."})
    else:
        checks.append({"rule_id": "d1", "metric": "Number_Of_Exits", "title": "Number of Exits",
                       "status": "pass", "detail": f"{exit_count} exits — requirement met."})

    # ---- 9. d2 Exit Separation (derived) ----
    if len(exit_doors) >= 2:
        centers = [_door_center(d, W, H) for d in exit_doors]
        best_pair, best_dist = None, 0.0
        for i in range(len(centers)):
            for j in range(i + 1, len(centers)):
                d = math.hypot(centers[i][0] - centers[j][0], centers[i][1] - centers[j][1])
                if d > best_dist:
                    best_dist, best_pair = d, (centers[i], centers[j])
        required_sep = diagonal / 2
        if best_dist < required_sep:
            mx = (best_pair[0][0] + best_pair[1][0]) / 2
            my = (best_pair[0][1] + best_pair[1][1]) / 2
            emit(None, "critical", mx, my,
                 f"Best-separated exits are {best_dist:.1f}m apart — must be at least {required_sep:.1f}m ({diagonal:.1f}m diagonal × ½, RA 9514 RIRR 2019, Rule 10).", None)
            checks.append({"rule_id": "d2", "metric": "Exit_Separation", "title": "Exit Separation",
                           "status": "fail", "detail": f"Separation {best_dist:.1f}m vs required {required_sep:.1f}m."})
        else:
            checks.append({"rule_id": "d2", "metric": "Exit_Separation", "title": "Exit Separation",
                           "status": "pass", "detail": f"Separation {best_dist:.1f}m — requirement met."})
    else:
        checks.append({"rule_id": "d2", "metric": "Exit_Separation", "title": "Exit Separation",
                       "status": "pass", "detail": "Fewer than two exits — covered by the Number of Exits check."})

    # ---- 10. d3 Seating Row Spacing (derived) ----
    seating = [p for p in placements if p["category"] == "Furniture & Seating"]
    row_fails = 0
    if len(seating) >= 2:
        # Group by row (same y within 0.5m), sort rows, check back-to-back gaps
        rows = {}
        for p in seating:
            key = None
            for rk in rows:
                if abs(rk - p["y"]) <= 0.5:
                    key = rk
                    break
            if key is None:
                key = p["y"]
                rows[key] = []
            rows[key].append(p)
        sorted_rows = sorted(rows.items())
        for (ry1, row1), (ry2, row2) in zip(sorted_rows, sorted_rows[1:]):
            h1 = max(p["h"] for p in row1)
            h2 = max(p["h"] for p in row2)
            gap = (ry2 - h2 / 2) - (ry1 + h1 / 2)
            if 0 < gap < 0.83:
                row_fails += 1
                emit(None, "warning", W / 2, (ry1 + ry2) / 2,
                     f"Back-to-back seating row spacing is {gap:.2f}m — below the 0.83m minimum (RA 9514 RIRR 2019).", None)
    checks.append({"rule_id": "d3", "metric": "Seating_Row_Spacing", "title": "Seating Row Spacing",
                   "status": "warn" if row_fails else "pass",
                   "detail": f"{row_fails} tight row gap(s)" if row_fails else "Row spacing meets the minimum."})

    # ---- Score ----
    critical = sum(1 for v in violations if v["Vltn_Severity"] == "critical")
    warning = sum(1 for v in violations if v["Vltn_Severity"] == "warning")
    score = max(0, 100 - (critical * 15 + warning * 5))

    summary = {
        "total_exits": exit_count,
        "occupant_load": occupancy,
        "obstructions": len(violations),
        "score": score,
        "checks": checks,
        "travel_trace": travel_trace,
    }
    return violations, summary


@router.post("/projects/{proj_id}/check")
async def run_compliance_check(
    proj_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Run the deterministic rule engine: replaces the project's violation set
    and returns violations + summary (score, findings, per-rule results)."""
    project = await get_owned_project(proj_id, current_user.User_ID, db)
    violations, summary = await _run_engine(proj_id, db)

    # Replace the existing violation set
    await db.execute(delete(ComplianceViolation).where(ComplianceViolation.Proj_ID == proj_id))
    rows = [ComplianceViolation(**v) for v in violations]
    db.add_all(rows)

    # Persist the score so the dashboard and project list can show it. Without
    # this the API returned no score at all and every project rendered as 0%.
    project.Proj_SafetyScore = summary.get("score")
    project.Proj_LastCheckedAt = datetime.now(timezone.utc)
    # Derive the layout status the KB defines for Proj_Status' sibling display
    # (Safe / Warning / Violation) from the same run.
    if any(v.get("Vltn_Severity") == "critical" for v in violations):
        summary["status"] = "violation"
    elif violations:
        summary["status"] = "warning"
    else:
        summary["status"] = "safe"

    await db.commit()
    for r in rows:
        await db.refresh(r)

    return {
        "violations": [_violation_to_response(v) for v in rows],
        "summary": summary,
    }


@router.patch("/violations/{violation_id}/resolve", response_model=ViolationOut)
async def resolve_violation(
    violation_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Join through Project so a planner can only resolve violations on their
    # own layouts — the violation ID alone is a guessable integer.
    result = await db.execute(
        select(ComplianceViolation)
        .join(Project, Project.Proj_ID == ComplianceViolation.Proj_ID)
        .where(
            ComplianceViolation.Vltn_ID == violation_id,
            Project.Owner_ID == current_user.User_ID,
            Project.Proj_DeletedAt.is_(None),
        )
    )
    violation = result.scalar_one_or_none()
    if not violation:
        raise HTTPException(status_code=404, detail="Violation not found")
    violation.Vltn_ResolvedFlag = True
    await db.commit()
    await db.refresh(violation)
    return _violation_to_response(violation)


# ========================================================================
# NLP QUERY
# ========================================================================
@router.post("/projects/{proj_id}/nlp-query", response_model=NlpQueryResponse)
async def nlp_query(
    proj_id: int,
    body: NlpQueryRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Keyword-based rule lookup grounded in the live FireCodeRule values.
    (Gemini chat integration planned as future work — see COMPLIANCE-ENGINE.md.)"""
    await get_owned_project(proj_id, current_user.User_ID, db)
    q = body.query.lower()
    rules_result = await db.execute(select(FireCodeRule).where(FireCodeRule.Frcode_IsActive == True))
    rules = {r.Frcode_Metric: r for r in rules_result.scalars().all()}

    def rule_answer(metric, extra=""):
        r = rules.get(metric)
        if not r:
            return "I do not have that rule configured yet."
        return f"{r.Frcode_Description} Enforced threshold: {float(r.Frcode_Value)} {r.Frcode_Unit or ''} ({r.Frcode_Section}). {extra}".strip()

    if "aisle" in q or "lapad" in q or "corridor" in q:
        resp = rule_answer("Aisle_Width_Min")
    elif "clearance" in q or "obstruction" in q:
        resp = rule_answer("Exit_Clearance_Min", "Keep the zone around every exit door free of furniture and displays.")
    elif "food" in q or "pagkain" in q:
        resp = rule_answer("Exit_Clearance_Min", "Food stations near exits are a common critical violation — relocate them to a non-egress wall.")
    elif "capacity" in q or "occupant" in q or "tao" in q or "ilang" in q:
        resp = rule_answer("Occupant_Load_Factor")
    elif "exit" in q or "labasan" in q:
        resp = rule_answer("Exit_Width_Min", "See also: travel distance and exit count requirements.")
    elif "extinguisher" in q or "fire ext" in q:
        resp = rule_answer("Extinguisher_Spacing_Max")
    elif "travel" in q or "distansya" in q:
        resp = rule_answer("Travel_Dist_Max")
    elif "dead" in q:
        resp = rule_answer("DeadEnd_Corridor_Max")
    else:
        resp = "I do not have a specific rule matching your query. Try keywords like aisle, exit, clearance, capacity, extinguisher, or travel distance — or check the Fire Code References page."

    return NlpQueryResponse(query=body.query, response=resp)


# ========================================================================
# BFP AUDIT EXPORT
# ========================================================================
@router.get("/projects/{proj_id}/audit")
async def export_bfp_audit(
    proj_id: int,
    current_user: User = Depends(require_premium),
    db: AsyncSession = Depends(get_db),
):
    """Printable RA 9514 audit, structured after BFP Form BFP-QSF-FSED-061.

    Runs the engine fresh rather than reading stored violations, so the
    document can never describe a layout the planner has since changed.
    """
    project = await get_owned_project(proj_id, current_user.User_ID, db)

    inputs = await _load_engine_inputs(proj_id, db)
    violations, summary = await _run_engine(proj_id, db)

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
            "wall": door.get("wall"), "type": door.get("type"),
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

    evacuation = await _latest_evacuation(proj_id, db)

    pdf_bytes = await anyio.to_thread.run_sync(build_audit_pdf, {
        "project": {
            "name": project.Proj_Name,
            "venue_name": project.Proj_VenueName,
            "event_date": project.Proj_EventDate.isoformat() if project.Proj_EventDate else None,
            "width": width, "height": height,
        },
        "summary": {
            "score": summary.get("score"),
            "occupant_load": summary.get("occupant_load"),
            "max_occupant_load": int(width * height / load_factor) if load_factor else None,
        },
        "checks": summary.get("checks", []),
        "violations": findings,
        "exits": exits,
        "load_factor": load_factor,
        "rule_count": len(rules),
        "evacuation": evacuation,
    })

    filename = f"BFP-Audit-{_slug(project.Proj_Name)}.pdf"
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def _latest_evacuation(proj_id: int, db: AsyncSession) -> dict | None:
    """RSET from the project's most recent simulation, if any."""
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
    return {
        "rset_seconds": far.Far_Rset,
        "phase": sim.Sim_EventPhase,
        "engine": "Social Force Model",
        "agent_count": far.Far_MaxCrowdCount,
    }


def _slug(name: str) -> str:
    keep = [c if (c.isalnum() or c in "-_") else "-" for c in (name or "layout")]
    return "".join(keep).strip("-")[:60] or "layout"


# ========================================================================
# HELPERS
# ========================================================================
def _rule_to_response(r: FireCodeRule) -> dict:
    return {
        "Frcode_ID": r.Frcode_ID,
        "Frcode_Category": r.Frcode_Category,
        "Frcode_Section": r.Frcode_Section,
        "Frcode_Title": r.Frcode_Title,
        "Frcode_Metric": r.Frcode_Metric,
        "Frcode_Value": float(r.Frcode_Value),
        "Frcode_Unit": r.Frcode_Unit,
        "Frcode_Operator": r.Frcode_Operator,
        "Frcode_Description": r.Frcode_Description,
        "Frcode_ComplianceLevel": r.Frcode_ComplianceLevel,
        "Frcode_Version": r.Frcode_Version,
        "Frcode_IsActive": r.Frcode_IsActive,
        "Frcode_UpdatedAt": r.Frcode_UpdatedAt.isoformat() if r.Frcode_UpdatedAt else None,
    }


def _violation_to_response(v: ComplianceViolation) -> dict:
    return {
        "Vltn_ID": v.Vltn_ID,
        "Proj_ID": v.Proj_ID,
        "Frcode_ID": v.Frcode_ID,
        # `is not None`, not a truthiness test: the engine emits violations at
        # room corners including (0.0, 0.0), and `if v.Vltn_X` turned a real
        # coordinate of 0 into null, dropping those pins off the blueprint.
        "Vltn_X": float(v.Vltn_X) if v.Vltn_X is not None else None,
        "Vltn_Y": float(v.Vltn_Y) if v.Vltn_Y is not None else None,
        "Vltn_Severity": v.Vltn_Severity,
        "Vltn_Description": v.Vltn_Description,
        "Vltn_ResolvedFlag": v.Vltn_ResolvedFlag,
        "Vltn_DetectedAt": v.Vltn_DetectedAt.isoformat() if v.Vltn_DetectedAt else None,
    }
