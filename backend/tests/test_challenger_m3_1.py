"""Independent Adversarial Stress-Test Suite for Milestone M3.

Authored by: challenger_m3_1 (role: empirical-challenger, critic, specialist).
Focus: Empirical stress testing and adversarial edge-case verification for:
1. POST /canvas/venue-types/structure/preview:
   - Boundary dimensions (0.1m, 500m, 0.09m, 500.1m, 0m, negative, infinity, NaN).
   - Malformed floorplans (disconnected walls, unclosed outer walls, degenerate polygons, duplicate nodes).
   - Error node ID extraction (asserting error_node_id is populated on 422).
   - Rejection of furniture and event placement keys (placements, asset_placements, furniture, stage_placements, booths) with HTTP 422.
   - Admin authorization guard rejecting planner users with HTTP 403.
2. PUT /canvas/venue-types/{vt_id} Project Isolation Guard:
   - In-place update preserving Vntyp_ID without duplicating records.
   - Projects with Proj_CustomDimensions = None receive pre-edit snapshot.
   - Projects with Proj_CustomDimensions = {} receive pre-edit snapshot.
   - Projects with existing Proj_CustomDimensions = {"width": 99, "doors": [...]} are NOT overwritten.
   - Projects linked to other Vntyp_ID are NOT modified.
   - Transaction atomicity: simulated failure rolls back all changes.
"""

from __future__ import annotations

import asyncio
import copy
import math
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.middleware import get_current_user, require_admin
from app.canvas.router import preview_venue_structure, update_venue_type
from app.floorplan import compile_floorplan
from app.main import app as main_app
from app.models import Project, VenueType
from app.schemas import VenueTypeCreate
from app.venue_types import (
    StructureValidationError,
    VenueTypeValidationError,
    is_empty_custom_dimensions,
    snapshot_template_geometry,
    validate_venue_type,
)


def run(coro):
    """Run an async coroutine synchronously."""
    return asyncio.run(coro)


# ============================================================================
# Test Database & Helpers
# ============================================================================

class MockResult:
    def __init__(self, data):
        self._data = data

    def scalar_one_or_none(self):
        if isinstance(self._data, list):
            return self._data[0] if self._data else None
        return self._data

    def scalars(self):
        return self

    def all(self):
        if self._data is None:
            return []
        if isinstance(self._data, list):
            return list(self._data)
        return [self._data]


class ChallengerDB:
    """Adversarial DB session supporting entity routing, WHERE filtering, and atomicity."""

    def __init__(self, venue_types: list | None = None, projects: list | None = None, fail_commit: bool = False):
        self.venue_types = list(venue_types) if venue_types else []
        self.projects = list(projects) if projects else []
        self.added = []
        self.deleted = []
        self.committed = False
        self.rolled_back = False
        self.fail_commit = fail_commit

        # Snapshot initial project state to verify rollback integrity
        self._initial_project_state = {
            p.Proj_ID: copy.deepcopy(getattr(p, "Proj_CustomDimensions", None))
            for p in self.projects
        }
        self._initial_venue_state = {
            vt.Vntyp_ID: (vt.Vntyp_Name, copy.deepcopy(vt.Vntyp_Dimensions), copy.deepcopy(vt.Vntyp_StructuralData))
            for vt in self.venue_types
        }

    async def execute(self, query):
        entity = None
        if hasattr(query, "column_descriptions") and query.column_descriptions:
            desc = query.column_descriptions[0]
            entity = desc.get("entity") or desc.get("type")

        if entity is Project:
            # Filter projects matching Vntyp_ID if specified in query whereclause
            # Router query: select(Project).where(Project.Vntyp_ID == vt_id)
            target_vt_id = None
            if hasattr(query, "whereclause") and query.whereclause is not None:
                # Inspect binary expression Project.Vntyp_ID == vt_id
                try:
                    right = getattr(query.whereclause, "right", None)
                    if right is not None and hasattr(right, "value"):
                        target_vt_id = right.value
                except Exception:
                    pass

            if target_vt_id is not None:
                matched = [p for p in self.projects if getattr(p, "Vntyp_ID", None) == target_vt_id]
                return MockResult(matched)
            return MockResult(self.projects)

        if entity is VenueType:
            target_vt_id = None
            if hasattr(query, "whereclause") and query.whereclause is not None:
                try:
                    right = getattr(query.whereclause, "right", None)
                    if right is not None and hasattr(right, "value"):
                        target_vt_id = right.value
                except Exception:
                    pass

            if target_vt_id is not None:
                matched = [vt for vt in self.venue_types if getattr(vt, "Vntyp_ID", None) == target_vt_id]
                return MockResult(matched[0] if matched else None)
            return MockResult(self.venue_types[0] if self.venue_types else None)

        return MockResult(None)

    def add(self, obj):
        self.added.append(obj)

    async def delete(self, obj):
        self.deleted.append(obj)

    async def commit(self):
        if self.fail_commit:
            await self.rollback()
            raise RuntimeError("Simulated Database Commit Failure: Transaction Aborted")
        self.committed = True

    async def rollback(self):
        self.rolled_back = True
        # Revert in-memory object modifications to initial state
        for p in self.projects:
            if p.Proj_ID in self._initial_project_state:
                p.Proj_CustomDimensions = copy.deepcopy(self._initial_project_state[p.Proj_ID])
        for vt in self.venue_types:
            if vt.Vntyp_ID in self._initial_venue_state:
                name, dims, struct = self._initial_venue_state[vt.Vntyp_ID]
                vt.Vntyp_Name = name
                vt.Vntyp_Dimensions = copy.deepcopy(dims)
                vt.Vntyp_StructuralData = copy.deepcopy(struct)

    async def refresh(self, obj):
        if getattr(obj, "Vntyp_ID", None) is None:
            obj.Vntyp_ID = 999
        obj.Vntyp_LastModified = None


def _make_admin(uid=1):
    return SimpleNamespace(User_ID=uid, User_Type="admin", User_Role="admin", User_Status="active")


def _make_planner(uid=2):
    return SimpleNamespace(User_ID=uid, User_Type="planner", User_Role="planner", User_Status="active")


def _valid_floorplan_box(width=20.0, height=15.0):
    return {
        "version": 3,
        "nodes": [
            {"id": "n1", "x": 0.0, "y": 0.0},
            {"id": "n2", "x": width, "y": 0.0},
            {"id": "n3", "x": width, "y": height},
            {"id": "n4", "x": 0.0, "y": height},
        ],
        "walls": [
            {"id": "w1", "start": "n1", "end": "n2", "thickness": 0.2},
            {"id": "w2", "start": "n2", "end": "n3", "thickness": 0.2},
            {"id": "w3", "start": "n3", "end": "n4", "thickness": 0.2},
            {"id": "w4", "start": "n4", "end": "n1", "thickness": 0.2},
        ],
        "spaces": [
            {"id": "s1", "name": "Main Hall", "seed": [width / 2, height / 2], "use": "event", "active": True}
        ],
        "openings": [],
        "features": [],
        "groups": [],
        "dimensions": [],
        "floor_color": "#FFFFFF",
    }


# ============================================================================
# Test Suite 1: Boundary Dimensions on POST /canvas/venue-types/structure/preview
# ============================================================================

class TestChallengerPreviewBoundaryDimensions:
    """Stress tests for statutory and numerical boundaries of venue dimensions."""

    def test_preview_exact_minimum_boundary_0_1m(self):
        """0.1m is the statutory minimum dimension allowed by compile_floorplan."""
        plan_01 = {
            "version": 3,
            "nodes": [
                {"id": "n1", "x": 0.0, "y": 0.0},
                {"id": "n2", "x": 0.1, "y": 0.0},
                {"id": "n3", "x": 0.1, "y": 0.1},
                {"id": "n4", "x": 0.0, "y": 0.1},
            ],
            "walls": [
                {"id": "w1", "start": "n1", "end": "n2", "thickness": 0.05},
                {"id": "w2", "start": "n2", "end": "n3", "thickness": 0.05},
                {"id": "w3", "start": "n3", "end": "n4", "thickness": 0.05},
                {"id": "w4", "start": "n4", "end": "n1", "thickness": 0.05},
            ],
            "spaces": [],
            "openings": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#FFFFFF",
        }
        body = {"width": 0.1, "height": 0.1, "floorplan": plan_01}
        out = run(preview_venue_structure(body, current_user=_make_admin()))
        assert out["format"] == 3
        assert out["width"] == 0.1
        assert out["height"] == 0.1
        assert "spaces" in out

    def test_preview_exact_maximum_boundary_500m(self):
        """500.0m is the maximum dimension allowed by the platform."""
        body = {"width": 500.0, "height": 500.0, "floorplan": _valid_floorplan_box(500.0, 500.0)}
        out = run(preview_venue_structure(body, current_user=_make_admin()))
        assert out["format"] == 3
        assert out["width"] == 500.0
        assert out["height"] == 500.0

    @pytest.mark.parametrize("bad_w, bad_h", [
        (0.09, 10.0),     # Below 0.1m lower bound on width
        (10.0, 0.09),     # Below 0.1m lower bound on height
        (0.0999, 0.0999), # Just below 0.1m
    ])
    def test_preview_rejects_sub_minimum_dimensions_0_09m(self, bad_w, bad_h):
        """Dimensions below 0.1m must be rejected with HTTP 422."""
        body = {"width": bad_w, "height": bad_h}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "Overall dimensions must be 0.1–500 metres" in exc.value.detail or "Dimensions" in exc.value.detail

    @pytest.mark.parametrize("bad_w, bad_h", [
        (500.1, 10.0),      # Above 500m upper bound on width
        (10.0, 500.1),      # Above 500m upper bound on height
        (500.001, 500.001), # Just above 500m
        (9999.0, 20.0),     # Grossly oversized
    ])
    def test_preview_rejects_super_maximum_dimensions_500_1m(self, bad_w, bad_h):
        """Dimensions above 500m must be rejected with HTTP 422."""
        body = {"width": bad_w, "height": bad_h}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "500" in exc.value.detail

    @pytest.mark.parametrize("zero_w, zero_h", [
        (0.0, 10.0),
        (10.0, 0.0),
        (0.0, 0.0),
    ])
    def test_preview_rejects_zero_dimension(self, zero_w, zero_h):
        """Zero dimensions must be rejected with HTTP 422."""
        body = {"width": zero_w, "height": zero_h}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422

    @pytest.mark.parametrize("neg_w, neg_h", [
        (-0.01, 10.0),
        (10.0, -5.0),
        (-20.0, -15.0),
    ])
    def test_preview_rejects_negative_dimension(self, neg_w, neg_h):
        """Negative dimensions must be rejected with HTTP 422."""
        body = {"width": neg_w, "height": neg_h}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422

    @pytest.mark.parametrize("inf_w, inf_h", [
        (float("inf"), 10.0),
        (10.0, float("inf")),
        (float("-inf"), 10.0),
        (float("inf"), float("inf")),
    ])
    def test_preview_rejects_infinity_dimension(self, inf_w, inf_h):
        """Infinite dimensions must be rejected with HTTP 422."""
        body = {"width": inf_w, "height": inf_h}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422

    @pytest.mark.parametrize("nan_w, nan_h", [
        (float("nan"), 10.0),
        (10.0, float("nan")),
        (float("nan"), float("nan")),
    ])
    def test_preview_rejects_nan_dimension(self, nan_w, nan_h):
        """NaN dimensions must be rejected with HTTP 422."""
        body = {"width": nan_w, "height": nan_h}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422

    def test_preview_rejects_missing_or_nested_invalid_dimensions(self):
        """Missing or malformed dimension containers must be rejected with 422."""
        bodies = [
            {"width": None, "height": 10.0},
            {"width": "abc", "height": 10.0},
            {"dimensions": {"width": -5.0, "height": 10.0}},
            {"Vntyp_Dimensions": {"width": "NaN", "height": 10.0}},
        ]
        for b in bodies:
            with pytest.raises(StructureValidationError) as exc:
                run(preview_venue_structure(b, current_user=_make_admin()))
            assert exc.value.status_code == 422


# ============================================================================
# Test Suite 2: Malformed Floorplans on POST /canvas/venue-types/structure/preview
# ============================================================================

class TestChallengerPreviewMalformedFloorplans:
    """Stress tests for invalid architectural wall topologies."""

    def test_preview_disconnected_walls_rejected(self):
        """Disconnected, disjoint wall segments that do not form a closed face must fail."""
        disconnected_graph = {
            "version": 3,
            "nodes": [
                {"id": "n1", "x": 0.0, "y": 0.0},
                {"id": "n2", "x": 10.0, "y": 0.0},
                {"id": "n3", "x": 0.0, "y": 10.0},
                {"id": "n4", "x": 10.0, "y": 10.0},
            ],
            "walls": [
                {"id": "w1", "start": "n1", "end": "n2", "thickness": 0.2},
                {"id": "w2", "start": "n3", "end": "n4", "thickness": 0.2},
            ],
            "spaces": [],
            "openings": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#FFFFFF",
        }
        body = {"width": 20.0, "height": 15.0, "floorplan": disconnected_graph}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "Close the outer wall loop" in exc.value.detail

    def test_preview_unclosed_outer_walls_u_shape_rejected(self):
        """3 walls forming a U-shape leaving an open gap must fail."""
        u_graph = {
            "version": 3,
            "nodes": [
                {"id": "n1", "x": 0.0, "y": 0.0},
                {"id": "n2", "x": 10.0, "y": 0.0},
                {"id": "n3", "x": 10.0, "y": 10.0},
                {"id": "n4", "x": 0.0, "y": 10.0},
            ],
            "walls": [
                {"id": "w1", "start": "n1", "end": "n2", "thickness": 0.2},
                {"id": "w2", "start": "n2", "end": "n3", "thickness": 0.2},
                {"id": "w3", "start": "n3", "end": "n4", "thickness": 0.2},
                # Wall closing n4 to n1 is missing
            ],
            "spaces": [],
            "openings": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#FFFFFF",
        }
        body = {"width": 20.0, "height": 15.0, "floorplan": u_graph}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "Close the outer wall loop" in exc.value.detail

    def test_preview_degenerate_collinear_walls_rejected(self):
        """Collinear walls enclosing zero area must fail."""
        degenerate_graph = {
            "version": 3,
            "nodes": [
                {"id": "n1", "x": 0.0, "y": 0.0},
                {"id": "n2", "x": 10.0, "y": 0.0},
            ],
            "walls": [
                {"id": "w1", "start": "n1", "end": "n2", "thickness": 0.2},
                {"id": "w2", "start": "n2", "end": "n1", "thickness": 0.2},
            ],
            "spaces": [],
            "openings": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#FFFFFF",
        }
        body = {"width": 20.0, "height": 15.0, "floorplan": degenerate_graph}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422

    def test_preview_zero_length_wall_rejected(self):
        """A wall connecting a node to itself must fail."""
        same_node_graph = {
            "version": 3,
            "nodes": [{"id": "n1", "x": 5.0, "y": 5.0}],
            "walls": [{"id": "w_zero", "start": "n1", "end": "n1", "thickness": 0.2}],
            "spaces": [],
            "openings": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#FFFFFF",
        }
        body = {"width": 20.0, "height": 15.0, "floorplan": same_node_graph}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert exc.value.error_node_id == "w_zero"

    def test_preview_sub_minimum_wall_length_rejected(self):
        """A wall shorter than 0.05m must fail."""
        short_wall_graph = {
            "version": 3,
            "nodes": [
                {"id": "n1", "x": 5.0, "y": 5.0},
                {"id": "n2", "x": 5.02, "y": 5.0},  # 0.02m apart (< 0.05m)
            ],
            "walls": [{"id": "w_stub", "start": "n1", "end": "n2", "thickness": 0.2}],
            "spaces": [],
            "openings": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#FFFFFF",
        }
        body = {"width": 20.0, "height": 15.0, "floorplan": short_wall_graph}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert exc.value.error_node_id == "w_stub"
        assert "at least 0.05 m apart" in exc.value.detail

    def test_preview_duplicate_node_ids_rejected(self):
        """Duplicate node IDs in the nodes array must fail."""
        dup_node_graph = {
            "version": 3,
            "nodes": [
                {"id": "n_dup", "x": 0.0, "y": 0.0},
                {"id": "n_dup", "x": 10.0, "y": 10.0},
            ],
            "walls": [],
            "spaces": [],
            "openings": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#FFFFFF",
        }
        body = {"width": 20.0, "height": 15.0, "floorplan": dup_node_graph}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "Duplicate node ID" in exc.value.detail


# ============================================================================
# Test Suite 3: Error Node ID Extraction
# ============================================================================

class TestChallengerErrorNodeIdExtraction:
    """Verify that structure validation errors correctly extract error_node_id."""

    def test_error_node_id_extracted_for_missing_wall_node(self):
        """When a wall points to a missing node, the wall's ID is returned as error_node_id."""
        graph = {
            "version": 3,
            "nodes": [{"id": "n1", "x": 0.0, "y": 0.0}],
            "walls": [
                {"id": "w_faulty_wall_1", "start": "n1", "end": "n_nonexistent", "thickness": 0.2}
            ],
            "spaces": [],
            "openings": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#FFFFFF",
        }
        body = {"width": 20.0, "height": 15.0, "floorplan": graph}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert exc.value.error_node_id == "w_faulty_wall_1"

    def test_error_node_id_extracted_for_invalid_opening(self):
        """When an opening exceeds wall boundaries, the opening ID is extracted."""
        base = _valid_floorplan_box(20.0, 15.0)
        base["openings"] = [
            {
                "id": "op_too_large",
                "wall_id": "w1",
                "position": 10.0,
                "width": 30.0,  # 30m wide on a 20m wall
                "kind": "door",
                "type": "entrance",
            }
        ]
        body = {"width": 20.0, "height": 15.0, "floorplan": base}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert exc.value.error_node_id == "op_too_large"

    def test_http_endpoint_returns_json_with_error_node_id(self):
        """FastAPI exception handler returns status 422 with {"detail": ..., "error_node_id": ...}."""
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _make_admin()

        bad_payload = {
            "width": 20.0,
            "height": 15.0,
            "floorplan": {
                "version": 3,
                "nodes": [{"id": "n1", "x": 0.0, "y": 0.0}],
                "walls": [
                    {"id": "w_http_err_node", "start": "n1", "end": "n_missing", "thickness": 0.2}
                ],
                "spaces": [],
                "openings": [],
                "features": [],
                "groups": [],
                "dimensions": [],
                "floor_color": "#FFFFFF",
            },
        }
        resp = client.post("/canvas/venue-types/structure/preview", json=bad_payload)
        assert resp.status_code == 422
        data = resp.json()
        assert "error_node_id" in data
        assert data["error_node_id"] == "w_http_err_node"
        assert "detail" in data

        main_app.dependency_overrides.clear()


# ============================================================================
# Test Suite 4: Rejection of Furniture & Event Placement Keys
# ============================================================================

class TestChallengerPureStructuralScopeRejection:
    """Verify rejection of furniture and event placement entities across all levels."""

    FORBIDDEN_KEYS = (
        "placements",
        "asset_placements",
        "AssetPlacement",
        "furniture",
        "stage_placements",
        "booths",
    )

    @pytest.mark.parametrize("key", FORBIDDEN_KEYS)
    def test_rejection_of_forbidden_key_at_root(self, key):
        """Forbidden key at the top level of the request body triggers HTTP 422."""
        body = {
            "width": 20.0,
            "height": 15.0,
            key: [{"id": 1, "name": "Event Item"}],
        }
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "Pure structural template scope violation" in exc.value.detail
        assert key in exc.value.detail

    @pytest.mark.parametrize("key", FORBIDDEN_KEYS)
    def test_rejection_of_forbidden_key_inside_vntyp_structural_data(self, key):
        """Forbidden key inside Vntyp_StructuralData triggers HTTP 422."""
        body = {
            "width": 20.0,
            "height": 15.0,
            "Vntyp_StructuralData": {
                "format": 3,
                key: [{"id": 1, "name": "Event Item"}],
            },
        }
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "Pure structural template scope violation" in exc.value.detail

    @pytest.mark.parametrize("key", FORBIDDEN_KEYS)
    def test_rejection_of_forbidden_key_inside_structural_data(self, key):
        """Forbidden key inside structural_data triggers HTTP 422."""
        body = {
            "width": 20.0,
            "height": 15.0,
            "structural_data": {
                key: [{"id": 1}],
            },
        }
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "Pure structural template scope violation" in exc.value.detail

    @pytest.mark.parametrize("key", FORBIDDEN_KEYS)
    def test_rejection_of_forbidden_key_inside_floorplan(self, key):
        """Forbidden key inside floorplan triggers HTTP 422."""
        body = {
            "width": 20.0,
            "height": 15.0,
            "floorplan": {
                "nodes": [],
                "walls": [],
                key: [{"id": 1}],
            },
        }
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=_make_admin()))
        assert exc.value.status_code == 422
        assert "Pure structural template scope violation" in exc.value.detail


# ============================================================================
# Test Suite 5: Admin Authorization Guard
# ============================================================================

class TestChallengerAdminAuthorizationGuard:
    """Stress tests for admin authorization enforcing HTTP 403 on non-admin accounts."""

    def test_guard_rejects_planner_user_with_403(self):
        """Planner user must be rejected with 403 Forbidden."""
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _make_planner(uid=10)

        resp = client.post("/canvas/venue-types/structure/preview", json={"width": 20.0, "height": 15.0})
        assert resp.status_code == 403
        assert "Admin access required" in resp.json()["detail"]

        main_app.dependency_overrides.clear()

    def test_guard_rejects_standard_user_with_403(self):
        """A user with client / regular type must be rejected with 403."""
        client = TestClient(main_app)
        regular_user = SimpleNamespace(User_ID=11, User_Type="client", User_Role=None, User_Status="active")
        main_app.dependency_overrides[get_current_user] = lambda: regular_user

        resp = client.post("/canvas/venue-types/structure/preview", json={"width": 20.0, "height": 15.0})
        assert resp.status_code == 403

        main_app.dependency_overrides.clear()

    def test_require_admin_direct_invocation_rejects_planner_with_403(self):
        """Direct invocation of require_admin guard with a planner raises 403."""
        planner = _make_planner(uid=15)
        with pytest.raises(HTTPException) as exc:
            run(require_admin(planner))
        assert exc.value.status_code == 403
        assert "Admin access required" in exc.value.detail

    def test_guard_allows_user_type_admin(self):
        """User with User_Type='admin' is authorized."""
        client = TestClient(main_app)
        type_admin = SimpleNamespace(User_ID=13, User_Type="admin", User_Role="planner", User_Status="active")
        main_app.dependency_overrides[get_current_user] = lambda: type_admin

        resp = client.post("/canvas/venue-types/structure/preview", json={"width": 20.0, "height": 15.0})
        assert resp.status_code == 200

        main_app.dependency_overrides.clear()

    def test_guard_allows_user_role_admin(self):
        """User with User_Role='admin' is authorized."""
        client = TestClient(main_app)
        role_admin = SimpleNamespace(User_ID=14, User_Type="planner", User_Role="admin", User_Status="active")
        main_app.dependency_overrides[get_current_user] = lambda: role_admin

        resp = client.post("/canvas/venue-types/structure/preview", json={"width": 20.0, "height": 15.0})
        assert resp.status_code == 200

        main_app.dependency_overrides.clear()


# ============================================================================
# Test Suite 6: PUT /canvas/venue-types/{vt_id} Project Isolation Guard
# ============================================================================

class TestChallengerProjectIsolationAndInPlaceUpdate:
    """Stress tests for Project Isolation Guard and in-place template mutation."""

    def _setup_environment(self, vt_id=42):
        pre_edit_structure = {
            "format": 3,
            "boundary": {"kind": "rectangular"},
            "doors": [
                {"id": "d_orig", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance", "hinge": "left", "swing": "inward"}
            ],
            "windows": [{"id": "w_orig", "wall": "left", "position": 5.0, "width": 1.5}],
            "columns": [{"id": "c_orig", "x": 4.0, "y": 4.0, "width": 0.5, "height": 0.5}],
            "partitions": [],
            "spaces": [],
        }
        vt = SimpleNamespace(
            Vntyp_ID=vt_id,
            Vntyp_Name="Original Grand Pavilion",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData=copy.deepcopy(pre_edit_structure),
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=300,
            Vntyp_CreatedBy=1,
            Vntyp_LastModified=None,
        )

        # p1: Null custom dimensions
        p1 = SimpleNamespace(Proj_ID=101, Vntyp_ID=vt_id, Proj_CustomDimensions=None)
        # p2: Empty dict custom dimensions
        p2 = SimpleNamespace(Proj_ID=102, Vntyp_ID=vt_id, Proj_CustomDimensions={})
        # p3: Already customized geometry
        p3_custom = {"width": 99.0, "height": 77.0, "doors": [{"id": "d_custom_99"}]}
        p3 = SimpleNamespace(Proj_ID=103, Vntyp_ID=vt_id, Proj_CustomDimensions=copy.deepcopy(p3_custom))
        # p4: Different venue type template
        p4 = SimpleNamespace(Proj_ID=104, Vntyp_ID=999, Proj_CustomDimensions=None)

        return vt, [p1, p2, p3, p4], p3_custom

    def test_in_place_update_preserves_vntyp_id_without_cloning(self):
        """PUT /canvas/venue-types/{vt_id} updates in place under identical Vntyp_ID."""
        vt, projects, _ = self._setup_environment(vt_id=42)
        db = ChallengerDB(venue_types=[vt], projects=projects)

        new_data = SimpleNamespace(
            Vntyp_Name="Renovated Modern Pavilion",
            Vntyp_Dimensions={"width": 30.0, "height": 25.0},
            Vntyp_StructuralData={
                "format": 3,
                "boundary": {"kind": "rectangular"},
                "doors": [],
                "windows": [],
                "columns": [],
                "partitions": [],
                "spaces": [],
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=600,
        )

        res = run(update_venue_type(42, new_data, current_user=_make_admin(), db=db))

        assert db.committed is True
        assert len(db.added) == 0  # CRITICAL: No duplicate rows created in DB!
        assert res["Vntyp_ID"] == 42
        assert vt.Vntyp_ID == 42
        assert vt.Vntyp_Name == "Renovated Modern Pavilion"
        assert vt.Vntyp_Dimensions == {"width": 30.0, "height": 25.0}

    def test_isolation_snapshots_null_and_empty_custom_dimensions(self):
        """Projects with None or {} receive pre-edit snapshot when template is updated."""
        vt, projects, _ = self._setup_environment(vt_id=42)
        db = ChallengerDB(venue_types=[vt], projects=projects)

        new_data = SimpleNamespace(
            Vntyp_Name="Updated Pavilion",
            Vntyp_Dimensions={"width": 50.0, "height": 40.0},
            Vntyp_StructuralData={
                "format": 3,
                "boundary": {"kind": "rectangular"},
                "doors": [],
                "windows": [],
                "columns": [],
                "partitions": [],
                "spaces": [],
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=800,
        )

        run(update_venue_type(42, new_data, current_user=_make_admin(), db=db))

        p1, p2, _, _ = projects

        # p1 (previously None) received pre-edit geometry
        assert p1.Proj_CustomDimensions is not None
        assert p1.Proj_CustomDimensions["width"] == 20.0
        assert p1.Proj_CustomDimensions["height"] == 15.0
        assert p1.Proj_CustomDimensions["doors"][0]["id"] == "d_orig"
        assert p1.Proj_CustomDimensions["columns"][0]["id"] == "c_orig"

        # p2 (previously {}) received pre-edit geometry
        assert p2.Proj_CustomDimensions is not None
        assert p2.Proj_CustomDimensions["width"] == 20.0
        assert p2.Proj_CustomDimensions["height"] == 15.0
        assert p2.Proj_CustomDimensions["doors"][0]["id"] == "d_orig"

    def test_isolation_does_not_overwrite_existing_custom_dimensions(self):
        """Projects with existing custom geometry remain untouched."""
        vt, projects, p3_custom = self._setup_environment(vt_id=42)
        db = ChallengerDB(venue_types=[vt], projects=projects)

        new_data = SimpleNamespace(
            Vntyp_Name="Updated Pavilion",
            Vntyp_Dimensions={"width": 50.0, "height": 40.0},
            Vntyp_StructuralData={
                "format": 3,
                "boundary": {"kind": "rectangular"},
                "doors": [],
                "windows": [],
                "columns": [],
                "partitions": [],
                "spaces": [],
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=800,
        )

        run(update_venue_type(42, new_data, current_user=_make_admin(), db=db))

        _, _, p3, _ = projects
        assert p3.Proj_CustomDimensions == p3_custom
        assert p3.Proj_CustomDimensions["width"] == 99.0
        assert p3.Proj_CustomDimensions["doors"][0]["id"] == "d_custom_99"

    def test_isolation_does_not_modify_projects_linked_to_other_templates(self):
        """Projects referencing different Vntyp_ID are not modified."""
        vt, projects, _ = self._setup_environment(vt_id=42)
        db = ChallengerDB(venue_types=[vt], projects=projects)

        new_data = SimpleNamespace(
            Vntyp_Name="Updated Pavilion",
            Vntyp_Dimensions={"width": 50.0, "height": 40.0},
            Vntyp_StructuralData={
                "format": 3,
                "boundary": {"kind": "rectangular"},
                "doors": [],
                "windows": [],
                "columns": [],
                "partitions": [],
                "spaces": [],
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=800,
        )

        run(update_venue_type(42, new_data, current_user=_make_admin(), db=db))

        _, _, _, p4 = projects
        assert p4.Proj_CustomDimensions is None


# ============================================================================
# Test Suite 7: Transaction Atomicity & Rollback
# ============================================================================

class TestChallengerTransactionAtomicity:
    """Stress tests verifying atomic rollback when updates or commits fail."""

    def test_simulated_db_commit_failure_rolls_back_all_changes(self):
        """When db.commit() fails, the entire transaction rolls back and no changes persist."""
        pre_edit_structure = {
            "format": 3,
            "boundary": {"kind": "rectangular"},
            "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance", "hinge": "left", "swing": "inward"}],
            "windows": [],
            "columns": [],
            "partitions": [],
            "spaces": [],
        }
        vt = SimpleNamespace(
            Vntyp_ID=50,
            Vntyp_Name="Stable Hall",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData=copy.deepcopy(pre_edit_structure),
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=200,
            Vntyp_CreatedBy=1,
            Vntyp_LastModified=None,
        )
        p1 = SimpleNamespace(Proj_ID=201, Vntyp_ID=50, Proj_CustomDimensions=None)

        # Set fail_commit=True to trigger simulated database failure during commit()
        db = ChallengerDB(venue_types=[vt], projects=[p1], fail_commit=True)

        new_data = SimpleNamespace(
            Vntyp_Name="Corrupted Hall",
            Vntyp_Dimensions={"width": 60.0, "height": 45.0},
            Vntyp_StructuralData={
                "format": 3,
                "boundary": {"kind": "rectangular"},
                "doors": [],
                "windows": [],
                "columns": [],
                "partitions": [],
                "spaces": [],
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=999,
        )

        with pytest.raises(RuntimeError) as exc:
            run(update_venue_type(50, new_data, current_user=_make_admin(), db=db))
        assert "Simulated Database Commit Failure" in str(exc.value)

        # Verify transaction atomicity: rollback occurred
        assert db.committed is False
        assert db.rolled_back is True

        # Verify project custom dimensions were rolled back to None
        assert p1.Proj_CustomDimensions is None

        # Verify venue type properties were rolled back to initial values
        assert vt.Vntyp_Name == "Stable Hall"
        assert vt.Vntyp_Dimensions == {"width": 20.0, "height": 15.0}

    def test_validation_failure_prevents_any_project_modification(self):
        """When input validation fails, neither project nor venue type is touched."""
        vt = SimpleNamespace(
            Vntyp_ID=51,
            Vntyp_Name="Valid Hall",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData={
                "format": 3,
                "boundary": {"kind": "rectangular"},
                "doors": [],
                "windows": [],
                "columns": [],
                "partitions": [],
                "spaces": [],
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=100,
            Vntyp_CreatedBy=1,
            Vntyp_LastModified=None,
        )
        p1 = SimpleNamespace(Proj_ID=202, Vntyp_ID=51, Proj_CustomDimensions=None)
        db = ChallengerDB(venue_types=[vt], projects=[p1])

        # Bad payload with negative dimensions
        invalid_data = SimpleNamespace(
            Vntyp_Name="Invalid Dimensions Hall",
            Vntyp_Dimensions={"width": -5.0, "height": 15.0},
            Vntyp_StructuralData={},
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=100,
        )

        with pytest.raises(HTTPException) as exc:
            run(update_venue_type(51, invalid_data, current_user=_make_admin(), db=db))
        assert exc.value.status_code == 422

        # Assert no DB commit occurred
        assert db.committed is False
        # Assert project custom dimensions were never populated
        assert p1.Proj_CustomDimensions is None
        # Assert venue type was not mutated
        assert vt.Vntyp_Name == "Valid Hall"
        assert vt.Vntyp_Dimensions == {"width": 20.0, "height": 15.0}

    def test_nonexistent_venue_type_returns_404_without_modification(self):
        """Updating a missing venue type raises 404 without modifying any projects."""
        p1 = SimpleNamespace(Proj_ID=203, Vntyp_ID=999, Proj_CustomDimensions=None)
        db = ChallengerDB(venue_types=[], projects=[p1])

        dummy_data = SimpleNamespace(
            Vntyp_Name="Non-existent",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData={},
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=100,
        )

        with pytest.raises(HTTPException) as exc:
            run(update_venue_type(999, dummy_data, current_user=_make_admin(), db=db))
        assert exc.value.status_code == 404
        assert db.committed is False
        assert p1.Proj_CustomDimensions is None
