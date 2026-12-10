"""Regression tests for KB source documents, checklist PDF/scoping, stale signatures, and Auto-Arrange."""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from httpx import ASGITransport, AsyncClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.auth.middleware import get_current_user  # noqa: E402
from app.canvas import router as canvas_router  # noqa: E402
from app.compliance import router as compliance_router  # noqa: E402
from app.kb import router as kb_router  # noqa: E402
from app.kb.checklist_pdf import build_checklist_pdf  # noqa: E402
from app.main import app  # noqa: E402
from app.realtime import layout_signature  # noqa: E402
from app.simulation.router import _is_run_stale  # noqa: E402
from database import get_db  # noqa: E402


def test_ra9514_source_pdf_endpoint_serves_valid_pdf():
    async def exercise():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.get("/kb/source-documents/ra-9514")
            assert res.status_code == 200
            assert res.headers["content-type"].startswith("application/pdf")
            assert res.content.startswith(b"%PDF-")
            assert len(res.content) > 100_000

    asyncio.run(exercise())


def test_resolve_source_url_and_rule_response_use_bundled_pdf():
    official_bfp_url = "https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/"
    assert kb_router.resolve_source_url(None) == official_bfp_url
    assert kb_router.resolve_source_url("/kb/source-documents/ra-9514") == official_bfp_url
    assert kb_router.resolve_source_url(
        "https://bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf"
    ) == official_bfp_url
    assert kb_router.resolve_source_url("https://example.com/custom.pdf") == "https://example.com/custom.pdf"

    fake_rule = SimpleNamespace(
        Frcode_ID=1,
        Frcode_Category="Egress",
        Frcode_Section="RA 9514 § 10.2.5.2",
        Frcode_Title="Minimum Exit Width",
        Frcode_Metric="Exit_Width_Min",
        Frcode_OccupancyClass=None,
        Frcode_Value=0.915,
        Frcode_Unit="meters",
        Frcode_Operator=">=",
        Frcode_Description="Clear exit width",
        Frcode_ComplianceLevel="mandatory",
        Frcode_Version=1,
        Frcode_IsActive=True,
        Frcode_UpdatedAt=None,
    )
    res = compliance_router._rule_to_response(fake_rule)
    assert res["Frcode_SourceUrl"] == official_bfp_url


def test_checklist_pdf_contains_valid_header_and_stage_data():
    stages = [
        {
            "CmpG_ID": 1,
            "CmpG_Stage": "Stage 1 — Occupancy Classification",
            "CmpG_Description": "Classify the hall before running layout audits.",
            "CmpG_Status": "progress",
            "items": [
                {
                    "CmpI_ID": 10,
                    "CmpG_ID": 1,
                    "CmpI_Text": "Confirm occupant load factor",
                    "CmpI_Done": True,
                    "CmpI_Detail": "Select A-1 or A-2 in Constraint Analysis.",
                    "CmpI_Owner": "Planner",
                    "FrcA_Title": "Occupant Load",
                },
                {
                    "CmpI_ID": 11,
                    "CmpG_ID": 1,
                    "CmpI_Text": "Verify physical door clear widths",
                    "CmpI_Done": False,
                    "CmpI_Detail": None,
                    "CmpI_Owner": "Venue engineer",
                    "FrcA_Title": "Minimum Exit Width",
                },
            ],
        }
    ]
    pdf_bytes = build_checklist_pdf(
        stages,
        project={"name": "Summit Gala", "venue": "Grand Ballroom", "event_date": "2026-11-30"},
    )
    assert pdf_bytes.startswith(b"%PDF-")
    assert len(pdf_bytes) > 1500


def test_per_project_guidelines_isolate_done_flags(monkeypatch):
    progress_by_proj = {101: {10: True}, 202: {}}
    stage_row = SimpleNamespace(
        CmpG_ID=1,
        CmpG_Stage="Stage 1",
        CmpG_Description="Prep",
        CmpG_Order=1,
        items=[
            SimpleNamespace(
                CmpI_ID=10,
                CmpG_ID=1,
                CmpI_Text="Confirm occupancy",
                CmpI_Done=True,  # Legacy global column should be ignored!
                CmpI_Order=1,
                CmpI_Detail=None,
                CmpI_Owner="Planner",
                FrcA_ID=1,
                article=SimpleNamespace(FrcA_Title="Rule 1"),
            )
        ],
    )

    class FakeScalars:
        def __init__(self, items):
            self._items = items

        def all(self):
            return self._items

    class FakeResult:
        def __init__(self, items):
            self._items = items

        def scalars(self):
            return FakeScalars(self._items)

    class FakeDB:
        def __init__(self):
            self.proj_id = None

        async def execute(self, stmt):
            text = str(stmt)
            if "projectguidelineitem" in text:
                rows = [
                    SimpleNamespace(CmpI_ID=cid, PrjGI_Done=done)
                    for cid, done in progress_by_proj[self.proj_id].items()
                ]
                return FakeResult(rows)
            return FakeResult([stage_row])

    fake_db = FakeDB()
    fake_user = SimpleNamespace(User_ID=7)

    async def fake_owned(proj_id, user_id, db):
        fake_db.proj_id = proj_id
        return SimpleNamespace(Proj_ID=proj_id, Proj_Name=f"Project {proj_id}", Proj_VenueName=None, Proj_EventDate=None)

    monkeypatch.setattr(kb_router, "get_owned_project", fake_owned)

    stages_101 = asyncio.run(kb_router.list_guidelines(proj_id=101, current_user=fake_user, db=fake_db))
    stages_202 = asyncio.run(kb_router.list_guidelines(proj_id=202, current_user=fake_user, db=fake_db))

    assert stages_101[0].items[0].CmpI_Done is True
    assert stages_101[0].CmpG_Status == "complete"
    assert stages_202[0].items[0].CmpI_Done is False
    assert stages_202[0].CmpG_Status == "todo"


def test_is_run_stale_does_not_trip_on_custom_simulation_occupancy():
    current_inputs = {
        "width": 20.0,
        "height": 15.0,
        "doors": [],
        "windows": [],
        "columns": [],
        "partitions": [],
        "boundary": {"kind": "rectangular"},
        "occupancy": 120,  # Project.Proj_Occupancy
        "placements": [{"id": 1, "x": 4.0, "y": 4.0, "w": 1.5, "h": 1.5, "rotation": 0}],
    }
    # v2 stores signature hashed with Project.Proj_Occupancy even if run simulated 250 people
    v2_sig = layout_signature({**current_inputs, "occupancy": 120})
    assert _is_run_stale({"layout_signature": v2_sig, "layout_signature_version": 2}, current_inputs) is False

    # Legacy v1 payloads hashed Sim_Occupancy (requested_occupancy=250)
    v1_sig = layout_signature({**current_inputs, "occupancy": 250})
    assert _is_run_stale(
        {"layout_signature": v1_sig, "layout_signature_version": 1, "metrics": {"requested_occupancy": 250}},
        current_inputs,
    ) is False

    # Real placement edit MUST still mark the run stale
    edited_inputs = {
        **current_inputs,
        "placements": [{"id": 1, "x": 8.0, "y": 4.0, "w": 1.5, "h": 1.5, "rotation": 0}],
    }
    assert _is_run_stale({"layout_signature": v2_sig, "layout_signature_version": 2}, edited_inputs) is True


def test_auto_arrange_apply_preserves_non_furniture_category_and_dimensions(monkeypatch):
    captured = {}
    inputs = {
        "width": 20,
        "height": 15,
        "doors": [],
        "rules": {},
        "occupancy": 0,
        "placements": [
            {
                "id": 1,
                "asset_id": 9,
                "x": 3.0,
                "y": 3.0,
                "w": 0.6,
                "h": 0.6,
                "rotation": 0,
                "label": "Fire Ext. 1",
                "name": "Fire Extinguisher",
                "category": "Safety Equipment",
            }
        ],
    }
    row = SimpleNamespace(
        AsstP_ID=1,
        Proj_ID=14,
        Asset_ID=9,
        AsstP_X=3.0,
        AsstP_Y=3.0,
        AsstP_Rotation=0,
        AsstP_Width=None,
        AsstP_Height=None,
        AsstP_Label="Fire Ext. 1",
        AsstP_UpdatedAt=None,
    )
    db = SimpleNamespace(rollback=AsyncMock(), flush=AsyncMock(), refresh=AsyncMock(), commit=AsyncMock())

    async def fake_calc(mode, proj_id, calc_inputs, **_kwargs):
        captured["placements"] = calc_inputs["placements"]
        return {"score": 100, "status": "pass", "max_occupant_load": 100, "checks": []}

    monkeypatch.setattr(canvas_router, "get_owned_project", AsyncMock())
    monkeypatch.setattr(compliance_router, "_load_engine_inputs", AsyncMock(return_value=inputs))
    monkeypatch.setattr(canvas_router, "_lock_current_canvas", AsyncMock(return_value={1: row}))
    monkeypatch.setattr(canvas_router, "run_layout_calculation", fake_calc)

    res = asyncio.run(
        canvas_router.auto_arrange(
            14,
            current_user=SimpleNamespace(User_ID=1),
            db=db,
            generate=False,
            preview=False,
            apply=True,
            body={"placements": [{"AsstP_ID": 1, "AsstP_X": 5.5, "AsstP_Y": 4.2}]},
        )
    )
    assert res["applied"] is True
    assert captured["placements"][0]["category"] == "Safety Equipment"
    assert captured["placements"][0]["name"] == "Fire Extinguisher"
    assert captured["placements"][0]["w"] == 0.6
    assert captured["placements"][0]["h"] == 0.6
    assert captured["placements"][0]["x"] == 5.5
    assert captured["placements"][0]["y"] == 4.2
