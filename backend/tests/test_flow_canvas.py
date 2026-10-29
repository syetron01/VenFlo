"""Exported heat-map canvas: artwork resolution, fallbacks and geometry.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_flow_canvas.py -v
"""

import base64
import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from reportlab.graphics import shapes  # noqa: E402
from reportlab.lib import colors  # noqa: E402

from app.artwork import ARTWORK_KEYS  # noqa: E402
from app.simulation.flow_canvas import (_catalog, flow_snapshot_drawing,  # noqa: E402
                                        layout_from_inputs, _add_placements, _artwork_node)


def make_geometry(**overrides):
    geometry = {
        "width": 20.0,
        "height": 15.0,
        "doors": [
            {"id": "d1", "wall": "bottom", "position": 5.0, "width": 1.2,
             "type": "entrance", "hinge": "left", "swing": "inward"},
            {"id": "d2", "wall": "top", "position": 15.0, "width": 0.91,
             "type": "exit", "hinge": "left", "swing": "outward"},
        ],
        "windows": [
            {"id": "w1", "wall": "left", "position": 3.0, "width": 1.5},
        ],
        "columns": [
            {"id": "c1", "x": 6.0, "y": 6.0, "width": 0.6, "height": 0.6},
        ],
        "boundary": {"kind": "rectangular"},
    }
    geometry.update(overrides)
    return geometry


def test_structural_floor_export_uses_white_default_and_custom_color():
    from app.simulation.flow_canvas import _add_architecture
    architecture={'spaces':[{'polygon':{'type':'Polygon','coordinates':[[[0,0],[5,0],[5,4],[0,4],[0,0]]]}}]}
    drawing=shapes.Drawing(100,100)
    _add_architecture(drawing,architecture,lambda x:x,lambda y:y,1,background=True)
    assert drawing.contents[0].fillColor==colors.white
    drawing=shapes.Drawing(100,100);architecture['floor_color']='#D8E4F0'
    _add_architecture(drawing,architecture,lambda x:x,lambda y:y,1,background=True)
    assert drawing.contents[0].fillColor==colors.HexColor('#D8E4F0')


def make_placements():
    return [
        {"x": 2.0, "y": 2.0, "w": 1.8, "h": 1.8, "rotation": 0,
         "label": "Round Table", "name": "Round Table (6-seater)",
         "artwork_key": "round-table", "artwork_image": None, "color": "#C7946F"},
        {"x": 9.0, "y": 2.0, "w": 1.2, "h": 1.2, "rotation": 45,
         "label": "Mystery", "name": "Mystery Asset",
         "artwork_key": None, "artwork_image": None, "color": "#446688"},
    ]


def make_heatmap():
    grid = [0.25] * 20 + [1.0] * 20
    return {"grid": grid, "gx": 20, "gy": 2, "cell": 1.0, "max": 1.0}


def tiny_png_uri():
    from PIL import Image

    buffer = io.BytesIO()
    Image.new("RGBA", (32, 32), (200, 30, 30, 255)).save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def walk(node):
    yield node
    for child in getattr(node, "contents", None) or []:
        yield from walk(child)


def fill_colors(drawing):
    return {str(getattr(node, "fillColor", None)) for node in walk(drawing)}


def test_catalog_covers_every_artwork_key():
    by_key, by_name = _catalog()
    assert set(ARTWORK_KEYS) <= set(by_key)
    assert "round table (6-seater)" in by_name


def test_snapshot_draws_the_full_canvas():
    drawing = flow_snapshot_drawing(
        make_geometry(), make_placements(),
        heatmap=make_heatmap(), bottleneck={"cell": [6.5, 6.5], "count": 9, "zone": "food"})
    assert isinstance(drawing, shapes.Drawing)
    # Walls, door symbols, windows, column, heat cells and dimensions.
    assert sum(1 for _ in walk(drawing)) > 60


def test_snapshot_resolves_catalog_artwork_by_key():
    drawing = flow_snapshot_drawing(make_geometry(), make_placements())
    # The round-table catalog drawing paints this fill; a footprint never does.
    assert str(colors.HexColor("#DFAD84")) in fill_colors(drawing)


def test_snapshot_falls_back_to_a_colored_footprint():
    drawing = flow_snapshot_drawing(make_geometry(), make_placements())
    # The mystery asset keeps the canvas fallback: its Asset_Color footprint.
    expected = str(colors.HexColor("#446688"))
    assert any(isinstance(node, shapes.Polygon)
               and str(getattr(node, "fillColor", None)) == expected
               for node in walk(drawing))


def test_snapshot_embeds_custom_png_artwork():
    placement = {
        "x": 4.0, "y": 11.0, "w": 1.5, "h": 1.0, "rotation": 0,
        "label": "Custom", "name": "Custom", "artwork_key": None,
        "artwork_image": tiny_png_uri(), "color": "#888888",
    }
    drawing = flow_snapshot_drawing(make_geometry(), [placement])
    assert any(isinstance(node, shapes.Image) for node in walk(drawing))


def test_snapshot_survives_broken_artwork():
    placement = {
        "x": 4.0, "y": 11.0, "w": 1.5, "h": 1.0, "rotation": 0,
        "label": "Broken", "name": "Broken", "artwork_key": "not-a-catalog-key",
        "artwork_image": "data:image/png;base64,not-really-a-png",
        "color": "#123456",
    }
    drawing = flow_snapshot_drawing(make_geometry(), [placement])
    assert isinstance(drawing, shapes.Drawing)


def test_snapshot_returns_none_without_a_usable_room():
    assert flow_snapshot_drawing({}) is None
    assert flow_snapshot_drawing({"width": 20.0}) is None
    assert flow_snapshot_drawing({"width": 0, "height": 15.0}) is None


def test_snapshot_draws_a_polygon_boundary():
    boundary = {"kind": "polygon",
                "points": [[2, 1], [18, 1], [18, 8], [12, 8], [12, 14], [2, 14]]}
    geometry = make_geometry(boundary=boundary, doors=[
        {"id": "d1", "edge": 0, "position": 8.0, "width": 1.2, "type": "entrance"},
    ], windows=[{"id": "w1", "edge": 5, "position": 5.0, "width": 1.5}])
    drawing = flow_snapshot_drawing(geometry, make_placements())
    assert isinstance(drawing, shapes.Drawing)


def test_layout_from_inputs_filters_engine_columns():
    inputs = {
        "width": 20.0, "height": 15.0, "doors": [], "windows": [],
        "columns": [{"id": "c1", "x": 1, "y": 1, "width": 0.5, "height": 0.5}],
        "boundary": {"kind": "rectangular"},
        "placements": [
            {"id": 3, "x": 2.0, "y": 2.0, "w": 1.0, "h": 1.0, "rotation": 0,
             "label": "Table", "name": "Round Table", "category": "Furniture",
             "color": "#C7946F", "artwork_key": "round-table", "artwork_image": None},
            {"id": "column-c1", "x": 1.0, "y": 1.0, "w": 0.5, "h": 0.5, "rotation": 0,
             "label": "Structural Column", "name": "Structural Column",
             "category": "Structures", "color": None, "artwork_key": None,
             "artwork_image": None},
        ],
    }
    layout = layout_from_inputs(inputs)
    assert layout["geometry"]["width"] == 20.0
    # Columns are drawn from the geometry, not double-drawn as placements.
    assert [p["name"] for p in layout["placements"]] == ["Round Table"]
    assert layout["placements"][0]["artwork_key"] == "round-table"


def test_artwork_matches_resized_dimensions_on_both_axes():
    artwork = _artwork_node({"artwork_image": tiny_png_uri()}, 90, 24)
    image = next(node for node in walk(artwork) if isinstance(node, shapes.Image))
    assert image.width == 90
    assert image.height == 24
    assert image.x == -45
    assert image.y == -12


def test_rotated_small_asset_has_a_horizontal_name_outside_the_rotated_group():
    drawing = shapes.Drawing(200, 200)
    _add_placements(drawing, [{"x": 2, "y": 3, "w": 0.3, "h": 0.2, "rotation": 45,
                              "label": "Exit sign", "color": "#123456"}],
                    lambda x: x * 10, lambda y: 200 - y * 10, 10, False)
    artwork, name = drawing.contents
    assert artwork.transform[:4] != (1, 0, 0, 1)
    assert name.transform[:4] == (1, 0, 0, 1)
    assert not any(isinstance(node, shapes.String) for node in walk(artwork))
    assert any(isinstance(node, shapes.String) and node.text == "Exit sign" for node in walk(name))
