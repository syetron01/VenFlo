"""Measured 2D venue geometry shared by planning, analysis and simulation.

All coordinates are metres. Legacy wall/position openings remain supported;
polygon openings attach to stable edge IDs, with numeric edges as a legacy alias.
Partitions are fixed for a saved layout; their openings are passable gaps.
"""
import math

from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import unary_union


def room_polygon(w, h, boundary=None):
    if (boundary or {}).get('walkable') is not None:
        floor=shape(boundary['walkable'])
        if floor.geom_type not in ('Polygon','MultiPolygon') or not floor.is_valid or floor.is_empty:
            raise ValueError('The compiled indoor floor is invalid or empty.')
        return floor
    if (boundary or {}).get("kind") != "polygon":
        return box(0, 0, w, h)
    points = boundary.get("points") or []
    if len(points) < 3:
        raise ValueError("The venue outline needs at least three corners.")
    room = Polygon(points)
    if not room.is_valid or room.is_empty or room.area < 0.01:
        raise ValueError("The venue outline crosses itself or has no usable area. Review its corners.")
    if not box(0, 0, w, h).buffer(1e-7).covers(room):
        raise ValueError("The venue outline must fit inside its dimensions.")
    return room


def edge_index(boundary, opening):
    ids = (boundary or {}).get("edge_ids") or []
    if opening.get("edge_id") in ids:
        return ids.index(opening["edge_id"])
    return int(opening.get("edge", 0))


def enrich_opening(opening, w, h, boundary=None):
    item = dict(opening)
    if item.get('wall_id') and item.get('segment') and item.get('normal'):
        return item
    points = (boundary or {}).get("points") or []
    if (boundary or {}).get("kind") == "polygon":
        index = edge_index(boundary, item)
        if not 0 <= index < len(points):
            raise ValueError("An opening references a missing boundary edge.")
        a, b = points[index], points[(index + 1) % len(points)]
        length = math.dist(a, b)
        if length <= 1e-8:
            raise ValueError("A boundary edge has zero length.")
        ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        centre = (a[0] + ux * item["position"], a[1] + uy * item["position"])
        signed = sum(points[i][0] * points[(i + 1) % len(points)][1]
                     - points[(i + 1) % len(points)][0] * points[i][1] for i in range(len(points)))
        normal = (-uy, ux) if signed > 0 else (uy, -ux)
        item["edge"] = index
        if (boundary or {}).get("edge_ids"):
            item["edge_id"] = boundary["edge_ids"][index]
    else:
        wall, p = item.get("wall", "bottom"), item["position"]
        centre = {"top": (p, 0), "bottom": (p, h), "left": (0, p), "right": (w, p)}[wall]
        ux, uy = (1, 0) if wall in ("top", "bottom") else (0, 1)
        normal = {"top": (0, 1), "bottom": (0, -1), "left": (1, 0), "right": (-1, 0)}[wall]
    half = item["width"] / 2
    item["segment"] = [centre[0] - ux * half, centre[1] - uy * half,
                       centre[0] + ux * half, centre[1] + uy * half]
    item["normal"] = list(normal)
    return item


def opening_center(door, w, h):
    if door.get("segment"):
        x0, y0, x1, y1 = door["segment"]
        return ((x0 + x1) / 2, (y0 + y1) / 2)
    return {"top": (door["position"], 0), "bottom": (door["position"], h),
            "left": (0, door["position"]), "right": (w, door["position"])}[door.get("wall", "bottom")]


def opening_inside(door, w, h, inset=.6):
    cx, cy = opening_center(door, w, h)
    nx, ny = door.get("normal") or {"top": (0, 1), "bottom": (0, -1),
                                  "left": (1, 0), "right": (-1, 0)}[door.get("wall", "bottom")]
    return cx + nx * inset, cy + ny * inset


def partition_parts(partition):
    x1, y1, x2, y2 = [float(partition[k]) for k in ("x1", "y1", "x2", "y2")]
    length = math.hypot(x2 - x1, y2 - y1)
    if length < .1 or (abs(x1 - x2) > 1e-7 and abs(y1 - y2) > 1e-7):
        raise ValueError("Partitions must be horizontal or vertical and at least 0.1 m long.")
    ux, uy = (x2 - x1) / length, (y2 - y1) / length
    half = float(partition.get("thickness", .15)) / 2
    gaps = sorted((float(o["position"]) - float(o["width"]) / 2,
                   float(o["position"]) + float(o["width"]) / 2)
                  for o in partition.get("openings", []))
    cursor, solids = 0.0, []
    for start, end in gaps + [(length, length)]:
        if start < cursor - 1e-7 or start < 0 or end > length + 1e-7 or end < start:
            raise ValueError("Partition openings must fit on the partition without overlapping.")
        if start > cursor:
            a, b = (x1 + ux * cursor, y1 + uy * cursor), (x1 + ux * start, y1 + uy * start)
            solids.append(Polygon([(a[0] - uy * half, a[1] + ux * half),
                                   (b[0] - uy * half, b[1] + ux * half),
                                   (b[0] + uy * half, b[1] - ux * half),
                                   (a[0] + uy * half, a[1] - ux * half)]))
        cursor = end
    return solids


def structural_placements(geometry):
    out = []
    for index, column in enumerate(geometry.get("columns") or []):
        x, y, w, h = [float(column[k]) for k in ("x", "y", "width", "height")]
        shape = (Point(x + w / 2, y + h / 2).buffer(w / 2, resolution=24)
                 if column.get("shape") == "circle" else box(x, y, x + w, y + h))
        out.append(_structure_item(f"column-{column.get('id', index)}", "Structural Column", shape))
    for index, partition in enumerate(geometry.get("partitions") or []):
        for part, shape in enumerate(partition_parts(partition)):
            out.append(_structure_item(f"partition-{partition.get('id', index)}-{part}", "Partition", shape))
    return out


def _structure_item(ident, name, shape):
    x0, y0, x1, y1 = shape.bounds
    points = [list(p) for p in shape.exterior.coords[:-1]]
    return {"id": ident, "name": name, "label": name, "category": "Structures",
            "x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0, "rotation": 0,
            **({"footprint": points} if len(points) != 4 else {}), "structural": True,
            "seats": 0, "seat_radius": 0, "role": "barrier", "behavior": "barrier",
            "role_zone": None, "service_s": None, "dwell_s": None}


def placement_polygon(p):
    if p.get("footprint"):
        return Polygon(p["footprint"])
    x, y, w, h = (float(p[k]) for k in ("x", "y", "w", "h"))
    angle = float(p.get("rotation") or 0)
    from shapely.affinity import rotate
    return rotate(box(x, y, x + w, y + h), angle, origin=(x + w / 2, y + h / 2))


def structural_floor(w, h, boundary=None, columns=None, partitions=None):
    room = room_polygon(w, h, boundary)
    shapes = [placement_polygon(p) for p in structural_placements({"columns": columns, "partitions": partitions})]
    return room.difference(unary_union(shapes)) if shapes else room


def simulation_placements(inputs):
    placements = list(inputs.get("placements") or [])
    keys = {str(p.get("id")) for p in placements}
    return placements + [p for p in structural_placements(inputs) if str(p["id"]) not in keys]
