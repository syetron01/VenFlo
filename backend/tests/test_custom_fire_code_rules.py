"""Rigorous tests for declarative custom Fire Code rules and engine evaluation."""

import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.admin.router import RuleCreateBody  # noqa: E402
from app.compliance.custom_rules import (  # noqa: E402
    BUILTIN_METRICS,
    CUSTOM_METRIC_KEYS,
    CUSTOM_METRIC_REGISTRY,
    evaluate_custom_rules,
)
from app.compliance.router import evaluate_layout  # noqa: E402
from app.venue_geometry import structural_floor  # noqa: E402


def _custom_rule(metric, value, *, level="mandatory", rule_id=99, title=None):
    return SimpleNamespace(
        Frcode_ID=rule_id,
        Frcode_Title=title or metric,
        Frcode_Section="§10.2.X",
        Frcode_Metric=metric,
        Frcode_Value=value,
        Frcode_ComplianceLevel=level,
    )


def _placement(x, y, w=2.0, h=2.0, *, category="Furniture & Seating", name="Table", label=None):
    return {
        "x": x,
        "y": y,
        "w": w,
        "h": h,
        "rotation": 0,
        "category": category,
        "name": name,
        "label": label or name,
    }


def _run_custom(rule, *, placements=(), doors=(), w=20.0, h=15.0):
    floor = structural_floor(w, h, None, [], [])
    exit_doors = [d for d in doors if d.get("type") in ("entrance", "exit")]
    violations = []
    checks = []

    def emit(r, sev, x, y, desc):
        violations.append({
            "Frcode_ID": r.Frcode_ID,
            "Vltn_Severity": sev,
            "Vltn_X": round(x, 2),
            "Vltn_Y": round(y, 2),
            "Vltn_Description": desc,
        })

    evaluate_custom_rules(
        [rule],
        floor=floor,
        placements=list(placements),
        exit_doors=exit_doors,
        width=w,
        height=h,
        emit=emit,
        checks=checks,
    )
    return violations, checks


class TestRegistryAndValidation:
    def test_builtin_and_custom_metrics_are_disjoint(self):
        assert BUILTIN_METRICS.isdisjoint(CUSTOM_METRIC_KEYS)
        assert len(CUSTOM_METRIC_REGISTRY) == 7

    def test_rule_create_body_rejects_non_positive_values(self):
        with pytest.raises(ValidationError):
            RuleCreateBody(
                title="Wall clearance",
                section="§10.2.1",
                category="Egress",
                metric="Min_Wall_Clearance",
                value=0,
            )
        with pytest.raises(ValidationError):
            RuleCreateBody(
                title="Wall clearance",
                section="§10.2.1",
                category="Egress",
                metric="Min_Wall_Clearance",
                value=-1.5,
            )


class TestCustomRuleEvaluators:
    def test_min_wall_clearance_fail_and_pass(self):
        rule = _custom_rule("Min_Wall_Clearance", 1.0)
        v_fail, c_fail = _run_custom(rule, placements=[_placement(0.2, 5.0)])
        assert len(v_fail) == 1
        assert v_fail[0]["Vltn_Severity"] == "critical"
        assert c_fail[0]["status"] == "fail"

        v_pass, c_pass = _run_custom(rule, placements=[_placement(2.0, 5.0)])
        assert v_pass == []
        assert c_pass[0]["status"] == "pass"

    def test_min_exit_count_fail_and_pass(self):
        rule = _custom_rule("Min_Exit_Count", 2, level="advisory")
        v_fail, c_fail = _run_custom(rule, doors=[{"type": "exit", "wall": "south", "pos": 0.5, "width": 1.0}])
        assert len(v_fail) == 1
        assert v_fail[0]["Vltn_Severity"] == "warning"
        assert c_fail[0]["status"] == "warn"

        v_pass, c_pass = _run_custom(
            rule,
            doors=[
                {"type": "exit", "wall": "south", "pos": 0.25, "width": 1.0},
                {"type": "exit", "wall": "north", "pos": 0.75, "width": 1.0},
            ],
        )
        assert v_pass == []
        assert c_pass[0]["status"] == "pass"

    def test_total_exit_width_min_fail_and_pass(self):
        rule = _custom_rule("Total_Exit_Width_Min", 2.4)
        v_fail, _ = _run_custom(
            rule,
            doors=[
                {"type": "exit", "wall": "south", "pos": 0.2, "width": 1.0},
                {"type": "exit", "wall": "north", "pos": 0.8, "width": 1.0},
            ],
        )
        assert len(v_fail) == 1

        v_pass, _ = _run_custom(
            rule,
            doors=[
                {"type": "exit", "wall": "south", "pos": 0.2, "width": 1.2},
                {"type": "exit", "wall": "north", "pos": 0.8, "width": 1.2},
            ],
        )
        assert v_pass == []

    def test_max_floor_coverage_pct_fail_and_pass(self):
        rule = _custom_rule("Max_Floor_Coverage_Pct", 50.0)
        # Room is 10x10 = 100 sqm; placement 8x8 = 64 sqm -> 64% > 50%
        v_fail, _ = _run_custom(rule, placements=[_placement(1.0, 1.0, w=8.0, h=8.0)], w=10.0, h=10.0)
        assert len(v_fail) == 1

        v_pass, _ = _run_custom(rule, placements=[_placement(1.0, 1.0, w=4.0, h=4.0)], w=10.0, h=10.0)
        assert v_pass == []

    def test_min_stage_exit_distance_fail_and_pass(self):
        rule = _custom_rule("Min_Stage_Exit_Distance", 4.0)
        doors = [{"type": "exit", "wall": "south", "pos": 0.5, "width": 1.2}]  # at (10, 15)
        v_fail, _ = _run_custom(
            rule,
            placements=[_placement(9.0, 12.0, w=2.0, h=2.0, category="Structures", name="Main Stage")],
            doors=doors,
        )
        assert len(v_fail) == 1

        v_pass, _ = _run_custom(
            rule,
            placements=[_placement(9.0, 2.0, w=2.0, h=2.0, category="Structures", name="Main Stage")],
            doors=doors,
        )
        assert v_pass == []

    def test_max_asset_count_fail_and_pass(self):
        rule = _custom_rule("Max_Asset_Count", 2)
        v_fail, _ = _run_custom(rule, placements=[_placement(1, 1), _placement(4, 1), _placement(7, 1)])
        assert len(v_fail) == 1

        v_pass, _ = _run_custom(rule, placements=[_placement(1, 1), _placement(4, 1)])
        assert v_pass == []

    def test_advisory_checklist_never_emits_violations(self):
        rule = _custom_rule("Advisory_Checklist", 1, level="advisory")
        v, c = _run_custom(rule, placements=[_placement(0.1, 0.1)])
        assert v == []
        assert c[0]["status"] == "pass"


class TestEndToEndLayoutEvaluation:
    def test_evaluate_layout_integrates_custom_rule_violations_into_score(self):
        inputs = {
            "width": 20.0,
            "height": 15.0,
            "doors": [{"type": "exit", "wall": "south", "pos": 0.5, "width": 1.0}],
            "windows": [],
            "columns": [],
            "partitions": [],
            "boundary": None,
            "rules": {
                "Occupant_Load_Factor": SimpleNamespace(
                    Frcode_ID=1,
                    Frcode_Title="Occupant Load Factor",
                    Frcode_Section="§10.2.8.1.A",
                    Frcode_Metric="Occupant_Load_Factor",
                    Frcode_Value=1.4,
                    Frcode_ComplianceLevel="mandatory",
                ),
            },
            "custom_rules": [_custom_rule("Min_Exit_Count", 2, rule_id=501, title="Minimum 2 Exits")],
            "placements": [],
            "occupancy": 20,
            "occupancy_class": "assembly_less_concentrated",
            "occupancy_class_confirmed": True,
        }
        violations, summary = evaluate_layout(1, inputs)
        custom_v = [v for v in violations if v["Frcode_ID"] == 501]
        assert len(custom_v) == 1
        assert summary["obstructions"] >= 1
        assert any(c["metric"] == "Min_Exit_Count" and c["status"] == "fail" for c in summary["checks"])
