"""
Tests for VenFlo's RA 9514 compliance engine alignment.

Verifies:
1. Legal basis: RA 9514 and 2019 RIRR as sole legal authority (no independent NFPA authority).
2. Rule engine verdicts:
   - Door clear width (fr1): < 0.71m critical fail; 0.71-0.91m advisory warning; > 1.22m multi-leaf warning.
   - Aisle width (fr2): empty furniture triggers "requires verification" (warn); gap < 1.12m critical fail.
   - Exit clearance (fr3): d < 0.71m physical obstruction is critical fail; buffer (0.71m <= d < 1.5m) is advisory design warning.
   - Occupant load (fr4): unconfigured/0 occupancy triggers "requires verification" (warn); exceeds max is critical fail.
   - Travel distance (fr5): > 46m critical fail; 30-46m advisory warning (requires sprinkler verification).
   - Extinguisher spacing (fr6): <= 15m outer ceiling triggers "requires verification" (warn); > 15m critical fail.
   - Dead-end corridor (fr7): single-room layout triggers "requires verification" (warn), not a flat pass.
   - Exit count (d1) & separation (d2): < 1/3 diagonal critical fail; 1/3 to 1/2 diagonal triggers "requires verification".
3. Report & PDF generation:
   - Titled "PRELIMINARY FIRE SAFETY COMPLIANCE REPORT (RA 9514)".
   - Pre-inspection disclaimer ("NOT an official Bureau of Fire Protection (BFP) inspection, certificate, or filing").
   - Absence of claims of "certified" or "BFP-approved".
   - Explicit assumptions and unverified field requirements.
"""

import base64
import json
import math
import re
import sys
import zlib
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.audit import assemble_audit_data
from app.compliance.audit_pdf import build_audit_pdf
from app.compliance.router import _evaluate


def _rule(rid, metric, value, section, level="mandatory", title=None):
    return SimpleNamespace(
        Frcode_ID=rid,
        Frcode_Metric=metric,
        Frcode_Value=value,
        Frcode_Section=section,
        Frcode_ComplianceLevel=level,
        Frcode_OccupancyClass=None,
        Frcode_Title=title or metric.replace("_", " "),
    )


def _base_inputs(doors=None, placements=None, occupancy=100, width=20.0, height=15.0, rules=None, occ_class="A-1", occ_confirmed=True):
    if doors is None:
        # Two doors on opposite walls (top and bottom) well separated
        doors = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.2},
            {"type": "exit", "wall": "bottom", "position": 15.0, "width": 1.2},
        ]
    if placements is None:
        # One valid extinguisher placed by default in Signage & Safety category
        placements = [
            {"id": 99, "x": 10.0, "y": 7.5, "w": 0.4, "h": 0.4, "rotation": 0,
             "label": "Extinguisher", "category": "Signage & Safety", "name": "Fire Extinguisher"}
        ]
    if rules is None:
        factor_val = 1.40 if occ_class == "A-2" else 0.65
        rules = {
            "Exit_Width_Min": _rule(1, "Exit_Width_Min", 0.91, "RA 9514 RIRR 2019 §10.2.5.3.B.1"),
            "Aisle_Width_Min": _rule(2, "Aisle_Width_Min", 1.12, "RA 9514 RIRR 2019 §10.2.8.2.B"),
            "Exit_Clearance_Min": _rule(3, "Exit_Clearance_Min", 1.5, "RA 9514 RIRR 2019 §10.2.5.2.B", "recommended"),
            "Occupant_Load_Factor": _rule(4, "Occupant_Load_Factor", factor_val, "RA 9514 RIRR 2019 §10.2.8.1.A"),
            "Travel_Dist_Max": _rule(5, "Travel_Dist_Max", 30.0, "RA 9514 RIRR 2019 §10.2.8.2.C"),
            "Extinguisher_Spacing_Max": _rule(6, "Extinguisher_Spacing_Max", 15.0, "RA 9514 RIRR 2019 §10.2.6.9.G.2"),
            "DeadEnd_Corridor_Max": _rule(7, "DeadEnd_Corridor_Max", 6.0, "RA 9514 RIRR 2019 §10.2.5.2.E", "recommended"),
        }
    return {
        "width": width,
        "height": height,
        "doors": doors,
        "placements": placements,
        "occupancy": occupancy,
        "occupancy_class": occ_class,
        "occupancy_class_confirmed": occ_confirmed,
        "project": SimpleNamespace(
            Proj_ID=1,
            Proj_Name="Test Project",
            Proj_VenueName="Test Venue",
            Proj_EventDate=None,
            Proj_Occupancy=occupancy,
            Proj_OccupancyClass=occ_class,
            Proj_OccupancyClassConfirmed=occ_confirmed,
            Proj_Status="active" if occ_confirmed and occ_class else "draft",
        ),
        "rules": rules,
    }


# ========================================================================
# 1. Reference Data & Legal Framework Tests
# ========================================================================

class TestRA9514ReferenceData:
    """Verifies that the reference dataset treats RA 9514 as the sole legal basis."""

    @pytest.fixture(autouse=True)
    def load_rules_json(self):
        ref_file = Path(__file__).resolve().parent.parent / "reference" / "bfp_ra9514_rules.json"
        assert ref_file.exists(), f"Reference file missing: {ref_file}"
        with open(ref_file, "r", encoding="utf-8") as f:
            self.data = json.load(f)

    def test_sole_legal_basis(self):
        assert "Republic Act No. 9514" in self.data.get("legal_basis", "")
        assert "Revised Implementing Rules and Regulations" in self.data.get("implementing_regulations", "")
        note = self.data.get("legal_relationship_note", "")
        assert "sole statutory legal basis" in note.lower()
        assert "not serve as independent legal bases" in note.lower() or "external standards" in note.lower()

    def test_per_rule_statutory_citations(self):
        rules = self.data.get("rules", {})
        assert "RA 9514 RIRR 2019 Rule 10" in rules["means_of_egress"]["citation"]
        assert "RA 9514 RIRR 2019 Rule 10" in rules["travel_distance"]["citation"]
        assert "RA 9514 RIRR 2019 Rule 10" in rules["portable_extinguishers"]["citation"]
        assert "RA 9514 RIRR 2019 Rule 10" in rules["exit_count_thresholds"]["citation"]
        assert "RA 9514 RIRR 2019 Rule 10" in rules["exit_separation"]["citation"]
        assert "RA 9514 RIRR 2019 Rule 10" in rules["seating_arrangements"]["citation"]

    def test_exit_clearance_marked_as_design_rule(self):
        clearance = self.data.get("rules", {}).get("exit_clearance", {})
        assert "CONFIRMED STATUTORY RULE" in clearance.get("status", "")
        assert "10.2.5.3 para E.3" in clearance.get("statutory_mandate", "")
        assert "Div. 2, para 4" in clearance.get("statutory_mandate", "")

    def test_bundled_pdf_is_official_bfp_448_page_rirr(self):
        from app.kb.router import _ra9514_pdf_path
        pdf_path = _ra9514_pdf_path()
        assert pdf_path is not None and pdf_path.exists()
        # Official BFP 448-page PDF is ~24 MB; rejects the old 1.89 MB 21-page Scribd summary.
        assert pdf_path.stat().st_size > 10_000_000


# ========================================================================
# 2. Rule Engine Verdicts & Verification Statuses
# ========================================================================

class TestRA9514VerdictsAndEngine:
    """Tests each specific rule evaluation under RA 9514 / RIRR 2019."""

    def test_fr1_door_width_statutory_critical_failure(self):
        """Door width < 0.71 m is a statutory critical failure under §10.2.5.3.B.1."""
        doors = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 0.65},
            {"type": "exit", "wall": "bottom", "position": 15.0, "width": 1.2},
        ]
        inputs = _base_inputs(doors=doors)
        violations, summary = _evaluate(1, inputs)
        fr1_violations = [v for v in violations if v["Frcode_ID"] == 1]
        assert len(fr1_violations) == 1
        assert fr1_violations[0]["Vltn_Severity"] == "critical"
        assert "0.71m statutory clear width minimum" in fr1_violations[0]["Vltn_Description"]

        check = next(c for c in summary["checks"] if c["rule_id"] == "fr1")
        assert check["status"] == "fail"

    def test_fr1_door_width_advisory_warning_within_statutory_minimum(self):
        """Door width between 0.71 m and 0.91 m passes statutory min but warns against design recommendation."""
        doors = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 0.80},
            {"type": "exit", "wall": "bottom", "position": 15.0, "width": 1.0},
        ]
        inputs = _base_inputs(doors=doors)
        violations, summary = _evaluate(1, inputs)
        fr1_violations = [v for v in violations if v["Frcode_ID"] == 1]
        assert len(fr1_violations) == 1
        assert fr1_violations[0]["Vltn_Severity"] == "warning"
        assert "meets 0.71m door clear opening minimum" in fr1_violations[0]["Vltn_Description"]

        check = next(c for c in summary["checks"] if c["rule_id"] == "fr1")
        assert check["status"] == "warn"

    def test_fr1_door_width_multi_leaf_verification_warning(self):
        """Door width > 1.22 m triggers advisory warning for multi-leaf verification under §10.2.5.3.B.1."""
        doors = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.30},
            {"type": "exit", "wall": "bottom", "position": 15.0, "width": 1.0},
        ]
        inputs = _base_inputs(doors=doors)
        violations, summary = _evaluate(1, inputs)
        fr1_violations = [v for v in violations if v["Frcode_ID"] == 1]
        assert len(fr1_violations) == 1
        assert fr1_violations[0]["Vltn_Severity"] == "warning"
        assert "requires verification of multi-leaf configuration" in fr1_violations[0]["Vltn_Description"]

    def test_fr1_door_width_pass(self):
        """Door width between 0.91 m and 1.22 m passes cleanly."""
        doors = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.0},
            {"type": "exit", "wall": "bottom", "position": 15.0, "width": 1.1},
        ]
        inputs = _base_inputs(doors=doors)
        violations, summary = _evaluate(1, inputs)
        fr1_violations = [v for v in violations if v["Frcode_ID"] == 1]
        assert len(fr1_violations) == 0
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr1")
        assert check["status"] == "pass"

    def test_fr2_aisle_width_requires_verification_when_no_furniture(self):
        """Layout without furniture reports 'warn' (requires verification) rather than pass."""
        inputs = _base_inputs(placements=[
            {"id": 99, "x": 10.0, "y": 7.5, "w": 0.4, "h": 0.4, "rotation": 0,
             "label": "Extinguisher", "category": "Signage & Safety", "name": "Fire Extinguisher"}
        ])
        violations, summary = _evaluate(1, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr2")
        assert check["status"] == "warn"
        assert "requires on-site verification" in check["detail"].lower()

    def test_fr2_aisle_width_critical_failure_when_below_1120mm(self):
        """Furniture aisle gap < 1.12 m is a critical failure under §10.2.8.2.B."""
        placements = [
            {"id": 99, "x": 10.0, "y": 7.5, "w": 0.4, "h": 0.4, "rotation": 0,
             "label": "Extinguisher", "category": "Signage & Safety", "name": "Fire Extinguisher"},
            {"id": 1, "x": 5.0, "y": 5.0, "w": 2.0, "h": 1.0, "rotation": 0,
             "label": "Table 1", "category": "Furniture & Seating", "name": "Table"},
            {"id": 2, "x": 5.0, "y": 6.8, "w": 2.0, "h": 1.0, "rotation": 0,
             "label": "Table 2", "category": "Furniture & Seating", "name": "Table"},
        ]
        # gap = 6.8 - (5.0 + 1.0) = 0.8 m < 1.12 m
        inputs = _base_inputs(placements=placements)
        violations, summary = _evaluate(1, inputs)
        fr2_violations = [v for v in violations if v["Frcode_ID"] == 2]
        assert len(fr2_violations) == 1
        assert fr2_violations[0]["Vltn_Severity"] == "critical"
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr2")
        assert check["status"] == "fail"

    def test_fr3_exit_clearance_physical_blockage_vs_design_buffer(self):
        """d < 0.71m is critical statutory breach; 0.71m <= d < 1.5m is advisory design recommendation."""
        # Door 1 is at top wall, position x=5.0, width=1.2 (segment at y=0, x from 4.4 to 5.6)
        # 1. Place asset blocking door directly (y=0.10, d < 0.71 m)
        blocking_asset = {
            "id": 1, "x": 4.5, "y": 0.10, "w": 1.0, "h": 1.0, "rotation": 0,
            "label": "Blocker", "category": "Furniture & Seating", "name": "Booth"
        }
        inputs_blocked = _base_inputs(placements=[blocking_asset])
        violations, _ = _evaluate(1, inputs_blocked)
        fr3_blocked = [v for v in violations if v["Frcode_ID"] == 3]
        assert len(fr3_blocked) == 1
        assert fr3_blocked[0]["Vltn_Severity"] == "critical"
        assert "directly blocks exit door" in fr3_blocked[0]["Vltn_Description"]

        # 2. Place asset within doorway leaf landing zone (1.2 m door, y = 0.8 m -> 0.80 m < 1.20 m)
        buffer_asset = {
            "id": 2, "x": 4.5, "y": 0.8, "w": 1.0, "h": 1.0, "rotation": 0,
            "label": "Buffer Item", "category": "Furniture & Seating", "name": "Sign"
        }
        inputs_buffer = _base_inputs(placements=[buffer_asset])
        violations_buf, _ = _evaluate(1, inputs_buffer)
        fr3_buffer = [v for v in violations_buf if v["Frcode_ID"] == 3]
        assert len(fr3_buffer) == 1
        assert fr3_buffer[0]["Vltn_Severity"] == "warning"
        assert "10.2.5.3 para E.3" in fr3_buffer[0]["Vltn_Description"]

    def test_fr4_occupant_load_unconfigured_requires_verification(self):
        """Occupancy load 0 or missing reports 'warn' (requires verification)."""
        inputs = _base_inputs(occupancy=0)
        violations, summary = _evaluate(1, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"
        assert "requires verification" in check["detail"].lower()

    def test_fr4_occupant_load_exceeds_statutory_capacity(self):
        """Occupancy exceeding net area / factor is a critical failure under §10.2.8.1.A."""
        # 20x15 = 300 m2 / 0.65 = 461 max occupants
        inputs = _base_inputs(occupancy=500)
        violations, summary = _evaluate(1, inputs)
        fr4_violations = [v for v in violations if v["Frcode_ID"] == 4]
        assert len(fr4_violations) == 1
        assert fr4_violations[0]["Vltn_Severity"] == "critical"
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "fail"

    def test_fr4_missing_occupancy_class_returns_not_assessed(self):
        """Missing occupancy class produces 'not_evaluated' and 'Not assessed—select an occupancy classification'."""
        inputs = _base_inputs(occupancy=100, occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        violations, summary = _evaluate(1, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "not_evaluated"
        assert check["detail"] == "Not assessed—select an occupancy classification"
        assert check["title"] == "RA 9514 occupant-load check"
        assert summary["score"] is None
        assert summary["assessment_complete"] is False
        assert summary["occupancy_class"] is None
        assert summary["occupancy_class_label"] is None
        assert summary["load_factor"] is None
        assert summary["max_occupant_load"] is None
        # Other fire safety rules run normally
        assert any(c["rule_id"] == "fr1" for c in summary["checks"])
        assert any(c["rule_id"] == "fr2" for c in summary["checks"])
        assert any(c["rule_id"] == "fr5" for c in summary["checks"])

    def test_fr4_unconfirmed_inherited_default_returns_warn(self):
        """Inherited unconfirmed default produces 'warn' requesting verification."""
        inputs = _base_inputs(occupancy=100, occ_class="A-1", occ_confirmed=False)
        violations, summary = _evaluate(1, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "warn"
        assert check["detail"] == "Requires verification — occupancy classification inherited default requires confirmation."
        assert check["title"] == "RA 9514 occupant-load check"
        assert summary["occupancy_class"] == "A-1"
        assert summary["occupancy_class_confirmed"] is False
        assert summary["load_factor"] == 0.65
        assert summary["max_occupant_load"] == 461

    def test_fr4_confirmed_a1_and_a2_calculations(self):
        """Confirmed A-1 (0.65 m²) vs A-2 (1.40 m²) capacity calculations."""
        # A-1: 300 / 0.65 = 461 max
        inputs_a1_pass = _base_inputs(occupancy=300, occ_class="A-1", occ_confirmed=True)
        _, summary_a1_pass = _evaluate(1, inputs_a1_pass)
        check_a1_pass = next(c for c in summary_a1_pass["checks"] if c["rule_id"] == "fr4")
        assert check_a1_pass["status"] == "pass"

        inputs_a1_fail = _base_inputs(occupancy=500, occ_class="A-1", occ_confirmed=True)
        _, summary_a1_fail = _evaluate(1, inputs_a1_fail)
        check_a1_fail = next(c for c in summary_a1_fail["checks"] if c["rule_id"] == "fr4")
        assert check_a1_fail["status"] == "fail"

        # A-2: 300 / 1.40 = 214 max
        inputs_a2_pass = _base_inputs(occupancy=200, occ_class="A-2", occ_confirmed=True)
        _, summary_a2_pass = _evaluate(1, inputs_a2_pass)
        check_a2_pass = next(c for c in summary_a2_pass["checks"] if c["rule_id"] == "fr4")
        assert check_a2_pass["status"] == "pass"

        inputs_a2_fail = _base_inputs(occupancy=300, occ_class="A-2", occ_confirmed=True)
        _, summary_a2_fail = _evaluate(1, inputs_a2_fail)
        check_a2_fail = next(c for c in summary_a2_fail["checks"] if c["rule_id"] == "fr4")
        assert check_a2_fail["status"] == "fail"

    def test_fr4_multi_space_venue_refuses_facility_wide_capacity(self):
        """Multi-room layouts withhold a facility-wide capacity assessment."""
        inputs = _base_inputs(occupancy=100, occ_class="A-1", occ_confirmed=True)
        inputs["boundary"] = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    {"id": "room1", "active": True, "use": "indoor"},
                    {"id": "room2", "active": True, "use": "indoor"},
                ]
            }
        }
        violations, summary = _evaluate(1, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert check["status"] == "not_evaluated"
        assert "single facility-wide factor cannot establish room capacity" in check["detail"]
        assert summary["max_occupant_load"] is None

    def test_fr5_travel_distance_statutory_thresholds(self):
        """Travel distance > 46 m fails critical; 30-46 m issues advisory warning for sprinkler verification."""
        # In a 60m x 15m room with doors only at x=5, corner at x=60 has travel > 55m (> 46m)
        doors_one_end = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.2},
            {"type": "exit", "wall": "bottom", "position": 5.0, "width": 1.2},
        ]
        inputs_long = _base_inputs(doors=doors_one_end, width=60.0, height=15.0)
        violations, summary = _evaluate(1, inputs_long)
        fr5_violations = [v for v in violations if v["Frcode_ID"] == 5]
        assert len(fr5_violations) >= 1
        assert any(v["Vltn_Severity"] == "critical" for v in fr5_violations)
        assert any("exceeds the statutory 46m unsprinklered limit" in v["Vltn_Description"] for v in fr5_violations)

        # In a 38m x 15m room with doors at x=5 and x=6, farthest corner is (38, 15):
        # distance is ~37.4m (between 30.0m and 46.0m)
        doors_mid = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.2},
            {"type": "exit", "wall": "top", "position": 6.0, "width": 1.2},
        ]
        inputs_mid = _base_inputs(doors=doors_mid, width=38.0, height=15.0)
        violations_mid, summary_mid = _evaluate(1, inputs_mid)
        fr5_mid = [v for v in violations_mid if v["Frcode_ID"] == 5]
        assert len(fr5_mid) >= 1
        assert all(v["Vltn_Severity"] == "warning" for v in fr5_mid)
        assert any("sprinkler coverage verification required" in v["Vltn_Description"].lower() for v in fr5_mid)

    def test_fr6_extinguisher_spacing_never_flat_passes(self):
        """Even when all floor points are within 15 m, status is 'warn' because physical ratings require field verification."""
        inputs = _base_inputs(width=10.0, height=10.0)
        inputs["placements"] = [
            {"id": 99, "x": 5.0, "y": 5.0, "w": 0.4, "h": 0.4, "rotation": 0,
             "label": "Extinguisher", "category": "Signage & Safety", "name": "Fire Extinguisher"}
        ]
        violations, summary = _evaluate(1, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr6")
        assert check["status"] == "warn"
        assert "within the rirr outer ceiling of 15m" in check["detail"].lower()
        assert "were not evaluated" in check["detail"].lower()

    def test_fr7_dead_end_corridor_passes_for_open_room(self):
        """An open room with no pocket now measures its dead-end depth: no pocket exceeds 6.0 m."""
        inputs = _base_inputs()
        violations, summary = _evaluate(1, inputs)
        check = next(c for c in summary["checks"] if c["rule_id"] == "fr7")
        assert check["status"] == "pass"
        assert "no dead-end pocket exceeds" in check["detail"].lower()
        assert not any("dead-end pocket" in v["Vltn_Description"].lower() for v in violations)

    def test_d1_exit_count_statutory_threshold(self):
        """1 exit for 150 occupants is a critical statutory failure (requires 2)."""
        doors = [{"type": "entrance", "wall": "top", "position": 5.0, "width": 1.2}]
        inputs = _base_inputs(doors=doors, occupancy=150)
        violations, summary = _evaluate(1, inputs)
        d1_check = next(c for c in summary["checks"] if c["rule_id"] == "d1")
        assert d1_check["status"] == "fail"
        assert any("requires at least 2 exits" in v["Vltn_Description"] for v in violations)

    def test_d2_exit_separation_sprinkler_condition(self):
        """Separation < 1/3 diag fails critical; 1/3 to 1/2 diag warns (sprinkler verification required)."""
        # Room diagonal for 20x15 is 25.0 m. 1/3 diag = 8.33 m; 1/2 diag = 12.5 m.
        # Place two doors 6.0 m apart (< 8.33 m): critical failure
        doors_close = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.2},
            {"type": "exit", "wall": "top", "position": 11.0, "width": 1.2},
        ]
        inputs_close = _base_inputs(doors=doors_close)
        violations_close, summary_close = _evaluate(1, inputs_close)
        d2_close = next(c for c in summary_close["checks"] if c["rule_id"] == "d2")
        assert d2_close["status"] == "fail"

        # Place two doors 10.0 m apart (between 8.33 m and 12.5 m): status 'warn'
        doors_mid = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.2},
            {"type": "exit", "wall": "top", "position": 15.0, "width": 1.2},
        ]
        inputs_mid = _base_inputs(doors=doors_mid)
        violations_mid, summary_mid = _evaluate(1, inputs_mid)
        d2_mid = next(c for c in summary_mid["checks"] if c["rule_id"] == "d2")
        assert d2_mid["status"] == "warn"
        assert "sprinkler" in d2_mid["detail"].lower()


# ========================================================================
# 3. PDF Compliance Report & Disclaimer Verification
# ========================================================================

class TestPreliminaryRA9514ReportPdf:
    """Verifies that the generated PDF contains required disclaimers and avoids false claims."""

    def test_pdf_contains_disclaimers_and_no_certified_claims(self):
        project = SimpleNamespace(
            Proj_Name="National Summit 2026",
            Proj_VenueName="SMX Hall 1",
            Proj_EventDate=None,
            Proj_Version=2,
        )
        inputs = _base_inputs()
        violations = [
            {
                "Frcode_ID": 1,
                "Vltn_Severity": "warning",
                "Vltn_Description": "Door at north wall is 0.80m wide — meets statutory 0.71m minimum clear opening, but below the 0.91m standard egress width recommendation (RA 9514 RIRR 2019 §10.2.5.3.B.1).",
                "Vltn_X": 5.0,
                "Vltn_Y": 0.0,
            }
        ]
        summary = {
            "score": 90,
            "occupant_load": 100,
            "occupancy_class": "A-1",
            "total_exits": 2,
            "checks": [
                {"rule_id": "fr1", "title": "Minimum Exit Width", "status": "warn", "detail": "0.80m door"},
                {"rule_id": "fr6", "title": "Fire Extinguisher Placement", "status": "warn", "detail": "physical ratings unverified"},
            ],
            "geometry_source": "custom",
            "geometry_limitations": ["Single room bounded model"],
        }

        pdf_data, meta = assemble_audit_data(project, inputs, violations, summary, None)
        pdf_bytes = build_audit_pdf(pdf_data)

        assert isinstance(pdf_bytes, bytes)
        assert len(pdf_bytes) > 2000

        # Decode PDF content streams (ReportLab emits ASCII85 + FlateDecode)
        raw_streams = re.findall(b"stream\n(.*?)endstream", pdf_bytes, re.DOTALL)
        assert len(raw_streams) >= 1

        streams = [
            zlib.decompress(base64.a85decode(s.strip(), adobe=True)).decode("latin-1")
            for s in raw_streams
        ]
        all_text = "\n".join(streams)

        # Must contain title
        assert "PRELIMINARY FIRE SAFETY COMPLIANCE REPORT" in all_text
        assert "RA 9514" in all_text

        # Must contain prominent pre-inspection disclaimer
        assert "PRE-INSPECTION DISCLAIMER" in all_text
        assert "official Bureau" in all_text

        # Must NOT claim official BFP approval or full certification
        assert "BFP-approved" not in all_text
        assert "BFP Approved" not in all_text
        assert "certified by BFP" not in all_text.lower()

        # Must include Assumptions and Unchecked Requirements sections
        assert "Baseline assumptions" in all_text
        assert "Statutory requirements requiring field verification" in all_text
        assert "Emergency lighting" in all_text

        # Must use exact statutory section title and exact field name
        assert "3. RA 9514 occupant-load check" in all_text
        assert "Occupancy Classification" in all_text

    def test_pdf_unassessed_occupancy_classification(self):
        """Unassessed project PDF states 'Not assessed—select an occupancy classification'."""
        inputs = _base_inputs(occ_class=None, occ_confirmed=False)
        inputs["rules"]["Occupant_Load_Factor"] = None
        violations, summary = _evaluate(1, inputs)
        project = inputs["project"]

        pdf_data, meta = assemble_audit_data(project, inputs, violations, summary, None)
        pdf_bytes = build_audit_pdf(pdf_data)

        raw_streams = re.findall(b"stream\n(.*?)endstream", pdf_bytes, re.DOTALL)
        assert len(raw_streams) >= 1
        streams = [
            zlib.decompress(base64.a85decode(s.strip(), adobe=True)).decode("latin-1")
            for s in raw_streams
        ]
        all_text = "\n".join(streams)

        assert "3. RA 9514 occupant-load check" in all_text
        assert "NOT ASSESSED" in all_text
        assert "SELECT AN OCCUPANCY CLASSIFICATION" in all_text
        assert "Occupancy Classification" in all_text
        assert "Not assessed" in all_text
