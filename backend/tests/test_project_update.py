"""Project detail updates: which fields the API accepts and what is audited.

Renaming and re-venuing a project is an identity change, not a layout change.
These tests pin the update contract down without a database, in the same
stand-in style as test_occupancy_class.py.
"""

import sys
from datetime import date
from pathlib import Path

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.occupancy import DEFAULT_OCCUPANCY_CLASS  # noqa: E402
from app.projects.router import FIELD_LABELS, apply_project_update  # noqa: E402
from app.schemas import ProjectUpdate  # noqa: E402


class _Project:
    """Stand-in for a Project row — the applier only touches these attrs."""

    def __init__(self, **overrides):
        self.Proj_Name = "Tech Summit 2026"
        self.Vntyp_ID = 1
        self.Proj_VenueName = "SMX Function Room 1"
        self.Proj_EventDate = date(2026, 11, 5)
        self.Proj_Status = "active"
        self.Proj_Occupancy = 100
        self.Proj_OccupancyClass = "A-1"
        self.Proj_CustomDimensions = None
        for key, val in overrides.items():
            setattr(self, key, val)


class TestProjectUpdateSchema:
    def test_accepts_venue_type(self):
        # The LayoutEditor has always sent this; the API used to drop it.
        assert ProjectUpdate(Vntyp_ID=3).model_dump(exclude_unset=True) == {"Vntyp_ID": 3}

    def test_venue_type_can_be_cleared_explicitly(self):
        assert ProjectUpdate(Vntyp_ID=None).model_dump(exclude_unset=True) == {"Vntyp_ID": None}

    def test_name_longer_than_the_column_is_rejected(self):
        with pytest.raises(ValidationError):
            ProjectUpdate(Proj_Name="x" * 151)

    def test_blank_name_is_rejected(self):
        with pytest.raises(ValidationError):
            ProjectUpdate(Proj_Name="")

    def test_null_name_is_rejected(self):
        with pytest.raises(ValidationError):
            ProjectUpdate(Proj_Name=None)

    def test_whitespace_only_name_is_rejected(self):
        with pytest.raises(ValidationError):
            ProjectUpdate(Proj_Name="   ")

    def test_name_is_stripped(self):
        assert ProjectUpdate(Proj_Name="  Tech Summit  ").Proj_Name == "Tech Summit"

    def test_venue_name_longer_than_the_column_is_rejected(self):
        with pytest.raises(ValidationError):
            ProjectUpdate(Proj_VenueName="x" * 201)


class TestApplyProjectUpdate:
    def test_rename_is_applied_and_reported(self):
        project = _Project()
        changed = apply_project_update(project, ProjectUpdate(Proj_Name="Tech Summit 2027"))
        assert project.Proj_Name == "Tech Summit 2027"
        assert changed == ["Proj_Name"]

    def test_venue_type_is_applied_and_reported(self):
        project = _Project()
        changed = apply_project_update(project, ProjectUpdate(Vntyp_ID=7))
        assert project.Vntyp_ID == 7
        assert changed == ["Vntyp_ID"]

    def test_clearing_the_venue_type_is_a_change(self):
        project = _Project()
        changed = apply_project_update(project, ProjectUpdate(Vntyp_ID=None))
        assert project.Vntyp_ID is None
        assert changed == ["Vntyp_ID"]

    def test_unchanged_value_is_not_reported(self):
        project = _Project()
        assert apply_project_update(project, ProjectUpdate(Proj_Name="Tech Summit 2026")) == []

    def test_omitted_fields_are_left_alone(self):
        project = _Project()
        apply_project_update(project, ProjectUpdate(Proj_VenueName="Cebu Convention Hall"))
        assert project.Proj_EventDate == date(2026, 11, 5)
        assert project.Vntyp_ID == 1

    def test_every_edited_detail_is_reported_together(self):
        project = _Project()
        changed = apply_project_update(project, ProjectUpdate(
            Proj_Name="Renamed",
            Vntyp_ID=9,
            Proj_VenueName="New Hall",
            Proj_EventDate=date(2027, 1, 15),
        ))
        assert set(changed) == {"Proj_Name", "Vntyp_ID", "Proj_VenueName", "Proj_EventDate"}

    def test_occupancy_class_is_normalized_as_on_create(self):
        project = _Project()
        apply_project_update(project, ProjectUpdate(Proj_OccupancyClass="Mercantile (M)"))
        assert project.Proj_OccupancyClass == DEFAULT_OCCUPANCY_CLASS


class TestFieldLabels:
    def test_geometry_change_invalidates_the_previous_assessment(self):
        project=_Project(Proj_SafetyScore=100,Proj_LastCheckedAt='earlier')
        apply_project_update(project,ProjectUpdate(Proj_CustomDimensions={'width':20,'height':15,'doors':[],'windows':[]}))
        assert project.Proj_SafetyScore is None and project.Proj_LastCheckedAt is None

    def test_every_update_field_has_a_human_label(self):
        # A future ProjectUpdate field without a label would KeyError the audit
        # writer at runtime; fail here instead.
        for field in ProjectUpdate.model_fields:
            assert field in FIELD_LABELS
