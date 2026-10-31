"""Venue Type templates — validation, duplication, resolution and CRUD.

These cover the pure rules the admin editor depends on and the endpoint bodies
with a fake session, following the repo's no-database test style. The safety
property under test: a template's own openings are never replaced by the
generic default, and project custom geometry always takes precedence.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_venue_types.py -v
"""

import asyncio
import re
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.middleware import get_current_user, require_admin  # noqa: E402
from app.canvas.router import (  # noqa: E402
    create_venue_type,
    delete_venue_type,
    duplicate_venue_type,
    preview_venue_structure,
    router,
    update_venue_type,
)
from app.compliance.router import _evaluate  # noqa: E402
from app.models import Project  # noqa: E402
from app.venue_types import (  # noqa: E402
    StructureValidationError,
    VenueTypeValidationError,
    _extract_error_node_id,
    duplicate_payload,
    is_empty_custom_dimensions,
    point_in_polygon,
    resolve_geometry,
    snapshot_template_geometry,
    validate_venue_type,
)



def run(coro):
    return asyncio.run(coro)


RECTANGLE = {"kind": "rectangular"}
POLYGON = {"kind": "polygon", "points": [[0, 0], [20, 0], [20, 15], [0, 15]]}


def structure(**overrides):
    base = {
        "format": 1,
        "boundary": RECTANGLE,
        "doors": [{"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2,
                   "type": "entrance", "hinge": "left", "swing": "inward"}],
        "windows": [{"id": "w1", "wall": "left", "position": 5.0, "width": 1.5}],
        "columns": [],
    }
    base.update(overrides)
    return base


class TestValidation:
    def test_valid_rectangular_template_is_normalized(self):
        name, dims, structure_out, shape, capacity = validate_venue_type(
            "  Conference Hall  ", {"width": "24.5", "height": 18}, structure(),
            "rectangular", "350")
        assert name == "Conference Hall"
        assert dims == {"width": 24.5, "height": 18.0}
        assert shape == "rectangular"
        assert capacity == 350
        assert structure_out["format"] == 2
        assert structure_out["doors"][0]["type"] == "entrance"
        assert structure_out["columns"] == []

    def test_explicitly_empty_openings_survive(self):
        # A template that declares no openings must not be handed the generic
        # two-door default back by the resolver.
        _, _, structure_out, _, _ = validate_venue_type(
            "Empty shell", {"width": 10, "height": 8},
            structure(doors=[], windows=[]), "rectangular", None)
        assert structure_out["doors"] == []
        assert structure_out["windows"] == []

    def test_door_orientation_defaults_and_vertical_hinges(self):
        doors = [
            {"id": "d1", "wall": "top", "position": 5, "width": 1.2, "type": "entrance"},
            {"id": "d2", "wall": "right", "position": 5, "width": 1.2,
             "type": "exit", "hinge": "bottom", "swing": "outward"},
        ]
        _, _, structure_out, _, _ = validate_venue_type(
            "Hall", {"width": 20, "height": 15}, structure(doors=doors),
            "rectangular", None)
        assert structure_out["doors"][0]["hinge"] == "left"
        assert structure_out["doors"][0]["swing"] == "inward"
        assert structure_out["doors"][1]["hinge"] == "bottom"
        assert structure_out["doors"][1]["swing"] == "outward"

    def test_rejects_hinge_from_the_wrong_wall_axis(self):
        doors = [{"id": "d1", "wall": "right", "position": 5, "width": 1.2,
                  "type": "entrance", "hinge": "left"}]
        with pytest.raises(VenueTypeValidationError, match="Hinge"):
            validate_venue_type("Hall", {"width": 20, "height": 15},
                                structure(doors=doors), "rectangular", None)

    def test_name_is_required(self):
        with pytest.raises(VenueTypeValidationError) as exc:
            validate_venue_type("   ", {"width": 10, "height": 8}, {}, "rectangular", None)
        assert exc.value.field == "Vntyp_Name"

    def test_dimensions_must_be_positive(self):
        for dims in ({"width": 0, "height": 8}, {"width": 10}, {"width": -4, "height": 8}):
            with pytest.raises(VenueTypeValidationError) as exc:
                validate_venue_type("Hall", dims, {}, "rectangular", None)
            assert exc.value.field == "Vntyp_Dimensions"

    def test_dimensions_have_an_upper_bound(self):
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Hall", {"width": 600, "height": 8}, {}, "rectangular", None)

    def test_shape_must_be_known(self):
        with pytest.raises(VenueTypeValidationError) as exc:
            validate_venue_type("Hall", {"width": 10, "height": 8}, {}, "circular", None)
        assert exc.value.field == "Vntyp_Shape"

    def test_capacity_must_be_a_positive_whole_number(self):
        for capacity in (0, -5, 2.5, "many"):
            with pytest.raises(VenueTypeValidationError) as exc:
                validate_venue_type("Hall", {"width": 10, "height": 8}, {},
                                    "rectangular", capacity)
            assert exc.value.field == "Vntyp_MaxCapacity"

    def test_opening_must_fit_on_its_wall(self):
        bad = structure(doors=[{"id": "d1", "wall": "bottom", "position": 0.1,
                                "width": 1.2, "type": "entrance"}])
        with pytest.raises(VenueTypeValidationError) as exc:
            validate_venue_type("Hall", {"width": 20, "height": 15}, bad,
                                "rectangular", None)
        assert "fit fully" in str(exc.value)

    def test_opening_wider_than_the_wall_is_rejected(self):
        bad = structure(doors=[{"id": "d1", "wall": "left", "position": 4.0,
                                "width": 30.0, "type": "exit"}])
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Hall", {"width": 20, "height": 8}, bad,
                                "rectangular", None)

    def test_duplicate_element_ids_are_rejected(self):
        bad = structure(doors=[
            {"id": "x", "wall": "bottom", "position": 5, "width": 1.0, "type": "exit"},
            {"id": "x", "wall": "top", "position": 5, "width": 1.0, "type": "exit"},
        ])
        with pytest.raises(VenueTypeValidationError) as exc:
            validate_venue_type("Hall", {"width": 20, "height": 15}, bad,
                                "rectangular", None)
        assert "Duplicate" in str(exc.value)

    def test_column_must_stay_inside_the_room(self):
        bad = structure(columns=[{"id": "c1", "x": 19.8, "y": 2, "width": 1, "height": 1}])
        with pytest.raises(VenueTypeValidationError) as exc:
            validate_venue_type("Hall", {"width": 20, "height": 15}, bad,
                                "rectangular", None)
        assert exc.value.field == "Vntyp_StructuralData"

    def test_irregular_requires_a_polygon(self):
        with pytest.raises(VenueTypeValidationError) as exc:
            validate_venue_type("Hall", {"width": 20, "height": 15},
                                structure(boundary=RECTANGLE), "irregular", None)
        assert "polygon" in str(exc.value)

    def test_rectangular_rejects_a_polygon_boundary(self):
        with pytest.raises(VenueTypeValidationError) as exc:
            validate_venue_type("Hall", {"width": 20, "height": 15},
                                structure(boundary=POLYGON), "rectangular", None)
        assert exc.value.field == "Vntyp_Shape"

    def test_polygon_points_must_stay_inside_the_template(self):
        bad = structure(boundary={"kind": "polygon",
                                  "points": [[0, 0], [30, 0], [30, 15]]})
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Hall", {"width": 20, "height": 15}, bad,
                                "irregular", None)

    def test_polygon_opening_uses_an_edge(self):
        boundary = {"kind": "polygon", "points": [[0, 0], [20, 0], [20, 15], [0, 15]]}
        payload = structure(boundary=boundary,
                            doors=[{"id": "d1", "edge": 0, "position": 10.0,
                                    "width": 1.2, "type": "entrance"}],
                            windows=[{"id": "w1", "edge": 1, "position": 5.0,
                                      "width": 1.5}])
        _, _, structure_out, _, _ = validate_venue_type(
            "Complex", {"width": 20, "height": 15}, payload, "irregular", None)
        assert structure_out["doors"][0]["edge"] == 0
        assert structure_out["windows"][0]["edge"] == 1

    def test_polygon_opening_must_name_a_valid_edge(self):
        boundary = {"kind": "polygon", "points": [[0, 0], [20, 0], [20, 15], [0, 15]]}
        payload = structure(boundary=boundary,
                            doors=[{"id": "d1", "edge": 9, "position": 10.0,
                                    "width": 1.2, "type": "entrance"}])
        with pytest.raises(VenueTypeValidationError):
            validate_venue_type("Complex", {"width": 20, "height": 15}, payload,
                                "irregular", None)


class TestDuplicatePayload:
    def test_copies_every_field_with_a_copy_name(self):
        source = SimpleNamespace(
            Vntyp_Name="Conference Hall",
            Vntyp_Dimensions={"width": 20, "height": 15},
            Vntyp_StructuralData=structure(),
            Vntyp_Shape="rectangular",
            Vntyp_MaxCapacity=300,
        )
        payload = duplicate_payload(source)
        assert payload["Vntyp_Name"] == "Conference Hall (Copy)"
        assert payload["Vntyp_Dimensions"] == {"width": 20, "height": 15}
        assert payload["Vntyp_StructuralData"] == structure()
        assert payload["Vntyp_Shape"] == "rectangular"
        assert payload["Vntyp_MaxCapacity"] == 300
        # Deep copy: editing the clone must not touch the source payload.
        payload["Vntyp_StructuralData"]["doors"][0]["position"] = 1
        assert source.Vntyp_StructuralData["doors"][0]["position"] == 10.0

    def test_copy_name_is_truncated_to_the_column_width(self):
        source = SimpleNamespace(
            Vntyp_Name="x" * 150,
            Vntyp_Dimensions={}, Vntyp_StructuralData={},
            Vntyp_Shape="rectangular", Vntyp_MaxCapacity=None,
        )
        assert len(duplicate_payload(source)["Vntyp_Name"]) == 150


class TestResolveGeometry:
    def test_template_openings_are_used_not_the_generic_default(self):
        venue = SimpleNamespace(
            Vntyp_Dimensions={"width": 30, "height": 20},
            Vntyp_StructuralData=structure(),
            Vntyp_Shape="rectangular",
        )
        project = SimpleNamespace(Proj_CustomDimensions=None, Vntyp_ID=1)
        geometry = resolve_geometry(project, venue)
        assert (geometry["width"], geometry["height"]) == (30.0, 20.0)
        assert geometry["geometry_source"] == "template"
        assert geometry["doors"][0]["id"] == "d1"
        assert geometry["windows"][0]["id"] == "w1"
        assert any("venue template" in line for line in geometry["geometry_limitations"])

    def test_project_custom_geometry_takes_precedence(self):
        venue = SimpleNamespace(
            Vntyp_Dimensions={"width": 30, "height": 20},
            Vntyp_StructuralData=structure(),
            Vntyp_Shape="rectangular",
        )
        project = SimpleNamespace(
            Vntyp_ID=1,
            Proj_CustomDimensions={
                "width": 12, "height": 9,
                "doors": [{"id": "px", "wall": "top", "position": 6,
                           "width": 1.0, "type": "exit"}],
                "windows": [],
            },
        )
        geometry = resolve_geometry(project, venue)
        assert (geometry["width"], geometry["height"]) == (12.0, 9.0)
        assert geometry["geometry_source"] == "project"
        assert [d["id"] for d in geometry["doors"]] == ["px"]
        assert geometry["windows"] == []
        assert not any("venue template" in line for line in geometry["geometry_limitations"])

    def test_an_empty_project_opening_list_still_beats_the_template(self):
        # The planner described a doorless room; do not hand the template's
        # doors back.
        venue = SimpleNamespace(
            Vntyp_Dimensions={"width": 30, "height": 20},
            Vntyp_StructuralData=structure(),
            Vntyp_Shape="rectangular",
        )
        project = SimpleNamespace(
            Vntyp_ID=1,
            Proj_CustomDimensions={"width": 30, "height": 20, "doors": [], "windows": []},
        )
        geometry = resolve_geometry(project, venue)
        assert geometry["doors"] == []
        assert geometry["windows"] == []

    def test_legacy_template_without_structure_keeps_the_default_openings(self):
        venue = SimpleNamespace(Vntyp_Dimensions={"width": 12, "height": 10},
                                Vntyp_StructuralData={}, Vntyp_Shape="rectangular")
        project = SimpleNamespace(Proj_CustomDimensions=None, Vntyp_ID=1)
        geometry = resolve_geometry(project, venue)
        assert (geometry["width"], geometry["height"]) == (12.0, 10.0)
        assert geometry["geometry_source"] == "template"
        assert len(geometry["doors"]) == 2          # generic default, unchanged
        assert len(geometry["windows"]) == 4

    def test_no_template_and_no_custom_is_the_labelled_default_room(self):
        project = SimpleNamespace(Proj_CustomDimensions=None, Vntyp_ID=None)
        geometry = resolve_geometry(project, None)
        assert (geometry["width"], geometry["height"]) == (20.0, 15.0)
        assert geometry["geometry_source"] == "default"
        assert len(geometry["doors"]) == 2
        assert geometry["columns"] == []
        assert geometry["boundary"] == {"kind": "rectangular"}

    def test_columns_resolve_from_custom_then_template(self):
        venue = SimpleNamespace(
            Vntyp_Dimensions={"width": 20, "height": 15},
            Vntyp_StructuralData=structure(columns=[{"id": "c1", "x": 5, "y": 5,
                                                     "width": 0.6, "height": 0.6}]),
            Vntyp_Shape="rectangular",
        )
        project = SimpleNamespace(Proj_CustomDimensions=None, Vntyp_ID=1)
        assert resolve_geometry(project, venue)["columns"][0]["id"] == "c1"

    def test_polygon_openings_get_segments_and_a_limitation(self):
        boundary = {"kind": "polygon",
                    "points": [[0, 0], [20, 0], [20, 15], [0, 15]]}
        venue = SimpleNamespace(
            Vntyp_Dimensions={"width": 20, "height": 15},
            Vntyp_StructuralData=structure(
                boundary=boundary,
                doors=[{"id": "d1", "edge": 0, "position": 10.0,
                        "width": 1.2, "type": "entrance"}]),
            Vntyp_Shape="irregular",
        )
        project = SimpleNamespace(Proj_CustomDimensions=None, Vntyp_ID=1)
        geometry = resolve_geometry(project, venue)
        assert geometry["doors"][0]["segment"] == [9.4, 0.0, 10.6, 0.0]
        assert not any("bounding rectangle" in line for line in geometry["geometry_limitations"])


class TestPointInPolygon:
    def test_inside_and_outside(self):
        square = [[0, 0], [10, 0], [10, 10], [0, 10]]
        assert point_in_polygon(5, 5, square) is True
        assert point_in_polygon(15, 5, square) is False


class _EngineRule:
    def __init__(self, value):
        self.Frcode_Value = value
        self.Frcode_ComplianceLevel = "mandatory"
        self.Frcode_Section = "Test"
        self.Frcode_ID = 5
        self.Frcode_Title = "Travel"


class TestColumnsBlockWalkability:
    """A column in the loader input must bend the travel-distance field."""

    @staticmethod
    def _max_walk(columns):
        inputs = {
            "project": SimpleNamespace(Proj_OccupancyClass="A-1", Proj_Occupancy=50),
            "width": 20.0,
            "height": 15.0,
            "doors": [{"id": "d1", "wall": "bottom", "position": 10.0,
                       "width": 1.2, "type": "entrance"}],
            "rules": {"Travel_Dist_Max": _EngineRule(30.0)},
            "placements": [],
            "columns": columns,
            "occupancy": 50,
        }
        _, summary = _evaluate(1, inputs)
        fr5 = next(c for c in summary["checks"] if c["rule_id"] == "fr5")
        return float(re.search(r"Max walking distance ([\d.]+)m", fr5["detail"]).group(1))

    def test_a_column_forces_a_longer_walk(self):
        plain = self._max_walk([])
        blocked = self._max_walk([
            {"id": "c1", "x": 5.0, "y": 0.0, "width": 0.5, "height": 14.0},
        ])
        assert blocked > plain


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


class FakeDB:
    def __init__(self, row=None, projects=None):
        self.row = row
        self.projects = projects if projects is not None else []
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
        return FakeResult(self.row)

    def add(self, obj):
        self.added.append(obj)

    async def delete(self, obj):
        self.deleted.append(obj)

    async def commit(self):
        self.committed = True

    async def refresh(self, obj):
        if getattr(obj, "Vntyp_ID", None) is None:
            obj.Vntyp_ID = 7
        obj.Vntyp_LastModified = None



def payload(**overrides):
    base = {
        "Vntyp_Name": "Conference Hall",
        "Vntyp_Dimensions": {"width": 24, "height": 18},
        "Vntyp_StructuralData": structure(),
        "Vntyp_Shape": "rectangular",
        "Vntyp_MaxCapacity": 300,
    }
    base.update(overrides)
    return SimpleNamespace(**base)


def venue_row(**overrides):
    base = {
        "Vntyp_ID": 3,
        "Vntyp_Name": "Old Hall",
        "Vntyp_Dimensions": {"width": 10, "height": 8},
        "Vntyp_StructuralData": {},
        "Vntyp_Shape": "rectangular",
        "Vntyp_MaxCapacity": 50,
        "Vntyp_CreatedBy": 1,
        "Vntyp_LastModified": None,
    }
    base.update(overrides)
    return SimpleNamespace(**base)


class TestEndpoints:
    def test_create_awaits_and_returns_the_server_row(self):
        db = FakeDB()
        user = SimpleNamespace(User_ID=1)
        out = run(create_venue_type(payload(), current_user=user, db=db))
        assert db.committed
        assert len(db.added) == 1
        assert out["Vntyp_ID"] == 7                  # real id from refresh
        assert out["Vntyp_StructuralData"]["doors"][0]["id"] == "d1"
        assert out["Vntyp_Dimensions"] == {"width": 24.0, "height": 18.0}

    def test_create_rejects_invalid_payload_with_422(self):
        db = FakeDB()
        user = SimpleNamespace(User_ID=1)
        with pytest.raises(HTTPException) as exc:
            run(create_venue_type(payload(Vntyp_Dimensions={"width": 0, "height": 8}),
                                  current_user=user, db=db))
        assert exc.value.status_code == 422
        assert not db.added

    def test_update_preserves_every_field(self):
        row = venue_row()
        db = FakeDB(row=row)
        user = SimpleNamespace(User_ID=1)
        out = run(update_venue_type(3, payload(), current_user=user, db=db))
        assert row.Vntyp_Name == "Conference Hall"
        assert row.Vntyp_Dimensions == {"width": 24.0, "height": 18.0}
        assert row.Vntyp_StructuralData["windows"][0]["id"] == "w1"
        assert row.Vntyp_Shape == "rectangular"
        assert row.Vntyp_MaxCapacity == 300
        assert out["Vntyp_ID"] == 3

    def test_update_missing_row_is_404(self):
        db = FakeDB(row=None)
        with pytest.raises(HTTPException) as exc:
            run(update_venue_type(99, payload(),
                                  current_user=SimpleNamespace(User_ID=1), db=db))
        assert exc.value.status_code == 404

    def test_duplicate_copies_all_fields_under_a_new_id(self):
        row = venue_row(Vntyp_StructuralData=structure(), Vntyp_Shape="irregular",
                        Vntyp_Dimensions={"width": 20, "height": 15},
                        Vntyp_MaxCapacity=120)
        db = FakeDB(row=row)
        out = run(duplicate_venue_type(3, current_user=SimpleNamespace(User_ID=1), db=db))
        assert len(db.added) == 1
        clone = db.added[0]
        assert clone.Vntyp_ID == 7
        assert clone.Vntyp_Name == "Old Hall (Copy)"
        assert clone.Vntyp_Dimensions == {"width": 20, "height": 15}
        assert clone.Vntyp_StructuralData == structure()
        assert clone.Vntyp_Shape == "irregular"
        assert clone.Vntyp_MaxCapacity == 120
        assert out["Vntyp_ID"] == 7

    def test_duplicate_missing_row_is_404(self):
        db = FakeDB(row=None)
        with pytest.raises(HTTPException) as exc:
            run(duplicate_venue_type(99, current_user=SimpleNamespace(User_ID=1), db=db))
        assert exc.value.status_code == 404

    def test_delete_removes_the_row(self):
        row = venue_row()
        db = FakeDB(row=row)
        run(delete_venue_type(3, current_user=SimpleNamespace(User_ID=1), db=db))
        assert db.deleted == [row]
        assert db.committed


class TestAdminStructurePreviewAndIsolation:
    """Milestone M3: Admin Venue Template Structure Preview & Project Isolation Guard."""

    @staticmethod
    def _admin_user():
        return SimpleNamespace(User_ID=1, User_Type="admin", User_Role="admin")

    @staticmethod
    def _planner_user():
        return SimpleNamespace(User_ID=2, User_Type="planner", User_Role="planner")

    def test_preview_valid_geometry_returns_format_3_with_spaces(self):
        body = {
            "width": 20.0,
            "height": 15.0,
            "boundary": {"kind": "rectangular"},
            "doors": [
                {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance", "hinge": "left", "swing": "inward"}
            ],
            "windows": [{"id": "w1", "wall": "left", "position": 5.0, "width": 1.5}],
            "columns": [{"id": "c1", "x": 5.0, "y": 5.0, "width": 0.6, "height": 0.6}],
        }
        out = run(preview_venue_structure(body, current_user=self._admin_user()))
        assert out["format"] == 3
        assert out["width"] == 20.0
        assert out["height"] == 15.0
        assert "boundary" in out
        assert "doors" in out and len(out["doors"]) > 0
        assert "windows" in out
        assert "columns" in out
        assert "partitions" in out
        assert "spaces" in out and isinstance(out["spaces"], list)

    def test_preview_with_floorplan_graph_returns_spaces(self):
        graph = {
            "version": 3,
            "nodes": [
                {"id": "n1", "x": 0.0, "y": 0.0},
                {"id": "n2", "x": 20.0, "y": 0.0},
                {"id": "n3", "x": 20.0, "y": 15.0},
                {"id": "n4", "x": 0.0, "y": 15.0},
            ],
            "walls": [
                {"id": "w1", "start": "n1", "end": "n2", "thickness": 0.2},
                {"id": "w2", "start": "n2", "end": "n3", "thickness": 0.2},
                {"id": "w3", "start": "n3", "end": "n4", "thickness": 0.2},
                {"id": "w4", "start": "n4", "end": "n1", "thickness": 0.2},
            ],
            "spaces": [
                {"id": "s1", "name": "Grand Ballroom", "seed": [10.0, 7.5], "use": "event", "active": True}
            ],

            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#ffffff",
        }

        body = {"width": 20.0, "height": 15.0, "floorplan": graph}
        out = run(preview_venue_structure(body, current_user=self._admin_user()))
        assert out["format"] == 3
        assert len(out["spaces"]) == 1
        assert out["spaces"][0]["name"] == "Grand Ballroom"
        assert out["spaces"][0]["area"] > 0

    def test_preview_rejects_negative_or_zero_dimensions(self):
        for bad_w, bad_h in [(-5.0, 15.0), (20.0, 0.0), (0.0, 0.0), (-1.0, -1.0)]:
            body = {"width": bad_w, "height": bad_h}
            with pytest.raises(StructureValidationError) as exc:
                run(preview_venue_structure(body, current_user=self._admin_user()))
            assert exc.value.status_code == 422

    def test_preview_rejects_missing_or_non_numeric_dimensions(self):
        for bad_body in [{"width": None, "height": 15.0}, {"width": "bad", "height": 15.0}, {}]:
            with pytest.raises(StructureValidationError) as exc:
                run(preview_venue_structure(bad_body, current_user=self._admin_user()))
            assert exc.value.status_code == 422

    def test_preview_rejects_dimensions_exceeding_max(self):
        body = {"width": 600.0, "height": 15.0}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=self._admin_user()))
        assert exc.value.status_code == 422

    def test_preview_rejects_asset_placements_and_furniture(self):
        for forbidden_key in ("placements", "asset_placements", "AssetPlacement", "furniture", "stage_placements", "booths"):
            body = {
                "width": 20.0,
                "height": 15.0,
                forbidden_key: [{"id": 1, "name": "Chair"}],
            }
            with pytest.raises(StructureValidationError) as exc:
                run(preview_venue_structure(body, current_user=self._admin_user()))
            assert exc.value.status_code == 422
            assert "Pure structural template scope violation" in exc.value.detail
            assert forbidden_key in exc.value.detail

    def test_preview_invalid_wall_graph_extracts_error_node_id(self):
        graph = {
            "version": 3,
            "nodes": [{"id": "n1", "x": 0.0, "y": 0.0}],
            "walls": [
                {"id": "w99", "start": "n1", "end": "n_missing", "thickness": 0.2}
            ],
            "spaces": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#ffffff",
        }

        body = {"width": 20.0, "height": 15.0, "floorplan": graph}
        with pytest.raises(StructureValidationError) as exc:
            run(preview_venue_structure(body, current_user=self._admin_user()))
        assert exc.value.status_code == 422
        assert exc.value.error_node_id == "w99"

    def test_require_admin_guard_authorization(self):
        planner = self._planner_user()
        with pytest.raises(HTTPException) as exc:
            run(require_admin(planner))
        assert exc.value.status_code == 403
        assert "Admin access required" in exc.value.detail

        admin = self._admin_user()
        res = run(require_admin(admin))
        assert res == admin

        role_admin = SimpleNamespace(User_ID=3, User_Type="planner", User_Role="admin")
        res_role = run(require_admin(role_admin))
        assert res_role == role_admin

    def test_update_snapshots_projects_with_null_and_empty_custom_dimensions(self):
        vt = venue_row(
            Vntyp_ID=3,
            Vntyp_Dimensions={"width": 20, "height": 15},
            Vntyp_StructuralData=structure(),
        )
        p1 = SimpleNamespace(Proj_ID=101, Vntyp_ID=3, Proj_CustomDimensions=None)
        p2 = SimpleNamespace(Proj_ID=102, Vntyp_ID=3, Proj_CustomDimensions={})
        p3_existing_custom = {"width": 99.0, "height": 88.0, "doors": [{"id": "custom_d"}]}
        p3 = SimpleNamespace(Proj_ID=103, Vntyp_ID=3, Proj_CustomDimensions=p3_existing_custom)
        p4_other_venue = SimpleNamespace(Proj_ID=104, Vntyp_ID=99, Proj_CustomDimensions=None)

        db = FakeDB(row=vt, projects=[p1, p2, p3])
        admin = self._admin_user()

        new_payload = payload(
            Vntyp_Name="Renovated Pavilion",
            Vntyp_Dimensions={"width": 40, "height": 30},
            Vntyp_StructuralData=structure(doors=[]),
            Vntyp_MaxCapacity=800,
        )
        out = run(update_venue_type(3, new_payload, current_user=admin, db=db))

        assert db.committed is True
        assert len(db.added) == 0  # In-place update: no duplicate records created
        assert out["Vntyp_ID"] == 3
        assert vt.Vntyp_Name == "Renovated Pavilion"
        assert vt.Vntyp_Dimensions == {"width": 40.0, "height": 30.0}

        # p1 (previously None) received pre-edit snapshot (20x15m, d1 door)
        assert p1.Proj_CustomDimensions is not None
        assert p1.Proj_CustomDimensions["width"] == 20.0
        assert p1.Proj_CustomDimensions["height"] == 15.0
        assert p1.Proj_CustomDimensions["doors"][0]["id"] == "d1"

        # p2 (previously {}) received pre-edit snapshot
        assert p2.Proj_CustomDimensions is not None
        assert p2.Proj_CustomDimensions["width"] == 20.0
        assert p2.Proj_CustomDimensions["height"] == 15.0

        # p3 (previously had custom dimensions) was NOT mutated
        assert p3.Proj_CustomDimensions == p3_existing_custom
        assert p3.Proj_CustomDimensions["width"] == 99.0

        # p4 (different venue) remains None
        assert p4_other_venue.Proj_CustomDimensions is None

    def test_http_client_preview_endpoint(self):
        from app.main import app as main_app

        client = TestClient(main_app)

        # 1. Non-admin gets 403 Forbidden
        main_app.dependency_overrides[get_current_user] = lambda: self._planner_user()
        resp = client.post("/canvas/venue-types/structure/preview", json={"width": 20.0, "height": 15.0})
        assert resp.status_code == 403

        # 2. Admin gets 200 OK with Format 3 structure and spaces list
        main_app.dependency_overrides[get_current_user] = lambda: self._admin_user()
        valid_body = {
            "width": 20.0,
            "height": 15.0,
            "boundary": {"kind": "rectangular"},
            "doors": [
                {"id": "d1", "wall": "bottom", "position": 10.0, "width": 1.2, "type": "entrance", "hinge": "left", "swing": "inward"}
            ],
            "windows": [{"id": "w1", "wall": "left", "position": 5.0, "width": 1.5}],
            "columns": [],
        }
        resp = client.post("/canvas/venue-types/structure/preview", json=valid_body)
        assert resp.status_code == 200
        data = resp.json()
        assert data["format"] == 3
        assert data["width"] == 20.0
        assert data["height"] == 15.0
        assert "spaces" in data
        assert isinstance(data["spaces"], list)

        # 3. Payload with asset placements returns 422
        resp = client.post("/canvas/venue-types/structure/preview", json={
            "width": 20.0,
            "height": 15.0,
            "placements": [{"asset_id": 1, "x": 5.0, "y": 5.0}],
        })
        assert resp.status_code == 422
        assert "Pure structural template scope violation" in resp.json()["detail"]

        # 4. Payload with invalid wall returns 422 with error_node_id
        bad_graph = {
            "version": 3,
            "nodes": [{"id": "n1", "x": 0.0, "y": 0.0}],
            "walls": [{"id": "w_faulty", "start": "n1", "end": "n_missing", "thickness": 0.2}],
            "spaces": [],
            "features": [],
            "groups": [],
            "dimensions": [],
            "floor_color": "#ffffff",
        }

        resp = client.post("/canvas/venue-types/structure/preview", json={
            "width": 20.0,
            "height": 15.0,
            "floorplan": bad_graph,
        })
        assert resp.status_code == 422
        body_json = resp.json()
        assert "error_node_id" in body_json
        assert body_json["error_node_id"] == "w_faulty"

        main_app.dependency_overrides.clear()
