"""Server-side reproduction of the FlowSnapshotCanvas floor plan.

The app's heat-map canvas draws three layers — the venue shell (walls,
openings, columns), the placed assets with their artwork, and the heatmap
overlay with the bottleneck marker. An exported PDF has to carry that whole
picture, not a bare heat grid, so this module ports the same geometry to
reportlab vector shapes.

Artwork resolution mirrors the web canvas (utils/assetArtwork.js):

    1. a custom ``Asset_ArtworkImage`` data URI (PNG or sanitized SVG),
    2. the shared catalog by ``Asset_ArtworkKey``, then by asset name,
    3. the colored footprint the canvas draws when nothing loads.

The catalog at ``reference/asset_artwork.json`` is mirrored from
``venflo-web/src/data/assetArtwork.json`` (and the mobile copy) — keep the
three in sync when artwork changes. Anything svglib cannot parse degrades to
the footprint, so one bad icon never fails a report.

Coordinates: the engine and the canvas measure in metres with y growing
downwards; PDF y grows upwards, so every y goes through ``py()``.
"""

from __future__ import annotations

import base64
import copy
import io
import json
import math
import os
from functools import lru_cache
from pathlib import Path

from reportlab.graphics.shapes import (Circle, Drawing, Group, Image, Line,
                                       Polygon, PolyLine, Rect, String, Path as DrawingPath)
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfbase.ttfonts import TTFont,TTFError
from app.venue_geometry import room_polygon, structural_placements, placement_polygon, edge_index
from shapely.geometry import box

try:  # artwork is a bonus, not a hard requirement for an export
    from svglib.svglib import svg2rlg
except ImportError:  # pragma: no cover - deployment without svglib
    svg2rlg = None

# Palette kept in step with BlueprintVenue.jsx / AssetSprite.jsx.
WALL = colors.HexColor("#1B1D29")
DIM = colors.HexColor("#6B7280")
DOOR_COLORS = {
    "entrance": colors.HexColor("#1E8E5A"),
    "exit": colors.HexColor("#D33B3B"),
}
WINDOW = colors.HexColor("#4FA8E8")
COLUMN_FILL = colors.HexColor("#4A5568")
FOOTPRINT_STROKE = colors.HexColor("#536274")
FOOTPRINT_DEFAULT = colors.HexColor("#888888")
BOTTLENECK = colors.HexColor("#D33B3B")
LABEL_INK = colors.HexColor("#253246")

# Heat ramp shared with the fallback heat-grid drawing (flow_export.py) and
# the app's heat/heat.js.
HEAT_RAMP = [
    (0.2, colors.HexColor("#2255C7")),
    (0.4, colors.HexColor("#4FA8E8")),
    (0.6, colors.HexColor("#E0A82E")),
    (0.8, colors.HexColor("#E8722C")),
    (1.0, colors.HexColor("#D33B3B")),
]

WALL_T = 0.25          # exterior wall thickness (m) — BlueprintVenue.jsx
DIM_GAP = 1.2          # dimension line offset from the wall (m)
HEAT_ALPHA = 0.45      # heat cell opacity — FlowSnapshotCanvas.jsx
MUTED_ALPHA = 0.7      # asset opacity while the heat layer is on
FOOTPRINT_ALPHA = 0.14

LABEL_MIN_W = 26.0     # minimum label-pill width in points
LABEL_FONT = 4.2

CATALOG_PATH = Path(__file__).resolve().parents[2] / "reference" / "asset_artwork.json"

WALLS = ("bottom", "top", "left", "right")


def heat_color(fraction):
    """Heat ramp lookup — None below the first stop (nothing painted)."""
    if fraction <= 0:
        return None
    for threshold, color in HEAT_RAMP:
        if fraction <= threshold:
            return color
    return HEAT_RAMP[-1][1]


def _num(value, fallback=0.0):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return fallback
    return number if math.isfinite(number) else fallback


# ==========================================================================
# ARTWORK
# ==========================================================================
@lru_cache(maxsize=1)
def _catalog():
    """(by_key, by_name) SVG lookups from the mirrored artwork catalog."""
    by_key, by_name = {}, {}
    try:
        items = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return by_key, by_name
    for item in items:
        svg = item.get("svg")
        if not isinstance(svg, str) or not svg.strip():
            continue
        if item.get("key"):
            by_key[str(item["key"])] = svg
        if item.get("name"):
            by_name[str(item["name"]).lower()] = svg
    return by_key, by_name


@lru_cache(maxsize=96)
def _parse_svg(svg):
    """Parsed reportlab drawing for an SVG string, or None.

    Cached because a layout can place the same artwork dozens of times; the
    returned drawing is never mutated — callers deep-copy before scaling.
    """
    if svg2rlg is None or not svg:
        return None
    try:
        return svg2rlg(io.StringIO(svg))
    except Exception:  # noqa: BLE001 - fall back to the colored footprint
        return None


def _decode_data_uri(prefix, value):
    try:
        return base64.b64decode(value[len(prefix):], validate=True)
    except (ValueError, TypeError):
        return None


def _custom_node(placement):
    """('drawing', parsed) or ('image', PIL image) for a custom upload."""
    custom = placement.get("artwork_image")
    if not isinstance(custom, str):
        return None
    svg_prefix = "data:image/svg+xml;base64,"
    png_prefix = "data:image/png;base64,"
    if custom.startswith(svg_prefix):
        raw = _decode_data_uri(svg_prefix, custom)
        if raw is None:
            return None
        drawing = _parse_svg(raw.decode("utf-8", "replace"))
        return ("drawing", drawing) if drawing is not None else None
    if custom.startswith(png_prefix):
        raw = _decode_data_uri(png_prefix, custom)
        if raw is None or not raw.startswith(b"\x89PNG\r\n\x1a\n"):
            return None
        try:
            # reportlab's graphics Image accepts PIL images (or paths), not
            # ImageReader objects; load() detaches it from the buffer.
            from PIL import Image as PILImage
            image = PILImage.open(io.BytesIO(raw))
            image.load()
            return ("image", image)
        except Exception:  # noqa: BLE001 - damaged PNG falls back
            return None
    return None


def _artwork_node(placement, box_w, box_h):
    """Unrotated, centre-anchored artwork for one placement, or None."""
    node = _custom_node(placement)
    if node is None:
        by_key, by_name = _catalog()
        key = placement.get("artwork_key")
        svg = by_key.get(key) if key else None
        if svg is None:
            svg = by_name.get((placement.get("name") or "").lower())
        drawing = _parse_svg(svg) if svg else None
        node = ("drawing", drawing) if drawing is not None else None
    if node is None:
        return None

    kind, art = node
    if kind == "drawing":
        art_w, art_h = _num(art.width), _num(art.height)
    else:
        try:
            art_w, art_h = (float(size) for size in art.size)
        except Exception:  # noqa: BLE001 - unreadable size falls back
            return None
    if art_w <= 0 or art_h <= 0:
        return None

    # Resized footprints may have a different aspect ratio than the catalog
    # artwork. Match the editor's dimensions on both axes in the export too.
    fit_x, fit_y = box_w / art_w, box_h / art_h
    inner = Group()
    if kind == "drawing":
        clone = copy.deepcopy(art)
        clone.scale(fit_x, fit_y)
        centred = Group()
        centred.transform = (1, 0, 0, 1, -box_w / 2, -box_h / 2)
        centred.add(clone)
        inner.add(centred)
    else:
        inner.add(Image(-box_w / 2, -box_h / 2, box_w, box_h, art))
    return inner


def _asset_color(value):
    if isinstance(value, str) and value.startswith("#"):
        try:
            return colors.HexColor(value)
        except ValueError:
            pass
    return FOOTPRINT_DEFAULT


def _asset_label(text, box_w, box_h):
    """Readable horizontal pill below the rotated footprint's bounding box."""
    if not text:
        return None
    text = str(text).strip()
    if not text:
        return None
    label_w = min(110.0, max(LABEL_MIN_W, pdfmetrics.stringWidth(text, "Helvetica", LABEL_FONT) + 6))
    limit = label_w - 3
    if pdfmetrics.stringWidth(text, "Helvetica", LABEL_FONT) > limit:
        while text and pdfmetrics.stringWidth(text + "...", "Helvetica", LABEL_FONT) > limit:
            text = text[:-1]
        if not text:
            return None
        text = text + "..."
    pill_h = LABEL_FONT + 3
    pill_top = -box_h / 2 - 1
    text_w = pdfmetrics.stringWidth(text, "Helvetica", LABEL_FONT)
    group = Group()
    group.add(Rect(-label_w / 2, pill_top - pill_h, label_w, pill_h,
                   fillColor=colors.white, fillOpacity=0.9, strokeColor=None))
    group.add(String(-text_w / 2, pill_top - pill_h + 1.6, text,
                     fontSize=LABEL_FONT, fillColor=LABEL_INK))
    return group


def _mute(node, factor):
    """Scale every opacity in a cloned shape tree (the canvas mutes sprites
    while the heat layer is on). Shapes without an opacity slot are skipped."""
    for child in list(getattr(node, "contents", None) or []):
        _mute(child, factor)
    attrs = getattr(node, "_attrMap", None) or {}
    if getattr(node, "fillColor", None) is not None and "fillOpacity" in attrs:
        current = getattr(node, "fillOpacity", None)
        node.fillOpacity = factor if current is None else current * factor
    if getattr(node, "strokeColor", None) is not None and "strokeOpacity" in attrs:
        current = getattr(node, "strokeOpacity", None)
        node.strokeOpacity = factor if current is None else current * factor


# ==========================================================================
# GEOMETRY HELPERS
# ==========================================================================
def _segments_along(start, end, openings):
    """[start,end] minus the opening spans, as drawn wall segments."""
    segments = []
    cursor = start
    for gap_start, gap_end in sorted(openings):
        if gap_start > cursor:
            segments.append((cursor, min(gap_start, end)))
        cursor = max(cursor, gap_end)
    if cursor < end:
        segments.append((cursor, end))
    return [(a, b) for a, b in segments if b - a > 1e-6]


def _openings_for(wall, doors, windows):
    spans = []
    for item in (*doors, *windows):
        if item.get("wall") != wall:
            continue
        width = _num(item.get("width"))
        if width <= 0:
            continue
        position = _num(item.get("position"))
        spans.append((position - width / 2, position + width / 2))
    return spans


def _edge_segment(boundary, opening):
    """Opening span along a polygon-boundary edge (same maths as the canvas)."""
    points = boundary.get("points") or []
    edge = edge_index(boundary, opening)
    if isinstance(edge, bool) or not isinstance(edge, int) or not 0 <= edge < len(points):
        return None
    try:
        ax, ay = float(points[edge][0]), float(points[edge][1])
        bx, by = float(points[(edge + 1) % len(points)][0]), float(points[(edge + 1) % len(points)][1])
    except (TypeError, ValueError, IndexError):
        return None
    length = math.hypot(bx - ax, by - ay) or 1.0
    ux, uy = (bx - ax) / length, (by - ay) / length
    half = _num(opening.get("width")) / 2
    position = _num(opening.get("position"))
    return (ax + ux * (position - half), ay + uy * (position - half),
            ax + ux * (position + half), ay + uy * (position + half))


def _rotated_group(cx, cy, rotation):
    """Group placing its origin-centred contents at (cx, cy), rotated.

    Contents are built around the origin, so the matrix is simply
    translate(cx, cy) · rotate(-rotation): the app rotates clockwise on
    screen, while PDF angles run counter-clockwise. Same convention as the
    Konva sprite groups.
    """
    phi = math.radians(-rotation)
    cos_p, sin_p = math.cos(phi), math.sin(phi)
    group = Group()
    group.transform = (cos_p, sin_p, -sin_p, cos_p, cx, cy)
    return group


def _box_corners(width, height):
    """Flat [x1, y1, ...] corner list for a centred box (reportlab Polygon)."""
    return [-width / 2, -height / 2, width / 2, -height / 2,
            width / 2, height / 2, -width / 2, height / 2]


# ==========================================================================
# LAYERS
# ==========================================================================
def _add_walls(drawing, width, height, doors, windows, px, py):
    for wall in WALLS:
        length = width if wall in ("bottom", "top") else height
        spans = _segments_along(0.0, length, _openings_for(wall, doors, windows))
        for start, end in spans:
            if wall == "bottom":
                outer = (px(start), py(height), px(end), py(height))
                inner = (px(start), py(height - WALL_T), px(end), py(height - WALL_T))
            elif wall == "top":
                outer = (px(start), py(0.0), px(end), py(0.0))
                inner = (px(start), py(WALL_T), px(end), py(WALL_T))
            elif wall == "left":
                outer = (px(0.0), py(start), px(0.0), py(end))
                inner = (px(WALL_T), py(start), px(WALL_T), py(end))
            else:
                outer = (px(width), py(start), px(width), py(end))
                inner = (px(width - WALL_T), py(start), px(width - WALL_T), py(end))
            drawing.add(Line(*outer, strokeColor=WALL, strokeWidth=1.2))
            drawing.add(Line(*inner, strokeColor=WALL, strokeWidth=0.7))


def _add_boundary_openings(drawing, boundary, doors, windows, px, py):
    """Polygon boundaries draw each opening as a colored segment (no swings)."""
    for opening in doors:
        segment = _edge_segment(boundary, opening)
        if segment is None:
            continue
        color = DOOR_COLORS.get(opening.get("type")) or WALL
        drawing.add(Line(px(segment[0]), py(segment[1]), px(segment[2]), py(segment[3]),
                         strokeColor=color, strokeWidth=1.7))
    for opening in windows:
        segment = _edge_segment(boundary, opening)
        if segment is None:
            continue
        drawing.add(Line(px(segment[0]), py(segment[1]), px(segment[2]), py(segment[3]),
                         strokeColor=WINDOW, strokeWidth=1.1))


def _add_rect_doors(drawing, width, height, doors, px, py, ppt):
    """Architectural door symbols: leaf, swing arc and jamb ticks."""
    for door in doors:
        wall = door.get("wall")
        if wall not in WALLS:
            continue
        door_w = _num(door.get("width"))
        if door_w <= 0:
            continue
        position = _num(door.get("position"))
        half = door_w / 2
        vertical = wall in ("left", "right")
        if vertical:
            hinge = door.get("hinge") if door.get("hinge") in ("top", "bottom") else "top"
        else:
            hinge = door.get("hinge") if door.get("hinge") in ("left", "right") else "left"
        swing = "outward" if door.get("swing") == "outward" else "inward"

        if wall == "bottom":
            centre = (position, height)
        elif wall == "top":
            centre = (position, 0.0)
        elif wall == "left":
            centre = (0.0, position)
        else:
            centre = (width, position)

        # Hinge point and direction to the far jamb, in canvas metres (y-down).
        if vertical:
            hinge_m = (centre[0], centre[1] + (-half if hinge == "top" else half))
            towards = (0.0, 1.0 if hinge == "top" else -1.0)
        else:
            hinge_m = (centre[0] + (-half if hinge == "left" else half), centre[1])
            towards = (1.0 if hinge == "left" else -1.0, 0.0)
        leaf = {
            "bottom": (0.0, -1.0 if swing == "inward" else 1.0),
            "top": (0.0, 1.0 if swing == "inward" else -1.0),
            "left": (1.0 if swing == "inward" else -1.0, 0.0),
            "right": (-1.0 if swing == "inward" else 1.0, 0.0),
        }[wall]

        door_type = door.get("type") if door.get("type") in DOOR_COLORS else None
        leaf_color = DOOR_COLORS.get(door_type) or WALL
        arc_color = DOOR_COLORS.get(door_type) or DIM
        hx, hy = px(hinge_m[0]), py(hinge_m[1])
        leaf_pdf = (leaf[0], -leaf[1])

        drawing.add(Line(hx, hy,
                         hx + leaf_pdf[0] * door_w * ppt, hy + leaf_pdf[1] * door_w * ppt,
                         strokeColor=leaf_color, strokeWidth=1.0 if door_type else 0.8))

        # Quarter arc from the wall line to the leaf end (shortest sweep).
        wall_pdf = (towards[0], -towards[1])
        start = math.atan2(wall_pdf[1], wall_pdf[0])
        end = math.atan2(leaf_pdf[1], leaf_pdf[0])
        delta = math.atan2(math.sin(end - start), math.cos(end - start))
        radius = door_w * ppt
        arc_points = []
        for step in range(11):
            angle = start + delta * step / 10
            arc_points.extend([hx + math.cos(angle) * radius, hy + math.sin(angle) * radius])
        drawing.add(PolyLine(arc_points, strokeColor=arc_color,
                             strokeWidth=0.8 if door_type else 0.6))

        for side in (-1, 1):
            if vertical:
                jamb = centre[1] + side * half
                outer_x = 0.0 if wall == "left" else width
                inner_x = WALL_T if wall == "left" else width - WALL_T
                drawing.add(Line(px(outer_x), py(jamb), px(inner_x), py(jamb),
                                 strokeColor=leaf_color, strokeWidth=0.7))
            else:
                jamb = centre[0] + side * half
                outer_y = height if wall == "bottom" else 0.0
                inner_y = height - WALL_T if wall == "bottom" else WALL_T
                drawing.add(Line(px(jamb), py(outer_y), px(jamb), py(inner_y),
                                 strokeColor=leaf_color, strokeWidth=0.7))

        # ENTRANCE / EXIT pill outside the wall (top/bottom walls only —
        # side-wall pills would collide with the height dimension line).
        if door_type and wall in ("bottom", "top"):
            text = door_type.upper()
            text_w = pdfmetrics.stringWidth(text, "Helvetica-Bold", 4)
            pill_w, pill_h = text_w + 4, 7.5
            pill_x = px(position) - pill_w / 2
            pill_y = (py(height) - pill_h - 2) if wall == "bottom" else (py(0.0) + 2)
            drawing.add(Rect(pill_x, pill_y, pill_w, pill_h,
                             fillColor=colors.white, fillOpacity=0.92, strokeColor=None))
            drawing.add(String(pill_x + 2, pill_y + 2.3, text, fontSize=4,
                               fontName="Helvetica-Bold", fillColor=leaf_color))


def _add_rect_windows(drawing, width, height, windows, px, py):
    for window in windows:
        wall = window.get("wall")
        if wall not in WALLS:
            continue
        window_w = _num(window.get("width"))
        if window_w <= 0:
            continue
        position = _num(window.get("position"))
        half = window_w / 2
        if wall in ("bottom", "top"):
            base = height if wall == "bottom" else 0.0
            sign = -1.0 if wall == "bottom" else 1.0
            for factor in (0.35, 0.65):
                y = py(base + sign * WALL_T * factor)
                drawing.add(Line(px(position - half), y, px(position + half), y,
                                 strokeColor=WALL, strokeWidth=0.5))
            for side in (-1, 1):
                jamb = px(position + side * half)
                drawing.add(Line(jamb, py(base), jamb, py(base + sign * WALL_T),
                                 strokeColor=WALL, strokeWidth=0.6))
        else:
            base = 0.0 if wall == "left" else width
            sign = 1.0 if wall == "left" else -1.0
            for factor in (0.35, 0.65):
                x = px(base + sign * WALL_T * factor)
                drawing.add(Line(x, py(position - half), x, py(position + half),
                                 strokeColor=WALL, strokeWidth=0.5))
            for side in (-1, 1):
                jamb = py(position + side * half)
                drawing.add(Line(px(base), jamb, px(base + sign * WALL_T), jamb,
                                 strokeColor=WALL, strokeWidth=0.6))


def _add_columns(drawing, columns, px, py, ppt):
    for column in columns:
        x = _num(column.get("x"))
        y = _num(column.get("y"))
        w_m = _num(column.get("width"))
        h_m = _num(column.get("height"))
        if column.get("shape") == "circle":
            drawing.add(Circle(px(x + w_m / 2), py(y + h_m / 2), w_m * ppt / 2,
                               fillColor=COLUMN_FILL, strokeColor=WALL, strokeWidth=.5))
            continue
        drawing.add(Rect(px(x), py(y + h_m), max(w_m * ppt, 0.8), max(h_m * ppt, 0.8),
                         fillColor=COLUMN_FILL, strokeColor=WALL, strokeWidth=0.5))


def _add_placements(drawing, placements, px, py, ppt, heatmap_on):
    for placement in placements:
        w_m = _num(placement.get("w"), 1.0)
        h_m = _num(placement.get("h"), 1.0)
        cx = px(_num(placement.get("x")) + w_m / 2)
        cy = py(_num(placement.get("y")) + h_m / 2)
        box_w = max(w_m * ppt, 1.0)
        box_h = max(h_m * ppt, 1.0)

        group = _rotated_group(cx, cy, _num(placement.get("rotation")))
        artwork = _artwork_node(placement, box_w, box_h)
        if artwork is not None:
            # The canvas fades artwork (not footprints or labels) while the
            # heat layer is on, so the heat colours stay readable.
            if heatmap_on:
                _mute(artwork, MUTED_ALPHA)
            group.add(artwork)
        else:
            group.add(Polygon(_box_corners(box_w, box_h),
                              fillColor=_asset_color(placement.get("color")),
                              fillOpacity=FOOTPRINT_ALPHA,
                              strokeColor=FOOTPRINT_STROKE, strokeWidth=0.6))
        drawing.add(group)
        radians = math.radians(_num(placement.get("rotation")))
        bounding_h = abs(math.sin(radians)) * box_w + abs(math.cos(radians)) * box_h
        label = _asset_label(placement.get("label") or placement.get("name"), box_w, bounding_h)
        if label is not None:
            # Labels are siblings of the rotated artwork, just like the web
            # canvas. Translating without rotation keeps the name horizontal.
            label.transform = (1, 0, 0, 1, cx, cy)
            drawing.add(label)


def _add_heat(drawing, heatmap, px, py, ppt, room=None):
    if not isinstance(heatmap, dict):
        return
    grid = heatmap.get("grid") or []
    gx = int(_num(heatmap.get("gx")))
    if gx <= 0 or not grid:
        return
    cell = _num(heatmap.get("cell"), 1.0) or 1.0
    vmax = _num(heatmap.get("max"))
    for index, value in enumerate(grid):
        color = heat_color(value / vmax if vmax > 0 else 0)
        if color is None:
            continue
        col = index % gx
        row = index // gx
        if room is not None:
            tile = box(col * cell, row * cell, (col + 1) * cell, (row + 1) * cell)
            clipped = tile.intersection(room)
            if clipped.is_empty:
                continue
            if not room.covers(tile):
                for part in getattr(clipped, "geoms", [clipped]):
                    if part.geom_type == "Polygon":
                        drawing.add(Polygon([v for x, y in part.exterior.coords for v in (px(x), py(y))],
                                            fillColor=color, strokeColor=None, fillOpacity=HEAT_ALPHA))
                continue
        drawing.add(Rect(px(col * cell), py((row + 1) * cell),
                         cell * ppt, cell * ppt,
                         fillColor=color, strokeColor=None, fillOpacity=HEAT_ALPHA))


def _add_bottleneck(drawing, bottleneck, px, py):
    if not isinstance(bottleneck, dict):
        return
    cell = bottleneck.get("cell") or []
    try:
        bx, by = float(cell[0]), float(cell[1])
    except (TypeError, ValueError, IndexError):
        return
    x, y = px(bx), py(by)
    drawing.add(Circle(x, y, 2.6, fillColor=BOTTLENECK, strokeColor=None))
    ring = Circle(x, y, 5.4, strokeColor=BOTTLENECK, strokeWidth=0.9, fillColor=None)
    ring.strokeDashArray = [2, 1.5]
    drawing.add(ring)
    count = bottleneck.get("count")
    if count is not None:
        text = f"{count} peak"
        text_w = pdfmetrics.stringWidth(text, "Helvetica-Bold", 4.5)
        drawing.add(Rect(x + 6, y + 2.5, text_w + 4, 8,
                         fillColor=colors.white, fillOpacity=0.92, strokeColor=None))
        drawing.add(String(x + 8, y + 4.6, text, fontSize=4.5,
                           fontName="Helvetica-Bold", fillColor=BOTTLENECK))


def _add_dimensions(drawing, width, height, px, py, ppt):
    """Overall width/height annotations, as BlueprintVenue.jsx draws them."""
    dim_gap = DIM_GAP * ppt
    y_dim = py(height) - dim_gap
    drawing.add(Line(px(0.0), y_dim, px(width), y_dim, strokeColor=DIM, strokeWidth=0.5))
    drawing.add(Line(px(0.0), py(height), px(0.0), y_dim, strokeColor=DIM, strokeWidth=0.5))
    drawing.add(Line(px(width), py(height), px(width), y_dim, strokeColor=DIM, strokeWidth=0.5))
    drawing.add(Line(px(0.0), y_dim, px(0.0) - 2.5, y_dim - 2.5, strokeColor=DIM, strokeWidth=0.5))
    drawing.add(Line(px(width), y_dim, px(width) + 2.5, y_dim - 2.5, strokeColor=DIM, strokeWidth=0.5))
    label = f"{width:.2f}"
    label_w = pdfmetrics.stringWidth(label, "Helvetica", 5)
    drawing.add(String(px(width / 2) - label_w / 2, y_dim - 7, label,
                       fontSize=5, fillColor=WALL))

    x_dim = px(0.0) - dim_gap
    drawing.add(Line(x_dim, py(0.0), x_dim, py(height), strokeColor=DIM, strokeWidth=0.5))
    drawing.add(Line(px(0.0), py(0.0), x_dim, py(0.0), strokeColor=DIM, strokeWidth=0.5))
    drawing.add(Line(px(0.0), py(height), x_dim, py(height), strokeColor=DIM, strokeWidth=0.5))
    drawing.add(Line(x_dim, py(0.0), x_dim - 2.5, py(0.0) - 2.5, strokeColor=DIM, strokeWidth=0.5))
    drawing.add(Line(x_dim, py(height), x_dim - 2.5, py(height) + 2.5, strokeColor=DIM, strokeWidth=0.5))
    label = f"{height:.2f}"
    label_w = pdfmetrics.stringWidth(label, "Helvetica", 5)
    rotated = Group()
    rotated.add(String(0, 0, label, fontSize=5, fillColor=WALL))
    rotated.transform = (0, 1, -1, 0, x_dim - 7, py(height / 2) - label_w / 2)
    drawing.add(rotated)


# ==========================================================================
# PUBLIC API
# ==========================================================================
def _architecture_mesh(drawing, mesh, px, py, fill, stroke=None):
    polygons=[mesh['coordinates']] if mesh['type']=='Polygon' else mesh.get('coordinates',[])
    for polygon in polygons:
        path=DrawingPath(fillColor=fill,strokeColor=stroke,strokeWidth=.3,fillMode=0)
        for ring in polygon:
            path.moveTo(px(ring[0][0]),py(ring[0][1]))
            for x,y in ring[1:]:path.lineTo(px(x),py(y))
            path.closePath()
        drawing.add(path)


@lru_cache(maxsize=1)
def _room_font():
    # Embed a Unicode TrueType subset so exported Japanese labels do not
    # depend on the PDF viewer having the same fonts as this server.
    candidates=[os.environ.get('VENFLO_PDF_CJK_FONT',''),
                'C:/Windows/Fonts/YuGothR.ttc','C:/Windows/Fonts/msgothic.ttc',
                '/usr/share/fonts/truetype/noto/NotoSansJP-Regular.ttf',
                '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttf']
    for candidate in candidates:
        if not candidate or not Path(candidate).is_file():continue
        try:
            pdfmetrics.registerFont(TTFont('VenFlo-CJK',candidate,subfontIndex=0));return 'VenFlo-CJK'
        except (TTFError,ValueError):continue
    # A CID fallback keeps older deployments exportable. Deployments serving
    # multilingual plans should configure VENFLO_PDF_CJK_FONT for embedding.
    pdfmetrics.registerFont(UnicodeCIDFont('HeiseiMin-W3'))
    return 'HeiseiMin-W3'


def _add_architecture(drawing, architecture, px, py, ppt, background=False):
    if background:
        for space in architecture['spaces']:
            _architecture_mesh(drawing,space['polygon'],px,py,colors.HexColor(architecture.get('floor_color','#FFFFFF')))
        return
    for wall in architecture['walls']:
        if wall['retracted']:
            drawing.add(Line(px(wall['a'][0]),py(wall['a'][1]),px(wall['b'][0]),py(wall['b'][1]),strokeColor=DIM,strokeWidth=.6,strokeDashArray=[2,2]))
        else:
            for solid in wall['solids']:_architecture_mesh(drawing,solid,px,py,colors.HexColor('#263B4A'))
    for feature in architecture['features']:
        drawing.add(Polygon([v for x,y in feature['points'] for v in (px(x),py(y))],fillColor=colors.HexColor('#E8E6F2') if feature['walkable'] else COLUMN_FILL,strokeColor=WALL,strokeWidth=.3))
    for opening in architecture['openings']:
        if opening['id'].endswith('-retracted'):continue
        ax,ay,bx,by=opening['segment'];length=math.hypot(bx-ax,by-ay)
        ux,uy=(bx-ax)/length,(by-ay)/length;nx,ny=opening['normal']
        color=WINDOW if opening['kind']=='window' else colors.HexColor('#BD8033') if not opening['usable'] else DOOR_COLORS.get(opening['type'],DIM) if opening['external'] else DIM
        drawing.add(Line(px(ax),py(ay),px(bx),py(by),strokeColor=color,strokeWidth=.7 if opening['kind']=='window' else .4))
        if opening['kind']!='door':continue
        if opening['style']=='sliding':
            drawing.add(Line(px(ax+nx*.08),py(ay+ny*.08),px(bx+nx*.08),py(by+ny*.08),strokeColor=color,strokeWidth=.4));continue
        double=opening['style']=='double';radius=length/(2 if double else 1);direction=-1 if opening['swing']=='outward' else 1
        leaves=[(ax,ay,1),(bx,by,-1)] if double else [(bx,by,-1)] if opening['hinge']=='right' else [(ax,ay,1)]
        for x,y,side in leaves:
            drawing.add(Line(px(x),py(y),px(x+nx*direction*radius),py(y+ny*direction*radius),strokeColor=color,strokeWidth=.4))
            arc=[]
            for i in range(17):
                angle=i*math.pi/32
                arc.extend((px(x+ux*side*radius*math.cos(angle)+nx*direction*radius*math.sin(angle)),py(y+uy*side*radius*math.cos(angle)+ny*direction*radius*math.sin(angle))))
            drawing.add(PolyLine(arc,strokeColor=color,strokeWidth=.25))
    font=_room_font()
    for space in architecture['spaces']:
        x,y=space['label_point'];name=space['name'];size=min(7,max(3.8,ppt*.24))
        text_width=pdfmetrics.stringWidth(name,font,size)
        size*=min(1,6*ppt/max(1,text_width))
        drawing.add(String(px(x),py(y)+2,name,fontName=font,fontSize=size,textAnchor='middle',fillColor=LABEL_INK))
        label=f"{space['area']:.1f} m²"+('' if space['active'] and space['use']!='outdoor' else ' · excluded')
        drawing.add(String(px(x),py(y)-5,label,fontName=font,fontSize=max(3,size*.8),textAnchor='middle',fillColor=DIM))
    for dimension in architecture.get('dimensions',[]):
        a,b=dimension['start'],dimension['end']
        drawing.add(Line(px(a[0]),py(a[1]),px(b[0]),py(b[1]),strokeColor=DIM,strokeWidth=.25))
        drawing.add(String(px((a[0]+b[0])/2),py((a[1]+b[1])/2)+3,dimension['text'],fontName=font,fontSize=4,textAnchor='middle',fillColor=DIM))


def flow_snapshot_drawing(geometry, placements=None, heatmap=None, bottleneck=None,
                          width_pt=160 * mm, max_height_pt=148 * mm):
    """The whole canvas — shell, assets and heat overlay — as one drawing.

    Returns None when the geometry carries no usable room, so callers can
    fall back to the heat-grid-only rendering.
    """
    width = _num(geometry.get("width"))
    height = _num(geometry.get("height"))
    if width <= 0 or height <= 0:
        return None

    placements = list(placements or [])
    doors = [d for d in (geometry.get("doors") or []) if isinstance(d, dict)]
    windows = [w for w in (geometry.get("windows") or []) if isinstance(w, dict)]
    columns = [c for c in (geometry.get("columns") or []) if isinstance(c, dict)]
    boundary = geometry.get("boundary") if isinstance(geometry.get("boundary"), dict) else {}
    polygon = boundary.get("kind") == "polygon" and len(boundary.get("points") or []) >= 3

    total_w = width + 2.6
    total_h = height + 3.6
    ppt = min(width_pt / total_w, max_height_pt / total_h)
    free = width_pt - total_w * ppt
    origin_x = 1.2 * ppt + free / 2
    origin_y = 2.2 * ppt
    drawing = Drawing(width_pt, total_h * ppt)

    def px(x_m):
        return origin_x + x_m * ppt

    def py(y_m):
        return origin_y + (height - y_m) * ppt

    architecture=boundary.get('architecture')
    if architecture:
        _add_architecture(drawing,architecture,px,py,ppt,background=True)
    elif polygon:
        points = []
        for point in boundary["points"]:
            points.extend([px(_num(point[0])), py(_num(point[1]))])
        drawing.add(Polygon(points, fillColor=None, strokeColor=WALL, strokeWidth=1.3))
        _add_boundary_openings(drawing, boundary, doors, windows, px, py)
    else:
        _add_walls(drawing, width, height, doors, windows, px, py)
        _add_rect_doors(drawing, width, height, doors, px, py, ppt)
        _add_rect_windows(drawing, width, height, windows, px, py)

    _add_placements(drawing, placements, px, py, ppt, heatmap_on=bool(heatmap))
    _add_heat(drawing, heatmap, px, py, ppt, room_polygon(width, height, boundary))
    if architecture:_add_architecture(drawing,architecture,px,py,ppt)
    _add_columns(drawing, columns, px, py, ppt)
    for part in structural_placements({"partitions": geometry.get("partitions")}):
        shape = placement_polygon(part)
        drawing.add(Polygon([v for x, y in shape.exterior.coords for v in (px(x), py(y))],
                            fillColor=COLUMN_FILL, strokeColor=WALL, strokeWidth=.5))
    _add_bottleneck(drawing, bottleneck, px, py)
    _add_dimensions(drawing, width, height, px, py, ppt)
    return drawing


def layout_from_inputs(inputs):
    """Drawing layout from the simulation input loader's result.

    Structural columns arrive there as barrier placements for the engine;
    the canvas (and this drawing) takes them from the geometry instead.
    """
    geometry = {key: inputs.get(key) for key in
                ("width", "height", "doors", "windows", "columns", "boundary", "partitions")}
    placements = []
    for placement in inputs.get("placements") or []:
        if placement.get("structural") or str(placement.get("id", "")).startswith(("column-", "partition-")):
            continue
        placements.append({
            "id": placement.get("id"),
            "x": placement.get("x"),
            "y": placement.get("y"),
            "w": placement.get("w"),
            "h": placement.get("h"),
            "rotation": placement.get("rotation") or 0,
            "label": placement.get("label") or placement.get("name") or "",
            "name": placement.get("name") or "",
            "color": placement.get("color"),
            "artwork_key": placement.get("artwork_key"),
            "artwork_image": placement.get("artwork_image"),
            "config": placement.get("config"),
            "seats": placement.get("seats"),
        })
    return {"geometry": geometry, "placements": placements}
