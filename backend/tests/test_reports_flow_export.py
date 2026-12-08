"""Flow analytics export contents: CSV parity + PDF generation + limitations.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_reports_flow_export.py -v
"""

import csv
import io
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.simulation.flow_export import (  # noqa: E402
    build_flow_csv,
    build_flow_pdf,
    flow_limitations,
    flow_meta,
)


def make_payload(**overrides):
    payload = {
        "phase": "Circulation & Activity",
        "engine": "builtin-sfm",
        "config": {
            "speed_multiplier": 1.0,
            "zone_distribution": {"food": 60, "comfort": 20, "exit": 20},
            "spawn_points": [[1, 1], [2, 2]],
        },
        "metrics": {
            "agent_count": 100,
            "requested_occupancy": 100,
            "spawn_failed_count": 0,
            "ejected_count": 0,
            "seat_capacity": 80,
            "unseated_count": 20,
            "seated_static_count": 30,
            "participant_count": 70,
            "occupant_load": 100,
            "crowd_reach_percent": 87.5,
            "avg_time_to_zone": 42.3,
            "max_crowd_count": 25,
            "nearest_exit_dist": 6.4,
            "rset": 95.2,
            "aset": 182.0,
            "aset_model": "placeholder-linear-area",
            "sim_seconds": 300.0,
        },
        "heatmap": {
            "grid": [0, 0.5, 1.0, 0, 0.25, 0],
            "gx": 3,
            "gy": 2,
            "cell": 1.0,
            "max": 1.0,
        },
        "per_minute": [
            {"t": 0, "active": 70, "seated": 30, "zones": {"food": 40}},
            {"t": 60, "active": 55, "seated": 30, "zones": {"food": 30}},
        ],
        "bottleneck": {"cell": [1.0, 0.5], "count": 25, "zone": "food", "step": 120},
    }
    payload.update(overrides)
    return payload


def make_run():
    return SimpleNamespace(Sim_ID=7, Proj_ID=2, Sim_EventPhase="Circulation & Activity",
                           Sim_RunAt=datetime(2026, 5, 1, 10, 0, tzinfo=timezone.utc))


def make_project():
    return SimpleNamespace(Proj_Name="Gala Night", Proj_VenueName="Grand Ballroom")


def make_layout():
    return {
        "geometry": {
            "width": 20.0,
            "height": 15.0,
            "doors": [
                {"id": "d1", "wall": "bottom", "position": 5.0, "width": 1.2,
                 "type": "entrance", "hinge": "left", "swing": "inward"},
            ],
            "windows": [{"id": "w1", "wall": "left", "position": 3.0, "width": 1.5}],
            "columns": [{"id": "c1", "x": 6.0, "y": 6.0, "width": 0.6, "height": 0.6}],
            "boundary": {"kind": "rectangular"},
        },
        "placements": [
            {"x": 2.0, "y": 2.0, "w": 1.8, "h": 1.8, "rotation": 30,
             "label": "Round Table", "name": "Round Table (6-seater)",
             "artwork_key": "round-table", "artwork_image": None, "color": "#C7946F"},
        ],
    }


def test_exports_retain_calibration_and_all_repeat_trial_outcomes():
    from app.simulation.execution import execute
    inputs = {"width": 20, "height": 15, "occupancy": 3, "placements": [],
              "doors": [{"wall": "right", "position": 7.5, "width": 2, "type": "exit"}]}
    config = {"phase": "Evacuation", "zone_distribution": {"exit": 100}, "seed": 42,
              "trial_count": 3, "speed_std_mps": .15, "personal_space_scale": 1.2,
              "desired_speed_mps": 1.3, "calibration_source": "observations",
              "calibration_notes": "=source <observed> & measured\n" + "Long observation note " * 15}
    payload = {**execute(inputs, config), "config": config}
    rows = list(csv.reader(io.StringIO(build_flow_csv(payload, 7).decode())))
    assert ["Seed", "42"] in rows
    assert ["Trials requested", "3"] in rows
    assert any(row[0] == "Observation source and notes" and row[1].startswith("'=source") for row in rows)
    assert [row[1] for row in rows if row and row[0] in ("1", "2", "3")] == ["42", "43", "44"]
    pdf = build_flow_pdf(payload, make_run(), make_project(), layout=make_layout())
    assert pdf.startswith(b"%PDF")


def test_build_flow_csv_keeps_metric_rows():
    rows = list(csv.reader(io.StringIO(build_flow_csv(make_payload(), 7).decode("utf-8"))))
    flat = ["|".join(r) for r in rows]
    assert rows[0] == ["VenFlo Heat Map Report"]
    assert "Run ID|7" in flat
    assert "RSET (s)|" in flat
    assert "ASET (s)|" in flat
    assert "ASET Model|not-modelled" in flat
    assert "Run Integrity|unverified" in flat
    assert "Time (s)|Walking Crowd|Seated|Food|Booth|Stage|Comfort|Registration|Exit" in flat
    assert "Zone Distribution (%)|Value" in flat


def test_flow_exports_include_zone_crowd_time_shares():
    payload = make_payload(
        zone_shares={
            "food": {
                "share_pct": 55.0, "avg_count": 6.2, "peak_count": 18,
                "peak_t": 120.0, "source": "asset", "default_position": False,
            },
            "exit": {
                "share_pct": 15.0, "avg_count": 1.4, "peak_count": 7,
                "peak_t": 300.0, "source": "doors", "default_position": False,
            },
        },
        circulation_share_pct=30.0,
        share_basis="walking-crowd-time",
    )
    rows = list(csv.reader(io.StringIO(build_flow_csv(payload, 7).decode("utf-8"))))
    flat = ["|".join(row) for row in rows]
    assert ("Zone Crowd-Time Shares|Share %|Average walking|Peak walking|"
            "Peak time (s)|Source|Default position") in flat
    assert "food|55.0|6.2|18|120.0|asset|no" in flat
    assert "Circulation / in transit|30.0|||||" in flat
    assert "Share basis|walking-crowd-time" in flat
    assert build_flow_pdf(payload, make_run(), make_project()).startswith(b"%PDF")


def test_arrival_exports_keep_outside_people_and_correct_denominator():
    payload = make_payload(phase="Arrival & Settling", arrival={
        "requested": 201, "admitted": 43, "seated": 21, "standing": 22,
        "settling": 0, "waiting_to_enter": 158, "lost": 0, "without_standing_target": 0})
    payload["metrics"].update(requested_occupancy=201, agent_count=43, participant_count=43,
                              spawn_failed_count=158, reached_count=43, reach_denominator=201,
                              crowd_reach_percent=21.39)
    payload["per_minute"][-1]["arrival"] = payload["arrival"]
    rows = list(csv.reader(io.StringIO(build_flow_csv(payload, 7).decode())))
    assert ["Arrival - admitted", "43"] in rows
    assert ["Arrival - seated", "21"] in rows
    assert ["Arrival - standing at destination", "22"] in rows
    assert ["Arrival - waiting to enter", "158"] in rows
    assert ["Destination completion denominator (requested people)", "201"] in rows
    assert ["Requested arrivals reaching destination (%)", "21.39"] in rows
    assert ["60", "43", "21", "22", "0", "158"] in rows
    assert build_flow_pdf(payload, make_run(), make_project()).startswith(b"%PDF")


def test_build_flow_csv_guards_formula_values():
    payload = make_payload(phase="=CMD()",
                           config={"speed_multiplier": 1.0, "zone_distribution": {"=A1": 100}})
    text = build_flow_csv(payload, 7).decode("utf-8")
    assert "'=CMD()" in text
    assert "'=A1" in text


def test_build_flow_pdf_generates_bytes():
    pdf = build_flow_pdf(make_payload(), make_run(), make_project())
    assert pdf.startswith(b"%PDF")
    assert len(pdf) > 1000


def test_build_flow_pdf_is_titled_heat_map():
    pdf = build_flow_pdf(make_payload(), make_run(), make_project())
    # The document title travels uncompressed in the PDF info dictionary.
    assert b"Heat Map - Gala Night" in pdf
    assert b"Flow Analytics" not in pdf


def test_build_flow_pdf_draws_the_full_canvas_with_a_layout():
    pdf = build_flow_pdf(make_payload(), make_run(), make_project(), layout=make_layout())
    assert pdf.startswith(b"%PDF")
    assert len(pdf) > 4000


def test_build_flow_pdf_ignores_an_empty_layout():
    pdf = build_flow_pdf(make_payload(), make_run(), make_project(),
                         layout={"geometry": {}, "placements": []})
    assert pdf.startswith(b"%PDF")


def test_build_flow_pdf_survives_missing_payload_sections():
    pdf = build_flow_pdf({}, make_run(), make_project())
    assert pdf.startswith(b"%PDF")


def test_flow_meta_preserves_missing_values():
    meta = flow_meta({}, make_run())
    assert meta["sim_id"] == 7
    assert meta["phase"] == "Circulation & Activity"
    assert meta["agent_count"] is None
    assert meta["rset"] is None


def test_flow_limitations_report_integrity_problems():
    payload = make_payload()
    payload["metrics"].update({"requested_occupancy": 480, "agent_count": 100,
                               "ejected_count": 3, "spawn_failed_count": 2})
    lines = flow_limitations(payload)
    assert any("Only 100 of 480" in line for line in lines)
    assert any("lost to the venue geometry" in line for line in lines)
    assert any("could not be placed" in line for line in lines)
    assert any("placeholder-linear-area" in line for line in lines)


def test_flow_limitations_silent_on_clean_run():
    assert flow_limitations({"metrics": {"agent_count": 100, "requested_occupancy": 100}}) == []


def test_flow_limitations_report_zone_fallback_shares():
    payload = make_payload(zone_sources={"food": "fallback", "booth": "none",
                                         "stage": "none"})
    lines = flow_limitations(payload)
    assert any("No food asset placed" in line for line in lines)


def test_flow_limitations_skip_fallback_zones_with_zero_share():
    payload = make_payload(zone_sources={"food": "asset", "booth": "fallback",
                                         "stage": "fallback"})
    lines = flow_limitations(payload)
    assert not any("booth" in line for line in lines)
    assert not any("stage" in line for line in lines)


def test_build_flow_pdf_escapes_xml_characters():
    payload = make_payload(
        bottleneck={"zone": "A & B <North>", "count": 12},
        metrics={"agent_count": 50, "requested_occupancy": 60},
    )
    run = SimpleNamespace(
        Sim_ID=11,
        Sim_EventPhase="Circulation & Activity",
        Sim_SpeedMultiplier=1.0,
        Sim_RunAt=None,
        Sim_ZoneDistribution={},
    )
    project = SimpleNamespace(
        Proj_Name="Gala & Expo <2026>",
        Proj_VenueName="Hall A & B",
    )
    pdf_bytes = build_flow_pdf(payload, run, project)
    assert pdf_bytes.startswith(b"%PDF")
