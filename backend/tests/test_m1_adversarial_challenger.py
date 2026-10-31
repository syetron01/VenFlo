"""Adversarial stress-test suite for Milestone M1 backend implementation.

Authored by challenger_m1_1 (critic, specialist).
Empirically tests corner cases, extreme inputs, invalid types, transitions,
legacy states, and searches for silent calculation fallbacks, 500 errors, or crashes.
"""

import math
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.audit import assemble_audit_data
from app.compliance.audit_pdf import build_audit_pdf
from app.compliance.router import _evaluate, _rules_for_class, evaluate_layout
from app.occupancy import (
    DEFAULT_OCCUPANCY_CLASS,
    OCCUPANCY_CLASSES,
    normalize_occupancy_class,
    occupancy_label,
)
from app.projects.router import FIELD_LABELS, apply_project_update
from app.models import Project
from app.schemas import ProjectCreate, ProjectUpdate
from app.venue_geometry import room_polygon, structural_floor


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


def _base_adversarial_inputs(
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
    }


# ============================================================================
# 1. Corner Cases: Geometry, Area & Multi-Space
# ============================================================================

class TestAdversarialGeometryAndArea:
    """Stress testing zero area, negative dimensions, non-rectangular rooms, multi-space."""

    def test_zero_dimensions_does_not_crash(self):
        inputs = _base_adversarial_inputs(width=0.0, height=0.0)
        violations, summary = _evaluate(101, inputs)
        assert summary["floor_area"] == 0.0
        assert summary["max_occupant_load"] == 0
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert fr4["status"] == "fail"  # 100 occupants vs max 0

    def test_zero_area_audit_and_pdf_generation(self):
        inputs = _base_adversarial_inputs(width=0.0, height=0.0)
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        assert isinstance(pdf_bytes, bytes)
        assert len(pdf_bytes) > 1000

    def test_non_rectangular_l_shaped_room(self):
        # L-shape: 20x20 with 10x10 cutout -> 300 sqm
        l_shape_pts = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]]
        boundary = {
            "kind": "polygon",
            "points": l_shape_pts,
            "edge_ids": [f"e{i}" for i in range(len(l_shape_pts))],
        }
        doors = [
            {"type": "entrance", "wall": "top", "position": 5.0, "width": 1.2, "edge": 0, "segment": [4.4, 0, 5.6, 0]},
            {"type": "exit", "wall": "bottom", "position": 5.0, "width": 1.2, "edge": 4, "segment": [5.0, 14.4, 5.0, 15.6]},
        ]
        inputs = _base_adversarial_inputs(width=20.0, height=20.0, boundary=boundary, doors=doors, occ_class="A-1")
        violations, summary = _evaluate(101, inputs)
        assert summary["floor_area"] == 300.0
        assert summary["max_occupant_load"] == int(300.0 / 0.65)  # 461
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        assert isinstance(pdf_bytes, bytes)

    def test_multi_space_venue_suppresses_facility_wide_capacity_in_summary(self):
        """Feature 12: multi-space floorplans must suppress facility-wide capacity."""
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    {"id": "s1", "active": True, "use": "hall", "polygon": [[0, 0], [10, 0], [10, 10], [0, 10]]},
                    {"id": "s2", "active": True, "use": "hall", "polygon": [[10, 0], [20, 0], [20, 10], [10, 10]]},
                ]
            },
        }
        inputs = _base_adversarial_inputs(boundary=boundary, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(101, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert fr4["status"] == "not_evaluated"
        assert "single facility-wide factor cannot establish room capacity" in fr4["detail"]
        assert summary["max_occupant_load"] is None
        assert summary["load_factor"] is None

    def test_multi_space_audit_payload_must_not_fall_back_to_facility_wide_capacity(self):
        """CRITICAL CHALLENGE: assemble_audit_data must not secretly calculate a facility-wide

        max_occupant_load or load_factor when multi-space layout suppressed them.
        """
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    {"id": "s1", "active": True, "use": "hall", "polygon": [[0, 0], [10, 0], [10, 10], [0, 10]]},
                    {"id": "s2", "active": True, "use": "hall", "polygon": [[10, 0], [20, 0], [20, 10], [10, 10]]},
                ]
            },
        }
        inputs = _base_adversarial_inputs(boundary=boundary, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)

        # Audit summary must honor the suppression from _evaluate!
        # If audit summary calculates a facility-wide load, this fails!
        assert audit["summary"].get("max_occupant_load") is None, (
            f"Silent calculation fallback detected in assemble_audit_data! "
            f"Expected max_occupant_load=None for multi-space, got {audit['summary'].get('max_occupant_load')}"
        )
        assert audit.get("load_factor") is None, (
            f"Silent load_factor fallback detected in assemble_audit_data! "
            f"Expected load_factor=None for multi-space, got {audit.get('load_factor')}"
        )

    def test_multi_space_pdf_decompressed_streams_verifies_suppression(self):
        """Verify that multi-space PDF streams do not contain facility-wide capacity or pass."""
        import base64
        import re
        import zlib
        from app.compliance.audit_pdf import build_audit_pdf
        from tests.test_occupancy_e2e import _poly_space

        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    _poly_space("s1", [[0, 0], [10, 0], [10, 15], [0, 15]]),
                    _poly_space("s2", [[10, 0], [20, 0], [20, 15], [10, 15]]),
                ]
            },
        }
        inputs = _base_adversarial_inputs(boundary=boundary, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary, None)

        assert audit["summary"]["max_occupant_load"] is None
        assert audit["load_factor"] is None

        pdf_bytes = build_audit_pdf(audit)
        raw_streams = re.findall(b"stream\n(.*?)endstream", pdf_bytes, re.DOTALL)
        streams = [zlib.decompress(base64.a85decode(st.strip(), adobe=True)).decode("latin-1") for st in raw_streams]
        all_text = "\n".join(streams)

        assert "461 persons" not in all_text, "Facility-wide maximum capacity leaked into PDF!"
        assert "WITHIN PERMITTED CAPACITY" not in all_text, "False capacity pass leaked into PDF!"
        assert "REQUIRES ROOM-BY-ROOM OCCUPANT LOAD VERIFICATION" in all_text
        assert "Per-room assessment required" in all_text


# ============================================================================
# 2. Extreme Headcounts
# ============================================================================

class TestAdversarialHeadcounts:
    """Stress testing 0, 1, 100,000, and negative headcounts."""

    def test_headcount_zero_warns_requires_verification(self):
        inputs = _base_adversarial_inputs(occupancy=0, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(101, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert fr4["status"] == "warn"
        assert "Headcount not set (0)" in fr4["detail"]

    def test_headcount_one_evaluates_correctly(self):
        inputs = _base_adversarial_inputs(occupancy=1, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(101, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert fr4["status"] == "pass"
        assert "1 occupants within max" in fr4["detail"]

    def test_headcount_massive_100k_fails_statutory_capacity(self):
        inputs = _base_adversarial_inputs(occupancy=100000, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(101, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert fr4["status"] == "fail"
        assert "100000 occupants vs max 461" in fr4["detail"]
        # Egress exit count check
        d1 = next(c for c in summary["checks"] if c["rule_id"] == "d1")
        assert d1["status"] == "fail"
        assert "2 of 4 required exits" in d1["detail"]

    def test_negative_headcount_does_not_crash(self):
        inputs = _base_adversarial_inputs(occupancy=-50, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(101, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert fr4["status"] == "warn"  # occupancy <= 0 treated as requiring verification
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        assert isinstance(pdf_bytes, bytes)

    def test_negative_headcount_must_not_produce_false_pass_in_share_view(self):
        """CRITICAL CHALLENGE: A negative or zero headcount with valid classification

        must not be reported as 'Within capacity' on the public share brief.
        """
        from app.share.router import compute_share_occupancy_status

        occ_class = "A-1"
        max_occupancy = 461
        for neg_occ in (0, -1, -50):
            share_status = compute_share_occupancy_status(
                occ_class=occ_class,
                max_occupancy=max_occupancy,
                occupancy=neg_occ,
                confirmed=True,
                multi_space=False,
            )
            assert share_status != "Within capacity", (
                f"Share brief produces false pass 'Within capacity' for invalid/unspecified headcount {neg_occ}!"
            )
            assert share_status == "Requires verification"

    def test_share_occupancy_status_comprehensive_matrix(self):
        """Verify all combinations of share occupancy status logic."""
        from app.share.router import compute_share_occupancy_status

        # 1. Unassessed classification returns 'Not assessed'
        assert compute_share_occupancy_status(None, 461, 100, confirmed=False) == "Not assessed"
        assert compute_share_occupancy_status("", 461, 100, confirmed=True) == "Not assessed"

        # 2. Unconfirmed returns 'Requires verification'
        assert compute_share_occupancy_status("A-1", None, 100, confirmed=False) == "Requires verification"
        assert compute_share_occupancy_status("A-1", 461, 100, confirmed=False) == "Requires verification"

        # 3. Multi-space returns 'Requires verification'
        assert compute_share_occupancy_status("A-1", None, 100, confirmed=True, multi_space=True) == "Requires verification"

        # 4. Zero or negative headcount returns 'Requires verification'
        assert compute_share_occupancy_status("A-1", 461, 0, confirmed=True) == "Requires verification"
        assert compute_share_occupancy_status("A-1", 461, -10, confirmed=True) == "Requires verification"

        # 5. Missing code maximum returns 'Requires verification'
        assert compute_share_occupancy_status("A-1", None, 100, confirmed=True) == "Requires verification"

        # 6. Within capacity
        assert compute_share_occupancy_status("A-1", 461, 100, confirmed=True) == "Within capacity"
        assert compute_share_occupancy_status("A-1", 461, 461, confirmed=True) == "Within capacity"

        # 7. Over capacity
        assert compute_share_occupancy_status("A-1", 461, 462, confirmed=True) == "Over capacity"
        assert compute_share_occupancy_status("A-1", 461, 1000, confirmed=True) == "Over capacity"


# ============================================================================
# 3. Type Safety & Boundary Checks for Proj_OccupancyClass
# ============================================================================

class TestAdversarialOccupancyClassTypes:
    """Stress testing null, empty string, whitespace, invalid strings, and non-string types."""

    @pytest.mark.parametrize(
        "raw_val",
        [
            None,
            "",
            "   ",
            "\t\n",
            "null",
            "undefined",
            "A-3",
            "Assembly (A-1)",
            "Concentrated",
            "a-1",
            "a-2",
            123,
            True,
            False,
            [],
            {},
        ],
    )
    def test_unrecognized_types_safely_normalize_to_none(self, raw_val):
        norm = normalize_occupancy_class(raw_val)
        assert norm is None
        lbl = occupancy_label(raw_val)
        assert lbl is None

    def test_valid_classes_with_whitespace_normalize_correctly(self):
        assert normalize_occupancy_class("  A-1  ") == "A-1"
        assert normalize_occupancy_class("  A-2\n") == "A-2"

    def test_rules_for_class_ignores_invalid_and_unassessed(self):
        r1 = _rule(4, "Occupant_Load_Factor", 0.65, "§10.2.8.1.A", occ_class="A-1")
        r2 = _rule(4, "Occupant_Load_Factor", 1.40, "§10.2.8.1.A", occ_class="A-2")
        rows = [r1, r2]

        for invalid in [None, "", "INVALID", "A-3", 123]:
            res = _rules_for_class(rows, normalize_occupancy_class(invalid))
            assert "Occupant_Load_Factor" not in res


# ============================================================================
# 4. Transitions & State Mutations
# ============================================================================

class TestAdversarialTransitions:
    """Stress testing transitions: None -> A-1 -> A-2 -> None."""

    def test_full_lifecycle_transitions_invalidate_cached_scores(self):
        proj = Project(
            Proj_ID=1,
            Owner_ID=1,
            Proj_Name="Lifecycle Venue",
            Proj_OccupancyClass=None,
            Proj_OccupancyClassConfirmed=False,
            Proj_SafetyScore=85.0,
        )

        # 1. Transition: None -> A-1 (with explicit confirmation)
        up1 = ProjectUpdate(Proj_OccupancyClass="A-1", Proj_OccupancyClassConfirmed=True)
        apply_project_update(proj, up1)
        assert proj.Proj_OccupancyClass == "A-1"
        assert proj.Proj_OccupancyClassConfirmed is True
        assert proj.Proj_SafetyScore is None  # Score invalidated

        # Simulate check completed
        proj.Proj_SafetyScore = 90.0

        # 2. Transition: A-1 -> A-2
        up2 = ProjectUpdate(Proj_OccupancyClass="A-2")
        apply_project_update(proj, up2)
        assert proj.Proj_OccupancyClass == "A-2"
        assert proj.Proj_SafetyScore is None  # Score invalidated again

        # 3. Transition: A-2 -> None (clearing occupancy class)
        up3 = ProjectUpdate(Proj_OccupancyClass=None)
        apply_project_update(proj, up3)
        assert proj.Proj_OccupancyClass is None
        assert proj.Proj_SafetyScore is None

    def test_clearing_occupancy_class_must_not_leave_confirmed_flag_true(self):
        """CRITICAL CHALLENGE: When Proj_OccupancyClass is cleared to None,

        Proj_OccupancyClassConfirmed must not remain True! An unassessed draft
        cannot legitimately be confirmed.
        """
        proj = Project(
            Proj_ID=1,
            Owner_ID=1,
            Proj_Name="Clearing Test",
            Proj_OccupancyClass="A-1",
            Proj_OccupancyClassConfirmed=True,
        )
        update = ProjectUpdate(Proj_OccupancyClass=None)
        apply_project_update(proj, update)

        assert proj.Proj_OccupancyClass is None
        assert proj.Proj_OccupancyClassConfirmed is False, (
            "Inconsistency: Proj_OccupancyClass is None, but Proj_OccupancyClassConfirmed remained True!"
        )


# ============================================================================
# 5. Legacy Project State & Uncertainty Representation
# ============================================================================

class TestAdversarialLegacyProjectState:
    """Stress testing legacy project: Proj_OccupancyClass = 'A-1' with Proj_OccupancyClassConfirmed = False."""

    def test_legacy_unconfirmed_project_issues_warn_in_evaluate(self):
        inputs = _base_adversarial_inputs(occupancy=100, occ_class="A-1", occ_confirmed=False)
        violations, summary = _evaluate(101, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert fr4["status"] == "warn"
        assert "Requires verification — occupancy classification inherited default requires confirmation." in fr4["detail"]
        assert summary["occupancy_class"] == "A-1"
        assert summary["occupancy_class_confirmed"] is False

    def test_legacy_unconfirmed_project_represented_in_pdf(self):
        inputs = _base_adversarial_inputs(occupancy=100, occ_class="A-1", occ_confirmed=False)
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        assert isinstance(pdf_bytes, bytes)
        assert len(pdf_bytes) > 1000

    def test_legacy_unconfirmed_project_must_not_silently_pass_in_share_view(self):
        """CRITICAL CHALLENGE: An unconfirmed legacy default must NOT receive a silent

        calculated pass ('Within capacity') in the shared view without confirmation.
        """
        from app.share.router import compute_share_occupancy_status

        occ_class = "A-1"
        confirmed = False
        occupancy = 100
        max_occupancy = 461

        share_status = compute_share_occupancy_status(
            occ_class=occ_class,
            max_occupancy=max_occupancy,
            occupancy=occupancy,
            confirmed=confirmed,
            multi_space=False,
        )
        assert share_status == "Requires verification", (
            "Unconfirmed legacy project received a silent calculated pass instead of 'Requires verification'!"
        )

    def test_legacy_unconfirmed_project_pdf_decompressed_streams_verifies_conditional(self):
        """Verify that legacy unconfirmed PDF streams display CONDITIONAL verdict rather than false clean pass."""
        import base64
        import re
        import zlib

        inputs = _base_adversarial_inputs(occupancy=100, occ_class="A-1", occ_confirmed=False)
        violations, summary = _evaluate(101, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)

        raw_streams = re.findall(b"stream\n(.*?)endstream", pdf_bytes, re.DOTALL)
        streams = [zlib.decompress(base64.a85decode(s.strip(), adobe=True)).decode("latin-1") for s in raw_streams]
        all_text = "\n".join(streams)

        assert "CONDITIONAL" in all_text
        assert "advisory design recommendations or items requiring verification" in all_text
        assert "NO STATUTORY BREACHES DETECTED IN EVALUATED SCOPE" not in all_text
