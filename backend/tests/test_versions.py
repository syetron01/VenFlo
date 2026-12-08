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
    custom_dimensions_from_snapshot,
    diff_snapshots,
    next_version_number,
    project_has_layout,
    restore_version,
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
    def _version(self, number=1, created=None, safety=85, changes="Initial layout"):
        from datetime import datetime, timezone
        return SimpleNamespace(
            ProjV_Version=number,
            ProjV_CreatedAt=created or datetime(2026, 10, 1, 12, 0, tzinfo=timezone.utc),
            ProjV_SafetyCompliance=safety,
            ProjV_Changes=changes,
        )

    def test_header_is_version_date_compliance_changes(self):
        lines = versions_to_csv([]).strip().splitlines()
        assert lines[0] == "Version,Date,Compliance,Changes"

    def test_nulls_are_blank_not_zero(self):
        row = versions_to_csv([self._version(safety=None)]).strip().splitlines()[1]
        assert row == "1,2026-10-01,,Initial layout"

    def test_commas_in_changes_are_quoted(self):
        row = versions_to_csv([self._version(changes="Moved 2, added 1")]).strip().splitlines()[1]
        assert '"Moved 2, added 1"' in row

    def test_changes_with_formula_prefix_are_escaped(self):
        row = versions_to_csv([self._version(changes="=HYPERLINK(1)")]).strip().splitlines()[1]
        assert "'=HYPERLINK(1)" in row


class TestCustomDimensionsFromSnapshot:
    def test_rebuilds_geometry_and_preserves_underlay(self):
        snap = build_snapshot(project(Vntyp_ID=4), inputs(), summary(), "safe")
        existing = {"underlay": {"url": "plan.png", "opacity": 0.5}, "floorplan": {"rooms": []}}
        custom = custom_dimensions_from_snapshot(snap, existing)
        assert custom["width"] == 18.0
        assert custom["height"] == 12.0
        assert custom["doors"][0]["id"] == "d1"
        assert custom["underlay"] == {"url": "plan.png", "opacity": 0.5}
        # Stale floorplan from existing must not leak when snapshot has none
        assert "floorplan" not in custom

    def test_includes_floorplan_when_present_in_snapshot(self):
        snap = build_snapshot(project(), inputs(floorplan={"rooms": [{"id": "r1"}]}), summary(), "safe")
        custom = custom_dimensions_from_snapshot(snap)
        assert custom["floorplan"] == {"rooms": [{"id": "r1"}]}


class TestRestoreVersion:
    def _fake_db(self, target_row, latest_row, valid_asset_ids=None, venue_type=None):
        """Minimal async SQLAlchemy session double for restore_version."""
        calls = []
        added = []
        valid_ids = list(valid_asset_ids or [])

        class _Result:
            def __init__(self, scalar=None, scalars_list=None):
                self._scalar = scalar
                self._scalars_list = scalars_list or []

            def scalar_one_or_none(self):
                return self._scalar

            def scalars(self):
                class _S:
                    def __init__(self, items):
                        self._items = items

                    def all(self):
                        return self._items
                return _S(self._scalars_list)

        class _FakeDB:
            def __init__(self):
                self.committed = False
                self.flushed = False
                self.added = added
                self.calls = calls

            async def execute(self, stmt):
                calls.append(stmt)
                idx = len(calls)
                if idx == 1:
                    return _Result()  # project row lock
                if idx == 2:
                    return _Result(scalar=target_row)  # target version lookup
                if idx == 3:
                    return _Result(scalar=latest_row)  # latest version lookup
                if idx == 4 and valid_ids is not None and len(str(stmt)) > 0 and "SELECT" in str(stmt).upper():
                    return _Result(scalars_list=valid_ids)  # valid assets check
                return _Result()  # delete placements

            async def get(self, model, pk):
                return venue_type

            def add(self, obj):
                added.append(obj)

            async def flush(self):
                self.flushed = True

            async def commit(self):
                self.committed = True

            async def refresh(self, obj):
                return obj

        return _FakeDB()

    def test_restores_geometry_placements_and_creates_new_version(self, monkeypatch):
        import asyncio
        from app.compliance import router as compliance_router
        from app.models import AssetPlacement, ProjectVersion

        snap = build_snapshot(
            project(Vntyp_ID=4),
            inputs(width=22.0, height=14.0, occupancy=150, placements=[placement(1, x=3.5, y=4.5, rotation=90, asset_id=5)]),
            summary(score=92, occ_class="A-2"),
            "safe",
        )
        target_row = SimpleNamespace(ProjV_Version=2, ProjV_Snapshot=snap)
        latest_row = SimpleNamespace(ProjV_Version=4, ProjV_Snapshot=snap)
        proj = project(Proj_Version=4, Proj_Occupancy=80, Proj_OccupancyClass="A-1", Vntyp_ID=None)
        db = self._fake_db(target_row, latest_row, valid_asset_ids=[5], venue_type=SimpleNamespace(Vntyp_ID=4))

        applied = {}

        async def fake_load(pid, _db):
            return inputs(project=proj, width=22.0, height=14.0, occupancy=150, placements=[placement(10, x=3.5, y=4.5, rotation=90, asset_id=5)])

        def fake_eval(pid, _inputs):
            return [], {"score": 92, "occupancy_class": "A-2"}

        async def fake_apply(pid, viols, summ, _db):
            applied["score"] = summ["score"]

        monkeypatch.setattr(compliance_router, "load_engine_inputs", fake_load)
        monkeypatch.setattr(compliance_router, "evaluate_layout", fake_eval)
        monkeypatch.setattr(compliance_router, "apply_check_state", fake_apply)

        row = asyncio.run(restore_version(proj, 2, db, actor_id=9))

        assert db.committed is True
        assert db.flushed is True
        assert proj.Proj_Version == 5
        assert proj.Proj_Occupancy == 150
        assert proj.Proj_OccupancyClass == "A-2"
        assert proj.Vntyp_ID == 4
        assert proj.Proj_CustomDimensions["width"] == 22.0
        assert applied["score"] == 92
        assert isinstance(row, ProjectVersion)
        assert row.ProjV_Version == 5
        assert row.ProjV_Changes == "Restored from v2"
        assert row.ProjV_SafetyCompliance == 92
        restored_placements = [o for o in db.added if isinstance(o, AssetPlacement)]
        assert len(restored_placements) == 1
        assert restored_placements[0].Asset_ID == 5
        assert restored_placements[0].AsstP_X == 3.5
        assert restored_placements[0].AsstP_Rotation == 90

    def test_missing_version_raises_404(self):
        import asyncio
        import pytest
        from fastapi import HTTPException

        proj = project(Proj_Version=2)
        db = self._fake_db(target_row=None, latest_row=None)
        with pytest.raises(HTTPException) as exc:
            asyncio.run(restore_version(proj, 99, db, actor_id=9))
        assert exc.value.status_code == 404

    def test_version_without_snapshot_raises_422(self):
        import asyncio
        import pytest
        from fastapi import HTTPException

        proj = project(Proj_Version=2)
        db = self._fake_db(target_row=SimpleNamespace(ProjV_Version=1, ProjV_Snapshot=None), latest_row=None)
        with pytest.raises(HTTPException) as exc:
            asyncio.run(restore_version(proj, 1, db, actor_id=9))
        assert exc.value.status_code == 422


class TestComplianceVersionHistory:
    def _fake_db(self, existing_rows):
        rows = list(existing_rows)

        class _Result:
            def __init__(self, row):
                self._row = row

            def scalar_one_or_none(self):
                return self._row

        class _FakeDB:
            def __init__(self):
                self.added = []
                self.committed = False
                self.calls = 0

            async def execute(self, stmt):
                self.calls += 1
                if "with_for_update" in str(stmt).lower() or self.calls == 1 and "projectversion" not in str(stmt).lower():
                    return _Result(None)
                ordered = sorted(rows, key=lambda r: r.ProjV_Version, reverse=True)
                return _Result(ordered[0] if ordered else None)

            def add(self, obj):
                rows.append(obj)
                self.added.append(obj)

            async def flush(self):
                pass

            async def commit(self):
                self.committed = True

            async def refresh(self, obj):
                return obj

        return _FakeDB(), rows

    def test_ensure_initial_version_backfills_v1_when_missing(self, monkeypatch):
        import asyncio
        from app.compliance import router as compliance_router
        from app.models import ProjectVersion
        from app.versions import ensure_initial_version

        proj = project(Proj_ID=12, Proj_Version=1, Proj_SafetyScore=88.0)

        async def fake_inputs(_pid, _db):
            return {
                "project": proj,
                "width": 20.0,
                "height": 15.0,
                "doors": [],
                "windows": [],
                "occupancy": 100,
                "occupancy_class": "A-2",
                "placements": [],
            }

        monkeypatch.setattr(compliance_router, "load_engine_inputs", fake_inputs)
        db, _ = self._fake_db([])
        row = asyncio.run(ensure_initial_version(proj, db))
        assert isinstance(row, ProjectVersion)
        assert row.ProjV_Version == 1
        assert row.ProjV_SafetyCompliance == 88.0
        assert db.committed is True

    def test_record_compliance_version_updates_v1_then_creates_v2_on_change(self, monkeypatch):
        import asyncio
        from app.compliance import router as compliance_router
        from app.models import ProjectVersion
        from app.versions import record_compliance_version

        proj = project(Proj_ID=15, Proj_Version=1, Proj_SafetyScore=None)
        v1 = ProjectVersion(
            Proj_ID=15,
            ProjV_Version=1,
            ProjV_SafetyCompliance=None,
            ProjV_Changes="Project created",
            ProjV_Snapshot=build_snapshot(proj, {
                "project": proj, "width": 20.0, "height": 15.0,
                "doors": [], "windows": [], "occupancy": 100, "placements": [],
            }, None, None),
        )

        async def fake_inputs(_pid, _db):
            return {
                "project": proj, "width": 20.0, "height": 15.0,
                "doors": [], "windows": [], "occupancy": 100,
                "occupancy_class": "A-2", "placements": [],
            }

        monkeypatch.setattr(compliance_router, "load_engine_inputs", fake_inputs)
        db, rows = self._fake_db([v1])

        # First compliance check populates v1 instead of leaving v1 unmeasured.
        asyncio.run(record_compliance_version(
            proj,
            [{"Vltn_Severity": "warning"}],
            {"score": 82.0, "status": "warning"},
            db,
        ))
        assert len(rows) == 1
        assert v1.ProjV_SafetyCompliance == 82.0
        assert "Compliance check (82%, 1 finding)" in v1.ProjV_Changes

        # Second check with identical layout and score stays idempotent.
        asyncio.run(record_compliance_version(
            proj,
            [{"Vltn_Severity": "warning"}],
            {"score": 82.0, "status": "warning"},
            db,
        ))
        assert len(rows) == 1

        # Third check with a new score creates v2.
        v2 = asyncio.run(record_compliance_version(
            proj,
            [],
            {"score": 100.0, "status": "safe"},
            db,
        ))
        assert len(rows) == 2
        assert v2.ProjV_Version == 2
        assert v2.ProjV_SafetyCompliance == 100.0
        assert proj.Proj_Version == 2


def test_diff_snapshots_handles_legacy_snapshot_without_geometry_dimensions():
    legacy_prev = {"geometry": {}, "placements": [], "occupancy": 50}
    current = {
        "geometry": {"width": 20.0, "height": 15.0, "doors": [], "windows": []},
        "placements": [],
        "occupancy": 100,
    }
    changes = diff_snapshots(legacy_prev, current)
    assert any("expected guests 50" in c for c in changes)
