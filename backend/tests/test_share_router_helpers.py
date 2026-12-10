"""Share router shaping helpers.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_share_router_helpers.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.share.router import passcode_change_detail  # noqa: E402


def test_authenticated_owner_can_generate_a_draft_without_a_database_write():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from types import SimpleNamespace
    from app.auth.middleware import get_current_user
    from app.share.router import router
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(User_ID=1)
    with TestClient(app) as client:
        first = client.post('/share/passcode')
        second = client.post('/share/passcode')
    assert first.status_code == 200
    assert len(first.json()['passcode']) == 8
    assert first.json()['passcode'] != second.json()['passcode']


def test_count_tables_matches_names_case_insensitively():
    from app.share.router import count_tables

    placements = [
        {"name": "Round Table (6-seater)"},
        {"name": "Rect Table (8-seater)"},
        {"name": "Stage"},
        {"name": None},
    ]
    assert count_tables(placements) == 2


def test_declared_seats_sums_parsed_rules():
    from app.share.router import declared_seats

    rows = [
        ('{"seats": 6}', "Round Table (6-seater)"),
        ('{"seats": 8, "seat_radius": 0.3}', "Rect Table (8-seater)"),
        (None, "Barrier"),
    ]
    assert declared_seats(rows) == 14


def test_adding_a_passcode_reads_as_added():
    assert passcode_change_detail(False, True) == "Passcode added"


def test_replacing_a_passcode_reads_as_changed():
    assert passcode_change_detail(True, True) == "Passcode changed"


def test_removing_a_passcode_names_the_consequence():
    detail = passcode_change_detail(True, False)
    assert "removed" in detail
    assert "open to anyone" in detail


def test_no_op_update_says_so():
    assert passcode_change_detail(False, False).startswith("Passcode unchanged")


def test_get_response_brief_handles_none_client_behind_proxy(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from app.share import router as share_router
    from app.share.security import hash_passcode

    link = SimpleNamespace(
        Shrlk_ID=1,
        Proj_ID=9,
        Far_ID=None,
        Shrlk_Token="tok-123",
        Shrlk_PasscodeHash=hash_passcode("123456"),
        Shrlk_IsActive=True,
    )

    async def fake_active(_token, _db):
        return link

    async def fake_build(_link, _db):
        return {"venue": {"project_name": "Hall"}, "layout": {"placements": []}}

    monkeypatch.setattr(share_router, "_active_link", fake_active)
    monkeypatch.setattr(share_router, "_build_brief", fake_build)

    req = SimpleNamespace(client=None, headers={})
    res = asyncio.run(
        share_router.get_response_brief(
            "tok-123",
            share_router.ShareUnlock(passcode="123456"),
            req,
            db=None,
        )
    )
    assert res["venue"]["project_name"] == "Hall"


def test_build_brief_handles_null_architecture_and_corrupt_report_payload(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from app.share import router as share_router

    project = SimpleNamespace(
        Proj_ID=9,
        Proj_Name="Gala",
        Proj_VenueName="Main Hall",
        Proj_Occupancy=100,
        Proj_OccupancyClass="A-2",
        Proj_OccupancyClassConfirmed=True,
        Proj_EventDate=None,
        Proj_SafetyScore=88.0,
        Proj_LastCheckedAt=None,
    )
    link = SimpleNamespace(Shrlk_ID=1, Proj_ID=9, Far_ID=77)
    far = SimpleNamespace(
        Far_ID=77,
        Sim_ID=55,
        Far_Payload="not-a-dict",
        Far_Bottleneck=None,
        Far_GeneratedAt=None,
        Far_CrowdReachPercent=90.0,
        Far_MaxCrowdCount=50,
        Far_NearestExitDist=4.2,
    )

    async def fake_inputs(_pid, _db):
        return {
            "project": project,
            "width": 20.0,
            "height": 15.0,
            "doors": [{"id": "d1", "type": "exit", "width": 1.2, "wall": "north", "x": 10, "y": 0}],
            "windows": [],
            "columns": [],
            "partitions": [],
            "boundary": {"architecture": None},
            "placements": [],
            "rules": {"Exit_Width_Min": {"value": 0.91}, "Occupant_Load_Factor": {"value": 1.4}},
        }

    def failing_evaluate(_pid, _inputs):
        raise RuntimeError("transient engine failure")

    class _Result:
        def __init__(self, scalar=None, items=None):
            self._scalar = scalar
            self._items = items or []

        def scalar_one_or_none(self):
            return self._scalar

        def scalars(self):
            return SimpleNamespace(all=lambda: self._items)

        def all(self):
            return self._items

    class _FakeDB:
        def __init__(self):
            self.idx = 0

        async def execute(self, _stmt):
            self.idx += 1
            if self.idx == 1:
                return _Result(scalar=far)  # FlowAnalyticsReport
            if self.idx == 2:
                return _Result(scalar=SimpleNamespace(Sim_EventPhase="Evacuation"))  # SimulationRun
            return _Result()  # legend, artwork, violations

    monkeypatch.setattr(share_router, "_load_engine_inputs", fake_inputs)
    monkeypatch.setattr(share_router, "evaluate_layout", failing_evaluate)
    monkeypatch.setattr(share_router, "load_run_payload", lambda *_a: (_ for _ in ()).throw(ValueError("corrupt")))

    brief = asyncio.run(share_router._build_brief(link, _FakeDB()))
    assert brief["venue"]["project_name"] == "Gala"
    assert brief["density"] is None
    assert brief["egress_route"] is None
    assert brief["evacuation"]["has_simulation"] is True


def test_rule_value_reads_orm_fire_code_rule_objects():
    """_rule_value must read Frcode_Value from ORM FireCodeRule objects, not only dicts."""
    from types import SimpleNamespace
    from app.share import router as share_router

    assert share_router._rule_value(SimpleNamespace(Frcode_Value=0.915), 0.91) == 0.915
    assert share_router._rule_value(SimpleNamespace(Frcode_Value=0.65), None) == 0.65
    assert share_router._rule_value({"value": 1.12}, None) == 1.12
    assert share_router._rule_value(None, 0.915) == 0.915
