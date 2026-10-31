"""Milestone M3 Adversarial Challenger Test Suite.

Author: challenger_m3_2
Identity: Empirical Challenger (critic, specialist)
Milestone: M3 (Admin Venue Template Backend API & Project Isolation)

Authoritative Contracts:
- ORIGINAL_REQUEST.md §R2
- PROJECT.md lines 112-128 (M3 <-> M4 Contract)
- worker_m3 handoff.md

Focus Areas:
1. Format 3 compiled floorplan output:
   - 'spaces' is always present, valid list, contains room polygons and areas.
2. HTTP endpoint integration via FastAPI TestClient:
   - POST /canvas/venue-types/structure/preview over HTTP requests with real client.
   - Headers, Bearer tokens, status codes (200, 422, 403, 401).
   - Response body matches { format: 3, width, height, floorplan, boundary, doors, windows, columns, partitions, spaces }.
   - 422 response body matches { detail, error_node_id }.
3. Structural scope hardening:
   - Check case variations and nested occurrences of furniture/asset placements.
   - Ensure templates never accept or leak asset placements.
4. Concurrency / isolation stress:
   - Snapshotting across multiple projects simultaneously.
"""

import asyncio
import copy
import math
import sys
from pathlib import Path
from types import SimpleNamespace

import anyio
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.middleware import get_current_user, require_admin
from app.canvas.router import preview_venue_structure, update_venue_type
from app.floorplan import adapt_legacy, compile_floorplan
from app.main import app as main_app
from app.models import Project, User, VenueType
from app.schemas import VenueTypeCreate
from app.venue_types import (
    StructureValidationError,
    is_empty_custom_dimensions,
    snapshot_template_geometry,
    validate_venue_type,
)
from database import get_db


# ============================================================================
# Helpers & Mocks
# ============================================================================

def run(coro):
    return anyio.run(lambda: coro)


def _admin_user(user_id=1, user_type="admin", user_role="admin", status="active", uid=None):
    return SimpleNamespace(
        User_ID=user_id,
        User_FirebaseUID=uid or f"admin_uid_{user_id}",
        User_Type=user_type,
        User_Role=user_role,
        User_Status=status,
    )


def _planner_user(user_id=2, user_type="planner", user_role="planner", status="active", uid=None):
    return SimpleNamespace(
        User_ID=user_id,
        User_FirebaseUID=uid or f"planner_uid_{user_id}",
        User_Type=user_type,
        User_Role=user_role,
        User_Status=status,
    )


def _make_rectangular_graph(width=20.0, height=15.0, space_name="Main Hall"):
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
        "openings": [
            {"id": "op1", "wall_id": "w1", "position": width / 2, "width": 1.2, "kind": "door", "type": "entrance", "usable": True, "hinge": "left", "swing": "inward"}
        ],
        "spaces": [
            {"id": "s1", "name": space_name, "seed": [width / 2, height / 2], "use": "event", "active": True}
        ],
        "features": [],
        "groups": [],
        "dimensions": [],
        "floor_color": "#FFFFFF",
    }


def _make_divided_graph(width=30.0, height=20.0):
    """Creates a 2-room venue with a dividing central wall."""
    mid_x = width / 2
    return {
        "version": 3,
        "nodes": [
            {"id": "n1", "x": 0.0, "y": 0.0},
            {"id": "n2", "x": mid_x, "y": 0.0},
            {"id": "n3", "x": width, "y": 0.0},
            {"id": "n4", "x": width, "y": height},
            {"id": "n5", "x": mid_x, "y": height},
            {"id": "n6", "x": 0.0, "y": height},
        ],
        "walls": [
            {"id": "w_top_left", "start": "n1", "end": "n2", "thickness": 0.2},
            {"id": "w_top_right", "start": "n2", "end": "n3", "thickness": 0.2},
            {"id": "w_right", "start": "n3", "end": "n4", "thickness": 0.2},
            {"id": "w_bottom_right", "start": "n4", "end": "n5", "thickness": 0.2},
            {"id": "w_bottom_left", "start": "n5", "end": "n6", "thickness": 0.2},
            {"id": "w_left", "start": "n6", "end": "n1", "thickness": 0.2},
            {"id": "w_divider", "start": "n2", "end": "n5", "thickness": 0.2},
        ],
        "openings": [
            {"id": "d_ext_left", "wall_id": "w_left", "position": height / 2, "width": 1.2, "kind": "door", "type": "entrance", "usable": True, "hinge": "left", "swing": "inward"},
            {"id": "d_ext_right", "wall_id": "w_right", "position": height / 2, "width": 1.2, "kind": "door", "type": "exit", "usable": True, "hinge": "right", "swing": "outward"},
            {"id": "d_internal", "wall_id": "w_divider", "position": height / 2, "width": 1.5, "kind": "door", "type": "standard", "usable": True, "hinge": "left", "swing": "inward"},
        ],
        "spaces": [
            {"id": "s_west", "name": "West Ballroom", "seed": [mid_x / 2, height / 2], "use": "event", "active": True},
            {"id": "s_east", "name": "East Ballroom", "seed": [mid_x + mid_x / 2, height / 2], "use": "event", "active": True},
        ],
        "features": [],
        "groups": [],
        "dimensions": [],
        "floor_color": "#F0F0F0",
    }


class FakeResult:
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


class MultiEntityFakeDB:
    """Async database stub capable of dispatching queries for Project, VenueType, and User."""

    def __init__(self, venue_types=None, projects=None, users=None):
        self.venue_types = venue_types if venue_types is not None else []
        self.projects = projects if projects is not None else []
        self.users = users if users is not None else []
        self.added = []
        self.deleted = []
        self.committed = False

    async def execute(self, query):
        entity = None
        if hasattr(query, "column_descriptions") and query.column_descriptions:
            desc = query.column_descriptions[0]
            entity = desc.get("entity") or desc.get("type")

        if entity is Project:
            return FakeResult(self.projects)
        elif entity is VenueType:
            return FakeResult(self.venue_types)
        elif entity is User:
            return FakeResult(self.users)
        return FakeResult(self.venue_types)

    def add(self, obj):
        self.added.append(obj)

    async def delete(self, obj):
        self.deleted.append(obj)

    async def commit(self):
        self.committed = True

    async def refresh(self, obj):
        if getattr(obj, "Vntyp_ID", None) is None:
            obj.Vntyp_ID = 999
        obj.Vntyp_LastModified = None


# ============================================================================
# Test Suite 1: Format 3 Compiled Floorplan & Spaces Contract
# ============================================================================

class TestFormat3FloorplanSpacesContract:
    """Rigorous verification of the Format 3 structural contract and spaces key."""

    REQUIRED_FORMAT_3_KEYS = {
        "format",
        "width",
        "height",
        "floorplan",
        "boundary",
        "doors",
        "windows",
        "columns",
        "partitions",
        "spaces",
    }

    def test_format_3_top_level_contract_keys(self):
        graph = _make_rectangular_graph(24.0, 16.0)
        compiled = compile_floorplan(graph, 24.0, 16.0)

        # Assert format version
        assert compiled["format"] == 3
        assert compiled["width"] == 24.0
        assert compiled["height"] == 16.0

        # Assert strict key set
        missing_keys = self.REQUIRED_FORMAT_3_KEYS - set(compiled.keys())
        assert not missing_keys, f"Compiled output is missing required Format 3 keys: {missing_keys}"

    def test_spaces_presence_and_structure(self):
        graph = _make_rectangular_graph(20.0, 15.0, space_name="Auditorium")
        compiled = compile_floorplan(graph, 20.0, 15.0)

        assert "spaces" in compiled
        assert isinstance(compiled["spaces"], list)
        assert len(compiled["spaces"]) == 1

        space = compiled["spaces"][0]
        assert space["id"] == "s1"
        assert space["name"] == "Auditorium"
        assert space["use"] == "event"
        assert space["active"] is True

        # Room polygon (GeoJSON Polygon mapping)
        assert "polygon" in space
        poly = space["polygon"]
        assert isinstance(poly, dict)
        assert poly.get("type") == "Polygon"
        assert "coordinates" in poly
        assert len(poly["coordinates"]) >= 1
        # Exterior boundary ring has vertices
        assert len(poly["coordinates"][0]) >= 4

        # Room area calculation
        assert "area" in space
        assert isinstance(space["area"], (int, float))
        assert space["area"] > 0
        # Perimeter 20x15 with 0.2m walls: inner area approx ~ 290m2
        assert 250.0 < space["area"] < 300.0

        # Active area
        assert space["active_area"] == space["area"]

    def test_spaces_multi_room_polygonization(self):
        divided = _make_divided_graph(30.0, 20.0)
        compiled = compile_floorplan(divided, 30.0, 20.0)

        assert compiled["format"] == 3
        assert "spaces" in compiled
        assert isinstance(compiled["spaces"], list)
        assert len(compiled["spaces"]) == 2

        names = {s["name"] for s in compiled["spaces"]}
        assert names == {"West Ballroom", "East Ballroom"}

        for space in compiled["spaces"]:
            assert space["area"] > 0
            assert space["active_area"] == space["area"]
            assert len(space["polygon"]["coordinates"][0]) >= 4

        total_space_area = sum(s["area"] for s in compiled["spaces"])
        # Overall venue is 30x20 = 600m2 gross. Net area should be ~560-580m2
        assert 540.0 < total_space_area < 595.0

    def test_spaces_obstacle_net_usable_area_reduction(self):
        """Fixed non-walkable features (columns/piers) must be deducted from space area."""
        graph = _make_rectangular_graph(20.0, 15.0)
        # Add a 4m x 4m non-walkable column in the center (area = 16 m2)
        graph["features"] = [
            {
                "id": "pillar_central",
                "name": "Central Core",
                "kind": "column",
                "points": [[8.0, 5.5], [12.0, 5.5], [12.0, 9.5], [8.0, 9.5]],
                "walkable": False,
                "height": 4.0,
            }
        ]

        compiled_with_obstacle = compile_floorplan(graph, 20.0, 15.0)
        space_with_obs = compiled_with_obstacle["spaces"][0]

        # Baseline without obstacle
        graph_plain = _make_rectangular_graph(20.0, 15.0)
        compiled_plain = compile_floorplan(graph_plain, 20.0, 15.0)
        space_plain = compiled_plain["spaces"][0]

        area_diff = space_plain["area"] - space_with_obs["area"]
        # Central core is 4x4 = 16m2. Expected difference approx 16 m2
        assert math.isclose(area_diff, 16.0, abs_tol=0.2)

    def test_spaces_outdoor_and_inactive_use_discrimination(self):
        graph = _make_divided_graph(30.0, 20.0)
        # Set east room to outdoor terrace
        graph["spaces"][1]["use"] = "outdoor"

        compiled = compile_floorplan(graph, 30.0, 20.0)
        s_west = next(s for s in compiled["spaces"] if s["name"] == "West Ballroom")
        s_east = next(s for s in compiled["spaces"] if s["name"] == "East Ballroom")

        assert s_west["active_area"] == s_west["area"]
        # Outdoor space has active_area = 0
        assert s_east["active_area"] == 0
        assert s_east["area"] > 0

    def test_adapt_legacy_produces_format_3_spaces(self):
        legacy_data = {
            "width": 22.0,
            "height": 14.0,
            "boundary": {"kind": "rectangular"},
            "doors": [
                {"id": "d1", "wall": "bottom", "position": 11.0, "width": 1.2, "type": "entrance", "hinge": "left", "swing": "inward"}
            ],
            "windows": [{"id": "w1", "wall": "top", "position": 11.0, "width": 2.0}],
            "columns": [{"id": "c1", "x": 5.0, "y": 5.0, "width": 0.5, "height": 0.5}],
        }

        adapted_graph = adapt_legacy(legacy_data)
        compiled = compile_floorplan(adapted_graph, 22.0, 14.0)

        assert compiled["format"] == 3
        assert "spaces" in compiled
        assert isinstance(compiled["spaces"], list)
        assert len(compiled["spaces"]) >= 1
        assert compiled["spaces"][0]["area"] > 0


# ============================================================================
# Test Suite 2: HTTP Endpoint Integration via FastAPI TestClient
# ============================================================================

class TestHttpPreviewEndpointIntegration:
    """Direct HTTP requests against /canvas/venue-types/structure/preview."""

    @pytest.fixture(autouse=True)
    def clean_overrides(self):
        main_app.dependency_overrides.clear()
        yield
        main_app.dependency_overrides.clear()

    def test_http_preview_missing_auth_header_returns_401(self):
        async def fake_db():
            yield MultiEntityFakeDB()

        main_app.dependency_overrides[get_db] = fake_db
        client = TestClient(main_app)
        resp = client.post("/canvas/venue-types/structure/preview", json={"width": 20.0, "height": 15.0})
        assert resp.status_code == 401
        assert resp.json()["detail"] == "Missing authorization header"

    def test_http_preview_planner_role_forbidden_403(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _planner_user()

        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer planner_token"},
            json={"width": 20.0, "height": 15.0},
        )
        assert resp.status_code == 403
        assert "Admin access required" in resp.json()["detail"]

    def test_http_preview_blocked_admin_forbidden_403(self):
        """A user with User_Status='blocked' must receive HTTP 403 Account is blocked."""
        blocked_admin = _admin_user(status="blocked", uid="blocked_uid")

        async def fake_db():
            yield MultiEntityFakeDB(users=[blocked_admin])

        main_app.dependency_overrides[get_db] = fake_db
        client = TestClient(main_app)

        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer blocked_uid"},
            json={"width": 20.0, "height": 15.0},
        )
        assert resp.status_code == 403
        assert "Account is blocked" in resp.json()["detail"]

    def test_http_preview_admin_user_success_200(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        payload = {
            "width": 20.0,
            "height": 15.0,
            "boundary": {"kind": "rectangular"},
            "doors": [
                {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance", "hinge": "left", "swing": "inward"}
            ],
            "windows": [],
            "columns": [],
        }

        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer valid_admin"},
            json=payload,
        )
        assert resp.status_code == 200
        body = resp.json()

        assert body["format"] == 3
        assert body["width"] == 20.0
        assert body["height"] == 15.0
        assert "boundary" in body
        assert "spaces" in body
        assert isinstance(body["spaces"], list)
        assert len(body["spaces"]) >= 1
        assert body["spaces"][0]["area"] > 0

    def test_http_preview_admin_role_override_success_200(self):
        """User with User_Type='planner' but User_Role='admin' must be granted access."""
        client = TestClient(main_app)
        dual_user = _planner_user()
        dual_user.User_Role = "admin"
        main_app.dependency_overrides[get_current_user] = lambda: dual_user

        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer dual_admin"},
            json={"width": 20.0, "height": 15.0},
        )
        assert resp.status_code == 200
        assert resp.json()["format"] == 3

    def test_http_preview_response_contract_fields_200(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        graph = _make_rectangular_graph(25.0, 18.0, space_name="Expo Pavilion")
        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer admin"},
            json={"width": 25.0, "height": 18.0, "floorplan": graph},
        )

        assert resp.status_code == 200
        data = resp.json()

        # Strict response shape assertion
        expected_keys = {
            "format", "width", "height", "floorplan", "boundary",
            "doors", "windows", "columns", "partitions", "spaces"
        }
        assert set(data.keys()) == expected_keys

        assert data["format"] == 3
        assert data["width"] == 25.0
        assert data["height"] == 18.0
        assert isinstance(data["floorplan"], dict)
        assert isinstance(data["boundary"], dict)
        assert isinstance(data["doors"], list)
        assert isinstance(data["windows"], list)
        assert isinstance(data["columns"], list)
        assert isinstance(data["partitions"], list)
        assert isinstance(data["spaces"], list)
        assert len(data["spaces"]) == 1
        assert data["spaces"][0]["name"] == "Expo Pavilion"
        assert data["spaces"][0]["area"] > 0

    def test_http_preview_422_response_structure_with_node_id(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        bad_graph = {
            "version": 3,
            "nodes": [{"id": "n1", "x": 0.0, "y": 0.0}],
            "walls": [{"id": "wall_broken", "start": "n1", "end": "n_missing", "thickness": 0.2}],
            "spaces": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#ffffff",
        }

        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer admin"},
            json={"width": 20.0, "height": 15.0, "floorplan": bad_graph},
        )

        assert resp.status_code == 422
        body = resp.json()
        assert "detail" in body
        assert "error_node_id" in body
        assert body["error_node_id"] == "wall_broken"

    def test_http_preview_422_response_structure_without_node_id(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        # Negative width
        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer admin"},
            json={"width": -10.0, "height": 15.0},
        )
        assert resp.status_code == 422
        body = resp.json()
        assert "detail" in body
        assert "error_node_id" in body
        assert body["error_node_id"] is None
        assert "Dimensions must be positive" in body["detail"]

    def test_http_preview_422_on_dimension_boundaries(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        # Over 500m
        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer admin"},
            json={"width": 500.1, "height": 15.0},
        )
        assert resp.status_code == 422
        assert "Dimensions cannot exceed 500" in resp.json()["detail"]

        # Missing width
        resp2 = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer admin"},
            json={"height": 15.0},
        )
        assert resp2.status_code == 422
        assert "Dimensions width and height are required." in resp2.json()["detail"]

        # Non-numeric string
        resp3 = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer admin"},
            json={"width": "not_a_number", "height": 15.0},
        )
        assert resp3.status_code == 422


# ============================================================================
# Test Suite 3: Structural Scope Hardening (Asset Placements & Furniture)
# ============================================================================

class TestStructuralScopeHardening:
    """Stress-test rejection of non-structural event entities."""

    FORBIDDEN_KEYS = (
        "placements",
        "asset_placements",
        "AssetPlacement",
        "furniture",
        "stage_placements",
        "booths",
    )

    @pytest.fixture(autouse=True)
    def clean_overrides(self):
        main_app.dependency_overrides.clear()
        yield
        main_app.dependency_overrides.clear()

    def test_http_preview_rejects_top_level_placements(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        for key in self.FORBIDDEN_KEYS:
            resp = client.post(
                "/canvas/venue-types/structure/preview",
                headers={"Authorization": "Bearer admin"},
                json={
                    "width": 20.0,
                    "height": 15.0,
                    key: [{"id": 1, "asset_id": 42, "x": 5.0, "y": 5.0}],
                },
            )
            assert resp.status_code == 422, f"Failed to reject top-level forbidden key '{key}'"
            detail = resp.json()["detail"]
            assert "Pure structural template scope violation" in detail
            assert key in detail

    def test_http_preview_rejects_nested_in_structural_data(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        for key in self.FORBIDDEN_KEYS:
            for container_key in ("structural_data", "Vntyp_StructuralData"):
                resp = client.post(
                    "/canvas/venue-types/structure/preview",
                    headers={"Authorization": "Bearer admin"},
                    json={
                        "width": 20.0,
                        "height": 15.0,
                        container_key: {
                            key: [{"id": 1, "name": "Event Table"}],
                            "boundary": {"kind": "rectangular"},
                        },
                    },
                )
                assert resp.status_code == 422, f"Failed to reject nested key '{key}' in '{container_key}'"
                assert "Pure structural template scope violation" in resp.json()["detail"]

    def test_http_preview_rejects_nested_in_floorplan(self):
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        for key in self.FORBIDDEN_KEYS:
            graph = _make_rectangular_graph(20.0, 15.0)
            graph[key] = [{"id": 99, "desc": "Temporary Stage"}]
            resp = client.post(
                "/canvas/venue-types/structure/preview",
                headers={"Authorization": "Bearer admin"},
                json={"width": 20.0, "height": 15.0, "floorplan": graph},
            )
            assert resp.status_code == 422, f"Failed to reject key '{key}' in floorplan"
            assert "Pure structural template scope violation" in resp.json()["detail"]

    def test_template_compiler_never_leaks_unrecognized_entities(self):
        """Even if unexpected extra data slips past validation, compile_floorplan must strip it."""
        graph = _make_rectangular_graph(20.0, 15.0)
        graph["extra_furniture"] = [{"chair": 1}]
        graph["stray_event_items"] = [{"banner": "welcome"}]

        compiled = compile_floorplan(graph, 20.0, 15.0)

        # Output format 3 root
        assert "extra_furniture" not in compiled
        assert "stray_event_items" not in compiled
        # Output floorplan graph
        assert "extra_furniture" not in compiled["floorplan"]
        assert "stray_event_items" not in compiled["floorplan"]

    def test_adversarial_case_and_nested_scope_probe(self):
        """Adversarial check: ensure case variations and deeply nested occurrences do not leak into compiled structure."""
        client = TestClient(main_app)
        main_app.dependency_overrides[get_current_user] = lambda: _admin_user()

        # Deeply nested placement inside floorplan.spaces
        graph = _make_rectangular_graph(20.0, 15.0)
        graph["spaces"][0]["furniture"] = [{"id": "f1", "type": "banquet_table"}]

        resp = client.post(
            "/canvas/venue-types/structure/preview",
            headers={"Authorization": "Bearer admin"},
            json={"width": 20.0, "height": 15.0, "floorplan": graph},
        )

        # Either rejected with 422 OR compiled cleanly without leaking 'furniture' into spaces
        if resp.status_code == 200:
            data = resp.json()
            for space in data["spaces"]:
                assert "furniture" not in space, "Contaminated space with furniture leaked into compiled template!"
            for space in data["floorplan"]["spaces"]:
                assert "furniture" not in space, "Contaminated space with furniture leaked into floorplan graph!"
        else:
            assert resp.status_code == 422


# ============================================================================
# Test Suite 4: Concurrency & Project Isolation Stress
# ============================================================================

class TestConcurrencyAndProjectIsolationStress:
    """Stress-test project isolation snapshotting across many projects and concurrent updates."""

    def test_mass_project_isolation_on_template_renovation(self):
        """Simulate 100 projects referencing one venue template during an update."""
        venue = SimpleNamespace(
            Vntyp_ID=42,
            Vntyp_Name="Olympic Pavilion",
            Vntyp_Dimensions={"width": 60.0, "height": 40.0},
            Vntyp_StructuralData={
                "doors": [{"id": "d1", "wall": "bottom", "position": 30.0, "width": 2.0, "type": "entrance", "hinge": "left", "swing": "inward"}],
                "windows": [{"id": "w1", "wall": "left", "position": 20.0, "width": 3.0}],
                "columns": [{"id": "c1", "x": 10.0, "y": 10.0, "width": 1.0, "height": 1.0}],
                "partitions": [],
                "boundary": {"kind": "rectangular"},
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=2000,
            Vntyp_CreatedBy=1,
            Vntyp_LastModified=None,
        )

        # Generate 100 projects:
        # 0-39: Proj_CustomDimensions = None (inherited default)
        # 40-69: Proj_CustomDimensions = {} (empty dict)
        # 70-99: Proj_CustomDimensions = custom geometry (already customized)
        projects = []
        for i in range(100):
            if i < 40:
                custom = None
            elif i < 70:
                custom = {}
            else:
                custom = {
                    "width": 99.0 + i,
                    "height": 88.0 + i,
                    "doors": [{"id": f"custom_d_{i}"}],
                }
            proj = SimpleNamespace(
                Proj_ID=1000 + i,
                Vntyp_ID=42,
                Proj_Name=f"Project {i}",
                Proj_CustomDimensions=custom,
            )
            projects.append(proj)

        db = MultiEntityFakeDB(venue_types=[venue], projects=projects)
        admin = _admin_user()

        # Update venue payload
        new_payload = VenueTypeCreate(
            Vntyp_Name="Renovated Olympic Arena",
            Vntyp_Dimensions={"width": 80.0, "height": 50.0},
            Vntyp_StructuralData={
                "boundary": {"kind": "rectangular"},
                "doors": [{"id": "d_new", "wall": "top", "position": 40.0, "width": 2.5, "type": "exit", "hinge": "right", "swing": "outward"}],
                "windows": [],
                "columns": [],
                "partitions": [],
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=3500,
        )

        updated_vt = run(update_venue_type(42, new_payload, current_user=admin, db=db))

        # 1. Verify venue update was in-place
        assert updated_vt["Vntyp_ID"] == 42
        assert venue.Vntyp_Name == "Renovated Olympic Arena"
        assert venue.Vntyp_Dimensions == {"width": 80.0, "height": 50.0}
        assert db.committed is True
        assert len(db.added) == 0  # No duplicate rows created

        # 2. Verify all 70 projects with None or {} received the pre-edit snapshot
        for i in range(70):
            p = projects[i]
            assert p.Proj_CustomDimensions is not None, f"Project {p.Proj_ID} did not receive snapshot"
            assert p.Proj_CustomDimensions["width"] == 60.0
            assert p.Proj_CustomDimensions["height"] == 40.0
            assert p.Proj_CustomDimensions["doors"][0]["id"] == "d1"

        # 3. Verify all 30 projects with existing custom dimensions remained untouched
        for i in range(70, 100):
            p = projects[i]
            assert p.Proj_CustomDimensions["width"] == 99.0 + i
            assert p.Proj_CustomDimensions["doors"][0]["id"] == f"custom_d_{i}"

    def test_parallel_multi_venue_renovation_isolation(self):
        """Concurrently update two distinct venue templates with independent project sets."""
        venue_a = SimpleNamespace(
            Vntyp_ID=10,
            Vntyp_Name="Venue Alpha",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData={"doors": [{"id": "da", "wall": "bottom", "position": 10.0, "width": 1.0, "type": "entrance", "hinge": "left", "swing": "inward"}]},
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=100,
            Vntyp_CreatedBy=1,
            Vntyp_LastModified=None,
        )

        venue_b = SimpleNamespace(
            Vntyp_ID=20,
            Vntyp_Name="Venue Beta",
            Vntyp_Dimensions={"width": 50.0, "height": 30.0},
            Vntyp_StructuralData={"doors": [{"id": "db", "wall": "top", "position": 25.0, "width": 2.0, "type": "entrance", "hinge": "left", "swing": "inward"}]},
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=500,
            Vntyp_CreatedBy=1,
            Vntyp_LastModified=None,
        )

        projs_a = [SimpleNamespace(Proj_ID=100 + i, Vntyp_ID=10, Proj_CustomDimensions=None) for i in range(10)]
        projs_b = [SimpleNamespace(Proj_ID=200 + i, Vntyp_ID=20, Proj_CustomDimensions=None) for i in range(10)]

        db_a = MultiEntityFakeDB(venue_types=[venue_a], projects=projs_a)
        db_b = MultiEntityFakeDB(venue_types=[venue_b], projects=projs_b)

        payload_a = VenueTypeCreate(
            Vntyp_Name="Renovated Alpha",
            Vntyp_Dimensions={"width": 25.0, "height": 20.0},
            Vntyp_StructuralData={"doors": []},
            Vntyp_Shape="rectangular",
        )
        payload_b = VenueTypeCreate(
            Vntyp_Name="Renovated Beta",
            Vntyp_Dimensions={"width": 60.0, "height": 40.0},
            Vntyp_StructuralData={"doors": []},
            Vntyp_Shape="rectangular",
        )

        admin = _admin_user()

        async def run_concurrent_updates():
            task_a = update_venue_type(10, payload_a, current_user=admin, db=db_a)
            task_b = update_venue_type(20, payload_b, current_user=admin, db=db_b)
            return await asyncio.gather(task_a, task_b)

        res_a, res_b = run(run_concurrent_updates())

        assert res_a["Vntyp_ID"] == 10
        assert res_b["Vntyp_ID"] == 20

        # Assert zero cross-talk
        for pa in projs_a:
            assert pa.Proj_CustomDimensions["width"] == 20.0
            assert pa.Proj_CustomDimensions["doors"][0]["id"] == "da"

        for pb in projs_b:
            assert pb.Proj_CustomDimensions["width"] == 50.0
            assert pb.Proj_CustomDimensions["doors"][0]["id"] == "db"

    def test_snapshot_deep_copy_independence(self):
        """Mutating a snapshotted project's dictionary must not mutate other projects or template."""
        vt = SimpleNamespace(
            Vntyp_ID=1,
            Vntyp_Name="Standard Hall",
            Vntyp_Dimensions={"width": 20.0, "height": 15.0},
            Vntyp_StructuralData={
                "boundary": {"kind": "rectangular"},
                "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2}],
            },
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=100,
        )

        snap1 = snapshot_template_geometry(vt)
        snap2 = snapshot_template_geometry(vt)

        # Mutate snap1
        snap1["doors"].append({"id": "d_extra"})
        snap1["width"] = 999.0

        # Verify snap2 remains completely unaffected
        assert len(snap2["doors"]) == 1
        assert snap2["width"] == 20.0
        # Verify venue_type remains completely unaffected
        assert len(vt.Vntyp_StructuralData["doors"]) == 1
        assert vt.Vntyp_Dimensions["width"] == 20.0
