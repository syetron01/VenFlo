"""Regression tests for Violation Check engine, PDF audit, Auto-Resolve, and NLP fixes."""

from types import SimpleNamespace

from shapely.geometry import Polygon

from app.compliance.audit import assemble_audit_data
from app.compliance.audit_pdf import build_audit_pdf
from app.compliance.autoresolve import _clears_doors, _plan_moves
from app.compliance.router import (
    _dist_segment_obb,
    _evaluate,
    compliance_project_answer_facts,
)


def _rule(metric, value, rid=1, section="RA 9514 RIRR 2019", level="mandatory", unit="m"):
    return SimpleNamespace(
        Frcode_ID=rid,
        Frcode_Metric=metric,
        Frcode_Value=value,
        Frcode_Section=section,
        Frcode_Title=metric.replace("_", " "),
        Frcode_ComplianceLevel=level,
        Frcode_Unit=unit,
        Frcode_Operator=">=",
        Frcode_Description="",
        Frcode_OccupancyClass=None,
    )


def _base_inputs(**overrides):
    data = {
        "project": SimpleNamespace(
            Proj_Name="Test Hall",
            Proj_VenueName="Main Venue",
            Proj_Occupancy=50,
            Proj_OccupancyClass="A-1",
            Proj_OccupancyClassConfirmed=True,
            Proj_EventDate=None,
            Proj_Version=1,
        ),
        "width": 20.0,
        "height": 15.0,
        "doors": [
            {"id": "d-wide", "wall": "bottom", "position": 10.0, "width": 2.0, "type": "exit"},
            {"id": "d-top", "wall": "top", "position": 10.0, "width": 1.0, "type": "exit"},
        ],
        "windows": [],
        "columns": [],
        "partitions": [],
        "boundary": None,
        "rules": {
            "Exit_Width_Min": _rule("Exit_Width_Min", 0.91, rid=1),
            "Exit_Clearance_Min": _rule("Exit_Clearance_Min", 1.5, rid=3, level="recommended"),
        },
        "placements": [],
        "occupancy": 50,
        "occupancy_class": "A-1",
        "occupancy_class_confirmed": True,
        "geometry_source": "project",
        "geometry_limitations": [],
    }
    data.update(overrides)
    return data


def test_fr3_wide_door_edge_blockage_is_critical():
    """An asset touching the edge of a 2.0m door (0.9m from midpoint) must trigger critical blockage."""
    # Door spans x=[9.0, 11.0] on y=15.0. Place asset at x=10.8..11.8, y=14.0..15.0.
    # Distance to midpoint (10.0, 15.0) is 0.8m, but distance to door segment is 0.0m.
    assert _dist_segment_obb(9.0, 15.0, 11.0, 15.0, 10.8, 14.0, 1.0, 1.0, 0) == 0.0

    inputs = _base_inputs(
        placements=[
            {"id": 1, "x": 10.8, "y": 14.0, "w": 1.0, "h": 1.0, "rotation": 0,
             "label": "Speaker", "category": "Furniture & Seating", "name": "Speaker"}
        ]
    )
    violations, summary = _evaluate(1, inputs)
    fr3_viols = [v for v in violations if v["Frcode_ID"] == 3]
    assert any(v["Vltn_Severity"] == "critical" and "directly blocks" in v["Vltn_Description"] for v in fr3_viols)
    fr3_check = next(c for c in summary["checks"] if c["rule_id"] == "fr3")
    assert fr3_check["status"] == "fail"

    # Auto-resolve door clearance must also reject this spot.
    assert not _clears_doors(10.8, 14.0, inputs["placements"][0], inputs["doors"], 20.0, 15.0, 1.5)


def test_d3_unequal_depth_row_spacing_and_pin_x():
    """d3 must compute exact clear front-to-back row gap (< 305 mm per §10.2.8.2 para H.1.a) and place the pin over the rows."""
    # Row 1: x=[1.0, 3.0], y=2.0, h=1.0 -> bottom=3.0
    # Row 2: x=[1.0, 3.0], y=3.20, h=0.4 -> top=3.20 -> true clear gap = 0.20m (< 0.305m)
    inputs = _base_inputs(
        placements=[
            {"id": 1, "x": 1.0, "y": 2.0, "w": 2.0, "h": 1.0, "rotation": 0,
             "label": "Row 1", "category": "Furniture & Seating", "name": "Chairs"},
            {"id": 2, "x": 1.0, "y": 3.20, "w": 2.0, "h": 0.4, "rotation": 0,
             "label": "Row 2", "category": "Furniture & Seating", "name": "Chairs"},
        ]
    )
    violations, _ = _evaluate(1, inputs)
    d3_viols = [v for v in violations if "seating rows" in v["Vltn_Description"].lower()]
    assert len(d3_viols) == 1
    assert "0.20m" in d3_viols[0]["Vltn_Description"]
    assert "10.2.8.2 para H.1.a" in d3_viols[0]["Vltn_Description"]
    assert d3_viols[0]["Vltn_X"] == 2.0  # horizontal center of rows [1..3], not W/2 (10.0)
    assert d3_viols[0]["Vltn_Y"] == 3.1  # midpoint between 3.0 and 3.20


def test_d3_ignores_non_seating_tables_and_passes_at_305mm():
    """Tables are not seating rows, and chair rows >= 305 mm clear gap must pass d3."""
    inputs = _base_inputs(
        placements=[
            {"id": 1, "x": 1.0, "y": 2.0, "w": 2.0, "h": 1.0, "rotation": 0,
             "label": "Table 1", "category": "Furniture & Seating", "name": "Rectangular Table"},
            {"id": 2, "x": 1.0, "y": 3.20, "w": 2.0, "h": 1.0, "rotation": 0,
             "label": "Table 2", "category": "Furniture & Seating", "name": "Rectangular Table"},
            {"id": 3, "x": 6.0, "y": 2.0, "w": 2.0, "h": 0.5, "rotation": 0,
             "label": "Chairs 1", "category": "Furniture & Seating", "name": "Folding Chair"},
            {"id": 4, "x": 6.0, "y": 2.85, "w": 2.0, "h": 0.5, "rotation": 0,
             "label": "Chairs 2", "category": "Furniture & Seating", "name": "Folding Chair"},
        ]
    )
    _, summary = _evaluate(1, inputs)
    d3 = next(c for c in summary["checks"] if c["rule_id"] == "d3")
    assert d3["status"] == "pass"


def test_d1_exact_rirr_exit_count_boundaries():
    """RIRR 2019 §10.2.5.2 para G.2: <=500 -> 2 exits, 501-1000 -> 3 exits, >1000 -> 4 exits."""
    two_doors = [
        {"id": "d1", "wall": "bottom", "position": 4.0, "width": 1.2, "type": "exit"},
        {"id": "d2", "wall": "top", "position": 16.0, "width": 1.2, "type": "exit"},
    ]
    three_doors = two_doors + [
        {"id": "d3", "wall": "left", "position": 7.5, "width": 1.2, "type": "exit"},
    ]
    # 500 occupants -> 2 exits pass
    _, s500 = _evaluate(1, _base_inputs(doors=two_doors, occupancy=500))
    assert next(c for c in s500["checks"] if c["rule_id"] == "d1")["status"] == "pass"
    # 501 occupants -> 2 exits fail, 3 exits pass
    _, s501_fail = _evaluate(1, _base_inputs(doors=two_doors, occupancy=501))
    assert next(c for c in s501_fail["checks"] if c["rule_id"] == "d1")["status"] == "fail"
    _, s501_pass = _evaluate(1, _base_inputs(doors=three_doors, occupancy=501))
    assert next(c for c in s501_pass["checks"] if c["rule_id"] == "d1")["status"] == "pass"
    # 1000 occupants -> 3 exits pass (was off-by-one bug before!)
    _, s1000 = _evaluate(1, _base_inputs(doors=three_doors, occupancy=1000))
    assert next(c for c in s1000["checks"] if c["rule_id"] == "d1")["status"] == "pass"
    # 1001 occupants -> 3 exits fail
    _, s1001 = _evaluate(1, _base_inputs(doors=three_doors, occupancy=1001))
    assert next(c for c in s1001["checks"] if c["rule_id"] == "d1")["status"] == "fail"


def test_d2_nearest_edge_separation_measurement():
    """RIRR 2019 §10.2.5.2 para H.4.b measures straight-line distance between nearest door edges."""
    # 20x15 room -> diagonal = 25.0m; 1/2 diag = 12.5m, 1/3 diag = 8.33m.
    # Two 2.0m-wide doors on bottom wall at x=3.0 ([2..4]) and x=16.0 ([15..17]):
    # center-to-center = 13.0m (>= 12.5m), but nearest-edge = 15.0 - 4.0 = 11.0m (< 12.5m -> warn).
    doors = [
        {"id": "d1", "wall": "bottom", "position": 3.0, "width": 2.0, "type": "exit"},
        {"id": "d2", "wall": "bottom", "position": 16.0, "width": 2.0, "type": "exit"},
    ]
    _, summary = _evaluate(1, _base_inputs(doors=doors))
    d2 = next(c for c in summary["checks"] if c["rule_id"] == "d2")
    assert d2["status"] == "warn"
    assert "11.0m" in d2["detail"]


def test_d4_egress_capacity_and_main_other_distribution():
    """d4 enforces 5.0 mm/person total width (§10.2.5.2 para C) plus 1/2 main & 2/3 other (§10.2.8.2 para C)."""
    # 400 occupants -> req total = 2.00m, main >= 1.00m, other >= 1.333m.
    # Two 0.91m doors = 1.82m (< 2.00m) -> fail.
    narrow_doors = [
        {"id": "d1", "wall": "bottom", "position": 4.0, "width": 0.91, "type": "exit", "swing": "outward"},
        {"id": "d2", "wall": "top", "position": 16.0, "width": 0.91, "type": "exit", "swing": "outward"},
    ]
    v_fail, s_fail = _evaluate(1, _base_inputs(doors=narrow_doors, occupancy=400))
    assert next(c for c in s_fail["checks"] if c["rule_id"] == "d4")["status"] == "fail"
    assert any("5.0 mm/person" in v["Vltn_Description"] for v in v_fail)

    # Adequate main (1.40m >= 1.00m) and other (1.40m >= 1.333m) -> total 2.80m -> pass.
    ok_doors = [
        {"id": "d1", "wall": "bottom", "position": 4.0, "width": 1.40, "type": "exit", "swing": "outward"},
        {"id": "d2", "wall": "top", "position": 16.0, "width": 1.40, "type": "exit", "swing": "outward"},
    ]
    _, s_pass = _evaluate(1, _base_inputs(doors=ok_doors, occupancy=400))
    assert next(c for c in s_pass["checks"] if c["rule_id"] == "d4")["status"] == "pass"


def test_d5_exit_door_swing_direction():
    """d5 flags inward-swinging doors as critical when occupancy >= 50 (§10.2.5.3 para B.1)."""
    inward_doors = [
        {"id": "d1", "wall": "bottom", "position": 4.0, "width": 1.2, "type": "exit", "swing": "inward"},
        {"id": "d2", "wall": "top", "position": 16.0, "width": 1.2, "type": "exit", "swing": "outward"},
    ]
    viols, summary = _evaluate(1, _base_inputs(doors=inward_doors, occupancy=100))
    d5 = next(c for c in summary["checks"] if c["rule_id"] == "d5")
    assert d5["status"] == "fail"
    assert any("swings inward" in v["Vltn_Description"] for v in viols)


def test_mep_fire_protection_rules_not_emitted_for_event_planners():
    """Fixed building MEP triggers (FDAS, sprinklers, standpipes) are excluded for Event Planners."""
    doors = [
        {"id": "d1", "wall": "bottom", "position": 4.0, "width": 1.2, "type": "exit", "swing": "outward"},
        {"id": "d2", "wall": "top", "position": 16.0, "width": 1.2, "type": "exit", "swing": "outward"},
        {"id": "d3", "wall": "left", "position": 7.5, "width": 1.2, "type": "exit", "swing": "outward"},
        {"id": "d4", "wall": "right", "position": 7.5, "width": 1.2, "type": "exit", "swing": "outward"},
    ]
    _, summary = _evaluate(1, _base_inputs(doors=doors, occupancy=1200, width=40.0, height=40.0))
    assert summary["triggered_systems"] == []
    assert not any(c["rule_id"] == "d6" for c in summary["checks"])


def test_audit_exits_three_tier_status_and_pdf_with_space_syntax():
    """audit.py must classify exit widths into fail (<0.71), warn (0.71-0.91 / >1.22), and pass."""
    inputs = _base_inputs(
        doors=[
            {"id": "d1", "wall": "bottom", "position": 4.0, "width": 0.65, "type": "exit"},
            {"id": "d2", "wall": "top", "position": 10.0, "width": 0.85, "type": "exit"},
            {"id": "d3", "wall": "left", "position": 7.0, "width": 1.00, "type": "exit"},
            {"id": "d4", "wall": "right", "position": 7.0, "width": 1.50, "type": "exit"},
        ]
    )
    violations, summary = _evaluate(1, inputs)
    payload = assemble_audit_data(inputs["project"], inputs, violations, summary)
    statuses = [e["width_status"] for e in payload["exits"]]
    assert statuses == ["fail", "warn", "pass", "warn"]
    assert [e["meets_min_width"] for e in payload["exits"]] == [False, True, True, True]

    pdf_bytes = build_audit_pdf(payload)
    assert pdf_bytes.startswith(b"%PDF")
    assert len(pdf_bytes) > 1000


def test_autoresolve_post_pass_reports_out_of_floor_stuck():
    """If an asset cannot fit inside an irregular floor polygon, post-pass _offenders must mark it stuck."""
    tiny_floor = Polygon([(0, 0), (1, 0), (1, 1), (0, 1)])
    placements = [
        {"id": 1, "x": 5.0, "y": 5.0, "w": 3.0, "h": 3.0, "rotation": 0,
         "label": "Huge Stage", "category": "Structures", "name": "Stage"},
    ]
    _actions, stuck, _work = _plan_moves(placements, [], 10.0, 10.0, 1.12, 1.5, floor=tiny_floor)
    assert "Huge Stage" in stuck


def test_nlp_facts_uses_summary_floor_area():
    """compliance_project_answer_facts must report physical summary floor_area, not bounding box W*H."""
    inputs = _base_inputs(width=20.0, height=15.0)
    summary = {"score": 100, "checks": [], "floor_area": 212.5}
    facts = compliance_project_answer_facts(inputs, [], summary, [])
    assert facts["layout"]["floor_area_sqm"] == 212.5


def test_dynamic_assets_evaluated_for_exit_clearance_aisle_and_travel():
    """Dynamic Assets must be checked by fr3 exit clearance, fr2 aisle width, fr5 travel, and Auto-Resolve."""
    inputs = _base_inputs(
        placements=[
            {"id": 1, "x": 9.3, "y": 13.6, "w": 1.4, "h": 1.4, "rotation": 0,
             "label": "Dynamic Round Table", "category": "Dynamic Assets", "name": "Dynamic Round Table"},
            {"id": 2, "x": 9.3, "y": 11.8, "w": 1.4, "h": 1.4, "rotation": 0,
             "label": "Dynamic Square Table", "category": "Dynamic Assets", "name": "Dynamic Square Table"},
        ],
        rules={
            "Exit_Width_Min": _rule("Exit_Width_Min", 0.91, rid=1),
            "Aisle_Width_Min": _rule("Aisle_Width_Min", 1.12, rid=2),
            "Exit_Clearance_Min": _rule("Exit_Clearance_Min", 1.5, rid=3, level="recommended"),
            "Travel_Dist_Max": _rule("Travel_Dist_Max", 30.0, rid=5),
        },
    )
    violations, summary = _evaluate(1, inputs)
    assert any(v["Frcode_ID"] == 3 and v["Vltn_Severity"] == "critical" for v in violations)
    assert any(v["Frcode_ID"] == 2 and v["Vltn_Severity"] == "critical" for v in violations)
    assert next(c for c in summary["checks"] if c["rule_id"] == "fr3")["status"] == "fail"
    assert next(c for c in summary["checks"] if c["rule_id"] == "fr2")["status"] == "fail"

    actions, _stuck, _work = _plan_moves(inputs["placements"], inputs["doors"], 20.0, 15.0, 1.12, 1.5)
    assert len(actions) >= 1


def test_acknowledge_warning_persists_across_recheck_and_unmutes_on_critical():
    """Silenced warnings stay acknowledged across re-checks, auto-unmute on critical, and stay in PDF."""
    import asyncio
    from types import SimpleNamespace
    import pytest
    from fastapi import HTTPException
    from app.compliance import router as cr
    from app.schemas import AcknowledgeViolationRequest

    # 1. Warning placement at 1.00 m from door (>= 0.71m, < 1.50m) -> fr3 warning with stable fingerprint
    warn_inputs = _base_inputs(
        placements=[
            {"id": 42, "x": 9.5, "y": 13.0, "w": 1.0, "h": 1.0, "rotation": 0,
             "label": "Stage", "category": "Structures", "name": "Stage"}
        ],
    )
    viols_warn, summary_warn = _evaluate(1, warn_inputs)
    fr3_warn = [v for v in viols_warn if v["Frcode_ID"] == 3]
    assert len(fr3_warn) == 1
    assert fr3_warn[0]["Vltn_Severity"] == "warning"
    fp = fr3_warn[0]["Vltn_Fingerprint"]
    assert fp == "fr3:d-wide:42"

    # 2. Simulate apply_check_state with that fingerprint acknowledged on Project
    fake_proj = SimpleNamespace(
        Proj_ID=1,
        Proj_SafetyScore=summary_warn["score"],
        Proj_LastCheckedAt=None,
        Proj_AcknowledgedWarnings=[{"fingerprint": fp}],
    )

    class _FakeDb:
        def __init__(self, proj):
            self.proj = proj
        async def execute(self, stmt, *a, **kw):
            return SimpleNamespace()
        async def get(self, model, ident):
            return self.proj
        def add_all(self, rows):
            pass

    score_before = summary_warn["score"]
    asyncio.run(cr.apply_check_state(1, viols_warn, summary_warn, _FakeDb(fake_proj)))
    assert fr3_warn[0]["Vltn_AcknowledgedFlag"] is True
    # Score stays honest (not boosted to 100)
    assert summary_warn["score"] == score_before
    assert summary_warn["score"] < 100

    # 3. PDF audit still includes the acknowledged warning tagged as Acknowledged
    payload = assemble_audit_data(fake_proj, warn_inputs, viols_warn, summary_warn)
    stage_pdf = next(v for v in payload["violations"] if "Stage" in v["description"])
    assert stage_pdf["acknowledged"] is True
    pdf_bytes = build_audit_pdf(payload)
    assert pdf_bytes.startswith(b"%PDF")

    # 4. Escalate same placement to 0.20 m from door (< 0.71m -> critical) -> auto-unmutes!
    crit_inputs = _base_inputs(
        placements=[
            {"id": 42, "x": 9.5, "y": 13.8, "w": 1.0, "h": 1.0, "rotation": 0,
             "label": "Stage", "category": "Structures", "name": "Stage"}
        ],
    )
    viols_crit, summary_crit = _evaluate(1, crit_inputs)
    fr3_crit = [v for v in viols_crit if v["Frcode_ID"] == 3]
    assert fr3_crit[0]["Vltn_Severity"] == "critical"
    assert fr3_crit[0]["Vltn_Fingerprint"] == fp
    asyncio.run(cr.apply_check_state(1, viols_crit, summary_crit, _FakeDb(fake_proj)))
    assert fr3_crit[0]["Vltn_AcknowledgedFlag"] is False

    # 5. Endpoint rejects acknowledging a critical violation
    crit_row = SimpleNamespace(
        Vltn_ID=99, Proj_ID=1, Frcode_ID=3, Vltn_Severity="critical",
        Vltn_Description="Blocked", Vltn_Fingerprint=fp, Vltn_AcknowledgedFlag=False,
    )
    class _CritDb:
        async def execute(self, stmt, *a, **kw):
            return SimpleNamespace(scalar_one_or_none=lambda: crit_row)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(cr.acknowledge_violation(
            99, AcknowledgeViolationRequest(acknowledged=True),
            SimpleNamespace(User_ID=1), _CritDb(),
        ))
    assert exc.value.status_code == 400


def test_d3_detects_touching_and_rotated_chair_rows():
    """d3 must flag touching chair rows (0.0m gap) and 90-degree rotated chair columns."""
    # 1. Touching Folding Chair rows (gap == 0.0m)
    touching_inputs = _base_inputs(
        placements=[
            {"id": 1, "x": 2.0, "y": 2.0, "w": 0.45, "h": 0.45, "rotation": 0,
             "label": "Chair 1", "category": "Furniture & Seating", "name": "Folding Chair"},
            {"id": 2, "x": 2.0, "y": 2.45, "w": 0.45, "h": 0.45, "rotation": 0,
             "label": "Chair 2", "category": "Furniture & Seating", "name": "Folding Chair"},
        ]
    )
    viols_t, summary_t = _evaluate(1, touching_inputs)
    assert next(c for c in summary_t["checks"] if c["rule_id"] == "d3")["status"] == "warn"
    assert any("0.00m" in v["Vltn_Description"] for v in viols_t)

    # 2. Side-by-side non-overlapping seating blocks must not be compared as front-to-back rows
    split_inputs = _base_inputs(
        placements=[
            {"id": 1, "x": 2.0, "y": 2.0, "w": 0.45, "h": 0.45, "rotation": 0,
             "label": "Left Chair", "category": "Furniture & Seating", "name": "Folding Chair"},
            {"id": 2, "x": 8.0, "y": 2.55, "w": 0.45, "h": 0.45, "rotation": 0,
             "label": "Right Chair", "category": "Furniture & Seating", "name": "Folding Chair"},
        ]
    )
    _viols_s, summary_s = _evaluate(1, split_inputs)
    assert next(c for c in summary_s["checks"] if c["rule_id"] == "d3")["status"] == "pass"

    # 3. 90-degree rotated chair columns with 0.15m horizontal gap
    rot_inputs = _base_inputs(
        placements=[
            {"id": 1, "x": 2.0, "y": 2.0, "w": 0.45, "h": 0.45, "rotation": 90,
             "label": "Rot Chair 1", "category": "Furniture & Seating", "name": "Folding Chair"},
            {"id": 2, "x": 2.60, "y": 2.0, "w": 0.45, "h": 0.45, "rotation": 90,
             "label": "Rot Chair 2", "category": "Furniture & Seating", "name": "Folding Chair"},
        ]
    )
    viols_r, summary_r = _evaluate(1, rot_inputs)
    assert next(c for c in summary_r["checks"] if c["rule_id"] == "d3")["status"] == "warn"
    assert any("0.15m" in v["Vltn_Description"] for v in viols_r)


# ---- Row seating: Admin Simulation behavior drives fr2/d3 -------------------

def _seating_rules(**overrides):
    rules = {
        "Exit_Width_Min": _rule("Exit_Width_Min", 0.91, rid=1),
        "Aisle_Width_Min": _rule("Aisle_Width_Min", 1.12, rid=2),
        "Exit_Clearance_Min": _rule("Exit_Clearance_Min", 0.71, rid=3),
        "Seating_Row_Clearance_Min": _rule("Seating_Row_Clearance_Min", 0.305, rid=8),
    }
    rules.update(overrides)
    return rules


def test_d3_sofa_rows_use_admin_seating_behavior():
    """A sofa declares seats in Asset_BehaviorRules; two tight rows are d3, not fr2."""
    sofas = [
        {"id": 1, "x": 5.0, "y": 2.0, "w": 2.0, "h": 0.8, "rotation": 0,
         "label": "Sofa 1", "category": "Furniture & Seating", "name": "VIP Lounge Sofa",
         "behavior_rules": '{"seats":3,"seat_radius":0.5}'},
        {"id": 2, "x": 5.0, "y": 3.0, "w": 2.0, "h": 0.8, "rotation": 0,
         "label": "Sofa 2", "category": "Furniture & Seating", "name": "VIP Lounge Sofa",
         "behavior_rules": '{"seats":3,"seat_radius":0.5}'},
    ]
    inputs = _base_inputs(placements=sofas, rules=_seating_rules())
    violations, summary = _evaluate(1, inputs)
    assert any("seating rows" in v["Vltn_Description"].lower() for v in violations)
    # The sofa pair is a seat row, so fr2 must not report it as a 0.2 m aisle.
    assert not any("VIP Lounge Sofa" in v["Vltn_Description"] for v in violations)
    assert next(c for c in summary["checks"] if c["rule_id"] == "fr2")["status"] == "pass"
    assert next(c for c in summary["checks"] if c["rule_id"] == "d3")["status"] == "warn"


def test_table_seating_behavior_stays_on_the_aisle_rule():
    """A table also declares seats, but its footprint is an aisle edge, not a seat row."""
    tables = [
        {"id": 1, "x": 5.0, "y": 5.0, "w": 1.5, "h": 1.5, "rotation": 0,
         "label": "Table 1", "category": "Furniture & Seating", "name": "Round Table",
         "behavior_rules": '{"seats":6,"seat_radius":0.55}'},
        {"id": 2, "x": 7.0, "y": 5.0, "w": 1.5, "h": 1.5, "rotation": 0,
         "label": "Table 2", "category": "Furniture & Seating", "name": "Round Table",
         "behavior_rules": '{"seats":6,"seat_radius":0.55}'},
    ]
    inputs = _base_inputs(placements=tables, rules=_seating_rules())
    violations, summary = _evaluate(1, inputs)
    assert next(c for c in summary["checks"] if c["rule_id"] == "fr2")["status"] == "fail"
    assert next(c for c in summary["checks"] if c["rule_id"] == "d3")["status"] == "pass"
    assert not any("seating rows" in v["Vltn_Description"].lower() for v in violations)


def test_barrier_behavior_overrides_a_seat_name():
    """Obstacle-only is the Admin's explicit decision; the name alone must not reseat it."""
    blockers = [
        {"id": 1, "x": 5.0, "y": 5.0, "w": 1.0, "h": 1.0, "rotation": 0,
         "label": "Chair 1", "category": "Furniture & Seating", "name": "Chair",
         "behavior_rules": '{"type":"barrier"}'},
        {"id": 2, "x": 6.5, "y": 5.0, "w": 1.0, "h": 1.0, "rotation": 0,
         "label": "Chair 2", "category": "Furniture & Seating", "name": "Chair",
         "behavior_rules": '{"type":"barrier"}'},
    ]
    inputs = _base_inputs(placements=blockers, rules=_seating_rules())
    _, summary = _evaluate(1, inputs)
    assert next(c for c in summary["checks"] if c["rule_id"] == "fr2")["status"] == "fail"
    assert next(c for c in summary["checks"] if c["rule_id"] == "d3")["status"] == "pass"


def test_turned_bench_rows_are_measured():
    """A 90-degree bench is still a bench in a row; its rotated depth sets the gap."""
    benches = [
        {"id": 1, "x": 5.0, "y": 2.0, "w": 2.0, "h": 0.5, "rotation": 90,
         "label": "Bench 1", "category": "Furniture & Seating", "name": "Bench",
         "behavior_rules": '{"seats":4,"seat_radius":0.5}'},
        {"id": 2, "x": 5.0, "y": 4.25, "w": 2.0, "h": 0.5, "rotation": 90,
         "label": "Bench 2", "category": "Furniture & Seating", "name": "Bench",
         "behavior_rules": '{"seats":4,"seat_radius":0.5}'},
    ]
    inputs = _base_inputs(placements=benches, rules=_seating_rules())
    violations, summary = _evaluate(1, inputs)
    assert any("seating rows" in v["Vltn_Description"].lower() for v in violations)
    assert next(c for c in summary["checks"] if c["rule_id"] == "d3")["status"] == "warn"


def test_autoresolve_does_not_move_a_legal_chair_row():
    """Auto-resolve must leave a seat row alone; d3 owns its spacing."""
    chairs = [
        {"id": 1, "x": 5.0, "y": 2.0, "w": 0.45, "h": 0.45, "rotation": 0,
         "label": "Chair 1", "category": "Furniture & Seating", "name": "Folding Chair",
         "behavior_rules": '{"seats":1,"seat_radius":0.2}'},
        {"id": 2, "x": 5.0, "y": 2.7, "w": 0.45, "h": 0.45, "rotation": 0,
         "label": "Chair 2", "category": "Furniture & Seating", "name": "Folding Chair",
         "behavior_rules": '{"seats":1,"seat_radius":0.2}'},
    ]
    actions, stuck, _work = _plan_moves(chairs, [], 20.0, 15.0, 1.12, 0.71)
    assert actions == []
    assert stuck == []


# ---- fr7: geometric dead-end detection -------------------------------------

def _fr7_rules():
    return {
        "Exit_Width_Min": _rule("Exit_Width_Min", 0.91, rid=1),
        "DeadEnd_Corridor_Max": _rule("DeadEnd_Corridor_Max", 6.0, rid=7),
    }


def _alcove_boundary():
    # 20 x 8 m room with a 1.5 m wide, 8 m deep alcove on its top wall.
    return {
        "kind": "polygon",
        "points": [
            [0, 0], [20, 0], [20, 8], [10.75, 8],
            [10.75, 16], [9.25, 16], [9.25, 8], [0, 8],
        ],
    }


def test_fr7_deep_alcove_emits_critical():
    """An 8 m dead-end pocket exceeds the 6.0 m limit and is pinned inside it."""
    doors = [
        {"id": "d1", "wall": "bottom", "position": 4.0, "width": 1.2, "type": "exit",
         "segment": [3.4, 0.0, 4.6, 0.0]},
        {"id": "d2", "wall": "bottom", "position": 16.0, "width": 1.2, "type": "exit",
         "segment": [15.4, 0.0, 16.6, 0.0]},
    ]
    inputs = _base_inputs(width=20.0, height=16.0, doors=doors,
                          boundary=_alcove_boundary(), rules=_fr7_rules())
    violations, summary = _evaluate(1, inputs)
    fr7 = [v for v in violations if v["Frcode_ID"] == 7]
    assert len(fr7) == 1
    assert fr7[0]["Vltn_Severity"] == "critical"
    assert fr7[0]["Vltn_Y"] > 8.0
    check = next(c for c in summary["checks"] if c["rule_id"] == "fr7")
    assert check["status"] == "fail"
    assert "dead-end pocket" in check["detail"].lower()


def test_fr7_corridor_with_exits_at_both_ends_passes():
    """A short corridor open at both ends is a route, not a dead end."""
    doors = [
        {"id": "d1", "wall": "left", "position": 2.0, "width": 1.2, "type": "exit",
         "segment": [0.0, 1.4, 0.0, 2.6]},
        {"id": "d2", "wall": "right", "position": 2.0, "width": 1.2, "type": "exit",
         "segment": [20.0, 1.4, 20.0, 2.6]},
    ]
    inputs = _base_inputs(width=20.0, height=4.0, doors=doors, rules=_fr7_rules())
    violations, summary = _evaluate(1, inputs)
    assert not any(v["Frcode_ID"] == 7 for v in violations)
    assert next(c for c in summary["checks"] if c["rule_id"] == "fr7")["status"] == "pass"


def test_fr7_corridor_with_one_exit_flags_the_far_end():
    """A 20 m single-exit corridor is a dead end measured from its far end."""
    doors = [
        {"id": "d1", "wall": "left", "position": 2.0, "width": 1.2, "type": "exit",
         "segment": [0.0, 1.4, 0.0, 2.6]},
    ]
    inputs = _base_inputs(width=20.0, height=4.0, doors=doors, rules=_fr7_rules())
    violations, summary = _evaluate(1, inputs)
    fr7 = [v for v in violations if v["Frcode_ID"] == 7]
    assert fr7 and all(v["Vltn_Severity"] == "critical" for v in fr7)
    assert any(v["Vltn_X"] > 10.0 for v in fr7)
    assert next(c for c in summary["checks"] if c["rule_id"] == "fr7")["status"] == "fail"


def test_fr7_disabled_by_administrator_reports_disabled():
    """A rule the admin switched off must say so instead of looking unconfigured."""
    inputs = _base_inputs(
        rules={"Exit_Width_Min": _rule("Exit_Width_Min", 0.91, rid=1)},
        disabled_builtin_rules=[SimpleNamespace(Frcode_Metric="DeadEnd_Corridor_Max")],
    )
    _, summary = _evaluate(1, inputs)
    check = next(c for c in summary["checks"] if c["rule_id"] == "fr7")
    assert check["status"] == "pass"
    assert check["detail"] == "Disabled by administrator."
