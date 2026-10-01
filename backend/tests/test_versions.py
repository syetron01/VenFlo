"""Project version snapshots: payload, diff phrases, CSV.

Pure builders only — the DB writers are exercised by the live integration
pass, in the same DB-free style as the rest of the suite.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_versions.py -v
"""

import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.versions import (  # noqa: E402
    build_snapshot,
    compose_changes,
    diff_snapshots,
    next_version_number,
    project_has_layout,
    status_from_violations,
    versions_to_csv,
)


def project(**overrides):
    base = dict(Proj_ID=1, Proj_Name="Tech Summit", Owner_ID=9,
                Vntyp_ID=None, Proj_CustomDimensions=None,
                Proj_OccupancyClass="A-1")
    base.update(overrides)
    return SimpleNamespace(**base)


def placement(pid, x=1.0, y=2.0, rotation=0, asset_id=5):
    return {
        "id": pid, "asset_id": asset_id, "x": x, "y": y, "w": 1.5, "h": 1.5,
        "rotation": rotation, "label": f"Table {pid}",
        "category": "Furniture & Seating", "name": "Round Table",
    }


def inputs(**overrides):
    base = dict(
        project=project(), width=18.0, height=12.0,
        doors=[{"id": "d1", "wall": "bottom", "position": 9.0, "width": 1.2,
                "type": "entrance"}],
        windows=[{"id": "w1", "wall": "left", "position": 3.0, "width": 1.5}],
        placements=[placement(1)], occupancy=100, rules={},
    )
    base.update(overrides)
    return base


def summary(score=85, occ_class="A-1"):
    return {"score": score, "occupancy_class": occ_class}


class TestBuildSnapshot:
    def test_freezes_geometry_and_placements(self):
        snap = build_snapshot(project(Vntyp_ID=4), inputs(), summary(), "warning")
        assert snap["format"] == 1
        assert snap["geometry"]["width"] == 18.0
        assert snap["geometry"]["venue_type_id"] == 4
        assert snap["geometry"]["doors"][0]["id"] == "d1"
        assert snap["placements"] == [{
            "id": 1, "asset_id": 5, "x": 1.0, "y": 2.0, "rotation": 0.0,
            "width": 1.5, "height": 1.5, "label": "Table 1",
        }]
        assert snap["occupancy"] == 100
        assert snap["safety_score"] == 85
        assert snap["status"] == "warning"
        assert snap["evaluated_at"]

    def test_missing_summary_stores_null_score(self):
        snap = build_snapshot(project(), inputs(), None, None)
        assert snap["safety_score"] is None
        assert snap["status"] is None
        assert snap["occupancy_class"] == "A-1"   # falls back to the project row


class TestStatusFromViolations:
    def test_critical_is_violation(self):
        assert status_from_violations([{"Vltn_Severity": "critical"}]) == "violation"

    def test_warnings_only_is_warning(self):
        assert status_from_violations([{"Vltn_Severity": "warning"}]) == "warning"

    def test_clean_is_safe(self):
        assert status_from_violations([]) == "safe"


class TestDiffSnapshots:
    def test_first_version_describes_the_baseline(self):
        snap = build_snapshot(project(), inputs(), summary(), "safe")
        assert diff_snapshots(None, snap) == ["Initial layout · 1 asset · 18×12 m"]

    def test_identical_snapshots_produce_no_phrases(self):
        snap = build_snapshot(project(), inputs(), summary(), "safe")
        assert diff_snapshots(snap, snap) == []

    def test_counts_added_and_moved(self):
        before = build_snapshot(project(), inputs(), summary(), "safe")
        after = build_snapshot(project(), inputs(
            placements=[placement(1, x=5.0), placement(2)]), summary(), "safe")
        phrases = diff_snapshots(before, after)
        assert "added 1 asset" in phrases
        assert "moved 1 asset" in phrases

    def test_removed_assets_are_reported(self):
        before = build_snapshot(project(), inputs(
            placements=[placement(1), placement(2)]), summary(), "safe")
        after = build_snapshot(project(), inputs(placements=[placement(1)]), summary(), "safe")
        assert diff_snapshots(before, after) == ["removed 1 asset"]

    def test_room_resize_is_reported(self):
        before = build_snapshot(project(), inputs(), summary(), "safe")
        after = build_snapshot(project(), inputs(width=20.0), summary(), "safe")
        assert "resized room 18×12 → 20×12 m" in diff_snapshots(before, after)

    def test_door_width_change_is_reported(self):
        before = build_snapshot(project(), inputs(), summary(), "safe")
        after = build_snapshot(project(), inputs(doors=[
            {"id": "d1", "wall": "bottom", "position": 9.0, "width": 0.9,
             "type": "entrance"}]), summary(), "safe")
        assert "narrowed door 1.2 → 0.9 m" in diff_snapshots(before, after)

    def test_added_window_is_reported(self):
        before = build_snapshot(project(), inputs(windows=[]), summary(), "safe")
        after = build_snapshot(project(), inputs(), summary(), "safe")
        assert "added 1 window" in diff_snapshots(before, after)

    def test_occupancy_and_class_changes_are_reported(self):
        before = build_snapshot(project(), inputs(), summary(), "safe")
        after = build_snapshot(
            project(Proj_OccupancyClass="A-2"),
            inputs(occupancy=120),
            summary(occ_class="A-2"), "safe")
        phrases = diff_snapshots(before, after)
        assert "expected guests 100 → 120" in phrases
        assert "occupancy classification A-1 → A-2" in phrases

    def test_venue_template_change_is_reported(self):
        before = build_snapshot(project(Vntyp_ID=4), inputs(), summary(), "safe")
        after = build_snapshot(project(Vntyp_ID=7), inputs(), summary(), "safe")
        assert "venue template changed" in diff_snapshots(before, after)


class TestComposeChanges:
    def test_joins_phrases_with_middots(self):
        assert compose_changes(["added 1 asset", "moved 2 assets"]) == \
            "added 1 asset · moved 2 assets"

    def test_note_is_appended(self):
        assert compose_changes(["added 1 asset"], "  widened the aisle  ") == \
            "added 1 asset — Note: widened the aisle"

    def test_empty_diff_still_reads(self):
        assert compose_changes([], None) == "No layout changes"

    def test_empty_diff_with_note_keeps_the_note(self):
        assert compose_changes([], "checked before the client walkthrough") == \
            "No layout changes — Note: checked before the client walkthrough"


class TestNextVersionNumber:
    def test_first_version_is_v1(self):
        # A project's first snapshot — written at creation — is v1.
        assert next_version_number([]) == 1

    def test_later_saves_increment_by_one(self):
        assert next_version_number([1]) == 2
        assert next_version_number([1, 2]) == 3

    def test_numbering_does_not_depend_on_row_order(self):
        assert next_version_number([3, 1, 2]) == 4


class TestProjectHasLayout:
    def test_custom_dimensions_count(self):
        assert project_has_layout(
            project(Proj_CustomDimensions={"width": 18, "height": 12}), []) is True

    def test_venue_template_counts(self):
        assert project_has_layout(project(Vntyp_ID=4), []) is True

    def test_placement_counts(self):
        assert project_has_layout(project(), [placement(1)]) is True

    def test_empty_project_has_nothing_to_save(self):
        assert project_has_layout(project(), []) is False

    def test_json_string_dimensions_are_parsed(self):
        assert project_has_layout(
            project(Proj_CustomDimensions='{"width": 18, "height": 12}'), []) is True


class TestCsv:
    def _version(self, number=1, created=None, accuracy=None, safety=85,
                 optimization=None, changes="Initial layout"):
        from datetime import datetime, timezone
        return SimpleNamespace(
            ProjV_Version=number,
            ProjV_CreatedAt=created or datetime(2026, 10, 1, 12, 0, tzinfo=timezone.utc),
            ProjV_LayoutAccuracy=accuracy,
            ProjV_SafetyCompliance=safety,
            ProjV_Optimization=optimization,
            ProjV_Changes=changes,
        )

    def test_header_matches_the_mobile_export(self):
        lines = versions_to_csv([]).strip().splitlines()
        assert lines[0] == "Version,Date,Layout accuracy,Safety compliance,Optimization,Changes"

    def test_nulls_are_blank_not_zero(self):
        row = versions_to_csv([self._version()]).strip().splitlines()[1]
        assert row == "1,2026-10-01,,85,,Initial layout"

    def test_commas_in_changes_are_quoted(self):
        row = versions_to_csv([self._version(changes="Moved 2, added 1")]).strip().splitlines()[1]
        assert '"Moved 2, added 1"' in row

    def test_changes_with_formula_prefix_are_escaped(self):
        row = versions_to_csv([self._version(changes="=HYPERLINK(1)")]).strip().splitlines()[1]
        assert "'=HYPERLINK(1)" in row
