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
    """d3 must compute exact edge-to-edge row gap and place the pin over the rows, not at W/2."""
    # Row 1: x=[1.0, 3.0], y=2.0, h=1.0 -> bottom=3.0
    # Row 2: x=[1.0, 3.0], y=3.6, h=0.4 -> top=3.6 -> true gap = 0.60m (< 0.83m)
    inputs = _base_inputs(
        placements=[
            {"id": 1, "x": 1.0, "y": 2.0, "w": 2.0, "h": 1.0, "rotation": 0,
             "label": "Row 1", "category": "Furniture & Seating", "name": "Chairs"},
            {"id": 2, "x": 1.0, "y": 3.6, "w": 2.0, "h": 0.4, "rotation": 0,
             "label": "Row 2", "category": "Furniture & Seating", "name": "Chairs"},
        ]
    )
    violations, _ = _evaluate(1, inputs)
    d3_viols = [v for v in violations if "seating row spacing" in v["Vltn_Description"].lower()]
    assert len(d3_viols) == 1
    assert "0.60m" in d3_viols[0]["Vltn_Description"]
    assert d3_viols[0]["Vltn_X"] == 2.0  # horizontal center of rows [1..3], not W/2 (10.0)
    assert d3_viols[0]["Vltn_Y"] == 3.3  # midpoint between 3.0 and 3.6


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
