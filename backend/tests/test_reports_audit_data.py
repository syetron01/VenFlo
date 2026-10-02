"""Compliance audit assembly: shared by the streamed BFP export and the frozen
Compliance Audit report.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_reports_audit_data.py -v
"""

import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.compliance.audit import assemble_audit_data, summarize_audit_meta  # noqa: E402


def rule(rule_id, value, section):
    return SimpleNamespace(Frcode_ID=rule_id, Frcode_Value=value, Frcode_Section=section)


def make_project():
    return SimpleNamespace(
        Proj_Name="Gala Night",
        Proj_VenueName="Grand Ballroom",
        Proj_EventDate=None,
        Proj_Version=4,
    )


def make_inputs():
    return {
        "width": 20.0,
        "height": 15.0,
        "rules": {
            "Exit_Width_Min": rule(1, 0.91, "RA 9514 RIRR 2019 Sec. 7.2.2"),
            "Occupant_Load_Factor": rule(2, 0.65, "RA 9514 RIRR 2019 Sec. 7.1"),
        },
        "doors": [
            {"type": "exit", "wall": "south", "width": 1.2},
            {"type": "window", "wall": "east", "width": 2.0},
        ],
    }


def make_summary():
    return {
        "score": 85,
        "occupant_load": 320,
        "occupancy_class": "A-1",
        "checks": [
            {"rule_id": "fr4", "title": "Occupant Load Factor", "status": "pass", "detail": "ok"},
            {"rule_id": "fr6", "title": "Extinguisher Placement", "status": "warn",
             "detail": "not evaluated"},
        ],
        "geometry_source": "custom",
        "geometry_limitations": ["door positions estimated"],
    }


def make_violations():
    return [{
        "Frcode_ID": 1,
        "Vltn_Severity": "critical",
        "Vltn_Description": "Exit width below minimum",
        "Vltn_X": 1.5,
        "Vltn_Y": 2.5,
    }]


def test_assemble_audit_data_shapes_pdf_payload():
    pdf_data, meta = assemble_audit_data(
        make_project(), make_inputs(), make_violations(), make_summary(), None
    )
    assert pdf_data["project"]["name"] == "Gala Night"
    assert pdf_data["summary"]["max_occupant_load"] == int(20 * 15 / 0.65)
    assert len(pdf_data["exits"]) == 1
    assert pdf_data["exits"][0]["type"] == "exit"
    assert pdf_data["violations"][0]["citation"] == "RA 9514 RIRR 2019 Sec. 7.2.2"
    assert pdf_data["rule_count"] == 2
    assert meta["project_version"] == 4
    assert meta["critical"] == 1
    assert meta["warning"] == 0
    assert meta["geometry_source"] == "custom"


def test_summarize_audit_meta_separates_unverified_checks():
    meta = summarize_audit_meta(make_project(), make_summary(), [])
    assert meta["unverified"] == [{
        "rule_id": "fr6",
        "title": "Extinguisher Placement",
        "detail": "not evaluated",
    }]
    assert meta["score"] == 85
    assert meta["evaluated_at"]


def test_summarize_audit_meta_preserves_missing_measurements():
    summary = {"checks": [], "score": None, "occupant_load": None,
               "occupancy_class": None, "geometry_source": None,
               "geometry_limitations": None}
    meta = summarize_audit_meta(make_project(), summary, [])
    assert meta["score"] is None
    assert meta["occupant_load"] is None
    assert meta["unverified"] == []
