"""Rigorous tests for declarative custom Fire Code rules and engine evaluation."""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.admin.router import (  # noqa: E402
    RuleCreateBody,
    RuleMetadataBody,
    RuleStatusBody,
    create_custom_rule,
    deactivate_custom_rule,
    set_rule_active_status,
    update_rule_metadata,
)
from app.compliance.custom_rules import (  # noqa: E402
    BUILTIN_METRICS,
    CUSTOM_METRIC_KEYS,
    CUSTOM_METRIC_REGISTRY,
    evaluate_custom_rules,
)
from app.compliance.router import evaluate_layout  # noqa: E402
from app.kb.router import list_articles  # noqa: E402
from app.models import FireCodeArticle, FireCodeRule, Notification, SystemLog  # noqa: E402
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


class _RouteFakeResult:
    def __init__(self, rows, *, scalar_value=None):
        self._rows = list(rows)
        self._scalar_value = scalar_value

    def scalars(self):
        return self

    def all(self):
        return list(self._rows)

    def scalar(self):
        return self._scalar_value

    def scalar_one_or_none(self):
        return self._rows[0] if self._rows else None


class _RouteFakeDB:
    def __init__(self, *, planners=None, rule=None, articles=None, remaining_load_factors=1):
        self.planners = list(planners or [])
        self.rule = rule
        self.articles = list(articles or [])
        self.remaining_load_factors = remaining_load_factors
        self.added = []
        self.executed = []
        self.committed = False

    def add(self, obj):
        if isinstance(obj, FireCodeRule) and getattr(obj, "Frcode_ID", None) is None:
            obj.Frcode_ID = 777
        self.added.append(obj)

    async def flush(self):
        return None

    async def refresh(self, _obj):
        return None

    async def commit(self):
        self.committed = True

    async def execute(self, stmt):
        self.executed.append(stmt)
        text = str(stmt)
        if "DELETE" in text.upper():
            return _RouteFakeResult([])
        if "count(" in text.lower():
            return _RouteFakeResult([], scalar_value=self.remaining_load_factors)
        if "FROM firecodearticle" in text or "FireCodeArticle" in repr(stmt):
            return _RouteFakeResult(self.articles)
        if "FROM firecoderule" in text:
            return _RouteFakeResult([self.rule] if self.rule else [])
        return _RouteFakeResult(self.planners)


class TestAdminCustomRuleEndpoints:
    def test_create_custom_rule_notifies_planners_and_creates_article(self, monkeypatch):
        monkeypatch.setattr("app.admin.router.rules_watchers.changed", lambda: _async_noop())
        planner = SimpleNamespace(User_ID=25, User_Status="active", User_Type="planner")
        admin = SimpleNamespace(User_ID=1, User_Type="admin")
        db = _RouteFakeDB(planners=[planner])

        res = asyncio.run(create_custom_rule(
            RuleCreateBody(
                title="Minimum Multiple Assembly Exits (Live Test)",
                section="RA 9514 RIRR 2019 § 10.2.5.2.H",
                category="Egress",
                metric="Min_Exit_Count",
                value=3,
                compliance_level="advisory",
                description="Live test rule",
            ),
            current_user=admin,
            db=db,
        ))

        assert res["Frcode_ID"] == 777
        assert res["Frcode_ComplianceLevel"] == "recommended"
        assert db.committed is True

        rules = [o for o in db.added if isinstance(o, FireCodeRule)]
        articles = [o for o in db.added if isinstance(o, FireCodeArticle)]
        logs = [o for o in db.added if isinstance(o, SystemLog)]
        notifs = [o for o in db.added if isinstance(o, Notification)]
        assert len(rules) == 1
        assert rules[0].Frcode_Operator == ">="
        assert rules[0].Frcode_ComplianceLevel == "recommended"
        assert len(articles) == 1
        assert articles[0].FrcA_Metric == "Min_Exit_Count"
        assert articles[0].FrcA_Compliance == "recommended"
        assert len(logs) == 1
        assert len(notifs) == 1
        assert "added (3 count)" in notifs[0].Notif_Message

    def test_create_advisory_checklist_satisfies_postgres_constraints(self, monkeypatch):
        monkeypatch.setattr("app.admin.router.rules_watchers.changed", lambda: _async_noop())
        admin = SimpleNamespace(User_ID=1, User_Type="admin")
        db = _RouteFakeDB(planners=[SimpleNamespace(User_ID=25)])

        res = asyncio.run(create_custom_rule(
            RuleCreateBody(
                title="Post-Event Fire Watch Log",
                section="RA 9514 § 10.2.9",
                category="Fire Systems",
                metric="Advisory_Checklist",
                value=1,
                compliance_level="advisory",
            ),
            current_user=admin,
            db=db,
        ))

        assert res["Frcode_Operator"] is None
        assert res["Frcode_ComplianceLevel"] == "recommended"
        article = next(o for o in db.added if isinstance(o, FireCodeArticle))
        assert article.FrcA_Metric is None

    def test_deactivate_custom_rule_cleans_up_and_blocks_builtin(self, monkeypatch):
        monkeypatch.setattr("app.admin.router.rules_watchers.changed", lambda: _async_noop())
        admin = SimpleNamespace(User_ID=1, User_Type="admin")

        custom_rule = FireCodeRule(
            Frcode_ID=88,
            Frcode_Title="Custom Test",
            Frcode_Metric="Min_Exit_Count",
            Frcode_Value=3.0,
            Frcode_Unit="count",
            Frcode_IsActive=True,
            Frcode_UpdatedBy=1,
        )
        db = _RouteFakeDB(planners=[SimpleNamespace(User_ID=25)], rule=custom_rule)
        asyncio.run(deactivate_custom_rule(88, current_user=admin, db=db))
        assert custom_rule.Frcode_IsActive is False
        assert db.committed is True
        notifs = [o for o in db.added if isinstance(o, Notification)]
        assert len(notifs) == 1
        assert "removed" in notifs[0].Notif_Message

        builtin_rule = FireCodeRule(
            Frcode_ID=1,
            Frcode_Title="Exit Width",
            Frcode_Metric="Exit_Width_Min",
            Frcode_Value=0.91,
            Frcode_IsActive=True,
            Frcode_UpdatedBy=1,
        )
        with pytest.raises(HTTPException) as exc:
            asyncio.run(deactivate_custom_rule(1, current_user=admin, db=_RouteFakeDB(rule=builtin_rule)))
        assert exc.value.status_code == 400

    def test_kb_articles_excludes_deactivated_custom_rules(self):
        active_article = SimpleNamespace(
            FrcA_ID=1,
            Frcode_ID=10,
            FrcA_Chapter="Egress",
            FrcA_Section="§10.2.1",
            FrcA_Title="Active Rule",
            FrcA_PlainText="Desc",
            FrcA_Compliance="mandatory",
            FrcA_RuleTag="Custom Rule",
            FrcA_IsPinned=False,
            FrcA_Metric="Min_Exit_Count",
            FrcA_Why="Desc",
            FrcA_HowChecked="Desc",
            FrcA_Verification="confirmed",
            FrcA_SourceUrl=None,
            FrcA_Order=200,
            rule=SimpleNamespace(Frcode_IsActive=True, Frcode_Value=3, Frcode_Unit="count", Frcode_Operator=">=", Frcode_Version=1),
        )
        inactive_article = SimpleNamespace(**{**active_article.__dict__, "FrcA_ID": 2, "FrcA_Title": "Deactivated Rule"})
        inactive_article.rule = SimpleNamespace(Frcode_IsActive=False, Frcode_Value=3, Frcode_Unit="count", Frcode_Operator=">=", Frcode_Version=1)

        out = asyncio.run(list_articles(
            search=None,
            chapter=None,
            current_user=SimpleNamespace(User_ID=25),
            db=_RouteFakeDB(articles=[active_article, inactive_article]),
        ))
        assert [a["FrcA_Title"] for a in out] == ["Active Rule"]

    def test_archive_and_restore_builtin_rule_with_guard(self, monkeypatch):
        monkeypatch.setattr("app.admin.router.rules_watchers.changed", lambda: _async_noop())
        admin = SimpleNamespace(User_ID=1, User_Type="admin")
        planner = SimpleNamespace(User_ID=25, User_Status="active", User_Type="planner")

        # Missing/short reason is rejected
        rule = FireCodeRule(
            Frcode_ID=3,
            Frcode_Title="Exit Clearance Zone",
            Frcode_Metric="Exit_Clearance_Min",
            Frcode_Value=1.5,
            Frcode_Unit="meters",
            Frcode_IsActive=True,
            Frcode_Version=1,
            Frcode_UpdatedBy=1,
        )
        with pytest.raises(HTTPException) as exc:
            asyncio.run(set_rule_active_status(
                3,
                RuleStatusBody(is_active=False, reason="no"),
                current_user=admin,
                db=_RouteFakeDB(planners=[planner], rule=rule),
            ))
        assert exc.value.status_code == 422

        # Last active Occupant_Load_Factor cannot be archived
        last_olf = FireCodeRule(
            Frcode_ID=8,
            Frcode_Title="Occupant Load Factor — Assembly",
            Frcode_Metric="Occupant_Load_Factor",
            Frcode_Value=0.65,
            Frcode_Unit="sqm/person",
            Frcode_IsActive=True,
            Frcode_Version=1,
            Frcode_UpdatedBy=1,
        )
        with pytest.raises(HTTPException) as exc_olf:
            asyncio.run(set_rule_active_status(
                8,
                RuleStatusBody(is_active=False, reason="Superseded by new code"),
                current_user=admin,
                db=_RouteFakeDB(planners=[planner], rule=last_olf, remaining_load_factors=0),
            ))
        assert exc_olf.value.status_code == 400
        assert "At least one Occupant Load Factor" in exc_olf.value.detail

        # Archiving a built-in rule succeeds, logs, and notifies planners
        db_archive = _RouteFakeDB(planners=[planner], rule=rule)
        res_archive = asyncio.run(set_rule_active_status(
            3,
            RuleStatusBody(is_active=False, reason="Suspended during revised RIRR rollout"),
            current_user=admin,
            db=db_archive,
        ))
        assert res_archive["Frcode_IsActive"] is False
        assert rule.Frcode_IsActive is False
        assert any(isinstance(o, SystemLog) and "archived" in o.SysLog_Event for o in db_archive.added)
        assert any(isinstance(o, Notification) and "archived" in o.Notif_Message for o in db_archive.added)

        # Restoring brings it back
        db_restore = _RouteFakeDB(planners=[planner], rule=rule)
        res_restore = asyncio.run(set_rule_active_status(
            3,
            RuleStatusBody(is_active=True),
            current_user=admin,
            db=db_restore,
        ))
        assert res_restore["Frcode_IsActive"] is True
        assert rule.Frcode_IsActive is True
        assert any(isinstance(o, SystemLog) and "restored" in o.SysLog_Event for o in db_restore.added)
        assert any(isinstance(o, Notification) and "restored" in o.Notif_Message for o in db_restore.added)

    def test_evaluate_layout_discloses_disabled_builtin_rules(self):
        disabled_rule = SimpleNamespace(
            Frcode_ID=3,
            Frcode_Title="Exit Clearance Zone",
            Frcode_Section="RA 9514 RIRR 2019 § 10.2.5.2.B",
            Frcode_Metric="Exit_Clearance_Min",
            Frcode_Value=1.5,
            Frcode_IsActive=False,
        )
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
            "custom_rules": [],
            "disabled_builtin_rules": [disabled_rule],
            "placements": [],
            "occupancy": 20,
            "occupancy_class": "assembly_less_concentrated",
            "occupancy_class_confirmed": True,
        }
        _violations, summary = evaluate_layout(1, inputs)
        assert len(summary["disabled_rules"]) == 1
        assert summary["disabled_rules"][0]["metric"] == "Exit_Clearance_Min"
        assert any("Built-in rule disabled by administrator: Exit Clearance Zone" in line for line in summary["geometry_limitations"])

    def test_update_rule_metadata_updates_rule_logs_and_syncs_article(self, monkeypatch):
        monkeypatch.setattr("app.admin.router.rules_watchers.changed", lambda: _async_noop())
        admin = SimpleNamespace(User_ID=1, User_Type="admin")
        rule = FireCodeRule(
            Frcode_ID=7,
            Frcode_Title="Dead-End Corridor Limit",
            Frcode_Section="RA 9514 RIRR 2019 § 10.2.5.2.E",
            Frcode_Metric="DeadEnd_Corridor_Max",
            Frcode_Value=6.0,
            Frcode_Description="Original description",
            Frcode_IsActive=True,
            Frcode_Version=1,
            Frcode_UpdatedBy=1,
        )
        db = _RouteFakeDB(rule=rule)
        res = asyncio.run(update_rule_metadata(
            7,
            RuleMetadataBody(
                title="Dead-End Corridor Limit (Assembly)",
                section="RA 9514 RIRR 2026 § 10.3.1.2",
                description="Updated dead-end corridor guidance.",
            ),
            current_user=admin,
            db=db,
        ))
        assert res["Frcode_Title"] == "Dead-End Corridor Limit (Assembly)"
        assert res["Frcode_Section"] == "RA 9514 RIRR 2026 § 10.3.1.2"
        assert res["Frcode_Metric"] == "DeadEnd_Corridor_Max"
        assert db.committed is True
        assert any("UPDATE firecodearticle" in str(s).lower() or "firecodearticle" in str(s).lower() for s in db.executed)
        assert any(isinstance(o, SystemLog) and "details updated" in o.SysLog_Event for o in db.added)

        with pytest.raises(HTTPException) as exc:
            asyncio.run(update_rule_metadata(
                7,
                RuleMetadataBody(title="   ", section="§10.2", description=None),
                current_user=admin,
                db=_RouteFakeDB(rule=rule),
            ))
        assert exc.value.status_code == 422


async def _async_noop():
    return None
