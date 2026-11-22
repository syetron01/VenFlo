"""Venue Type templates — validation, duplication and geometry resolution.

A VenueType is a *reusable structural template*, not a record of one physical
venue: an administrator enters its walls, openings and columns once from
architectural plans and planners reuse it across projects (KB Table 12,
`Vntyp_StructuralData`). This module is pure — no database, no HTTP — so the
editor's rules, the duplicate payload and the project/venue precedence can all
be tested without a session.

Geometry precedence (KB 24: "A project's room geometry comes from one of two
places... `Proj_CustomDimensions`, which takes precedence when both are
present"):

    project custom geometry  >  venue template  >  last-resort default room

The default room exists only so projects with no geometry at all keep working;
it is labelled `geometry_source: "default"` so no screen mistakes it for a
measured room. A template that declares openings is never replaced by the
generic two-door/four-window default — only a template that says nothing about
openings falls back to it.
"""

from __future__ import annotations

import copy
import json
import math
import re
from fastapi import HTTPException
from shapely.geometry import LineString
from app.venue_geometry import (enrich_opening, partition_parts, room_polygon,
                                structural_placements, placement_polygon)

ALLOWED_SHAPES = ("rectangular", "irregular", "l-shaped")
WALLS = ("top", "bottom", "left", "right")
DOOR_TYPES = ("entrance", "exit", "standard")
ALLOWED_HINGES = ("left", "right")
ALLOWED_SWINGS = ("inward", "outward")

DEFAULT_WIDTH = 20.0
DEFAULT_HEIGHT = 15.0
MAX_DIMENSION = 500.0
MAX_CAPACITY = 1_000_000
MAX_OPENINGS = 100
MAX_COLUMNS = 200
MAX_POLYGON_POINTS = 64

STRUCTURE_KEYS = ("doors", "windows", "columns", "boundary", "partitions", "floorplan")
GEOMETRY_KEYS = ("width", "height", *STRUCTURE_KEYS)


class VenueTypeValidationError(ValueError):
    """A field-specific validation failure the API turns into a 422."""

    def __init__(self, field: str, message: str):
        self.field = field
        super().__init__(message)


class StructureValidationError(HTTPException):
    def __init__(self, detail: str, error_node_id: str | None = None):
        super().__init__(status_code=422, detail=detail)
        self.error_node_id = error_node_id


def _extract_error_node_id(error_msg: str) -> str | None:
    match = re.search(r"(?:Wall|Opening|node|space)\s+([A-Za-z0-9_-]+)", error_msg, re.IGNORECASE)
    if match:
        node_id = match.group(1)
        if node_id.lower() not in ("must", "thickness", "junction", "is", "needs", "cannot", "points", "split"):
            return node_id
    return None



def _as_dict(value) -> dict:
    if value is None:
        return {}
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except (TypeError, ValueError):
            return {}
        return parsed if isinstance(parsed, dict) else {}
    return {}


def _positive_number(value) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number) or number <= 0:
        return None
    return number


def _finite_pair(value) -> tuple[float, float] | None:
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        return None
    try:
        x, y = float(value[0]), float(value[1])
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(x) and math.isfinite(y)):
        return None
    return x, y


def default_doors(width: float, height: float) -> list[dict]:
    return [
        {"id": "d1", "wall": "bottom", "position": round(width / 2, 2), "width": 1.2,
         "type": "entrance", "hinge": "left", "swing": "inward"},
        {"id": "d2", "wall": "top", "position": round(width * 0.75, 2), "width": 0.91,
         "type": "exit", "hinge": "left", "swing": "outward"},
    ]


def default_windows(width: float, height: float) -> list[dict]:
    return [
        {"id": "w1", "wall": "left", "position": round(height * 0.25, 2), "width": 1.5},
        {"id": "w2", "wall": "left", "position": round(height * 0.75, 2), "width": 1.5},
        {"id": "w3", "wall": "right", "position": round(height * 0.25, 2), "width": 1.5},
        {"id": "w4", "wall": "right", "position": round(height * 0.75, 2), "width": 1.5},
    ]


def _wall_length(wall: str, width: float, height: float) -> float:
    return width if wall in ("top", "bottom") else height


def _polygon_length(points: list, index: int) -> float:
    a = points[index]
    b = points[(index + 1) % len(points)]
    return math.hypot(float(b[0]) - float(a[0]), float(b[1]) - float(a[1]))


def validate_venue_type(name, dimensions, structural_data, shape, max_capacity):
    """Validate and normalize a create/update payload.

    Returns `(name, dimensions, structural_data, shape, max_capacity)` with
    floats normalized and the structure always carrying `format`, `boundary`,
    `doors`, `windows` and `columns` keys. Raises `VenueTypeValidationError`
    naming the offending field.
    """
    clean_name = str(name or "").strip()
    if not clean_name:
        raise VenueTypeValidationError("Vntyp_Name", "Template name is required.")
    if len(clean_name) > 150:
        raise VenueTypeValidationError("Vntyp_Name", "Template name must be 150 characters or fewer.")

    dims = _as_dict(dimensions)
    width = _positive_number(dims.get("width"))
    height = _positive_number(dims.get("height"))
    if width is None or height is None:
        raise VenueTypeValidationError(
            "Vntyp_Dimensions", "Width and height are required and must be positive numbers of metres.")
    if width > MAX_DIMENSION or height > MAX_DIMENSION:
        raise VenueTypeValidationError(
            "Vntyp_Dimensions", f"Width and height must not exceed {MAX_DIMENSION:g} m.")

    clean_shape = str(shape or "rectangular").strip().lower()
    if clean_shape not in ALLOWED_SHAPES:
        raise VenueTypeValidationError(
            "Vntyp_Shape", "Shape must be rectangular or irregular.")

    capacity = None
    if max_capacity is not None and max_capacity != "":
        if isinstance(max_capacity, bool):
            raise VenueTypeValidationError("Vntyp_MaxCapacity", "Maximum capacity must be a whole number.")
        if isinstance(max_capacity, float) and not max_capacity.is_integer():
            raise VenueTypeValidationError("Vntyp_MaxCapacity", "Maximum capacity must be a whole number.")
        try:
            capacity = int(max_capacity)
        except (TypeError, ValueError):
            raise VenueTypeValidationError("Vntyp_MaxCapacity", "Maximum capacity must be a whole number.")
        if capacity < 1 or capacity > MAX_CAPACITY:
            raise VenueTypeValidationError(
                "Vntyp_MaxCapacity", f"Maximum capacity must be between 1 and {MAX_CAPACITY}.")

    structure = _validate_structure(_as_dict(structural_data), clean_shape, width, height)
    return (clean_name, {"width": round(width, 2), "height": round(height, 2)},
            structure, clean_shape, capacity)


def _validate_structure(source: dict, shape: str, width: float, height: float) -> dict:
    if source.get('floorplan') is not None:
        from app.floorplan import compile_floorplan
        try:
            return compile_floorplan(source['floorplan'],width,height)
        except (ValueError,TypeError,KeyError) as exc:
            raise VenueTypeValidationError('Vntyp_StructuralData',str(exc)) from exc
    boundary = source.get("boundary") or {"kind": "rectangular"}
    if not isinstance(boundary, dict):
        raise VenueTypeValidationError("Vntyp_StructuralData", "Boundary must be an object.")
    kind = str(boundary.get("kind") or "rectangular").lower()
    if kind not in ("rectangular", "polygon"):
        raise VenueTypeValidationError(
            "Vntyp_StructuralData", "Boundary must be rectangular or a polygon.")

    points = []
    if kind == "polygon":
        raw_points = boundary.get("points")
        if not isinstance(raw_points, list) or not (3 <= len(raw_points) <= MAX_POLYGON_POINTS):
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", "An irregular boundary needs between 3 and 64 points.")
        for raw in raw_points:
            pair = _finite_pair(raw)
            if pair is None:
                raise VenueTypeValidationError(
                    "Vntyp_StructuralData", "Boundary points must be [x, y] pairs in metres.")
            x, y = pair
            if not (0 <= x <= width and 0 <= y <= height):
                raise VenueTypeValidationError(
                    "Vntyp_StructuralData", "Boundary points must stay inside the template dimensions.")
            points.append([round(x, 2), round(y, 2)])
    elif shape == "irregular":
        raise VenueTypeValidationError(
            "Vntyp_StructuralData", "An irregular template needs a boundary polygon.")

    if shape == "rectangular" and kind == "polygon":
        raise VenueTypeValidationError(
            "Vntyp_Shape", "A rectangular template cannot carry a polygon boundary.")

    boundary_out = {"kind": kind}
    if kind == "polygon":
        boundary_out["points"] = points
        edge_ids = boundary.get("edge_ids") or [f"edge-{i}" for i in range(len(points))]
        if (not isinstance(edge_ids, list) or len(edge_ids) != len(points)
                or any(not isinstance(key, str) or not key.strip() for key in edge_ids)
                or len(set(edge_ids)) != len(edge_ids)):
            raise VenueTypeValidationError("Vntyp_StructuralData", "Every boundary edge needs a unique ID.")
        boundary_out["edge_ids"] = edge_ids
    try:
        room = room_polygon(width, height, boundary_out)
    except (ValueError, TypeError) as exc:
        raise VenueTypeValidationError("Vntyp_StructuralData", str(exc)) from exc

    seen_ids = set()

    def check_id(raw_id, fallback):
        ident = str(raw_id or fallback).strip()
        if not ident:
            raise VenueTypeValidationError("Vntyp_StructuralData", "Every element needs an id.")
        if ident in seen_ids:
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", f"Duplicate element id '{ident}'.")
        seen_ids.add(ident)
        return ident

    def opening_position(entry: dict, entry_width: float, wall_len: float) -> float:
        position = entry.get("position")
        try:
            position = float(position)
        except (TypeError, ValueError):
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", "Every opening needs a position in metres.")
        if not math.isfinite(position):
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", "Opening positions must be finite numbers.")
        if entry_width > wall_len + 1e-9:
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", "An opening is wider than the wall it sits on.")
        half = entry_width / 2
        if position < half - 1e-9 or position > wall_len - half + 1e-9:
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", "Every opening must fit fully on its wall or edge.")
        return round(position, 2)

    def normalize_openings(key, allow_type):
        raw_list = source.get(key) or []
        if not isinstance(raw_list, list) or len(raw_list) > MAX_OPENINGS:
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", f"{key.title()} must be a list of at most {MAX_OPENINGS} items.")
        out = []
        for index, raw in enumerate(raw_list):
            if not isinstance(raw, dict):
                raise VenueTypeValidationError(
                    "Vntyp_StructuralData", f"Every {key[:-1]} must be an object.")
            entry = dict(raw)
            ident = check_id(entry.get("id"), f"{key[0]}{index + 1}")
            open_width = _positive_number(entry.get("width"))
            if open_width is None:
                raise VenueTypeValidationError(
                    "Vntyp_StructuralData", "Opening widths must be positive numbers of metres.")
            if kind == "polygon":
                edge = entry.get("edge")
                if entry.get("edge_id"):
                    if entry["edge_id"] not in boundary_out["edge_ids"]:
                        raise VenueTypeValidationError("Vntyp_StructuralData", "An opening references a deleted edge.")
                    edge = boundary_out["edge_ids"].index(entry["edge_id"])
                if isinstance(edge, bool) or not isinstance(edge, int) or not (0 <= edge < len(points)):
                    raise VenueTypeValidationError(
                        "Vntyp_StructuralData", "Every opening must name a boundary edge.")
                wall_len = _polygon_length(points, edge)
                position = opening_position(entry, open_width, wall_len)
                item = {"id": ident, "edge": edge, "position": position,
                        "width": round(open_width, 2), "edge_id": boundary_out["edge_ids"][edge]}
            else:
                wall = str(entry.get("wall") or "").lower()
                if wall not in WALLS:
                    raise VenueTypeValidationError(
                        "Vntyp_StructuralData", "Every opening must name a wall (top, bottom, left or right).")
                wall_len = _wall_length(wall, width, height)
                position = opening_position(entry, open_width, wall_len)
                item = {"id": ident, "wall": wall, "position": position,
                        "width": round(open_width, 2)}
            if allow_type:
                door_type = str(entry.get("type") or "standard").lower()
                if door_type not in DOOR_TYPES:
                    raise VenueTypeValidationError(
                        "Vntyp_StructuralData", "Door type must be entrance, exit or standard.")
                item["type"] = door_type
                allowed_hinges = ("top", "bottom") if kind == "rectangular" and wall in ("left", "right") else ALLOWED_HINGES
                hinge = str(entry.get("hinge") or allowed_hinges[0]).lower()
                if hinge not in allowed_hinges:
                    raise VenueTypeValidationError(
                        "Vntyp_StructuralData", f"Hinge must be {allowed_hinges[0]} or {allowed_hinges[1]} on this wall.")
                swing = str(entry.get("swing") or "inward").lower()
                if swing not in ALLOWED_SWINGS:
                    raise VenueTypeValidationError("Vntyp_StructuralData", "Swing must be inward or outward.")
                item["hinge"] = hinge
                item["swing"] = swing
            out.append(item)
        return out

    doors = normalize_openings("doors", allow_type=True)
    windows = normalize_openings("windows", allow_type=False)

    raw_columns = source.get("columns") or []
    if not isinstance(raw_columns, list) or len(raw_columns) > MAX_COLUMNS:
        raise VenueTypeValidationError(
            "Vntyp_StructuralData", f"Columns must be a list of at most {MAX_COLUMNS} items.")
    columns = []
    for index, raw in enumerate(raw_columns):
        if not isinstance(raw, dict):
            raise VenueTypeValidationError("Vntyp_StructuralData", "Every column must be an object.")
        ident = check_id(raw.get("id"), f"c{index + 1}")
        col_w = _positive_number(raw.get("width"))
        col_h = _positive_number(raw.get("height"))
        try:
            x = float(raw.get("x"))
            y = float(raw.get("y"))
        except (TypeError, ValueError):
            x = y = None
        if col_w is None or col_h is None or col_w < .05 or col_h < .05 or x is None or y is None or not (math.isfinite(x) and math.isfinite(y)):
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", "Every column needs x, y and positive width/height in metres.")
        if x < -1e-9 or y < -1e-9 or x + col_w > width + 1e-9 or y + col_h > height + 1e-9:
            raise VenueTypeValidationError(
                "Vntyp_StructuralData", "Columns must stay inside the template dimensions.")
        shape = raw.get("shape", "rectangle")
        if shape not in ("rectangle", "circle") or (shape == "circle" and abs(col_w - col_h) > .001):
            raise VenueTypeValidationError("Vntyp_StructuralData", "Circular columns need equal width and height (diameter).")
        columns.append({"id": ident, "x": round(x, 2), "y": round(y, 2),
                        "width": round(col_w, 2), "height": round(col_h, 2), "shape": shape})

    raw_partitions = source.get("partitions") or []
    if not isinstance(raw_partitions, list) or len(raw_partitions) > 100:
        raise VenueTypeValidationError("Vntyp_StructuralData", "Partitions must be a list of at most 100 items.")
    partitions = []
    for index, raw in enumerate(raw_partitions):
        try:
            ident = check_id(raw.get("id"), f"p{index + 1}")
            item = {"id": ident, **{k: round(float(raw[k]), 2) for k in ("x1", "y1", "x2", "y2")},
                    "thickness": round(float(raw.get("thickness", .15)), 2)}
            if not all(math.isfinite(item[k]) for k in ("x1", "y1", "x2", "y2", "thickness")) or not .05 <= item["thickness"] <= 2:
                raise ValueError("Partition thickness must be between 0.05 and 2 m.")
            if not room.buffer(1e-7).covers(LineString([(item['x1'], item['y1']), (item['x2'], item['y2'])])):
                raise ValueError("Partitions must stay inside the venue outline.")
            openings = raw.get("openings") or []
            if not isinstance(openings, list) or len(openings) > 30:
                raise ValueError("A partition supports at most 30 openings.")
            item["openings"] = []
            for oi, opening in enumerate(openings):
                position, span = float(opening["position"]), float(opening["width"])
                if not math.isfinite(position) or not math.isfinite(span) or span < .1:
                    raise ValueError("Partition openings need finite positions and widths of at least 0.1 m.")
                item["openings"].append({"id": str(opening.get("id") or f"{ident}-o{oi}"), "position": position, "width": span})
            partition_parts(item)
            partitions.append(item)
        except (TypeError, KeyError, ValueError, AttributeError) as exc:
            raise VenueTypeValidationError("Vntyp_StructuralData", f"Invalid partition: {exc}") from exc
    for column in structural_placements({"columns": columns}):
        if not room.buffer(1e-7).covers(placement_polygon(column)):
            raise VenueTypeValidationError("Vntyp_StructuralData", "Columns must stay inside the actual venue outline.")

    return {"format": 2, "boundary": boundary_out, "doors": doors,
            "windows": windows, "columns": columns, "partitions": partitions}


def duplicate_payload(venue_type) -> dict:
    """Everything an edit/duplicate must preserve, with a copy-safe name."""
    name = f"{str(venue_type.Vntyp_Name).strip()} (Copy)"[:150]
    return {
        "Vntyp_Name": name,
        "Vntyp_Dimensions": copy.deepcopy(_as_dict(venue_type.Vntyp_Dimensions)),
        "Vntyp_StructuralData": copy.deepcopy(_as_dict(venue_type.Vntyp_StructuralData)),
        "Vntyp_Shape": venue_type.Vntyp_Shape,
        "Vntyp_MaxCapacity": venue_type.Vntyp_MaxCapacity,
    }


def _edge_segment(boundary: dict, edge) -> tuple | None:
    points = boundary.get("points") or []
    if isinstance(edge, bool) or not isinstance(edge, int):
        return None
    if edge < 0 or edge >= len(points):
        return None
    a, b = points[edge], points[(edge + 1) % len(points)]
    return (float(a[0]), float(a[1]), float(b[0]), float(b[1]))


def _enrich_openings(openings: list, boundary: dict) -> list:
    """Give polygon-edge openings explicit endpoints the engine can measure."""
    if boundary.get("kind") != "polygon":
        return list(openings)
    out = []
    for opening in openings:
        item = dict(opening)
        segment = _edge_segment(boundary, item.get("edge"))
        if segment is not None:
            item["segment"] = list(segment)
        out.append(item)
    return out


def point_in_polygon(x: float, y: float, points: list) -> bool:
    """Ray casting; points is a closed-by-implication polygon in metres."""
    inside = False
    n = len(points)
    j = n - 1
    for i in range(n):
        xi, yi = float(points[i][0]), float(points[i][1])
        xj, yj = float(points[j][0]), float(points[j][1])
        if (yi > y) != (yj > y):
            at_x = (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi
            if x < at_x:
                inside = not inside
        j = i
    return inside


def resolve_geometry(project, venue_type) -> dict:
    """Resolve the room a project is actually measured against.

    Precedence: project custom geometry > venue template > default room. An
    opening key that exists on the project wins even when empty — a planner who
    described a doorless room must not be handed the template's doors back.
    """
    custom = _as_dict(getattr(project, "Proj_CustomDimensions", None))
    if _as_dict(custom.get("capture_provenance")).get("kind") == "photos":
        venue_type = None
    dims = _as_dict(getattr(venue_type, "Vntyp_Dimensions", None)) if venue_type else {}
    structure = _as_dict(getattr(venue_type, "Vntyp_StructuralData", None)) if venue_type else {}
    if custom.get('floorplan') is not None:
        from app.floorplan import compile_floorplan
        custom={**custom,**compile_floorplan(custom['floorplan'],custom.get('width',DEFAULT_WIDTH),custom.get('height',DEFAULT_HEIGHT))}
    elif structure.get('floorplan') is not None:
        from app.floorplan import compile_floorplan
        structure=compile_floorplan(structure['floorplan'],dims.get('width',DEFAULT_WIDTH),dims.get('height',DEFAULT_HEIGHT))

    width = (_positive_number(custom.get("width")) or _positive_number(dims.get("width"))
             or DEFAULT_WIDTH)
    height = (_positive_number(custom.get("height")) or _positive_number(dims.get("height"))
              or DEFAULT_HEIGHT)
    shape = (getattr(venue_type, "Vntyp_Shape", None) or "rectangular") if venue_type else "rectangular"

    custom_geometry = any(custom.get(key) not in (None, "", [], {}) for key in GEOMETRY_KEYS)
    template_geometry = bool(venue_type) and (
        _positive_number(dims.get("width")) is not None
        or _positive_number(dims.get("height")) is not None
        or any(key in structure for key in STRUCTURE_KEYS)
    )
    source = "project" if custom_geometry else "template" if template_geometry else "default"

    if "doors" in custom:
        doors = list(custom.get("doors") or [])
    elif "doors" in structure:
        doors = list(structure.get("doors") or [])
    else:
        doors = default_doors(width, height)

    if "windows" in custom:
        windows = list(custom.get("windows") or [])
    elif "windows" in structure:
        windows = list(structure.get("windows") or [])
    else:
        windows = default_windows(width, height)

    if "columns" in custom:
        columns = list(custom.get("columns") or [])
    else:
        columns = list(structure.get("columns") or [])

    boundary = custom.get("boundary") or structure.get("boundary") or {"kind": "rectangular"}
    room_polygon(width, height, boundary)
    doors = [enrich_opening(d, width, height, boundary) for d in doors]
    windows = [enrich_opening(d, width, height, boundary) for d in windows]
    partitions = list(custom.get("partitions") if "partitions" in custom else structure.get("partitions") or [])

    limitations = []
    limitations.extend((boundary.get('architecture') or {}).get('notes',[]))
    if _as_dict(custom.get("capture_provenance")).get("scale_basis") == "estimated":
        limitations.append("Blueprint dimensions are AI estimates. Verify them against the venue before relying on analysis results.")
    if source == "template":
        limitations.append(
            "Geometry comes from the venue template. Verify dimensions, openings and columns "
            "against the physical venue before relying on compliance or egress results.")

    return {
        "width": width,
        "height": height,
        "shape": shape,
        "doors": doors,
        "windows": windows,
        "columns": columns,
        "partitions": partitions,
        "boundary": boundary,
        "geometry_source": source,
        "geometry_limitations": limitations,
        "floorplan": custom.get('floorplan') or structure.get('floorplan'),
    }


def is_empty_custom_dimensions(custom) -> bool:
    """Return True if custom dimensions are missing or lack geometry."""
    if custom is None:
        return True
    if isinstance(custom, str):
        try:
            custom = json.loads(custom)
        except (TypeError, ValueError):
            return True
    if not isinstance(custom, dict):
        return True
    return len(custom) == 0


def snapshot_template_geometry(venue_type) -> dict:
    """Extract a complete, self-contained geometry snapshot from a VenueType.

    Used by the Existing Project Isolation Guard (Feature #24) when editing a
    shared venue template: projects that previously inherited the template's
    geometry without custom dimensions receive this snapshot in
    `Proj_CustomDimensions`, ensuring their layouts are never silently mutated
    by future template modifications.
    """
    dims = _as_dict(getattr(venue_type, "Vntyp_Dimensions", None))
    structure = _as_dict(getattr(venue_type, "Vntyp_StructuralData", None))

    if structure.get("floorplan") is not None:
        from app.floorplan import compile_floorplan
        compiled = compile_floorplan(
            structure["floorplan"],
            dims.get("width", DEFAULT_WIDTH),
            dims.get("height", DEFAULT_HEIGHT),
        )
        structure = {**structure, **compiled}

    width = (_positive_number(dims.get("width"))
             or _positive_number(structure.get("width"))
             or DEFAULT_WIDTH)
    height = (_positive_number(dims.get("height"))
              or _positive_number(structure.get("height"))
              or DEFAULT_HEIGHT)

    snapshot = copy.deepcopy(structure)
    snapshot["width"] = round(width, 2)
    snapshot["height"] = round(height, 2)

    if "boundary" not in snapshot:
        snapshot["boundary"] = {"kind": "rectangular"}
    if "doors" not in snapshot:
        snapshot["doors"] = default_doors(width, height)
    if "windows" not in snapshot:
        snapshot["windows"] = default_windows(width, height)
    if "columns" not in snapshot:
        snapshot["columns"] = []
    if "partitions" not in snapshot:
        snapshot["partitions"] = []

    return snapshot
