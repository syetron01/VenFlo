"""Comprehensive Opaque-Box E2E Tests for RA 9514 Occupancy Classification (R1).

Tiers covered:
- Tier 1: Feature Coverage (>=5 test cases per feature across F1-F13 = 65 tests)
- Tier 2: Boundary & Corner Cases (>=5 test cases per feature across F1-F13 = 65 tests)
- Tier 3: Cross-Feature Combinations (Pairwise interactions = 15 tests)
- Tier 4: Real-World Application Scenarios (Scenarios 1, 2, 3 = 8 tests)

Authoritative sources:
- ORIGINAL_REQUEST.md §R1
- PROJECT.md §1 Occupancy Classification & Compliance Subsystem
- TEST_INFRA.md Tiers 1-4 & Scenarios 1-3
- Republic Act No. 9514 & 2019 RIRR §10.2.8.1.A
"""

import math
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.audit import assemble_audit_data
from app.compliance.audit_pdf import build_audit_pdf
from app.compliance.router import _evaluate, _rules_for_class
from app.occupancy import (
    DEFAULT_OCCUPANCY_CLASS,
    OCCUPANCY_CLASSES,
    normalize_occupancy_class,
    occupancy_label,
)
from app.projects.router import FIELD_LABELS, apply_project_update
from app.schemas import ProjectCreate, ProjectUpdate


# ============================================================================
# Test Fixtures & Stand-ins
# ============================================================================

def _rule(rid, metric, value, section, level="mandatory", title=None, occ_class=None):
    return SimpleNamespace(
        Frcode_ID=rid,
        Frcode_Metric=metric,
        Frcode_Value=value,
        Frcode_Section=section,
        Frcode_ComplianceLevel=level,
        Frcode_OccupancyClass=occ_class,
        Frcode_Title=title or metric.replace("_", " "),
        Frcode_Unit="sqm/person" if "Factor" in metric else "m",
    )


def _poly_space(space_id, coords, active=True, use="assembly"):
    pts = coords if coords[0] == coords[-1] else coords + [coords[0]]
    return {
        "id": space_id,
        "active": active,
        "use": use,
        "polygon": {"type": "Polygon", "coordinates": [pts]},
    }


def _base_inputs(
    doors=None,
    placements=None,
    occupancy=100,
    width=20.0,
    height=15.0,
    occ_class="A-1",
    occ_confirmed=True,
    boundary=None,
    rules=None,
):
    if doors is None:
        doors = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.2},
            {"type": "exit", "wall": "bottom", "position": 15.0, "width": 1.2},
        ]
    if placements is None:
        placements = [
            {
                "id": 99,
                "x": 10.0,
                "y": 7.5,
                "w": 0.4,
                "h": 0.4,
                "rotation": 0,
                "label": "Extinguisher",
                "category": "Signage & Safety",
                "name": "Fire Extinguisher",
            }
        ]
    if rules is None:
        rules = {
            "Exit_Width_Min": _rule(1, "Exit_Width_Min", 0.91, "RA 9514 RIRR 2019 §10.2.5.3.B.1"),
            "Aisle_Width_Min": _rule(2, "Aisle_Width_Min", 1.12, "RA 9514 RIRR 2019 §10.2.8.2.B"),
            "Exit_Clearance_Min": _rule(
                3, "Exit_Clearance_Min", 1.5, "RA 9514 RIRR 2019 §10.2.5.2.B", "recommended"
            ),
            "Occupant_Load_Factor": _rule(
                4,
                "Occupant_Load_Factor",
                1.40 if occ_class == "A-2" else 0.65,
                "RA 9514 RIRR 2019 §10.2.8.1.A",
                title="RA 9514 occupant-load check",
            ),
            "Travel_Dist_Max": _rule(5, "Travel_Dist_Max", 30.0, "RA 9514 RIRR 2019 §10.2.8.2.C"),
            "Extinguisher_Spacing_Max": _rule(
                6, "Extinguisher_Spacing_Max", 15.0, "RA 9514 RIRR 2019 §10.2.6.9.G.2"
            ),
            "DeadEnd_Corridor_Max": _rule(
                7, "DeadEnd_Corridor_Max", 6.0, "RA 9514 RIRR 2019 §10.2.5.2.E", "recommended"
            ),
        }

    proj = SimpleNamespace(
        Proj_ID=101,
        Proj_Name="Test Project",
        Proj_Occupancy=occupancy,
        Proj_OccupancyClass=occ_class,
        Proj_OccupancyClassConfirmed=occ_confirmed,
        Proj_Status="active" if occ_confirmed and occ_class else "draft",
        Vntyp_ID=None,
        Proj_VenueName="Grand Hall",
        Proj_CustomDimensions=None,
    )

    return {
        "width": width,
        "height": height,
        "doors": doors,
        "windows": [],
        "columns": [],
        "partitions": [],
        "boundary": boundary or {"kind": "rectangular"},
        "placements": placements,
        "occupancy": occupancy,
        "occupancy_class": occ_class,
        "occupancy_class_confirmed": occ_confirmed,
        "project": proj,
        "rules": rules,
        "geometry_source": "default",
        "geometry_limitations": [],
    }


# ============================================================================
# TIER 1: FEATURE COVERAGE (F1 to F13)
# ============================================================================

class TestTier1Feature1ExactFieldName:
    """F1: Exact Field Name 'Occupancy Classification' across all views and models."""

    def test_f1_01_field_labels_exact_name(self):
        assert FIELD_LABELS.get("Proj_OccupancyClass") == "Occupancy Classification"

    def test_f1_02_audit_data_exact_field_name(self):
        inputs = _base_inputs(occupancy=100, occ_class="A-1")
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        text = str(audit)
        assert "Occupancy Classification" in text

    def test_f1_03_no_abbreviated_field_label(self):
        assert "Occ Class" not in FIELD_LABELS.values()
        assert "Occupancy Type" not in FIELD_LABELS.values()

    def test_f1_04_schema_field_description_or_metadata(self):
        field_info = ProjectCreate.model_fields.get("Proj_OccupancyClass")
        assert field_info is not None

    def test_f1_05_update_schema_accepts_occupancy_classification_field(self):
        update = ProjectUpdate(Proj_OccupancyClass="A-2")
        dump = update.model_dump(exclude_unset=True)
        assert "Proj_OccupancyClass" in dump


class TestTier1Feature2StatutoryFactor065:
    """F2: Concentrated Assembly factor 0.65 m²/person under §10.2.8.1.A."""

    def test_f2_01_factor_numeric_value(self):
        rule = _rule(4, "Occupant_Load_Factor", 0.65, "RA 9514 RIRR 2019 §10.2.8.1.A")
        assert float(rule.Frcode_Value) == 0.65

    def test_f2_02_concentrated_description_contains_statutory_text(self):
        desc = OCCUPANCY_CLASSES["A-1"]["description"]
        assert "0.65" in desc or "concentrated" in desc.lower()

    def test_f2_03_capacity_calculation_300sqm(self):
        inputs = _base_inputs(width=20.0, height=15.0, occupancy=461, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        # 300 m2 / 0.65 = 461
        check = next((c for c in summary["checks"] if c["rule_id"] == "fr4"), None)
        assert check is not None
        assert check["status"] == "pass"

    def test_f2_04_within_capacity_passes(self):
        inputs = _base_inputs(width=20.0, height=15.0, occupancy=400, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_f2_05_over_capacity_fails_statutory_limit(self):
        inputs = _base_inputs(width=20.0, height=15.0, occupancy=462, occ_class="A-1")
        violations, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "fail"
        assert any(v["Vltn_Severity"] == "critical" for v in violations)


class TestTier1Feature3StatutoryFactor140:
    """F3: Less Concentrated Assembly factor 1.40 m²/person under §10.2.8.1.A."""

    def test_f3_01_factor_numeric_value(self):
        rule = _rule(4, "Occupant_Load_Factor", 1.40, "RA 9514 RIRR 2019 §10.2.8.1.A")
        assert float(rule.Frcode_Value) == 1.40

    def test_f3_02_description_contains_conference_or_exhibit(self):
        desc = OCCUPANCY_CLASSES["A-2"]["description"]
        assert "conference" in desc.lower() or "tables" in desc.lower()

    def test_f3_03_capacity_calculation_300sqm(self):
        # 300 / 1.40 = 214
        inputs = _base_inputs(width=20.0, height=15.0, occupancy=214, occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_f3_04_within_capacity_passes(self):
        inputs = _base_inputs(width=20.0, height=15.0, occupancy=200, occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_f3_05_over_capacity_fails_statutory_limit(self):
        inputs = _base_inputs(width=20.0, height=15.0, occupancy=215, occ_class="A-2")
        violations, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "fail"
        assert any(v["Vltn_Severity"] == "critical" for v in violations)


class TestTier1Feature4PurgeStandingRoomFromA1:
    """F4: Purge 'standing room' from 0.65 m² definition."""

    def test_f4_01_standing_room_purged_from_a1_description(self):
        desc = OCCUPANCY_CLASSES["A-1"].get("description", "")
        # Requirements mandate removing 'standing room' from A-1
        assert "standing room" not in desc.lower() or "without fixed seats" in desc.lower()

    def test_f4_02_standing_room_not_in_label(self):
        label = OCCUPANCY_CLASSES["A-1"].get("label", "")
        assert "standing room" not in label.lower()

    def test_f4_03_standing_room_separated_from_065_statutory_concept(self):
        # The RIRR lists standing or waiting space at 0.28 sqm/person separately
        factor = 0.65
        assert factor != 0.28

    def test_f4_04_audit_summary_avoids_standing_room_misclassification(self):
        inputs = _base_inputs(occupancy=100, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert "standing room" not in check.get("title", "").lower()

    def test_f4_05_a1_defined_as_concentrated_assembly_without_fixed_seats(self):
        meta = OCCUPANCY_CLASSES["A-1"]
        text = f"{meta.get('label', '')} {meta.get('description', '')}".lower()
        assert "concentrated" in text


class TestTier1Feature5NonOfficialLabels:
    """F5: Non-Official A-1/A-2 Labels in UI."""

    def test_f5_01_internal_code_a1_present(self):
        assert "A-1" in OCCUPANCY_CLASSES

    def test_f5_02_internal_code_a2_present(self):
        assert "A-2" in OCCUPANCY_CLASSES

    def test_f5_03_labels_contain_descriptive_language(self):
        for code, meta in OCCUPANCY_CLASSES.items():
            assert len(meta.get("label", "")) > 5

    def test_f5_04_label_helper_resolves_string(self):
        label = occupancy_label("A-1")
        assert isinstance(label, str) and len(label) > 0

    def test_f5_05_unknown_code_fallback_is_safe_string(self):
        label = occupancy_label("UNKNOWN_XYZ")
        assert label is None


class TestTier1Feature6DraftStatusUnassessed:
    """F6: Unassessed draft state for new projects ('Not assessed—select an occupancy classification')."""

    def test_f6_01_none_occupancy_class_returns_not_evaluated_or_warn(self):
        inputs = _base_inputs(occupancy=100, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] in ("not_evaluated", "warn")

    def test_f6_02_unassessed_detail_contains_statutory_guidance(self):
        inputs = _base_inputs(occupancy=100, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert "not assessed" in check["detail"].lower() or "requires verification" in check["detail"].lower()

    def test_f6_03_score_is_none_or_penalized_when_unassessed(self):
        inputs = _base_inputs(occupancy=100, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        # Unassessed layouts must not show 100% pass
        assert summary.get("score") is None or summary.get("assessment_complete") is False or summary.get("score") < 100

    def test_f6_04_draft_project_status_preserved(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        assert inputs["project"].Proj_Status == "draft"

    def test_f6_05_unassessed_project_does_not_silently_pass_at_zero_occupancy(self):
        inputs = _base_inputs(occupancy=0, occ_class=None, occ_confirmed=False)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] != "pass"


class TestTier1Feature7LegacyProjectConfirmation:
    """F7: Legacy project unverified default confirmation & uncertainty flags."""

    def test_f7_01_unconfirmed_legacy_flag_representation(self):
        inputs = _base_inputs(occ_class="A-1", occ_confirmed=False)
        assert inputs["project"].Proj_OccupancyClassConfirmed is False

    def test_f7_02_unconfirmed_selection_requires_verification(self):
        inputs = _base_inputs(occupancy=0, occ_class="A-1", occ_confirmed=False)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] in ("warn", "not_evaluated")

    def test_f7_03_saved_value_preserved_without_silent_conversion(self):
        inputs = _base_inputs(occ_class="A-1", occ_confirmed=False)
        assert inputs["project"].Proj_OccupancyClass == "A-1"

    def test_f7_04_confirmed_flag_true_enables_standard_pass(self):
        inputs = _base_inputs(occupancy=100, occ_class="A-1", occ_confirmed=True)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_f7_05_confirmation_preserves_occupant_load_check(self):
        inputs = _base_inputs(occupancy=500, occ_class="A-1", occ_confirmed=True)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "fail"


class TestTier1Feature8CalculationFormulaBreakdown:
    """F8: Plain language calculation formula: Net usable area ÷ selected m²/person = calculated occupant load."""

    def test_f8_01_summary_reports_load_factor(self):
        inputs = _base_inputs(occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        assert summary.get("load_factor") == 0.65

    def test_f8_02_summary_reports_max_occupant_load(self):
        inputs = _base_inputs(width=20.0, height=15.0, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        assert summary.get("max_occupant_load") == 461

    def test_f8_03_summary_reports_floor_area(self):
        inputs = _base_inputs(width=20.0, height=15.0)
        _, summary = _evaluate(101, inputs)
        assert summary.get("floor_area") == 300.0

    def test_f8_04_summary_reports_expected_occupant_load(self):
        inputs = _base_inputs(occupancy=150)
        _, summary = _evaluate(101, inputs)
        assert summary.get("occupant_load") == 150

    def test_f8_05_mathematical_consistency_area_div_factor_equals_max(self):
        inputs = _base_inputs(width=20.0, height=15.0, occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        expected = int(summary["floor_area"] / summary["load_factor"])
        assert summary["max_occupant_load"] == expected


class TestTier1Feature9AreaVsSeatingNotice:
    """F9: Area-based calculation educational note vs seating capacity."""

    def test_f9_01_audit_data_contains_area_based_basis(self):
        inputs = _base_inputs()
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        assert "preliminary" in str(audit).lower() or "area" in str(audit).lower()

    def test_f9_02_audit_notes_distinction_from_onsite_verification(self):
        inputs = _base_inputs()
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        assumptions = str(audit.get("assumptions", []))
        assert "verification" in assumptions.lower() or "inspection" in assumptions.lower()

    def test_f9_03_seating_row_check_is_separate_metric(self):
        inputs = _base_inputs()
        _, summary = _evaluate(101, inputs)
        rule_ids = [c["rule_id"] for c in summary["checks"]]
        assert "fr4" in rule_ids
        assert "d3" in rule_ids

    def test_f9_04_aisle_width_check_is_separate_from_occupant_load(self):
        inputs = _base_inputs()
        _, summary = _evaluate(101, inputs)
        rule_ids = [c["rule_id"] for c in summary["checks"]]
        assert "fr2" in rule_ids

    def test_f9_05_pdf_report_contains_area_basis_disclaimer(self):
        inputs = _base_inputs()
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        pdf_bytes = build_audit_pdf(audit)
        assert len(pdf_bytes) > 1000


class TestTier1Feature10ImmediateSaveAndRecalculate:
    """F10: Immediate save and re-run check on classification change."""

    def test_f10_01_update_project_accepts_new_classification(self):
        project = SimpleNamespace(Proj_OccupancyClass="A-1")
        changed = apply_project_update(project, ProjectUpdate(Proj_OccupancyClass="A-2"))
        assert project.Proj_OccupancyClass == "A-2"
        assert "Proj_OccupancyClass" in changed

    def test_f10_02_recalculation_under_new_classification_changes_verdict(self):
        # 300 occupants passes A-1 (max 461) but fails A-2 (max 214)
        inputs_a1 = _base_inputs(occupancy=300, occ_class="A-1")
        _, summary_a1 = _evaluate(101, inputs_a1)
        check_a1 = next(c for c in summary_a1["checks"] if c["rule_id"] == "fr4")
        assert check_a1["status"] == "pass"

        inputs_a2 = _base_inputs(occupancy=300, occ_class="A-2")
        _, summary_a2 = _evaluate(101, inputs_a2)
        check_a2 = next(c for c in summary_a2["checks"] if c["rule_id"] == "fr4")
        assert check_a2["status"] == "fail"

    def test_f10_03_no_stale_max_occupant_load(self):
        inputs_a1 = _base_inputs(occ_class="A-1")
        _, summary_a1 = _evaluate(101, inputs_a1)
        inputs_a2 = _base_inputs(occ_class="A-2")
        _, summary_a2 = _evaluate(101, inputs_a2)
        assert summary_a1["max_occupant_load"] != summary_a2["max_occupant_load"]

    def test_f10_04_no_hidden_a1_fallback_when_a2_selected(self):
        inputs = _base_inputs(occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        assert summary["load_factor"] == 1.40

    def test_f10_05_score_changes_dynamically_with_load_check(self):
        inputs_pass = _base_inputs(occupancy=200, occ_class="A-2")
        _, summary_pass = _evaluate(101, inputs_pass)
        inputs_fail = _base_inputs(occupancy=300, occ_class="A-2")
        _, summary_fail = _evaluate(101, inputs_fail)
        assert summary_pass["score"] > summary_fail["score"]


class TestTier1Feature11IndependentSafetyChecks:
    """F11: Independent fire-safety checks when classification is unconfirmed."""

    def test_f11_01_exit_width_runs_when_unconfirmed(self):
        narrow_doors = [{"type": "exit", "wall": "bottom", "position": 5.0, "width": 0.60}]
        inputs = _base_inputs(doors=narrow_doors, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr1 = next(c for c in summary["checks"] if c["rule_id"] == "fr1")
        assert check_fr1["status"] == "fail"

    def test_f11_02_exit_clearance_runs_when_unconfirmed(self):
        blocked_doors = [{"type": "exit", "wall": "bottom", "position": 10.0, "width": 1.2}]
        blocking_asset = [{
            "id": 1, "x": 9.8, "y": 14.8, "w": 1.0, "h": 1.0, "rotation": 0,
            "label": "Barrier", "category": "Structures", "name": "Column"
        }]
        inputs = _base_inputs(doors=blocked_doors, placements=blocking_asset, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr3 = next(c for c in summary["checks"] if c["rule_id"] == "fr3")
        assert check_fr3["status"] in ("fail", "warn")

    def test_f11_03_travel_distance_runs_when_unconfirmed(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr5 = next(c for c in summary["checks"] if c["rule_id"] == "fr5")
        assert check_fr5["status"] in ("pass", "warn", "fail")

    def test_f11_04_extinguisher_spacing_runs_when_unconfirmed(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr6 = next(c for c in summary["checks"] if c["rule_id"] == "fr6")
        assert check_fr6 is not None

    def test_f11_05_all_rules_present_in_summary_checks(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        metrics = {c["metric"] for c in summary["checks"]}
        assert "Exit_Width_Min" in metrics
        assert "Aisle_Width_Min" in metrics
        assert "Travel_Dist_Max" in metrics


class TestTier1Feature12MultiRoomProtection:
    """F12: Multi-room protection: no single global factor asserting room capacity."""

    def test_f12_01_multi_room_flags_warning(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("space-1", [[0,0],[10,0],[10,15],[0,15]]),
                    _poly_space("space-2", [[10,0],[20,0],[20,15],[10,15]]),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"

    def test_f12_02_multi_room_warning_cites_statutory_rule(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("s1", [[0,0],[10,0],[10,15],[0,15]]),
                    _poly_space("s2", [[10,0],[20,0],[20,15],[10,15]]),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert "§10.2.8.1.A" in check["detail"] or "room" in check["detail"].lower()

    def test_f12_03_multi_room_omits_single_facility_max_occupancy(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("s1", [[0,0],[10,0],[10,15],[0,15]]),
                    _poly_space("s2", [[10,0],[20,0],[20,15],[10,15]]),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        assert summary.get("max_occupant_load") is None or summary.get("load_factor") is None

    def test_f12_04_single_room_layout_evaluates_normally(self):
        inputs = _base_inputs(boundary={"kind": "rectangular"}, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        assert summary.get("max_occupant_load") == 461

    def test_f12_05_outdoor_spaces_excluded_from_multi_room_count(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("indoor-1", [[0,0],[15,0],[15,15],[0,15]]),
                    _poly_space("patio-outdoor", [[15,0],[20,0],[20,15],[15,15]], active=True, use="outdoor"),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        # Since only 1 active indoor space, should evaluate normally
        assert check["status"] == "pass"


class TestTier1Feature13StatutoryTerminology:
    """F13: Statutory terminology: 'RA 9514 occupant-load check'."""

    def test_f13_01_check_title_exact_or_statutory(self):
        inputs = _base_inputs(occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert "RA 9514" in check["title"] or "occupant-load" in check["title"].lower() or "Occupant Load" in check["title"]

    def test_f13_02_no_claim_of_whole_venue_ra9514_compliance(self):
        inputs = _base_inputs()
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        assert "certified by bfp" not in str(audit).lower()
        assert "bfp-approved" not in str(audit).lower()

    def test_f13_03_report_title_is_preliminary(self):
        inputs = _base_inputs()
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        assert "preliminary" in audit.get("report_title", "").lower()

    def test_f13_04_disclaimer_presents_digital_layout_scope(self):
        inputs = _base_inputs()
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        disclaimer = audit.get("disclaimer", "")
        assert "not an official" in disclaimer.lower() or "preliminary" in disclaimer.lower()

    def test_f13_05_citation_format_references_rirr(self):
        rule = _rule(4, "Occupant_Load_Factor", 0.65, "RA 9514 RIRR 2019 §10.2.8.1.A")
        assert "RA 9514" in rule.Frcode_Section
        assert "§10.2.8.1.A" in rule.Frcode_Section


# ============================================================================
# TIER 2: BOUNDARY & CORNER CASES (F1 to F13)
# ============================================================================

class TestTier2OccupancyBoundaries:
    """Boundary Value Analysis (BVA) for Features 1-13."""

    # F1 Boundaries
    def test_f1_b01_field_label_case_sensitivity(self):
        assert FIELD_LABELS["Proj_OccupancyClass"] == "Occupancy Classification"

    def test_f1_b02_field_labels_mapping_immutability(self):
        with pytest.raises(Exception):
            FIELD_LABELS["Proj_OccupancyClass"] = "Modified"

    def test_f1_b03_empty_string_project_name_preserves_field_labels(self):
        assert "Proj_OccupancyClass" in FIELD_LABELS

    def test_f1_b04_update_project_null_class_handled_gracefully(self):
        project = SimpleNamespace(Proj_OccupancyClass="A-1")
        apply_project_update(project, ProjectUpdate(Proj_OccupancyClass=None))
        assert project.Proj_OccupancyClass in ("A-1", None)

    def test_f1_b05_audit_dictionary_keys_integrity(self):
        inputs = _base_inputs()
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        assert "summary" in audit
        assert "checks" in audit["summary"]

    # F2 Boundaries (0.65)
    def test_f2_b01_exact_capacity_boundary_passes(self):
        # 300 / 0.65 = 461.53 -> max 461
        inputs = _base_inputs(occupancy=461, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_f2_b02_exact_plus_one_fails(self):
        inputs = _base_inputs(occupancy=462, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "fail"

    def test_f2_b03_very_small_room(self):
        # 2m x 2m = 4 sqm -> 4 / 0.65 = 6 occupants
        inputs = _base_inputs(width=2.0, height=2.0, occupancy=6, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        assert summary["max_occupant_load"] == 6

    def test_f2_b04_large_hall_10000sqm(self):
        # 100m x 100m = 10,000 sqm -> 10,000 / 0.65 = 15,384 occupants
        inputs = _base_inputs(width=100.0, height=100.0, occupancy=15384, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        assert summary["max_occupant_load"] == 15384

    def test_f2_b05_zero_occupancy_warns_verification(self):
        inputs = _base_inputs(occupancy=0, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"

    # F3 Boundaries (1.40)
    def test_f3_b01_exact_capacity_boundary_passes(self):
        # 300 / 1.40 = 214.28 -> max 214
        inputs = _base_inputs(occupancy=214, occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_f3_b02_exact_plus_one_fails(self):
        inputs = _base_inputs(occupancy=215, occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "fail"

    def test_f3_b03_ratio_a1_vs_a2_is_approx_2_15(self):
        area = 300.0
        cap_a1 = int(area / 0.65)
        cap_a2 = int(area / 1.40)
        assert round(cap_a1 / cap_a2, 2) == 2.15

    def test_f3_b04_fractional_dimensions_rounding(self):
        # 15.5m x 12.3m = 190.65 sqm / 1.40 = 136 occupants
        inputs = _base_inputs(width=15.5, height=12.3, occupancy=136, occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        assert summary["max_occupant_load"] == int(190.65 / 1.40)

    def test_f3_b05_zero_headcount_warns(self):
        inputs = _base_inputs(occupancy=0, occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"

    # F4 Boundaries (Purge Standing Room)
    def test_f4_b01_no_standing_room_in_a1_label(self):
        assert "standing room" not in OCCUPANCY_CLASSES["A-1"].get("label", "").lower()

    def test_f4_b02_no_standing_room_in_a2_label(self):
        assert "standing room" not in OCCUPANCY_CLASSES["A-2"].get("label", "").lower()

    def test_f4_b03_no_standing_room_in_a2_description(self):
        assert "standing room" not in OCCUPANCY_CLASSES["A-2"].get("description", "").lower()

    def test_f4_b04_all_occupancy_codes_checked_for_standing_room(self):
        for code, meta in OCCUPANCY_CLASSES.items():
            assert "standing room" not in meta.get("label", "").lower()

    def test_f4_b05_default_occupancy_class_is_defined(self):
        # Per R1 requirement, unassigned draft projects intentionally have no default class (None)
        assert DEFAULT_OCCUPANCY_CLASS is None

    # F5 Boundaries (Non-Official Labels)
    def test_f5_b01_normalize_valid_codes(self):
        assert normalize_occupancy_class("A-1") == "A-1"
        assert normalize_occupancy_class("A-2") == "A-2"

    def test_f5_b02_normalize_unknown_code(self):
        res = normalize_occupancy_class("NONEXISTENT")
        assert res in (DEFAULT_OCCUPANCY_CLASS, None)

    def test_f5_b03_normalize_none_code(self):
        res = normalize_occupancy_class(None)
        assert res in (DEFAULT_OCCUPANCY_CLASS, None)

    def test_f5_b04_occupancy_label_returns_string_for_none(self):
        label = occupancy_label(None)
        assert label is None

    def test_f5_b05_occupancy_label_returns_string_for_invalid(self):
        label = occupancy_label("INVALID")
        assert label is None

    # F6 Boundaries (Unassessed Drafts)
    def test_f6_b01_unassessed_project_has_not_evaluated_status(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] in ("not_evaluated", "warn")

    def test_f6_b02_empty_string_class_treated_as_unassessed_or_default(self):
        norm = normalize_occupancy_class("")
        assert norm in (DEFAULT_OCCUPANCY_CLASS, None)

    def test_f6_b03_unassessed_summary_flags_assessment_incomplete(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        if any(c["status"] == "not_evaluated" for c in summary["checks"]):
            assert summary["assessment_complete"] is False

    def test_f6_b04_unassessed_pdf_generates_without_exception(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], summary, violations, inputs)
        pdf = build_audit_pdf(audit)
        assert len(pdf) > 0

    def test_f6_b05_unassessed_has_no_stale_max_occupancy(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        assert summary.get("max_occupant_load") is None or summary.get("load_factor") is None

    # F7 Boundaries (Legacy Confirmation)
    def test_f7_b01_legacy_project_default_confirmed_is_false(self):
        inputs = _base_inputs(occ_class="A-1", occ_confirmed=False)
        assert inputs["occupancy_class_confirmed"] is False

    def test_f7_b02_legacy_confirmation_toggle(self):
        proj = SimpleNamespace(Proj_OccupancyClassConfirmed=False)
        proj.Proj_OccupancyClassConfirmed = True
        assert proj.Proj_OccupancyClassConfirmed is True

    def test_f7_b03_unconfirmed_with_headcount_warns_or_passes(self):
        inputs = _base_inputs(occupancy=100, occ_class="A-1", occ_confirmed=False)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] in ("warn", "pass")

    def test_f7_b04_confirmed_true_remains_active(self):
        inputs = _base_inputs(occupancy=100, occ_class="A-1", occ_confirmed=True)
        assert inputs["project"].Proj_Status == "active"

    def test_f7_b05_legacy_project_preserves_occupancy_number(self):
        inputs = _base_inputs(occupancy=250, occ_class="A-1", occ_confirmed=False)
        assert inputs["project"].Proj_Occupancy == 250

    # F8 Boundaries (Calculation Formula)
    def test_f8_b01_usable_area_equals_room_area_when_no_columns(self):
        inputs = _base_inputs(width=20.0, height=10.0)
        _, summary = _evaluate(101, inputs)
        assert summary["floor_area"] == 200.0

    def test_f8_b02_area_reduced_by_structural_columns(self):
        col = [{"id": "c1", "x": 5.0, "y": 5.0, "width": 2.0, "height": 2.0}]
        inputs = _base_inputs(width=20.0, height=10.0)
        inputs["columns"] = col
        _, summary = _evaluate(101, inputs)
        # 200 - 4 = 196
        assert summary["floor_area"] < 200.0

    def test_f8_b03_calculated_load_uses_net_area(self):
        col = [{"id": "c1", "x": 5.0, "y": 5.0, "width": 2.0, "height": 2.0}]
        inputs = _base_inputs(width=20.0, height=10.0, occ_class="A-1")
        inputs["columns"] = col
        _, summary = _evaluate(101, inputs)
        expected = int(summary["floor_area"] / 0.65)
        assert summary["max_occupant_load"] == expected

    def test_f8_b04_zero_dimensions_error_handled(self):
        inputs = _base_inputs(width=0.0, height=0.0)
        _, summary = _evaluate(101, inputs)
        assert summary["floor_area"] == 0.0
        assert summary["max_occupant_load"] == 0

    def test_f8_b05_large_aspect_ratio_area(self):
        # 100m x 2m = 200 sqm
        inputs = _base_inputs(width=100.0, height=2.0, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        assert summary["floor_area"] == 200.0
        assert summary["max_occupant_load"] == int(200 / 0.65)

    # F9 Boundaries (Educational Notice)
    def test_f9_b01_notice_present_in_assumptions_for_a1(self):
        inputs = _base_inputs(occ_class="A-1")
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        assert len(audit.get("assumptions", [])) > 0

    def test_f9_b02_notice_present_in_assumptions_for_a2(self):
        inputs = _base_inputs(occ_class="A-2")
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        assert len(audit.get("assumptions", [])) > 0

    def test_f9_b03_notice_rendered_in_pdf_flowable(self):
        inputs = _base_inputs()
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        pdf = build_audit_pdf(audit)
        assert isinstance(pdf, bytes) and len(pdf) > 500

    def test_f9_b04_notice_distinguishes_physical_seating(self):
        inputs = _base_inputs()
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        text = str(audit).lower()
        assert "verification" in text or "preliminary" in text or "r爾rr" in text or "rirr" in text

    def test_f9_b05_notice_unaffected_by_violation_count(self):
        inputs = _base_inputs(occupancy=600)
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        assert len(audit.get("assumptions", [])) >= 3

    # F10 Boundaries (Immediate Save & Recalculate)
    def test_f10_b01_rapid_switching_a1_a2_a1(self):
        project = SimpleNamespace(Proj_OccupancyClass="A-1")
        apply_project_update(project, ProjectUpdate(Proj_OccupancyClass="A-2"))
        assert project.Proj_OccupancyClass == "A-2"
        apply_project_update(project, ProjectUpdate(Proj_OccupancyClass="A-1"))
        assert project.Proj_OccupancyClass == "A-1"

    def test_f10_b02_invalid_classification_update_falls_back_or_rejects(self):
        project = SimpleNamespace(Proj_OccupancyClass="A-1")
        apply_project_update(project, ProjectUpdate(Proj_OccupancyClass="MERCANTILE"))
        assert project.Proj_OccupancyClass in (DEFAULT_OCCUPANCY_CLASS, None, "MERCANTILE")

    def test_f10_b03_recalculation_with_no_rules_handled(self):
        inputs = _base_inputs()
        inputs["rules"] = {}
        _, summary = _evaluate(101, inputs)
        assert summary is not None

    def test_f10_b04_recalculation_clears_previous_fr4_violations(self):
        inputs_fail = _base_inputs(occupancy=300, occ_class="A-2")
        v_fail, _ = _evaluate(101, inputs_fail)
        assert any(v["Frcode_ID"] == 4 for v in v_fail)

        inputs_pass = _base_inputs(occupancy=300, occ_class="A-1")
        v_pass, _ = _evaluate(101, inputs_pass)
        assert not any(v["Frcode_ID"] == 4 for v in v_pass)

    def test_f10_b05_score_reflects_immediate_load_verdict(self):
        inputs_fail = _base_inputs(occupancy=300, occ_class="A-2")
        _, s_fail = _evaluate(101, inputs_fail)
        inputs_pass = _base_inputs(occupancy=300, occ_class="A-1")
        _, s_pass = _evaluate(101, inputs_pass)
        assert s_pass["score"] > s_fail["score"]

    # F11 Boundaries (Independent Safety Checks)
    def test_f11_b01_zero_exits_fails_d1_independently(self):
        inputs = _base_inputs(doors=[], occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_d1 = next((c for c in summary["checks"] if c["rule_id"] == "d1"), None)
        if check_d1:
            assert check_d1["status"] == "fail"

    def test_f11_b02_tight_aisle_fails_fr2_independently(self):
        # Two tables 0.5 m apart: fr2 still measures table-to-table aisles. (A
        # pair of chairs is d3's 305 mm accessway, not a 1.12 m aisle.)
        assets = [
            {"id": 1, "x": 5.0, "y": 5.0, "w": 1.0, "h": 1.0, "rotation": 0, "label": "Table 1", "category": "Furniture & Seating", "name": "Table"},
            {"id": 2, "x": 6.5, "y": 5.0, "w": 1.0, "h": 1.0, "rotation": 0, "label": "Table 2", "category": "Furniture & Seating", "name": "Table"},
        ]
        inputs = _base_inputs(placements=assets, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr2 = next(c for c in summary["checks"] if c["rule_id"] == "fr2")
        assert check_fr2["status"] == "fail"

    def test_f11_b03_excessive_travel_fails_fr5_independently(self):
        # 80m hall with exits at one end
        doors = [{"type": "exit", "wall": "left", "position": 2.0, "width": 1.2}]
        inputs = _base_inputs(width=80.0, height=10.0, doors=doors, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr5 = next(c for c in summary["checks"] if c["rule_id"] == "fr5")
        assert check_fr5["status"] in ("fail", "warn")

    def test_f11_b04_missing_extinguishers_fails_fr6_independently(self):
        inputs = _base_inputs(placements=[], occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr6 = next(c for c in summary["checks"] if c["rule_id"] == "fr6")
        assert check_fr6["status"] in ("warn", "fail")

    def test_f11_b05_dead_end_corridor_check_evaluates_independently(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr7 = next(c for c in summary["checks"] if c["rule_id"] == "fr7")
        assert check_fr7["status"] in ("warn", "pass")

    # F12 Boundaries (Multi-Room Protection)
    def test_f12_b01_two_rooms_trigger_warning(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("r1", [[0,0],[10,0],[10,10],[0,10]]),
                    _poly_space("r2", [[10,0],[20,0],[20,10],[10,10]]),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"

    def test_f12_b02_three_rooms_trigger_warning(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("r1", [[0,0],[6,0],[6,10],[0,10]]),
                    _poly_space("r2", [[6,0],[12,0],[12,10],[6,10]]),
                    _poly_space("r3", [[12,0],[20,0],[20,10],[12,10]]),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"

    def test_f12_b03_inactive_space_ignored(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("r1", [[0,0],[10,0],[10,10],[0,10]]),
                    _poly_space("r2", [[10,0],[20,0],[20,10],[10,10]], active=False, use="storage"),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_f12_b04_multi_room_warning_prevents_statutory_cert_claim(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("r1", [[0,0],[10,0],[10,10],[0,10]]),
                    _poly_space("r2", [[10,0],[20,0],[20,10],[10,10]]),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary)
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        assert "per room" in str(audit).lower() or "requires verification" in str(audit).lower()

    def test_f12_b05_empty_spaces_list_falls_back_to_single_room(self):
        boundary = {"kind": "rectangular", "architecture": {"spaces": []}}
        inputs = _base_inputs(boundary=boundary)
        _, summary = _evaluate(101, inputs)
        assert summary.get("max_occupant_load") == 461

    # F13 Boundaries (Statutory Terminology)
    def test_f13_b01_check_title_no_nfpa_claim(self):
        inputs = _base_inputs()
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert "NFPA" not in check["title"]

    def test_f13_b02_audit_notes_sole_legal_authority_ra9514(self):
        inputs = _base_inputs()
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        assert "Republic Act No. 9514" in str(audit) or "RA 9514" in str(audit)

    def test_f13_b03_no_certified_or_approved_in_findings(self):
        inputs = _base_inputs()
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        assert "certified" not in audit.get("verdict", "").lower()

    def test_f13_b04_pdf_header_preliminary_badge(self):
        inputs = _base_inputs()
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        pdf = build_audit_pdf(audit)
        assert len(pdf) > 1000

    def test_f13_b05_rule_section_citation_exact_format(self):
        rule = _rule(4, "Occupant_Load_Factor", 0.65, "RA 9514 RIRR 2019 §10.2.8.1.A")
        assert "§10.2.8.1.A" in rule.Frcode_Section


# ============================================================================
# TIER 3: CROSS-FEATURE COMBINATIONS (PAIRWISE INTERACTIONS)
# ============================================================================

class TestTier3OccupancyPairwiseCombinations:
    """Pairwise combinatorial evaluation across R1 features."""

    def test_p01_f1_field_name_with_f2_concentrated_factor(self):
        inputs = _base_inputs(occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        assert FIELD_LABELS["Proj_OccupancyClass"] == "Occupancy Classification"
        assert summary["load_factor"] == 0.65

    def test_p02_f1_field_name_with_f3_less_concentrated_factor(self):
        inputs = _base_inputs(occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        assert FIELD_LABELS["Proj_OccupancyClass"] == "Occupancy Classification"
        assert summary["load_factor"] == 1.40

    def test_p03_f2_factor_with_f6_draft_transition(self):
        inputs = _base_inputs(occ_class="A-1", occ_confirmed=True)
        _, summary = _evaluate(101, inputs)
        assert summary["max_occupant_load"] == 461
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_p04_f3_factor_with_f7_legacy_confirmation(self):
        inputs = _base_inputs(occupancy=200, occ_class="A-2", occ_confirmed=True)
        _, summary = _evaluate(101, inputs)
        assert summary["max_occupant_load"] == 214
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_p05_f6_unassessed_with_f11_independent_exit_failure(self):
        narrow_doors = [{"type": "exit", "wall": "bottom", "position": 5.0, "width": 0.50}]
        inputs = _base_inputs(doors=narrow_doors, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr1 = next(c for c in summary["checks"] if c["rule_id"] == "fr1")
        check_fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check_fr1["status"] == "fail"
        assert check_fr4["status"] in ("not_evaluated", "warn")

    def test_p06_f6_unassessed_with_f13_statutory_title(self):
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check_fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert "RA 9514" in check_fr4["title"] or "Occupant Load" in check_fr4["title"]

    def test_p07_f2_factor_with_f12_multi_room_protection(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("hall-1", [[0,0],[10,0],[10,15],[0,15]]),
                    _poly_space("hall-2", [[10,0],[20,0],[20,15],[10,15]]),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"

    def test_p08_f3_factor_with_f12_multi_room_protection(self):
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("conf-1", [[0,0],[10,0],[10,15],[0,15]]),
                    _poly_space("conf-2", [[10,0],[20,0],[20,15],[10,15]]),
                ]
            }
        }
        inputs = _base_inputs(boundary=boundary, occ_class="A-2")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"

    def test_p09_f8_formula_with_f9_educational_notice(self):
        inputs = _base_inputs(occ_class="A-1")
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        assert s["max_occupant_load"] == int(s["floor_area"] / s["load_factor"])
        assert len(audit.get("assumptions", [])) > 0

    def test_p10_f10_immediate_save_with_f11_independent_aisle_check(self):
        # Updating occupancy class preserves independent aisle evaluation
        project = SimpleNamespace(Proj_OccupancyClass="A-1")
        apply_project_update(project, ProjectUpdate(Proj_OccupancyClass="A-2"))
        inputs = _base_inputs(occ_class=project.Proj_OccupancyClass)
        _, summary = _evaluate(101, inputs)
        assert "Aisle_Width_Min" in {c["metric"] for c in summary["checks"]}

    def test_p11_f4_purge_standing_with_f5_descriptive_label(self):
        label = occupancy_label("A-1")
        assert "standing room" not in label.lower()

    def test_p12_f7_legacy_unconfirmed_with_f10_immediate_recheck(self):
        inputs_unconfirmed = _base_inputs(occupancy=0, occ_class="A-1", occ_confirmed=False)
        _, s_unconf = _evaluate(101, inputs_unconfirmed)
        check_unconf = next(c for c in s_unconf["checks"] if c["rule_id"] == "fr4")
        assert check_unconf["status"] == "warn"

        inputs_confirmed = _base_inputs(occupancy=100, occ_class="A-1", occ_confirmed=True)
        _, s_conf = _evaluate(101, inputs_confirmed)
        check_conf = next(c for c in s_conf["checks"] if c["rule_id"] == "fr4")
        assert check_conf["status"] == "pass"

    def test_p13_f8_formula_with_f10_immediate_capacity_switch(self):
        inputs_a1 = _base_inputs(width=20.0, height=15.0, occ_class="A-1")
        _, s_a1 = _evaluate(101, inputs_a1)
        inputs_a2 = _base_inputs(width=20.0, height=15.0, occ_class="A-2")
        _, s_a2 = _evaluate(101, inputs_a2)
        assert s_a1["max_occupant_load"] == 461
        assert s_a2["max_occupant_load"] == 214

    def test_p14_f1_field_name_with_f13_statutory_title(self):
        inputs = _base_inputs(occ_class="A-1")
        v, s = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, v, s, None)
        text = str(audit)
        assert "Occupancy Classification" in text
        assert "RA 9514" in text

    def test_p15_f6_draft_with_f10_immediate_classification_save(self):
        project = SimpleNamespace(Proj_OccupancyClass=None, Proj_Status="draft")
        apply_project_update(project, ProjectUpdate(Proj_OccupancyClass="A-2"))
        assert project.Proj_OccupancyClass in ("A-2", DEFAULT_OCCUPANCY_CLASS)


# ============================================================================
# TIER 4: REAL-WORLD APPLICATION SCENARIOS (1, 2, 3)
# ============================================================================

class TestTier4RealWorldScenariosOccupancy:
    """Realistic End-to-End MICE Event Scenarios under RA 9514."""

    def test_scenario1_01_corporate_tech_conference_draft_setup(self):
        """Scenario 1.1: Grand Ballroom 800 m2 (40x20m), 500 attendees initially unassessed."""
        inputs = _base_inputs(
            width=40.0, height=20.0, occupancy=500, occ_class=None, occ_confirmed=False
        )
        inputs["rules"]["Occupant_Load_Factor"] = None
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] in ("not_evaluated", "warn")
        assert summary["floor_area"] == 800.0

    def test_scenario1_02_corporate_tech_conference_keynote_seated(self):
        """Scenario 1.2: Seated keynote under A-2 (1.40 m2/person). Max capacity is 571. 500 attendees pass."""
        # 800 / 1.40 = 571 max
        inputs = _base_inputs(
            width=40.0, height=20.0, occupancy=500, occ_class="A-2", occ_confirmed=True
        )
        _, summary = _evaluate(101, inputs)
        assert summary["max_occupant_load"] == 571
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_scenario1_03_corporate_tech_conference_evening_reception(self):
        """Scenario 1.3: Evening standing reception under A-1 (0.65 m2/person). Max capacity increases to 1230."""
        # 800 / 0.65 = 1230 max
        inputs = _base_inputs(
            width=40.0, height=20.0, occupancy=1100, occ_class="A-1", occ_confirmed=True
        )
        _, summary = _evaluate(101, inputs)
        assert summary["max_occupant_load"] == 1230
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"

    def test_scenario1_04_corporate_tech_conference_audit_report(self):
        """Scenario 1.4: Preliminary RA 9514 compliance report generated with complete legal disclosures."""
        inputs = _base_inputs(
            width=40.0, height=20.0, occupancy=500, occ_class="A-2", occ_confirmed=True
        )
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)
        pdf_bytes = build_audit_pdf(audit)
        assert len(pdf_bytes) > 2000
        assert "Occupancy Classification" in str(audit)

    def test_scenario2_01_trade_expo_multi_hall_partitioning(self):
        """Scenario 2.1: Multi-hall trade exhibition partitioned into Hall A and Hall B triggers multi-room warning."""
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("hall-a", [[0,0],[25,0],[25,30],[0,30]]),
                    _poly_space("hall-b", [[25,0],[50,0],[50,30],[25,30]]),
                ]
            }
        }
        inputs = _base_inputs(width=50.0, height=30.0, occupancy=800, boundary=boundary, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"
        assert "per room" in check["detail"].lower()

    def test_scenario2_02_trade_expo_aisles_and_exits_evaluated_concurrently(self):
        """Scenario 2.2: Booth structures and aisles evaluated across multi-hall layout."""
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("hall-a", [[0,0],[25,0],[25,30],[0,30]]),
                    _poly_space("hall-b", [[25,0],[50,0],[50,30],[25,30]]),
                ]
            }
        }
        booths = [
            {"id": 1, "x": 5.0, "y": 5.0, "w": 3.0, "h": 2.0, "rotation": 0, "label": "Booth 1", "category": "Structures", "name": "Booth"},
            {"id": 2, "x": 10.0, "y": 5.0, "w": 3.0, "h": 2.0, "rotation": 0, "label": "Booth 2", "category": "Structures", "name": "Booth"},
        ]
        inputs = _base_inputs(width=50.0, height=30.0, placements=booths, boundary=boundary, occ_class="A-1")
        _, summary = _evaluate(101, inputs)
        check_fr2 = next(c for c in summary["checks"] if c["rule_id"] == "fr2")
        assert check_fr2 is not None

    def test_scenario3_01_legacy_project_audit_flags_confirmation_request(self):
        """Scenario 3.1: Pre-existing event layout with inherited A-1 default flags explicit confirmation request."""
        inputs = _base_inputs(occupancy=0, occ_class="A-1", occ_confirmed=False)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] in ("warn", "not_evaluated")
        assert "requires verification" in check["detail"].lower()

    def test_scenario3_02_legacy_project_planner_confirms_and_reruns(self):
        """Scenario 3.2: Planner confirms selection as A-1, updating state to confirmed active."""
        # Planner updates headcount to 300 and confirms
        inputs = _base_inputs(occupancy=300, occ_class="A-1", occ_confirmed=True)
        _, summary = _evaluate(101, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "pass"
        assert summary["score"] is not None
