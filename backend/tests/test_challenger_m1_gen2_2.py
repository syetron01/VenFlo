"""Independent Adversarial Stress-Test Suite for Milestone M1 Gate 2.

Authored by: challenger_m1_gen2_2 (role: Challenger M1 Gen 2 2).
Focus: Empirical stress testing on share endpoints, project updates,
compliance PDF generation, and corner cases with 0, negative, and extreme
headcounts, unconfirmed flags, and complex partitioned floorplans.
"""

import base64
import math
import re
import sys
import zlib
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.audit import AuditDataPayload, assemble_audit_data
from app.compliance.audit_pdf import build_audit_pdf
from app.compliance.router import (
    _evaluate,
    _rules_for_class,
    evaluate_layout,
)
from app.models import Project
from app.occupancy import (
    DEFAULT_OCCUPANCY_CLASS,
    OCCUPANCY_CLASSES,
    normalize_occupancy_class,
    occupancy_label,
)
from app.projects.router import FIELD_LABELS, apply_project_update
from app.schemas import ProjectUpdate
from app.share.router import compute_share_occupancy_status
from app.venue_geometry import structural_floor


def _make_rule(rid, metric, value, section, level="mandatory", title=None, occ_class=None):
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


def _default_rules(occ_class="A-1"):
    return {
        "Exit_Width_Min": _make_rule(1, "Exit_Width_Min", 0.91, "RA 9514 RIRR 2019 §10.2.5.3.B.1"),
        "Aisle_Width_Min": _make_rule(2, "Aisle_Width_Min", 1.12, "RA 9514 RIRR 2019 §10.2.8.2.B"),
        "Exit_Clearance_Min": _make_rule(
            3, "Exit_Clearance_Min", 1.5, "RA 9514 RIRR 2019 §10.2.5.2.B", "recommended"
        ),
        "Occupant_Load_Factor": _make_rule(
            4,
            "Occupant_Load_Factor",
            1.40 if occ_class == "A-2" else 0.65,
            "RA 9514 RIRR 2019 §10.2.8.1.A",
            title="RA 9514 occupant-load check",
        ),
        "Travel_Dist_Max": _make_rule(5, "Travel_Dist_Max", 30.0, "RA 9514 RIRR 2019 §10.2.8.2.C"),
        "Extinguisher_Spacing_Max": _make_rule(
            6, "Extinguisher_Spacing_Max", 15.0, "RA 9514 RIRR 2019 §10.2.6.9.G.2"
        ),
        "DeadEnd_Corridor_Max": _make_rule(
            7, "DeadEnd_Corridor_Max", 6.0, "RA 9514 RIRR 2019 §10.2.5.2.E", "recommended"
        ),
    }


def _make_inputs(
    occupancy=100,
    occ_class="A-1",
    occ_confirmed=True,
    width=20.0,
    height=15.0,
    doors=None,
    boundary=None,
    placements=None,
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
                "id": 1,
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
        rules = _default_rules(occ_class)

    proj = SimpleNamespace(
        Proj_ID=999,
        Proj_Name="Adversarial Project",
        Proj_Occupancy=occupancy,
        Proj_OccupancyClass=occ_class,
        Proj_OccupancyClassConfirmed=occ_confirmed,
        Proj_Status="active" if (occ_confirmed and occ_class) else "draft",
        Vntyp_ID=None,
        Proj_VenueName="Test Venue",
        Proj_CustomDimensions=None,
        Proj_EventDate=None,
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


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    """Decompress ReportLab PDF Flate/ASCII85 streams to plain ASCII text with normalized hyphens."""
    raw_streams = re.findall(b"stream\n(.*?)endstream", pdf_bytes, re.DOTALL)
    decompressed = []
    for s in raw_streams:
        try:
            decompressed.append(zlib.decompress(base64.a85decode(s.strip(), adobe=True)).decode("latin-1"))
        except Exception:
            try:
                decompressed.append(zlib.decompress(s.strip()).decode("latin-1"))
            except Exception:
                decompressed.append(s.decode("latin-1", errors="ignore"))
    all_text = "\n".join(decompressed)
    # ReportLab encodes em-dash as octal \227 and en-dash as \226 in WinAnsi/StandardEncoding
    normalized = all_text.replace(r"\227", "—").replace("\x97", "—").replace(r"\226", "–").replace("\x96", "–")
    return normalized


# ============================================================================
# 1. EMPIRICAL ADVERSARIAL HEADCOUNT TESTS
# ============================================================================

class TestEmpiricalAdversarialHeadcounts:
    """Stress testing 0, negative, and extreme headcounts across evaluate, share, and PDF."""

    @pytest.mark.parametrize("headcount", [0, -1, -50, -999999, -2147483648])
    def test_non_positive_headcounts_never_produce_pass_in_evaluation(self, headcount):
        inputs = _make_inputs(occupancy=headcount, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(999, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")

        # Must NOT pass with non-positive headcount
        assert fr4["status"] != "pass", f"Headcount {headcount} falsely passed fr4 check!"
        assert fr4["status"] == "warn"
        assert "Headcount not set (0)" in fr4["detail"]

    @pytest.mark.parametrize("headcount", [0, -1, -50, -999999, -2147483648])
    def test_non_positive_headcounts_in_share_view_status(self, headcount):
        status = compute_share_occupancy_status(
            occ_class="A-1",
            max_occupancy=461,
            occupancy=headcount,
            confirmed=True,
            multi_space=False,
        )
        assert status != "Within capacity", f"Share view showed 'Within capacity' for headcount {headcount}!"
        assert status == "Requires verification"

    @pytest.mark.parametrize("headcount", [0, -10])
    def test_non_positive_headcounts_in_audit_pdf_generation(self, headcount):
        inputs = _make_inputs(occupancy=headcount, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(999, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)

        assert pdf_bytes.startswith(b"%PDF-")
        text = _extract_pdf_text(pdf_bytes)
        assert "CONDITIONAL" in text, "Non-positive headcount should yield CONDITIONAL verdict in PDF Section 2!"
        assert "REQUIRES VERIFICATION OF HEADCOUNT" in text
        assert "WITHIN PERMITTED CAPACITY" not in text

    @pytest.mark.parametrize("headcount", [10_000, 100_000, 1_000_000])
    def test_extreme_large_headcounts_trigger_hard_statutory_breach(self, headcount):
        inputs = _make_inputs(occupancy=headcount, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(999, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")

        assert fr4["status"] == "fail"
        assert f"{headcount} occupants vs max 461" in fr4["detail"]

        # Share status must be Over capacity
        status = compute_share_occupancy_status(
            occ_class="A-1",
            max_occupancy=461,
            occupancy=headcount,
            confirmed=True,
            multi_space=False,
        )
        assert status == "Over capacity"

        # PDF must render STATUTORY BREACHES DETECTED
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        text = _extract_pdf_text(pdf_bytes)
        assert "STATUTORY BREACHES DETECTED" in text
        assert "EXCEEDS MAXIMUM CAPACITY" in text


# ============================================================================
# 2. EMPIRICAL ADVERSARIAL UNCONFIRMED & INCONSISTENT FLAGS TESTS
# ============================================================================

class TestEmpiricalAdversarialUnconfirmedFlags:
    """Stress testing unconfirmed flags, legacy defaults, and inconsistent combinations."""

    def test_legacy_default_unconfirmed_in_evaluation(self):
        """Proj_OccupancyClass='A-1' but Proj_OccupancyClassConfirmed=False."""
        inputs = _make_inputs(occupancy=100, occ_class="A-1", occ_confirmed=False)
        violations, summary = _evaluate(999, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")

        assert fr4["status"] == "warn"
        assert "Requires verification — occupancy classification inherited default requires confirmation." in fr4["detail"]
        assert summary["occupancy_class_confirmed"] is False

    def test_legacy_default_unconfirmed_in_share_view(self):
        status = compute_share_occupancy_status(
            occ_class="A-1",
            max_occupancy=461,
            occupancy=100,
            confirmed=False,
            multi_space=False,
        )
        assert status == "Requires verification"

    def test_legacy_default_unconfirmed_in_pdf(self):
        inputs = _make_inputs(occupancy=100, occ_class="A-1", occ_confirmed=False)
        violations, summary = _evaluate(999, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        text = _extract_pdf_text(pdf_bytes)

        assert "CONDITIONAL" in text
        assert "REQUIRES VERIFICATION / UNCONFIRMED DEFAULT" in text
        assert "NO STATUTORY BREACHES DETECTED IN EVALUATED SCOPE" not in text

    def test_confirmed_true_but_occ_class_none_coercion_in_project_update(self):
        """Attacking apply_project_update: trying to confirm an unassessed draft."""
        proj = Project(
            Proj_ID=10,
            Owner_ID=1,
            Proj_Name="Unassessed Project",
            Proj_OccupancyClass=None,
            Proj_OccupancyClassConfirmed=False,
            Proj_SafetyScore=70.0,
        )
        # Attempt 1: only sending Proj_OccupancyClassConfirmed=True
        up1 = ProjectUpdate(Proj_OccupancyClassConfirmed=True)
        apply_project_update(proj, up1)
        assert proj.Proj_OccupancyClass is None
        assert proj.Proj_OccupancyClassConfirmed is False, "Draft without occupancy class was illegally confirmed!"

        # Attempt 2: sending invalid class + Proj_OccupancyClassConfirmed=True
        up2 = ProjectUpdate(Proj_OccupancyClass="INVALID_CLASS", Proj_OccupancyClassConfirmed=True)
        apply_project_update(proj, up2)
        assert proj.Proj_OccupancyClass is None
        assert proj.Proj_OccupancyClassConfirmed is False, "Invalid class with confirmed=True was not coerced to False!"

    def test_clearing_occ_class_resets_confirmed_flag_and_invalidates_safety_score(self):
        """Attacking apply_project_update: clearing an already-confirmed class."""
        proj = Project(
            Proj_ID=11,
            Owner_ID=1,
            Proj_Name="Confirmed Project",
            Proj_OccupancyClass="A-1",
            Proj_OccupancyClassConfirmed=True,
            Proj_SafetyScore=95.0,
        )
        up = ProjectUpdate(Proj_OccupancyClass=None)
        changed = apply_project_update(proj, up)

        assert "Proj_OccupancyClass" in changed
        assert proj.Proj_OccupancyClass is None
        assert proj.Proj_OccupancyClassConfirmed is False
        assert proj.Proj_SafetyScore is None, "Safety score was not invalidated upon clearing occupancy class!"

    def test_inconsistent_project_model_where_confirmed_true_but_class_none(self):
        """What if an inconsistent Project row already exists in the DB?"""
        inputs = _make_inputs(occupancy=100, occ_class=None, occ_confirmed=True)
        violations, summary = _evaluate(999, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")

        # Must report not_evaluated regardless of confirmed flag
        assert fr4["status"] == "not_evaluated"
        assert fr4["detail"] == "Not assessed—select an occupancy classification"

        # Share brief must report Not assessed
        status = compute_share_occupancy_status(
            occ_class=None,
            max_occupancy=None,
            occupancy=100,
            confirmed=True,
            multi_space=False,
        )
        assert status == "Not assessed"

        # PDF must report NOT ASSESSED
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        text = _extract_pdf_text(pdf_bytes)
        assert "NOT ASSESSED — SELECT AN OCCUPANCY CLASSIFICATION" in text
        assert "ASSESSMENT INCOMPLETE — room and route checks outstanding" in text


# ============================================================================
# 3. EMPIRICAL ADVERSARIAL PARTITIONED & MULTI-SPACE FLOORPLANS
# ============================================================================

class TestEmpiricalAdversarialPartitionedFloorplans:
    """Stress testing partitioned floorplans, multiple active spaces, outdoor spaces."""

    def test_single_indoor_plus_outdoor_does_not_trigger_multi_space(self):
        """A venue with 1 indoor hall and 1 outdoor patio should NOT be treated as multi-space

        for indoor occupant load calculations.
        """
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    {"id": "hall", "active": True, "use": "hall", "polygon": [[0, 0], [15, 0], [15, 15], [0, 15]]},
                    {"id": "patio", "active": True, "use": "outdoor", "polygon": [[15, 0], [20, 0], [20, 15], [15, 15]]},
                ]
            },
        }
        inputs = _make_inputs(boundary=boundary, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(999, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")

        # Outdoor space does not count towards active indoor spaces!
        assert fr4["status"] == "pass"
        assert summary["max_occupant_load"] is not None
        assert summary["load_factor"] == 0.65

    def test_multi_space_indoor_partitions_completely_suppresses_capacity(self):
        """Venue with 3 active indoor partitioned spaces."""
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    {"id": "room_a", "active": True, "use": "conference", "polygon": [[0, 0], [10, 0], [10, 7.5], [0, 7.5]]},
                    {"id": "room_b", "active": True, "use": "seminar", "polygon": [[0, 7.5], [10, 7.5], [10, 15], [0, 15]]},
                    {"id": "room_c", "active": True, "use": "lobby", "polygon": [[10, 0], [20, 0], [20, 15], [10, 15]]},
                ]
            },
        }
        inputs = _make_inputs(boundary=boundary, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(999, inputs)

        # 1. Summary checks
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")
        assert fr4["status"] == "warn"
        assert "single facility-wide factor cannot establish room capacity" in fr4["detail"]
        assert summary["max_occupant_load"] is None
        assert summary["load_factor"] is None

        # 2. Audit payload assembly
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        assert audit["summary"]["max_occupant_load"] is None
        assert audit["load_factor"] is None
        assert audit["multi_space"] is True

        # 3. Share status
        status = compute_share_occupancy_status(
            occ_class="A-1",
            max_occupancy=None,
            occupancy=100,
            confirmed=True,
            multi_space=True,
        )
        assert status == "Requires verification"

        # 4. Decompressed PDF verification
        pdf_bytes = build_audit_pdf(audit)
        text = _extract_pdf_text(pdf_bytes)
        assert "CONDITIONAL" in text
        assert "REQUIRES ROOM-BY-ROOM OCCUPANT LOAD VERIFICATION" in text
        assert "Per-room assessment required" in text
        assert "WITHIN PERMITTED CAPACITY" not in text
        assert "461 persons" not in text

    def test_inactive_partitioned_spaces_are_ignored(self):
        """If partitioned spaces exist but only 1 is active (active=True), multi_space should be False."""
        boundary = {
            "kind": "rectangular",
            "architecture": {
                "spaces": [
                    {"id": "active_hall", "active": True, "use": "hall", "polygon": [[0, 0], [20, 0], [20, 15], [0, 15]]},
                    {"id": "inactive_storage", "active": False, "use": "storage", "polygon": [[0, 0], [5, 0], [5, 5], [0, 5]]},
                ]
            },
        }
        inputs = _make_inputs(boundary=boundary, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(999, inputs)
        fr4 = next(c for c in summary["checks"] if c["rule_id"] == "fr4")

        assert fr4["status"] == "pass"
        assert summary["max_occupant_load"] == 461
        assert summary["load_factor"] == 0.65


# ============================================================================
# 4. EMPIRICAL ADVERSARIAL SHARE ENDPOINTS & DATA RESILIENCE
# ============================================================================

class TestEmpiricalAdversarialShareLogic:
    """Stress testing the share endpoint computation matrix under adversarial inputs."""

    @pytest.mark.parametrize(
        "occ_class,max_occ,occ,confirmed,multi,expected",
        [
            (None, 461, 100, True, False, "Not assessed"),
            ("", 461, 100, True, False, "Not assessed"),
            ("A-1", 461, 100, False, False, "Requires verification"),
            ("A-1", 461, 0, True, False, "Requires verification"),
            ("A-1", 461, -5, True, False, "Requires verification"),
            ("A-1", 461, 100, True, True, "Requires verification"),
            ("A-1", None, 100, True, False, "Requires verification"),
            ("A-1", 461, 461, True, False, "Within capacity"),
            ("A-1", 461, 460, True, False, "Within capacity"),
            ("A-1", 461, 462, True, False, "Over capacity"),
            ("A-2", 214, 214, True, False, "Within capacity"),
            ("A-2", 214, 215, True, False, "Over capacity"),
        ],
    )
    def test_share_occupancy_status_exhaustive_truth_table(
        self, occ_class, max_occ, occ, confirmed, multi, expected
    ):
        actual = compute_share_occupancy_status(
            occ_class=occ_class,
            max_occupancy=max_occ,
            occupancy=occ,
            confirmed=confirmed,
            multi_space=multi,
        )
        assert actual == expected, (
            f"Failed for inputs: occ_class={occ_class}, max_occ={max_occ}, occ={occ}, "
            f"confirmed={confirmed}, multi={multi}. Expected '{expected}', got '{actual}'"
        )


# ============================================================================
# 5. EMPIRICAL ADVERSARIAL PDF VERDICT COHERENCE
# ============================================================================

class TestEmpiricalAdversarialPdfVerdicts:
    """Verify Section 2 and Section 3 text in Audit PDF across all possible status combinations."""

    def test_pdf_verdict_when_unassessed_classification(self):
        inputs = _make_inputs(occupancy=100, occ_class=None, occ_confirmed=False)
        violations, summary = _evaluate(999, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        text = _extract_pdf_text(pdf_bytes)

        assert "ASSESSMENT INCOMPLETE — room and route checks outstanding" in text
        assert "NOT ASSESSED — SELECT AN OCCUPANCY CLASSIFICATION" in text
        assert "NO STATUTORY BREACHES DETECTED IN EVALUATED SCOPE" not in text

    def test_pdf_verdict_when_unconfirmed_legacy(self):
        inputs = _make_inputs(occupancy=100, occ_class="A-1", occ_confirmed=False)
        violations, summary = _evaluate(999, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        text = _extract_pdf_text(pdf_bytes)

        assert "CONDITIONAL — advisory design recommendations or items requiring verification" in text
        assert "REQUIRES VERIFICATION / UNCONFIRMED DEFAULT" in text
        assert "NO STATUTORY BREACHES DETECTED IN EVALUATED SCOPE" not in text

    def test_pdf_verdict_when_layout_has_advisories_and_confirmed_class(self):
        """When occupancy is confirmed and within capacity, but unverified advisory parameters exist (e.g.

        extinguisher rating, aisle verification), verdict must be CONDITIONAL.
        """
        inputs = _make_inputs(occupancy=100, occ_class="A-1", occ_confirmed=True)
        violations, summary = _evaluate(999, inputs)
        audit = assemble_audit_data(inputs["project"], inputs, violations, summary)
        pdf_bytes = build_audit_pdf(audit)
        text = _extract_pdf_text(pdf_bytes)

        assert "CONDITIONAL — advisory design recommendations or items requiring verification" in text
        assert "WITHIN PERMITTED CAPACITY" in text

    def test_pdf_verdict_when_completely_clean_zero_warnings(self):
        """When artificial audit data has zero violations, zero check warnings, and complete assessment,

        it renders NO STATUTORY BREACHES DETECTED IN EVALUATED SCOPE.
        """
        inputs = _make_inputs(occupancy=100, occ_class="A-1", occ_confirmed=True)
        clean_checks = [
            {"rule_id": "fr1", "status": "pass", "detail": "All exits meet width."},
            {"rule_id": "fr4", "status": "pass", "detail": "Occupancy within max."},
        ]
        clean_summary = {
            "score": 100,
            "assessment_complete": True,
            "occupant_load": 100,
            "max_occupant_load": 461,
            "occupancy_class": "A-1",
            "occupancy_class_label": "Concentrated assembly without fixed seats — 0.65 m²/person",
            "occupancy_class_confirmed": True,
            "checks": clean_checks,
            "floor_area": 300.0,
        }
        audit = assemble_audit_data(inputs["project"], inputs, [], clean_summary)
        pdf_bytes = build_audit_pdf(audit)
        text = _extract_pdf_text(pdf_bytes)

        assert "NO STATUTORY BREACHES DETECTED IN EVALUATED SCOPE" in text
        assert "WITHIN PERMITTED CAPACITY" in text
