"""Layout chat stays useful when Gemini is unavailable."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.compliance.layout_answers import layout_fact_reply


def layout():
    return {"width": 20, "height": 15, "boundary": {"kind": "rectangular"},
            "doors": [{"id": "D1", "type": "exit", "wall": "left", "width": 1.2}],
            "placements": [{"name": "Rectangular Table (8-seater)", "label": "Table A", "x": 2, "y": 4, "w": 2.4, "h": 0.9},
                           {"name": "Rectangular Table (8-seater)", "label": "Table B", "x": 6, "y": 4, "w": 2.4, "h": 0.9}]}


def test_room_dimensions_use_saved_geometry():
    answer, measurements = layout_fact_reply("How big is this venue?", layout())
    assert "20 × 15 m" in answer and "300 m²" in answer
    assert measurements


def test_irregular_room_does_not_claim_bounding_box_is_usable_area():
    inputs = layout()
    inputs["boundary"] = {"kind": "polygon"}
    answer, _ = layout_fact_reply("What is the floor area?", inputs)
    assert "bounding box" in answer and "300 m²" not in answer


def test_counts_and_locations_are_answered_from_placements():
    assert "2 × Rectangular Table" in layout_fact_reply("How many tables are there?", layout())[0]
    assert "x=2, y=4" in layout_fact_reply("Where is Table A?", layout())[0]
    assert "Table B" not in layout_fact_reply("Where is Table A?", layout())[0]
    assert "2.4 × 0.9 m" in layout_fact_reply("What are the table dimensions?", layout())[0]


def test_saved_exits_are_distinct_from_required_exits():
    assert "1 designated exit" in layout_fact_reply("How many exits are there?", layout())[0]
    assert layout_fact_reply("How many exits are required?", layout()) is None
    assert layout_fact_reply("Is this table safe here?", layout()) is None
