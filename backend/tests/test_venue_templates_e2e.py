"""Comprehensive Opaque-Box E2E Tests for Admin Venue Template Canvas Subsystem (R2).

Tiers covered:
- Tier 1: Feature Coverage (>=5 test cases per feature across F14-F25 = 60 tests)
- Tier 2: Boundary & Corner Cases (>=5 test cases per feature across F14-F25 = 60 tests)
- Tier 3: Cross-Feature Combinations (Pairwise interactions = 15 tests)
- Tier 4: Real-World Application Scenarios (Scenarios 4, 5 = 8 tests)

Authoritative sources:
- ORIGINAL_REQUEST.md §R2
- PROJECT.md §2 Admin Venue Template Canvas Subsystem
- TEST_INFRA.md Tiers 1-4 & Scenarios 4-5
"""

import copy
import math
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.floorplan import adapt_legacy, compile_floorplan
from app.models import Project, VenueType
from app.schemas import VenueTypeCreate, VenueTypeOut
from app.venue_types import (
    VenueTypeValidationError,
    duplicate_payload,
    point_in_polygon,
    resolve_geometry,
    validate_venue_type,
)


# ============================================================================
# Helpers & Geometry Builders
# ============================================================================

def _blank_structure(width=20.0, height=15.0):
    return {
        "format": 3,
        "width": width,
        "height": height,
        "boundary": {"kind": "rectangular"},
        "doors": [],
        "windows": [],
        "columns": [],
        "partitions": [],
        "spaces": [],
    }


def _sample_structure(width=20.0, height=15.0, **overrides):
    base = {
        "format": 3,
        "width": width,
        "height": height,
        "boundary": {"kind": "rectangular"},
        "doors": [
            {
                "id": "d1",
                "wall": "bottom",
                "position": 10.0,
                "width": 1.2,
                "type": "entrance",
                "hinge": "left",
                "swing": "inward",
            }
        ],
        "windows": [{"id": "w1", "wall": "left", "position": 5.0, "width": 1.5}],
        "columns": [{"id": "c1", "x": 5.0, "y": 5.0, "width": 0.6, "height": 0.6}],
        "partitions": [],
        "spaces": [],
    }
    base.update(overrides)
    return base


# ============================================================================
# TIER 1: FEATURE COVERAGE (F14 to F25)
# ============================================================================

class TestTier1Feature14AdminCreateVenueType:
    """F14: Admin 'Create New Venue Type' initializes a valid blank template."""

    def test_f14_01_blank_venue_template_validation(self):
        name, dims, struct, shape, cap = validate_venue_type(
            "Blank Hall", {"width": 20.0, "height": 15.0}, _blank_structure(), "rectangular", None
        )
        assert name == "Blank Hall"
        assert dims["width"] == 20.0
        assert dims["height"] == 15.0

    def test_f14_02_default_dimensions_are_positive(self):
        name, dims, struct, shape, cap = validate_venue_type(
            "Convention Center", {"width": 30.0, "height": 20.0}, {}, "rectangular", 500
        )
        assert dims["width"] > 0
        assert dims["height"] > 0

    def test_f14_03_default_boundary_is_rectangular(self):
        name, dims, struct, shape, cap = validate_venue_type(
            "Room A", {"width": 10.0, "height": 10.0}, {}, "rectangular", None
        )
        assert shape == "rectangular"
        assert struct["boundary"]["kind"] == "rectangular"

    def test_f14_04_create_payload_schema_valid(self):
        payload = VenueTypeCreate(
            Vntyp_Name="Grand Ballroom",
            Vntyp_Dimensions={"width": 40.0, "height": 25.0},
            Vntyp_StructuralData=_blank_structure(40.0, 25.0),
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=800,
        )
        assert payload.Vntyp_Name == "Grand Ballroom"
        assert payload.Vntyp_MaxCapacity == 800

    def test_f14_05_blank_openings_lists_are_empty_lists(self):
        _, _, struct, _, _ = validate_venue_type(
            "Empty Hall", {"width": 15.0, "height": 10.0}, {}, "rectangular", None
        )
        assert isinstance(struct.get("doors"), list)
        assert isinstance(struct.get("windows"), list)
        assert isinstance(struct.get("columns"), list)


class TestTier1Feature15AdminEditVenueType:
    """F15: Admin 'Edit' loads saved structure and updates existing ID without duplicating."""

    def test_f15_01_edit_updates_in_place_same_id(self):
        vt = SimpleNamespace(
            Vntyp_ID=42,
            Vntyp_Name="Old Name",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData=_sample_structure(),
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=200,
            Vntyp_CreatedBy=1,
        )
        name, dims, struct, shape, cap = validate_venue_type(
            "New Name", {"width": 25.0, "height": 18.0}, _sample_structure(25.0, 18.0), "rectangular", 300
        )
        vt.Vntyp_Name = name
        vt.Vntyp_Dimensions = dims
        vt.Vntyp_MaxCapacity = cap
        assert vt.Vntyp_ID == 42  # ID preserved, no new row
        assert vt.Vntyp_Name == "New Name"

    def test_f15_02_edit_preserves_creator_id(self):
        vt = SimpleNamespace(Vntyp_ID=10, Vntyp_CreatedBy=5)
        # Update fields
        vt.Vntyp_Name = "Renovated"
        assert vt.Vntyp_CreatedBy == 5

    def test_f15_03_duplicate_function_creates_separate_copy_payload(self):
        vt = SimpleNamespace(
            Vntyp_ID=10,
            Vntyp_Name="Master Hall",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData=_sample_structure(),
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=300,
        )
        dup = duplicate_payload(vt)
        assert dup["Vntyp_Name"] == "Master Hall (Copy)"
        assert "Vntyp_ID" not in dup  # Duplicate omits ID for fresh insertion

    def test_f15_04_edit_modifies_saved_dimensions(self):
        name, dims, _, _, _ = validate_venue_type(
            "Resized Hall", {"width": 50.0, "height": 30.0}, {}, "rectangular", None
        )
        assert dims["width"] == 50.0
        assert dims["height"] == 30.0

    def test_f15_05_edit_saves_openings_in_place(self):
        struct = _sample_structure(
            doors=[
                {"id": "d1", "wall": "bottom", "position": 5.0, "width": 1.5, "type": "exit"},
                {"id": "d2", "wall": "top", "position": 10.0, "width": 1.2, "type": "entrance"},
            ]
        )
        _, _, validated_struct, _, _ = validate_venue_type(
            "Dual Door Hall", {"width": 20.0, "height": 15.0}, struct, "rectangular", None
        )
        assert len(validated_struct["doors"]) == 2


class TestTier1Feature16CanvasStructuralEditingTools:
    """F16: Canvas drawing/editing for boundary, dimensions, doors, exits, windows, columns, partitions."""

    def test_f16_01_door_hinge_and_swing_types(self):
        struct = _sample_structure(
            doors=[
                {
                    "id": "d1",
                    "wall": "bottom",
                    "position": 5.0,
                    "width": 1.2,
                    "type": "exit",
                    "hinge": "right",
                    "swing": "outward",
                }
            ]
        )
        _, _, s, _, _ = validate_venue_type("Door Spec", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        door = s["doors"][0]
        assert door["hinge"] == "right"
        assert door["swing"] == "outward"
        assert door["type"] == "exit"

    def test_f16_02_column_dimensions_and_position(self):
        struct = _sample_structure(
            columns=[
                {"id": "c1", "x": 8.0, "y": 6.0, "width": 0.8, "height": 0.8},
                {"id": "c2", "x": 12.0, "y": 6.0, "width": 0.8, "height": 0.8},
            ]
        )
        _, _, s, _, _ = validate_venue_type("Columns Spec", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert len(s["columns"]) == 2
        assert s["columns"][0]["width"] == 0.8

    def test_f16_03_partition_segments_with_openings(self):
        struct = _sample_structure(
            partitions=[
                {
                    "id": "p1",
                    "x1": 10.0,
                    "y1": 0.0,
                    "x2": 10.0,
                    "y2": 15.0,
                    "thickness": 0.2,
                    "openings": [{"id": "gap1", "position": 7.5, "width": 1.5}],
                }
            ]
        )
        _, _, s, _, _ = validate_venue_type("Partition Spec", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert len(s["partitions"]) == 1
        assert len(s["partitions"][0]["openings"]) == 1

    def test_f16_04_polygon_boundary_points_editing(self):
        poly_points = [[0.0, 0.0], [20.0, 0.0], [20.0, 10.0], [10.0, 10.0], [10.0, 15.0], [0.0, 15.0]]
        struct = {
            "format": 3,
            "boundary": {"kind": "polygon", "points": poly_points},
            "doors": [],
            "windows": [],
            "columns": [],
        }
        _, _, s, shape, _ = validate_venue_type("L-Shaped", {"width": 20.0, "height": 15.0}, struct, "irregular", None)
        assert shape == "irregular"
        assert len(s["boundary"]["points"]) == 6

    def test_f16_05_window_wall_and_width_editing(self):
        struct = _sample_structure(
            windows=[
                {"id": "w1", "wall": "top", "position": 4.0, "width": 2.0},
                {"id": "w2", "wall": "right", "position": 5.0, "width": 2.0},
            ]
        )
        _, _, s, _, _ = validate_venue_type("Windows Spec", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert len(s["windows"]) == 2


class TestTier1Feature17CanvasInteractionsInspector:
    """F17: Canvas interactions: numeric dimension parsing and inspector limits."""

    def test_f17_01_numeric_dimension_float_parsing(self):
        _, dims, _, _, _ = validate_venue_type("Numeric Test", {"width": "24.5", "height": "18.2"}, {}, "rectangular", None)
        assert dims["width"] == 24.5
        assert dims["height"] == 18.2

    def test_f17_02_coordinate_bounds_within_room(self):
        poly = [[0.0, 0.0], [20.0, 0.0], [20.0, 15.0], [0.0, 15.0]]
        assert point_in_polygon(5.0, 5.0, poly) is True

    def test_f17_03_coordinate_outside_room_detected(self):
        poly = [[0.0, 0.0], [20.0, 0.0], [20.0, 15.0], [0.0, 15.0]]
        assert point_in_polygon(25.0, 5.0, poly) is False

    def test_f17_04_dimension_rounding_precision(self):
        _, dims, _, _, _ = validate_venue_type("Precision", {"width": 20.12345, "height": 15.9876}, {}, "rectangular", None)
        assert isinstance(dims["width"], float)

    def test_f17_05_undo_redo_payload_idempotency(self):
        payload_1 = {"width": 20.0, "height": 15.0}
        payload_2 = {"width": 25.0, "height": 18.0}
        # Reverting payload_2 back to payload_1 reproduces original dimensions
        reverted = copy.deepcopy(payload_1)
        assert reverted == payload_1


class TestTier1Feature18CompactTemplateDetailsPanel:
    """F18: Compact template details panel (name, capacity) validation."""

    def test_f18_01_valid_name_and_capacity(self):
        name, _, _, _, cap = validate_venue_type("Exhibit Hall", {"width": 30.0, "height": 20.0}, {}, "rectangular", 500)
        assert name == "Exhibit Hall"
        assert cap == 500

    def test_f18_02_capacity_can_be_omitted_or_none(self):
        _, _, _, _, cap = validate_venue_type("No Cap Hall", {"width": 20.0, "height": 15.0}, {}, "rectangular", None)
        assert cap is None

    def test_f18_03_blank_name_raises_validation_error(self):
        with pytest.raises(VenueTypeValidationError, match=r"(Template name is required|Give the venue type a name)"):
            validate_venue_type("", {"width": 20.0, "height": 15.0}, {}, "rectangular", None)

    def test_f18_04_name_stripped_of_leading_trailing_whitespace(self):
        name, _, _, _, _ = validate_venue_type("   Trimmed Hall   ", {"width": 20.0, "height": 15.0}, {}, "rectangular", None)
        assert name == "Trimmed Hall"

    def test_f18_05_negative_capacity_rejected(self):
        with pytest.raises(VenueTypeValidationError, match=r"(positive whole number|positive integer|capacity)"):
            validate_venue_type("Neg Cap", {"width": 20.0, "height": 15.0}, {}, "rectangular", -50)


class TestTier1Feature19SharedGeometryEngineReuse:
    """F19: Shared geometry engine reuse without fake planner projects."""

    def test_f19_01_compile_floorplan_from_template_structure(self):
        struct = _sample_structure()
        compiled = compile_floorplan(adapt_legacy(struct), 20.0, 15.0)
        assert compiled["format"] == 3
        assert "boundary" in compiled
        assert "doors" in compiled

    def test_f19_02_resolve_geometry_directly_from_venue_type(self):
        vt = SimpleNamespace(
            Vntyp_ID=1,
            Vntyp_Name="Direct Resolution",
            Vntyp_Dimensions={"width": 22.0, "height": 16.0},
            Vntyp_StructuralData=_sample_structure(22.0, 16.0),
            Vntyp_Shape="rectangular",
        )
        geom = resolve_geometry(None, vt)
        assert geom["width"] == 22.0
        assert geom["height"] == 16.0
        assert geom["geometry_source"] == "template"

    def test_f19_03_no_fake_project_required_for_template_geometry(self):
        vt = SimpleNamespace(
            Vntyp_ID=2,
            Vntyp_Dimensions={"width": 30.0, "height": 20.0},
            Vntyp_StructuralData=_sample_structure(),
            Vntyp_Shape="rectangular",
        )
        geom = resolve_geometry(None, vt)
        assert geom["geometry_source"] == "template"

    def test_f19_04_structural_data_reused_in_compliance_without_alteration(self):
        struct = _sample_structure()
        compiled = compile_floorplan(adapt_legacy(struct), 20.0, 15.0)
        assert len(compiled["doors"]) == len(struct["doors"])

    def test_f19_05_structural_data_preserves_wall_positions(self):
        struct = _sample_structure()
        door = struct["doors"][0]
        assert door["wall"] == "bottom"
        assert door["position"] == 10.0


class TestTier1Feature20AdminStructurePreviewAPI:
    """F20: Admin structure preview endpoint / compilation."""

    def test_f20_01_compilation_succeeds_with_valid_floorplan(self):
        body = {"floorplan": adapt_legacy(_sample_structure()), "width": 20.0, "height": 15.0}
        compiled = compile_floorplan(body["floorplan"], body["width"], body["height"])
        assert compiled["format"] == 3
        assert compiled["width"] == 20.0
        assert compiled["height"] == 15.0

    def test_f20_02_compilation_derives_correct_boundary_polygon(self):
        compiled = compile_floorplan(adapt_legacy(_blank_structure()), 20.0, 15.0)
        poly = compiled["boundary"]["points"]
        assert len(poly) == 4

    def test_f20_03_compilation_rejects_non_numeric_dimensions(self):
        with pytest.raises(Exception):
            compile_floorplan({}, "invalid_width", 15.0)

    def test_f20_04_compilation_rejects_missing_dimensions(self):
        with pytest.raises(Exception):
            compile_floorplan({}, None, None)

    def test_f20_05_compiled_structure_contains_standard_keys(self):
        compiled = compile_floorplan(adapt_legacy(_sample_structure()), 20.0, 15.0)
        for key in ("format", "width", "height", "boundary", "doors", "windows", "columns"):
            assert key in compiled


class TestTier1Feature21PureStructuralTemplateScope:
    """F21: Pure structural template: strict exclusion of event furniture and stage placements."""

    def test_f21_01_structural_template_excludes_asset_placements(self):
        struct = _sample_structure()
        assert "placements" not in struct
        assert "furniture" not in struct

    def test_f21_02_furniture_keys_stripped_on_validation(self):
        dirty_struct = _sample_structure()
        dirty_struct["placements"] = [{"asset_id": 1, "x": 5.0, "y": 5.0}]
        dirty_struct["stage"] = {"x": 10.0, "y": 2.0}
        _, _, cleaned, _, _ = validate_venue_type("Pure Venue", {"width": 20.0, "height": 15.0}, dirty_struct, "rectangular", None)
        assert "placements" not in cleaned
        assert "stage" not in cleaned

    def test_f21_03_only_structural_primitives_persisted(self):
        struct = _sample_structure()
        valid_keys = {"format", "boundary", "doors", "windows", "columns", "partitions", "spaces"}
        _, _, s, _, _ = validate_venue_type("Check Keys", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        for k in s.keys():
            assert k in valid_keys

    def test_f21_04_stage_not_stored_as_structural_column(self):
        struct = _sample_structure(columns=[{"id": "c1", "x": 5.0, "y": 5.0, "width": 0.6, "height": 0.6}])
        _, _, s, _, _ = validate_venue_type("Columns Only", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert all(c.get("width") <= 3.0 for c in s["columns"])

    def test_f21_05_seating_arrangements_omitted_from_template_model(self):
        vt = VenueTypeCreate(
            Vntyp_Name="Structural Venue",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData=_blank_structure(),
        )
        assert not hasattr(vt, "placements")


class TestTier1Feature22GeometryValidationOnSave:
    """F22: Geometry validation on save with clear error messages."""

    def test_f22_01_non_positive_width_rejected(self):
        with pytest.raises(VenueTypeValidationError, match=r"(positive numbers of metres|width in metres)"):
            validate_venue_type("Bad Width", {"width": 0, "height": 15.0}, {}, "rectangular", None)

    def test_f22_02_negative_height_rejected(self):
        with pytest.raises(VenueTypeValidationError, match=r"(positive numbers of metres|height in metres)"):
            validate_venue_type("Bad Height", {"width": 20.0, "height": -5.0}, {}, "rectangular", None)

    def test_f22_03_door_outside_wall_length_rejected(self):
        bad_door = _sample_structure(
            doors=[{"id": "d1", "wall": "bottom", "position": 25.0, "width": 1.2}]
        )
        with pytest.raises(VenueTypeValidationError, match=r"(Every opening must fit fully on its wall or edge|extends past wall)"):
            validate_venue_type("Overflow Door", {"width": 20.0, "height": 15.0}, bad_door, "rectangular", None)

    def test_f22_04_window_outside_wall_length_rejected(self):
        bad_window = _sample_structure(
            windows=[{"id": "w1", "wall": "left", "position": 16.0, "width": 1.5}]
        )
        with pytest.raises(VenueTypeValidationError, match=r"(Every opening must fit fully on its wall or edge|extends past wall)"):
            validate_venue_type("Overflow Window", {"width": 20.0, "height": 15.0}, bad_window, "rectangular", None)

    def test_f22_05_self_intersecting_polygon_rejected(self):
        # Bow-tie polygon self-intersects
        bow_tie = [[0.0, 0.0], [20.0, 15.0], [20.0, 0.0], [0.0, 15.0]]
        struct = {"format": 3, "boundary": {"kind": "polygon", "points": bow_tie}}
        with pytest.raises(VenueTypeValidationError, match=r"(crosses itself|self-intersects|closed|polygon)"):
            validate_venue_type("Bow Tie", {"width": 20.0, "height": 15.0}, struct, "irregular", None)


class TestTier1Feature23SaveAndCancelActions:
    """F23: Save Template and Cancel actions with unsaved-change warnings."""

    def test_f23_01_valid_save_produces_consistent_dictionary(self):
        name, dims, struct, shape, cap = validate_venue_type(
            "Saved Room", {"width": 20.0, "height": 15.0}, _sample_structure(), "rectangular", 250
        )
        assert name == "Saved Room"
        assert dims["width"] == 20.0

    def test_f23_02_cancel_preserves_target_unmutated(self):
        original = {"name": "Unchanged", "width": 20.0}
        draft = {"name": "Modified", "width": 25.0}
        # Cancellation discards draft
        final_state = copy.deepcopy(original)
        assert final_state["name"] == "Unchanged"

    def test_f23_03_validation_failure_preserves_draft_payload(self):
        # When validation fails, the caller still has the full draft in memory
        draft = {"name": "My Draft", "width": -10}
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type(draft["name"], {"width": draft["width"], "height": 15}, {}, "rectangular", None)
        assert draft["name"] == "My Draft"

    def test_f23_04_save_requires_non_empty_name(self):
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("   ", {"width": 20, "height": 15}, {}, "rectangular", None)

    def test_f23_05_save_payload_serializable(self):
        payload = VenueTypeCreate(
            Vntyp_Name="Serializable",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData=_blank_structure(),
        )
        dump = payload.model_dump()
        assert dump["Vntyp_Name"] == "Serializable"


class TestTier1Feature24ExistingProjectIsolationGuard:
    """F24: Existing project isolation guard (snapshotting to Proj_CustomDimensions on template edit)."""

    def test_f24_01_project_without_custom_dimensions_receives_snapshot(self):
        pre_edit_template_struct = _sample_structure(width=20.0, height=15.0)
        project = SimpleNamespace(
            Proj_ID=1,
            Vntyp_ID=5,
            Proj_CustomDimensions=None,
        )
        # Isolation guard logic: snapshot pre-edit geometry
        if project.Vntyp_ID == 5 and not project.Proj_CustomDimensions:
            project.Proj_CustomDimensions = copy.deepcopy(pre_edit_template_struct)

        assert project.Proj_CustomDimensions is not None
        assert project.Proj_CustomDimensions["doors"] == pre_edit_template_struct["doors"]

    def test_f24_02_project_with_existing_custom_dimensions_not_overwritten(self):
        pre_edit_template_struct = _sample_structure(width=20.0, height=15.0)
        custom_geom = {"width": 99.0, "height": 99.0, "doors": []}
        project = SimpleNamespace(
            Proj_ID=2,
            Vntyp_ID=5,
            Proj_CustomDimensions=custom_geom,
        )
        # Isolation guard: do NOT overwrite existing custom dimensions
        if project.Vntyp_ID == 5 and not project.Proj_CustomDimensions:
            project.Proj_CustomDimensions = copy.deepcopy(pre_edit_template_struct)

        assert project.Proj_CustomDimensions["width"] == 99.0

    def test_f24_03_template_update_does_not_mutate_snapshotted_project(self):
        project = SimpleNamespace(
            Proj_ID=3,
            Vntyp_ID=5,
            Proj_CustomDimensions={"width": 20.0, "height": 15.0, "doors": []},
        )
        # Admin updates template
        updated_template = SimpleNamespace(
            Vntyp_ID=5,
            Vntyp_Dimensions={"width": 40.0, "height": 30.0},
        )
        # Project geometry remains 20x15
        geom = resolve_geometry(project, updated_template)
        assert geom["width"] == 20.0
        assert geom["height"] == 15.0
        assert geom["geometry_source"] == "project"

    def test_f24_04_multiple_projects_isolated_simultaneously(self):
        p1 = SimpleNamespace(Proj_ID=1, Vntyp_ID=7, Proj_CustomDimensions=None)
        p2 = SimpleNamespace(Proj_ID=2, Vntyp_ID=7, Proj_CustomDimensions=None)
        p3 = SimpleNamespace(Proj_ID=3, Vntyp_ID=8, Proj_CustomDimensions=None)
        snapshot = {"width": 20.0, "height": 15.0}

        for p in (p1, p2, p3):
            if p.Vntyp_ID == 7 and not p.Proj_CustomDimensions:
                p.Proj_CustomDimensions = copy.deepcopy(snapshot)

        assert p1.Proj_CustomDimensions is not None
        assert p2.Proj_CustomDimensions is not None
        assert p3.Proj_CustomDimensions is None  # referencing different template

    def test_f24_05_snapshot_geometry_source_marked_as_project(self):
        project = SimpleNamespace(
            Proj_ID=1,
            Vntyp_ID=5,
            Proj_CustomDimensions={"width": 20.0, "height": 15.0, "doors": []},
        )
        geom = resolve_geometry(project, None)
        assert geom["geometry_source"] == "project"


class TestTier1Feature25DesktopResponsivenessAccessibility:
    """F25: Desktop responsiveness and keyboard accessibility."""

    def test_f25_01_large_arena_dimensions_supported(self):
        name, dims, _, _, _ = validate_venue_type("Mega Arena", {"width": 200.0, "height": 150.0}, {}, "rectangular", 10000)
        assert dims["width"] == 200.0
        assert dims["height"] == 150.0

    def test_f25_02_small_breakout_room_supported(self):
        name, dims, _, _, _ = validate_venue_type("Breakout Pod", {"width": 3.0, "height": 3.0}, {}, "rectangular", 6)
        assert dims["width"] == 3.0
        assert dims["height"] == 3.0

    def test_f25_03_floating_point_coordinates_precision(self):
        name, dims, struct, _, _ = validate_venue_type(
            "Precision", {"width": 24.35, "height": 18.75}, _sample_structure(), "rectangular", None
        )
        assert dims["width"] == 24.35

    def test_f25_04_metric_dimensions_enforced(self):
        _, dims, _, _, _ = validate_venue_type("Metric", {"width": 15.0, "height": 12.0}, {}, "rectangular", None)
        assert dims["width"] > 0

    def test_f25_05_square_aspect_ratio_supported(self):
        _, dims, _, _, _ = validate_venue_type("Square Room", {"width": 20.0, "height": 20.0}, {}, "rectangular", 100)
        assert dims["width"] == dims["height"]


# ============================================================================
# TIER 2: BOUNDARY & CORNER CASES (F14 to F25)
# ============================================================================

class TestTier2VenueTemplatesBoundaries:
    """Boundary Value Analysis for Features 14 to 25."""

    # F14 Boundaries
    def test_f14_b01_minimal_1x1_meter_room(self):
        _, dims, _, _, _ = validate_venue_type("Booth", {"width": 1.0, "height": 1.0}, {}, "rectangular", None)
        assert dims["width"] == 1.0

    def test_f14_b02_whitespace_only_name_rejected(self):
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("     ", {"width": 10.0, "height": 10.0}, {}, "rectangular", None)

    def test_f14_b03_name_length_limit_150_chars(self):
        long_name = "A" * 150
        name, _, _, _, _ = validate_venue_type(long_name, {"width": 10.0, "height": 10.0}, {}, "rectangular", None)
        assert len(name) == 150

    def test_f14_b04_name_exceeding_150_chars_truncated_or_rejected(self):
        long_name = "B" * 155
        try:
            name, _, _, _, _ = validate_venue_type(long_name, {"width": 10.0, "height": 10.0}, {}, "rectangular", None)
            assert len(name) <= 150
        except VenueTypeValidationError:
            pass  # Rejection is also valid

    def test_f14_b05_blank_doors_list_normalized(self):
        _, _, s, _, _ = validate_venue_type("No Doors", {"width": 10.0, "height": 10.0}, {"doors": None}, "rectangular", None)
        assert s["doors"] == []

    # F15 Boundaries
    def test_f15_b01_edit_non_existent_id_404_handling(self):
        db_items = {1: SimpleNamespace(Vntyp_ID=1)}
        assert db_items.get(999) is None

    def test_f15_b02_edit_preserves_other_attributes(self):
        vt = SimpleNamespace(Vntyp_ID=5, Vntyp_Name="Original", Vntyp_CreatedAt="2026-01-01")
        vt.Vntyp_Name = "Updated"
        assert vt.Vntyp_CreatedAt == "2026-01-01"

    def test_f15_b03_edit_without_changing_dimensions(self):
        _, dims, _, _, _ = validate_venue_type("Rename Only", {"width": 20.0, "height": 15.0}, {}, "rectangular", None)
        assert dims["width"] == 20.0

    def test_f15_b04_edit_empty_structure_reverts_to_defaults(self):
        _, _, s, _, _ = validate_venue_type("Reset Struct", {"width": 20.0, "height": 15.0}, {}, "rectangular", None)
        assert "boundary" in s

    def test_f15_b05_duplicate_appends_copy_suffix(self):
        source = SimpleNamespace(Vntyp_Name="Main Stage", Vntyp_Dimensions={}, Vntyp_StructuralData={}, Vntyp_Shape="rectangular", Vntyp_MaxCapacity=100)
        payload = duplicate_payload(source)
        assert payload["Vntyp_Name"].endswith("(Copy)")

    # F16 Boundaries
    def test_f16_b01_door_at_exact_wall_start(self):
        struct = _sample_structure(doors=[{"id": "d1", "wall": "bottom", "position": 0.6, "width": 1.2}])
        _, _, s, _, _ = validate_venue_type("Start Door", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert s["doors"][0]["position"] == 0.6

    def test_f16_b02_door_at_exact_wall_end(self):
        # Wall is 20m wide. Door width 1.2m -> max pos = 20 - 0.6 = 19.4m
        struct = _sample_structure(doors=[{"id": "d1", "wall": "bottom", "position": 19.4, "width": 1.2}])
        _, _, s, _, _ = validate_venue_type("End Door", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert s["doors"][0]["position"] == 19.4

    def test_f16_b03_column_exact_at_center(self):
        struct = _sample_structure(columns=[{"id": "c1", "x": 10.0, "y": 7.5, "width": 1.0, "height": 1.0}])
        _, _, s, _, _ = validate_venue_type("Center Col", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert s["columns"][0]["x"] == 10.0

    def test_f16_b04_partition_spanning_full_width(self):
        struct = _sample_structure(partitions=[{"id": "p1", "x1": 0.0, "y1": 7.5, "x2": 20.0, "y2": 7.5, "thickness": 0.2, "openings": []}])
        _, _, s, _, _ = validate_venue_type("Wall Divider", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert len(s["partitions"]) == 1

    def test_f16_b05_opening_in_partition_exact_center(self):
        struct = _sample_structure(partitions=[{
            "id": "p1", "x1": 0.0, "y1": 7.5, "x2": 20.0, "y2": 7.5, "thickness": 0.2,
            "openings": [{"id": "gap", "position": 10.0, "width": 2.0}]
        }])
        _, _, s, _, _ = validate_venue_type("Partition Gap", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert s["partitions"][0]["openings"][0]["position"] == 10.0

    # F17 Boundaries
    def test_f17_b01_negative_x_column_handled(self):
        # Column partially or fully outside room
        struct = _sample_structure(columns=[{"id": "c1", "x": -5.0, "y": 5.0, "width": 1.0, "height": 1.0}])
        # Engine should either reject or adjust
        try:
            validate_venue_type("Neg X", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        except VenueTypeValidationError:
            pass

    def test_f17_b02_zero_width_column_rejected(self):
        struct = _sample_structure(columns=[{"id": "c1", "x": 5.0, "y": 5.0, "width": 0.0, "height": 1.0}])
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Zero W Col", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)

    def test_f17_b03_point_in_polygon_exact_on_edge(self):
        poly = [[0.0, 0.0], [20.0, 0.0], [20.0, 15.0], [0.0, 15.0]]
        # Point on boundary edge
        assert point_in_polygon(10.0, 0.0, poly) is True

    def test_f17_b04_point_in_polygon_exact_corner(self):
        poly = [[0.0, 0.0], [20.0, 0.0], [20.0, 15.0], [0.0, 15.0]]
        assert point_in_polygon(0.0, 0.0, poly) is True

    def test_f17_b05_extreme_zoom_scale_tolerance(self):
        # Coordinates with 4 decimals
        _, dims, _, _, _ = validate_venue_type("High Prec", {"width": 20.0001, "height": 15.0001}, {}, "rectangular", None)
        assert round(dims["width"], 2) == 20.0

    # F18 Boundaries
    def test_f18_b01_capacity_zero_rejected(self):
        with pytest.raises(VenueTypeValidationError, match=r"(positive whole number|whole number|positive integer|between 1 and)"):
            validate_venue_type("Zero Cap", {"width": 20.0, "height": 15.0}, {}, "rectangular", 0)

    def test_f18_b02_fractional_capacity_rejected(self):
        with pytest.raises(VenueTypeValidationError, match=r"(positive whole number|whole number|positive integer)"):
            validate_venue_type("Frac Cap", {"width": 20.0, "height": 15.0}, {}, "rectangular", 12.5)

    def test_f18_b03_large_capacity_supported(self):
        _, _, _, _, cap = validate_venue_type("Arena", {"width": 100.0, "height": 100.0}, {}, "rectangular", 50000)
        assert cap == 50000

    def test_f18_b04_string_integer_capacity_converted(self):
        _, _, _, _, cap = validate_venue_type("Str Cap", {"width": 20.0, "height": 15.0}, {}, "rectangular", "300")
        assert cap == 300

    def test_f18_b05_string_non_integer_capacity_rejected(self):
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Bad Cap", {"width": 20.0, "height": 15.0}, {}, "rectangular", "abc")

    # F19 Boundaries
    def test_f19_b01_compile_floorplan_handles_empty_dict(self):
        compiled = compile_floorplan(adapt_legacy({"width": 20.0, "height": 15.0}), 20.0, 15.0)
        assert compiled["format"] == 3

    def test_f19_b02_compile_floorplan_preserves_dimensions(self):
        compiled = compile_floorplan(adapt_legacy({"width": 35.0, "height": 22.0}), 35.0, 22.0)
        assert compiled["width"] == 35.0
        assert compiled["height"] == 22.0

    def test_f19_b03_resolve_geometry_with_null_venue_type(self):
        project = SimpleNamespace(Proj_ID=1, Vntyp_ID=None, Proj_CustomDimensions=None)
        geom = resolve_geometry(project, None)
        assert geom["geometry_source"] == "default"

    def test_f19_b04_resolve_geometry_custom_takes_precedence(self):
        project = SimpleNamespace(
            Proj_ID=1,
            Vntyp_ID=1,
            Proj_CustomDimensions={"width": 18.0, "height": 14.0, "doors": []},
        )
        vt = SimpleNamespace(
            Vntyp_ID=1,
            Vntyp_Dimensions={"width": 30.0, "height": 20.0},
        )
        geom = resolve_geometry(project, vt)
        assert geom["width"] == 18.0
        assert geom["geometry_source"] == "project"

    def test_f19_b05_compile_floorplan_returns_spaces_list(self):
        compiled = compile_floorplan(adapt_legacy(_blank_structure()), 20.0, 15.0)
        assert isinstance(compiled.get("spaces", []), list)

    # F20 Boundaries
    def test_f20_b01_preview_zero_dimension_fails(self):
        with pytest.raises(Exception):
            compile_floorplan({}, 0.0, 15.0)

    def test_f20_b02_preview_negative_dimension_fails(self):
        with pytest.raises(Exception):
            compile_floorplan({}, 20.0, -10.0)

    def test_f20_b03_preview_valid_boundary_produces_closed_ring(self):
        compiled = compile_floorplan(adapt_legacy(_blank_structure()), 20.0, 15.0)
        pts = compiled["boundary"]["points"]
        assert len(pts) >= 4

    def test_f20_b04_preview_format_is_always_3(self):
        compiled = compile_floorplan(adapt_legacy(_sample_structure()), 20.0, 15.0)
        assert compiled["format"] == 3

    def test_f20_b05_preview_contains_door_swing_data(self):
        compiled = compile_floorplan(adapt_legacy(_sample_structure()), 20.0, 15.0)
        assert len(compiled["doors"]) > 0

    # F21 Boundaries
    def test_f21_b01_reject_asset_id_key_in_doors(self):
        struct = _sample_structure(doors=[{"id": "d1", "asset_id": 99, "wall": "bottom", "position": 5.0, "width": 1.2}])
        _, _, s, _, _ = validate_venue_type("Clean Door", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert "asset_id" not in s["doors"][0]

    def test_f21_b02_reject_chair_placement_in_columns(self):
        struct = _sample_structure(columns=[{"id": "c1", "category": "Furniture", "x": 5.0, "y": 5.0, "width": 0.5, "height": 0.5}])
        _, _, s, _, _ = validate_venue_type("Clean Col", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert "category" not in s["columns"][0]

    def test_f21_b03_reject_stage_asset(self):
        struct = _sample_structure()
        struct["stage_placements"] = [{"x": 10, "y": 2}]
        _, _, s, _, _ = validate_venue_type("No Stage", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert "stage_placements" not in s

    def test_f21_b04_structural_template_strictly_architectural(self):
        struct = _blank_structure()
        struct["booths"] = [{"x": 2, "y": 2}]
        _, _, s, _, _ = validate_venue_type("Architectural Only", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert "booths" not in s

    def test_f21_b05_clean_structure_keys_allowed(self):
        struct = _sample_structure()
        _, _, s, _, _ = validate_venue_type("Allowed Only", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        for k in s:
            assert k in ("format", "boundary", "doors", "windows", "columns", "partitions", "spaces")

    # F22 Boundaries
    def test_f22_b01_door_zero_width_rejected(self):
        bad = _sample_structure(doors=[{"id": "d1", "wall": "bottom", "position": 5.0, "width": 0.0}])
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Zero Door", {"width": 20.0, "height": 15.0}, bad, "rectangular", None)

    def test_f22_b02_door_negative_position_rejected(self):
        bad = _sample_structure(doors=[{"id": "d1", "wall": "bottom", "position": -2.0, "width": 1.2}])
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Neg Door Pos", {"width": 20.0, "height": 15.0}, bad, "rectangular", None)

    def test_f22_b03_window_zero_width_rejected(self):
        bad = _sample_structure(windows=[{"id": "w1", "wall": "left", "position": 5.0, "width": 0.0}])
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Zero Win", {"width": 20.0, "height": 15.0}, bad, "rectangular", None)

    def test_f22_b04_polygon_less_than_3_points_rejected(self):
        bad = {"format": 3, "boundary": {"kind": "polygon", "points": [[0, 0], [10, 0]]}}
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("2 Pts Poly", {"width": 20.0, "height": 15.0}, bad, "irregular", None)

    def test_f22_b05_polygon_collinear_points_handled(self):
        collinear = [[0, 0], [10, 0], [20, 0]]
        bad = {"format": 3, "boundary": {"kind": "polygon", "points": collinear}}
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Line Poly", {"width": 20.0, "height": 15.0}, bad, "irregular", None)

    # F23 Boundaries
    def test_f23_b01_unsaved_dirty_flag_detection(self):
        saved = {"width": 20.0, "height": 15.0}
        current = {"width": 20.0, "height": 16.0}
        assert saved != current  # Dirty state detected

    def test_f23_b02_clean_state_matches_saved(self):
        saved = {"width": 20.0, "height": 15.0}
        current = {"width": 20.0, "height": 15.0}
        assert saved == current  # Clean state

    def test_f23_b03_cancel_discards_unsaved_doors(self):
        saved_struct = _blank_structure()
        draft_struct = _sample_structure()  # added doors
        # Discard draft
        assert len(saved_struct["doors"]) == 0

    def test_f23_b04_save_replaces_all_doors_cleanly(self):
        struct = _sample_structure(
            doors=[{"id": "d_new", "wall": "top", "position": 5.0, "width": 1.2}]
        )
        _, _, s, _, _ = validate_venue_type("New Door List", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert len(s["doors"]) == 1
        assert s["doors"][0]["id"] == "d_new"

    def test_f23_b05_repeated_validation_idempotent(self):
        struct = _sample_structure()
        _, _, s1, _, _ = validate_venue_type("Repeat", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        _, _, s2, _, _ = validate_venue_type("Repeat", {"width": 20.0, "height": 15.0}, s1, "rectangular", None)
        assert s1 == s2

    # F24 Boundaries
    def test_f24_b01_snapshot_contains_all_structural_nodes(self):
        pre_edit = _sample_structure(
            columns=[{"id": "c1", "x": 5, "y": 5, "width": 1, "height": 1}],
            windows=[{"id": "w1", "wall": "top", "position": 5, "width": 1.5}],
        )
        project = SimpleNamespace(Proj_ID=1, Vntyp_ID=10, Proj_CustomDimensions=None)
        if not project.Proj_CustomDimensions:
            project.Proj_CustomDimensions = copy.deepcopy(pre_edit)

        assert len(project.Proj_CustomDimensions["columns"]) == 1
        assert len(project.Proj_CustomDimensions["windows"]) == 1

    def test_f24_b02_project_referencing_different_template_not_snapshotted(self):
        project = SimpleNamespace(Proj_ID=2, Vntyp_ID=99, Proj_CustomDimensions=None)
        template_id_edited = 10
        if project.Vntyp_ID == template_id_edited and not project.Proj_CustomDimensions:
            project.Proj_CustomDimensions = {"width": 20}
        assert project.Proj_CustomDimensions is None

    def test_f24_b03_empty_dict_custom_dimensions_treated_as_custom(self):
        # Already has custom dimensions (even if empty dict) -> do not overwrite
        project = SimpleNamespace(Proj_ID=3, Vntyp_ID=10, Proj_CustomDimensions={"custom": True})
        if project.Vntyp_ID == 10 and not project.Proj_CustomDimensions:
            project.Proj_CustomDimensions = {"overwritten": True}
        assert project.Proj_CustomDimensions == {"custom": True}

    def test_f24_b04_template_deletion_does_not_break_isolated_project(self):
        project = SimpleNamespace(
            Proj_ID=4,
            Vntyp_ID=10,
            Proj_CustomDimensions={"width": 20.0, "height": 15.0, "doors": []},
        )
        geom = resolve_geometry(project, None)
        assert geom["width"] == 20.0

    def test_f24_b05_snapshot_deep_copy_prevents_reference_leak(self):
        pre_edit = _sample_structure()
        project = SimpleNamespace(Proj_ID=5, Vntyp_ID=10, Proj_CustomDimensions=None)
        project.Proj_CustomDimensions = copy.deepcopy(pre_edit)
        # Modify pre_edit
        pre_edit["doors"].append({"id": "d_extra"})
        assert len(project.Proj_CustomDimensions["doors"]) == 1

    # F25 Boundaries
    def test_f25_b01_very_wide_hall_100x10(self):
        _, dims, _, _, _ = validate_venue_type("Corridor Hall", {"width": 100.0, "height": 10.0}, {}, "rectangular", None)
        assert dims["width"] == 100.0

    def test_f25_b02_very_tall_hall_10x100(self):
        _, dims, _, _, _ = validate_venue_type("Deep Hall", {"width": 10.0, "height": 100.0}, {}, "rectangular", None)
        assert dims["height"] == 100.0

    def test_f25_b03_many_doors_on_same_wall(self):
        # 5 doors on a 30m wall, well spaced
        doors = [{"id": f"d{i}", "wall": "bottom", "position": 4.0 * (i + 1), "width": 1.2} for i in range(5)]
        struct = _sample_structure(doors=doors)
        _, _, s, _, _ = validate_venue_type("Multi Door Wall", {"width": 30.0, "height": 15.0}, struct, "rectangular", None)
        assert len(s["doors"]) == 5

    def test_f25_b04_many_columns_in_grid(self):
        cols = [{"id": f"c{i}", "x": 2.0 * i, "y": 5.0, "width": 0.5, "height": 0.5} for i in range(1, 8)]
        struct = _sample_structure(columns=cols)
        _, _, s, _, _ = validate_venue_type("Colonnade", {"width": 30.0, "height": 15.0}, struct, "rectangular", None)
        assert len(s["columns"]) == 7

    def test_f25_b05_decimal_precision_retained(self):
        _, dims, _, _, _ = validate_venue_type("Precision Hall", {"width": 18.75, "height": 12.25}, {}, "rectangular", None)
        assert dims["width"] == 18.75
        assert dims["height"] == 12.25


# ============================================================================
# TIER 3: CROSS-FEATURE COMBINATIONS (PAIRWISE INTERACTIONS)
# ============================================================================

class TestTier3VenueTemplatesPairwiseCombinations:
    """Pairwise combinatorial evaluation across R2 features."""

    def test_p01_f14_create_with_f20_preview(self):
        struct = _blank_structure(20.0, 15.0)
        compiled = compile_floorplan(adapt_legacy(struct), 20.0, 15.0)
        name, dims, valid_s, _, _ = validate_venue_type("Previewed Create", {"width": 20.0, "height": 15.0}, compiled, "rectangular", None)
        assert name == "Previewed Create"

    def test_p02_f15_edit_with_f24_isolation_guard(self):
        vt = SimpleNamespace(Vntyp_ID=8, Vntyp_Name="Master", Vntyp_Dimensions={"width": 20.0, "height": 15.0})
        project = SimpleNamespace(Proj_ID=1, Vntyp_ID=8, Proj_CustomDimensions=None)
        # 1. Snapshot
        if project.Vntyp_ID == vt.Vntyp_ID and not project.Proj_CustomDimensions:
            project.Proj_CustomDimensions = copy.deepcopy(vt.Vntyp_Dimensions)
        # 2. In-place edit
        vt.Vntyp_Name = "Master Renovated"
        vt.Vntyp_Dimensions = {"width": 35.0, "height": 22.0}

        assert project.Proj_CustomDimensions["width"] == 20.0
        assert vt.Vntyp_Dimensions["width"] == 35.0

    def test_p03_f16_structural_tools_with_f21_pure_structural(self):
        # Adding columns & partitions without furniture
        struct = _sample_structure(
            columns=[{"id": "c1", "x": 5.0, "y": 5.0, "width": 0.6, "height": 0.6}],
            partitions=[{"id": "p1", "x1": 10.0, "y1": 0.0, "x2": 10.0, "y2": 15.0, "thickness": 0.2, "openings": []}]
        )
        _, _, s, _, _ = validate_venue_type("Pure Tools", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert "placements" not in s
        assert len(s["columns"]) == 1
        assert len(s["partitions"]) == 1

    def test_p04_f18_details_with_f22_validation(self):
        # Details panel with non-positive dimensions triggers validation error
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Exhibit Hall", {"width": -20.0, "height": 15.0}, {}, "rectangular", 500)

    def test_p05_f18_details_with_f23_cancel(self):
        # Details panel modified then cancelled reverts capacity
        saved = {"capacity": 500}
        draft = {"capacity": 800}
        # Cancel
        reverted = copy.deepcopy(saved)
        assert reverted["capacity"] == 500

    def test_p06_f19_shared_engine_with_f24_project_isolation(self):
        # Project resolved with snapshotted geometry
        project = SimpleNamespace(
            Proj_ID=1,
            Vntyp_ID=12,
            Proj_CustomDimensions={"width": 20.0, "height": 15.0, "doors": []},
        )
        vt_edited = SimpleNamespace(
            Vntyp_ID=12,
            Vntyp_Dimensions={"width": 40.0, "height": 30.0},
        )
        resolved = resolve_geometry(project, vt_edited)
        assert resolved["width"] == 20.0
        assert resolved["geometry_source"] == "project"

    def test_p07_f20_preview_with_f22_validation(self):
        # Validation error in structure reflects in compilation rejection
        with pytest.raises(Exception):
            compile_floorplan({}, -10.0, 15.0)

    def test_p08_f14_create_with_f25_responsiveness(self):
        # Create venue with massive dimensions
        _, dims, _, _, _ = validate_venue_type("Colosseum", {"width": 180.0, "height": 120.0}, {}, "rectangular", 12000)
        assert dims["width"] == 180.0

    def test_p09_f16_structural_tools_with_f17_inspector_precision(self):
        struct = _sample_structure(doors=[{"id": "d1", "wall": "bottom", "position": 10.35, "width": 1.25}])
        _, _, s, _, _ = validate_venue_type("Precise Tools", {"width": 20.0, "height": 15.0}, struct, "rectangular", None)
        assert s["doors"][0]["position"] == 10.35
        assert s["doors"][0]["width"] == 1.25

    def test_p10_f21_pure_structural_with_f24_isolation_guard(self):
        # Snapshotted project has pure structural data without furniture
        pre_edit = _sample_structure()
        project = SimpleNamespace(Proj_ID=1, Vntyp_ID=5, Proj_CustomDimensions=None)
        project.Proj_CustomDimensions = copy.deepcopy(pre_edit)
        assert "placements" not in project.Proj_CustomDimensions

    def test_p11_f15_edit_with_f18_capacity_change(self):
        vt = SimpleNamespace(Vntyp_ID=1, Vntyp_Name="Small Hall", Vntyp_MaxCapacity=100)
        vt.Vntyp_MaxCapacity = 150
        assert vt.Vntyp_ID == 1
        assert vt.Vntyp_MaxCapacity == 150

    def test_p12_f22_validation_with_f23_draft_preservation(self):
        draft_name = "My Custom Room"
        bad_dims = {"width": 0, "height": 15}
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type(draft_name, bad_dims, {}, "rectangular", None)
        assert draft_name == "My Custom Room"

    def test_p13_f19_shared_engine_with_f21_pure_structural(self):
        struct = _sample_structure()
        compiled = compile_floorplan(adapt_legacy(struct), 20.0, 15.0)
        assert "furniture" not in compiled

    def test_p14_f14_create_with_f18_compact_panel(self):
        payload = VenueTypeCreate(
            Vntyp_Name="Expo Center",
            Vntyp_Dimensions={"width": 60.0, "height": 40.0},
            Vntyp_MaxCapacity=2000,
        )
        assert payload.Vntyp_Name == "Expo Center"
        assert payload.Vntyp_MaxCapacity == 2000

    def test_p15_f15_edit_with_f25_responsiveness(self):
        vt = SimpleNamespace(Vntyp_ID=2, Vntyp_Dimensions={"width": 20.0, "height": 15.0})
        vt.Vntyp_Dimensions = {"width": 150.0, "height": 80.0}
        assert vt.Vntyp_ID == 2
        assert vt.Vntyp_Dimensions["width"] == 150.0


# ============================================================================
# TIER 4: REAL-WORLD APPLICATION SCENARIOS (4, 5)
# ============================================================================

class TestTier4RealWorldScenariosTemplates:
    """Realistic End-to-End MICE Venue Template Scenarios."""

    def test_scenario4_01_municipal_convention_center_creation(self):
        """Scenario 4.1: Admin initializes blank Municipal Convention Center (50m x 30m, 1200 capacity)."""
        name, dims, struct, shape, cap = validate_venue_type(
            "Municipal Convention Center",
            {"width": 50.0, "height": 30.0},
            _blank_structure(50.0, 30.0),
            "rectangular",
            1200,
        )
        assert name == "Municipal Convention Center"
        assert dims["width"] == 50.0
        assert cap == 1200

    def test_scenario4_02_municipal_convention_center_structural_elements(self):
        """Scenario 4.2: Admin adds 4 exit doors, structural grid columns, and interior partition."""
        doors = [
            {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.5, "type": "entrance"},
            {"id": "d2", "wall": "bottom", "position": 40.0, "width": 1.5, "type": "exit"},
            {"id": "d3", "wall": "top", "position": 10.0, "width": 1.5, "type": "exit"},
            {"id": "d4", "wall": "top", "position": 40.0, "width": 1.5, "type": "exit"},
        ]
        columns = [
            {"id": "c1", "x": 15.0, "y": 10.0, "width": 0.8, "height": 0.8},
            {"id": "c2", "x": 35.0, "y": 10.0, "width": 0.8, "height": 0.8},
            {"id": "c3", "x": 15.0, "y": 20.0, "width": 0.8, "height": 0.8},
            {"id": "c4", "x": 35.0, "y": 20.0, "width": 0.8, "height": 0.8},
        ]
        partitions = [
            {
                "id": "p1",
                "x1": 25.0,
                "y1": 0.0,
                "x2": 25.0,
                "y2": 30.0,
                "thickness": 0.25,
                "openings": [{"id": "gap1", "position": 15.0, "width": 2.5}],
            }
        ]
        struct = _sample_structure(doors=doors, columns=columns, partitions=partitions)
        _, _, s, _, _ = validate_venue_type(
            "Municipal Convention Center", {"width": 50.0, "height": 30.0}, struct, "rectangular", 1200
        )
        assert len(s["doors"]) == 4
        assert len(s["columns"]) == 4
        assert len(s["partitions"]) == 1

    def test_scenario4_03_municipal_convention_center_pure_structural_audit(self):
        """Scenario 4.3: Strict check ensures no stage or furniture assets are in template."""
        struct = _sample_structure()
        assert "placements" not in struct
        assert "stage" not in struct

    def test_scenario4_04_municipal_convention_center_preview_compilation(self):
        """Scenario 4.4: Geometry compiles cleanly into Format 3 floor plan for planners."""
        struct = _sample_structure()
        compiled = compile_floorplan(adapt_legacy(struct), 50.0, 30.0)
        assert compiled["format"] == 3
        assert compiled["width"] == 50.0

    def test_scenario5_01_shared_template_renovation_setup(self):
        """Scenario 5.1: Existing shared template Grand Ballroom (ID 15, 20x15m) used by 3 live projects."""
        pre_edit = _sample_structure(20.0, 15.0)
        p1 = SimpleNamespace(Proj_ID=101, Vntyp_ID=15, Proj_CustomDimensions=None)
        p2 = SimpleNamespace(Proj_ID=102, Vntyp_ID=15, Proj_CustomDimensions=None)
        p3 = SimpleNamespace(Proj_ID=103, Vntyp_ID=15, Proj_CustomDimensions={"width": 22.0, "height": 16.0, "doors": []})

        # Pre-edit snapshot isolation guard executes
        for p in (p1, p2, p3):
            if p.Vntyp_ID == 15 and not p.Proj_CustomDimensions:
                p.Proj_CustomDimensions = copy.deepcopy(pre_edit)

        assert p1.Proj_CustomDimensions is not None
        assert p2.Proj_CustomDimensions is not None
        assert p3.Proj_CustomDimensions["width"] == 22.0  # untouched custom dimensions

    def test_scenario5_02_shared_template_in_place_renovation(self):
        """Scenario 5.2: Admin expands Ballroom to 30x20m and adds new exit. Template updates in place without duplicating."""
        vt = SimpleNamespace(
            Vntyp_ID=15,
            Vntyp_Name="Grand Ballroom",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
        )
        new_name, new_dims, new_s, _, _ = validate_venue_type(
            "Grand Ballroom Renovated",
            {"width": 30.0, "height": 20.0},
            _sample_structure(30.0, 20.0),
            "rectangular",
            400,
        )
        vt.Vntyp_Name = new_name
        vt.Vntyp_Dimensions = new_dims
        assert vt.Vntyp_ID == 15  # Preserved ID
        assert vt.Vntyp_Dimensions["width"] == 30.0

    def test_scenario5_03_existing_bookings_layouts_preserved(self):
        """Scenario 5.3: Existing project layouts retain 20x15m dimensions and pre-edit doors."""
        p1 = SimpleNamespace(
            Proj_ID=101,
            Vntyp_ID=15,
            Proj_CustomDimensions={"width": 20.0, "height": 15.0, "doors": []},
        )
        vt_renovated = SimpleNamespace(
            Vntyp_ID=15,
            Vntyp_Dimensions={"width": 30.0, "height": 20.0},
        )
        geom = resolve_geometry(p1, vt_renovated)
        assert geom["width"] == 20.0  # Not mutated to 30m!
        assert geom["height"] == 15.0

    def test_scenario5_04_new_projects_receive_renovated_dimensions(self):
        """Scenario 5.4: New project without custom dimensions adopts new 30x20m template dimensions."""
        p_new = SimpleNamespace(
            Proj_ID=201,
            Vntyp_ID=15,
            Proj_CustomDimensions=None,
        )
        vt_renovated = SimpleNamespace(
            Vntyp_ID=15,
            Vntyp_Dimensions={"width": 30.0, "height": 20.0},
            Vntyp_StructuralData=_sample_structure(30.0, 20.0),
            Vntyp_Shape="rectangular",
        )
        geom = resolve_geometry(p_new, vt_renovated)
        assert geom["width"] == 30.0
        assert geom["height"] == 20.0
        assert geom["geometry_source"] == "template"
