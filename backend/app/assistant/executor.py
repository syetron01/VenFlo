"""Layout Assistant — turning a command into legal positions.

Every position this module emits has already been tested against the same
predicates the RA 9514 rule engine measures with (`_clears_doors`,
`_clears_neighbours`, the room bounds), using the *live* thresholds loaded from
FireCodeRule. Nothing is placed on a hunch and nothing is placed by the
language model — `app/assistant/intent.py` decides *what* the planner asked
for, this decides *where* that can legally go, and the caller re-scores the
result with the real engine so the chat reports a verdict rather than a claim.

If a request cannot be satisfied legally, it is reported short: "placed 4 of
the 6 you asked for — the rest have no position that keeps a 1.12 m aisle".
Placing the other two anyway would put a fire-code violation into the plan on
the planner's behalf, which is the one thing this feature must never do.

The functions here are pure: they take loaded engine inputs and return a list
of operations for the router to apply, in the same `add_placement` /
`move_placement` / `remove_placement` vocabulary auto-resolve already uses.
"""

import math
import re

from app.assistant.intent import MAX_PER_TURN, SEATING, SEATS
from app.canvas.solver import _against_wall, _place_near, _wall_without_doors
from app.compliance.router import _door_center

# Fallbacks matching app/canvas/solver.py, used only when a rule row is absent.
DEFAULT_AISLE = 1.12
DEFAULT_CLEARANCE = 1.5

# How far from the place the planner named an asset may still land. The solver
# picks the nearest legal cell to a preferred point, and in a crowded room
# "nearest" can be the far side of the room — which is how "move the stage to
# the right wall" once put the stage against the left one and reported success.
# Past these bounds the request is reported as impossible instead.
WALL_BAND = 3.5      # metres from the named wall, to the asset's centre
ANCHOR_RADIUS = 6.0  # metres from the asset or doorway named
POINT_RADIUS = 5.0   # metres from the point the planner clicked

# Human label stems per library asset, numbered on collision.
LABEL_STEM = {
    "Round Table (6-seater)": "Table",
    "Rectangular Table (8-seater)": "Table",
    "Cocktail High Table": "Cocktail Table",
    "Folding Chair": "Chair",
    "VIP Lounge Sofa": "Lounge Sofa",
    "Stage Platform (Small)": "Stage",
    "Stage Platform (Large)": "Stage",
    "Exhibition Booth (3x3m)": "Booth",
    "Registration Desk": "Registration",
    "Buffet Station": "Buffet",
    "Emergency Exit Sign": "Exit Sign",
    "Fire Extinguisher Station": "Fire Ext.",
    "Directional Signage": "Sign",
}


class Plan(dict):
    """A planned response: what to do, what to say, and what is still needed.

    `needs` is set when the command was understood but cannot be carried out
    without something from the planner ("click the plan to show me where"), so
    the router can answer without writing anything.
    """


def _plan(ops=None, message="", detail=None, needs=None):
    return Plan(ops=ops or [], message=message, detail=detail or [], needs=needs)


def _thresholds(rules):
    aisle = rules.get("Aisle_Width_Min")
    clear = rules.get("Exit_Clearance_Min")
    return (float(aisle.Frcode_Value) if aisle else DEFAULT_AISLE,
            float(clear.Frcode_Value) if clear else DEFAULT_CLEARANCE)


def _item(name, assets_by_name):
    entry = assets_by_name.get(name)
    if not entry:
        return None
    asset_id, width, length, category = entry
    return {"asset_id": asset_id, "w": float(width), "h": float(length),
            "category": category, "name": name}


def _work_copy(placements):
    """Placements in the shape the solver's legality tests expect."""
    return [{"id": p["id"], "x": float(p["x"]), "y": float(p["y"]),
             "w": float(p["w"]), "h": float(p["h"]),
             "category": p["category"], "name": p.get("name", ""),
             "label": p.get("label") or p.get("name", "")}
            for p in placements]


def _next_labels(name, existing, count):
    """Successive labels for new instances, continuing any existing run."""
    stem = LABEL_STEM.get(name, name)
    used = set(existing)
    taken = set()
    for label in existing:
        m = re.match(rf"^{re.escape(stem)}\s+(\d+)$", label or "")
        if m:
            taken.add(int(m.group(1)))

    # A lone new item reads better unnumbered ("Buffet"), but a batch must be
    # numbered throughout — "Booth, Booth 1, Booth 2" looks like an off-by-one.
    if count == 1 and stem not in used and not taken:
        return [stem]

    out = []
    n = 0
    for _ in range(count):
        n += 1
        while n in taken:
            n += 1
        taken.add(n)
        out.append(f"{stem} {n}")
    return out


def _region_wall(region, width, height, doors, placements):
    """The wall a named region sits against.

    "Front" and "back" are relative to the stage when there is one — a planner
    saying "put the booths at the back" means away from the stage, not toward
    a compass direction the room does not have.
    """
    if region in ("left", "right", "top", "bottom"):
        return region
    stage = next((p for p in placements if "Stage" in p.get("name", "")), None)
    front = (_nearest_wall(stage, width, height) if stage
             else _wall_without_doors(doors, width, height))
    if region == "front":
        return front
    return {"top": "bottom", "bottom": "top", "left": "right", "right": "left"}[front]


def _region_point(region, width, height, doors, placements):
    """Centre of a named region of the room."""
    if region == "centre":
        return (width / 2, height / 2)
    return _wall_point(_region_wall(region, width, height, doors, placements), width, height)


def _wall_point(wall, width, height, inset=0.22):
    """A point a short way in from the middle of a wall."""
    if wall == "top":
        return (width / 2, height * inset)
    if wall == "bottom":
        return (width / 2, height * (1 - inset))
    if wall == "left":
        return (width * inset, height / 2)
    return (width * (1 - inset), height / 2)


def _nearest_wall(p, width, height):
    cx, cy = p["x"] + p["w"] / 2, p["y"] + p["h"] / 2
    return min((("left", cx), ("right", width - cx),
                ("top", cy), ("bottom", height - cy)), key=lambda t: t[1])[0]


def _within(point, radius, item):
    """Accept only candidates whose centre is inside `radius` of `point`."""
    px, py = point

    def accept(x, y):
        return math.hypot(x + item["w"] / 2 - px, y + item["h"] / 2 - py) <= radius
    return accept


def _within_wall(wall, width, height, item):
    """Accept only candidates actually against the named wall."""
    depth = item["h"] if wall in ("top", "bottom") else item["w"]
    band = max(WALL_BAND, depth + 1.0)

    def accept(x, y):
        cx, cy = x + item["w"] / 2, y + item["h"] / 2
        if wall == "top":
            return cy <= band
        if wall == "bottom":
            return cy >= height - band
        if wall == "left":
            return cx <= band
        return cx >= width - band
    return accept


def _within_region(region, width, height, doors, placements, item):
    """Accept only candidates in the named part of the room."""
    if region == "centre":
        def accept(x, y):
            cx, cy = x + item["w"] / 2, y + item["h"] / 2
            return width / 3 <= cx <= 2 * width / 3 and height / 3 <= cy <= 2 * height / 3
        return accept
    wall = _region_wall(region, width, height, doors, placements)

    def accept(x, y):
        cx, cy = x + item["w"] / 2, y + item["h"] / 2
        if wall == "top":
            return cy <= height / 2
        if wall == "bottom":
            return cy >= height / 2
        if wall == "left":
            return cx <= width / 2
        return cx >= width / 2
    return accept


def _target(location, item, inputs, placements):
    """Where a location resolves to.

    Returns (preferred top-left, phrase, accept) — or (None, reason, None) when
    the place named does not exist in this layout. `accept` bounds the search
    so a named place is either honoured or reported as impossible; it is None
    for "anywhere", where any legal cell is a correct answer.
    """
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    kind = location.get("kind", "anywhere")

    if kind == "point":
        point = location.get("point")
        if not point:
            return None, "point-without-click", None
        px, py = float(point[0]), float(point[1])
        return ((px - item["w"] / 2, py - item["h"] / 2),
                f"where you clicked ({px:.1f} m, {py:.1f} m)",
                _within((px, py), POINT_RADIUS, item))

    if kind == "near":
        target = location.get("target")
        matches = [p for p in placements if p.get("name") == target]
        if not matches:
            return None, f"nothing-called:{target}", None
        anchor = matches[0]
        centre = (anchor["x"] + anchor["w"] / 2, anchor["y"] + anchor["h"] / 2)
        return ((centre[0] - item["w"] / 2, centre[1] - item["h"] / 2),
                f"beside the {anchor.get('label') or target}",
                _within(centre, ANCHOR_RADIUS, item))

    if kind == "door":
        wanted = location.get("door")
        match = next((d for d in doors if str(d.get("type", "")).lower() == wanted), None)
        if match is None:
            return None, f"nothing-called:{wanted} door", None
        centre = _door_center(match, width, height)
        return ((centre[0] - item["w"] / 2, centre[1] - item["h"] / 2),
                f"by the {wanted} on the {match.get('wall')} wall",
                _within(centre, ANCHOR_RADIUS, item))

    if kind == "wall":
        wall = location["wall"]
        return (_against_wall(wall, item, width, height, 0.5),
                f"against the {wall} wall",
                _within_wall(wall, width, height, item))

    if kind == "region":
        region = location["region"]
        cx, cy = _region_point(region, width, height, doors, placements)
        phrase = "in the centre of the room" if region == "centre" else f"toward the {region}"
        return ((cx - item["w"] / 2, cy - item["h"] / 2), phrase,
                _within_region(region, width, height, doors, placements, item))

    return ((width - item["w"]) / 2, (height - item["h"]) / 2), "wherever it fits", None


def _wanted_count(intent, name, inputs, placements):
    """How many the planner is asking for, before the per-turn cap.

    Uncapped on purpose: the cap is a property of one chat turn, not of the
    request, and the reply has to be able to say which number it worked to.

    An explicit quantity wins. A stated headcount ("seat 90 guests") converts
    at the asset's own cover count. Otherwise seating means "enough for the
    guests not yet seated" — what "add tables" means to someone planning for a
    headcount — and anything else means one.
    """
    if intent.get("count_requested"):
        return intent["count_requested"]
    if name not in SEATING:
        return 1
    per = SEATS[name]
    if intent.get("guests"):
        return max(1, math.ceil(intent["guests"] / per))
    seated = sum(SEATS.get(p.get("name", ""), 0) for p in placements)
    short = max(0, int(inputs.get("occupancy") or 0) - seated)
    return max(1, math.ceil(short / per)) if short else 1


def _distance_sort(candidates, point):
    if point is None:
        return candidates
    px, py = point
    return sorted(candidates,
                  key=lambda p: (p["x"] + p["w"] / 2 - px) ** 2 + (p["y"] + p["h"] / 2 - py) ** 2)


def _resolve_point(location, inputs, placements):
    """A bare point for a location, used to pick *which* assets a command means."""
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    kind = location.get("kind")
    if kind == "point" and location.get("point"):
        return (float(location["point"][0]), float(location["point"][1]))
    if kind == "near":
        match = next((p for p in placements if p.get("name") == location.get("target")), None)
        if match:
            return (match["x"] + match["w"] / 2, match["y"] + match["h"] / 2)
    if kind == "door":
        door = next((d for d in doors
                     if str(d.get("type", "")).lower() == location.get("door")), None)
        if door:
            return _door_center(door, width, height)
    if kind == "wall":
        return _wall_point(location["wall"], width, height)
    if kind == "region":
        return _region_point(location["region"], width, height, doors, placements)
    return None


# ------------------------------------------------------------------ actions


def _plan_add(intent, inputs, assets_by_name):
    name = intent["asset"]
    item = _item(name, assets_by_name)
    if item is None:
        return _plan(message=f"“{name}” is not in the asset library, so I cannot place it. "
                             f"An administrator manages the library under Manage Assets.")

    placements = _work_copy(inputs["placements"])
    preferred, phrase, accept = _target(intent["location"], item, inputs, placements)
    if preferred is None:
        if phrase == "point-without-click":
            return _plan(needs="focus",
                         message="Click the spot on the floor plan and I will place it there — "
                                 "“here” needs a point I can measure from.")
        missing = phrase.split(":", 1)[1]
        return _plan(message=f"There is no {missing} in this layout yet, so I have nothing to "
                             f"place it beside. Add one first, or tell me a wall or side of the room.")

    aisle, clearance = _thresholds(inputs["rules"])
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    wanted = _wanted_count(intent, name, inputs, placements)
    count = min(wanted, MAX_PER_TURN)
    labels = _next_labels(name, [p["label"] for p in placements], count)

    ops, placed = [], 0
    for label in labels:
        spot = _place_near(preferred, item, placements, doors, width, height, aisle, clearance,
                           accept=accept)
        if spot is None:
            break
        x, y = spot
        ops.append({"kind": "add_placement", "asset_id": item["asset_id"],
                    "to": [x, y], "width": item["w"], "height": item["h"], "label": label})
        placements.append({"id": f"new{placed}", "x": x, "y": y, "w": item["w"],
                           "h": item["h"], "category": item["category"],
                           "name": name, "label": label})
        placed += 1

    if placed == 0:
        return _plan(message=f"I could not fit a {name} {phrase} — every position there either "
                             f"overlaps something, sits inside an exit clearance zone, or would "
                             f"leave an aisle under {aisle:.2f} m. I did not put it somewhere "
                             f"else instead. Try another part of the room, or clear some space "
                             f"first.")

    detail = [f"{labels[i]} at ({ops[i]['to'][0]:.2f} m, {ops[i]['to'][1]:.2f} m)"
              for i in range(placed)]
    message = f"Placed {placed} × {name} {phrase}."

    # "Where you clicked" has to mean it. When the lattice's nearest legal cell
    # is some way off, the reply says how far rather than implying the asset
    # landed under the pin.
    if intent["location"].get("kind") == "point" and ops:
        px, py = intent["location"]["point"]
        first = ops[0]["to"]
        off = math.hypot(first[0] + item["w"] / 2 - px, first[1] + item["h"] / 2 - py)
        if off > 1.0:
            message += (f" The nearest legal spot was {off:.1f} m from your point — anything "
                        f"closer would break the {aisle:.2f} m aisle or the exit clearance.")

    if wanted > MAX_PER_TURN:
        message += (f" You need {wanted} in all, but I place at most {MAX_PER_TURN} per message "
                    f"— say “add more” to carry on.")
    if placed < count:
        message += (f" Only {placed} of {count} fit with a legal {aisle:.2f} m aisle "
                    f"and {clearance:.2f} m exit clearance.")
    if name in SEATING:
        message += f" That is {placed * SEATS[name]} more seats."
    return _plan(ops=ops, message=message, detail=detail)


def _plan_remove(intent, inputs):
    name = intent["asset"]
    placements = _work_copy(inputs["placements"])
    matches = [p for p in placements if p.get("name") == name]
    if not matches:
        return _plan(message=f"There is no {name} in this layout to remove.")

    point = _resolve_point(intent["location"], inputs, placements)
    ordered = _distance_sort(matches, point)
    count = min(intent["count"] or len(ordered), len(ordered))
    chosen = ordered[:count]

    ops = [{"kind": "remove_placement", "placement_id": p["id"]} for p in chosen]
    where = " nearest that spot" if (point is not None and count < len(matches)) else ""
    seats = len(chosen) * SEATS.get(name, 0)
    message = f"Removed {count} × {name}{where}."
    if seats:
        message += f" That is {seats} fewer seats."
    return _plan(ops=ops, message=message, detail=[p["label"] for p in chosen])


def _plan_move(intent, inputs, assets_by_name):
    name = intent["asset"]
    item = _item(name, assets_by_name)
    placements = _work_copy(inputs["placements"])
    matches = [p for p in placements if p.get("name") == name]
    if not matches:
        return _plan(message=f"There is no {name} in this layout to move.")
    if item is None:
        item = {"w": matches[0]["w"], "h": matches[0]["h"],
                "category": matches[0]["category"], "name": name}

    preferred, phrase, accept = _target(intent["location"], item, inputs, placements)
    if preferred is None:
        if phrase == "point-without-click":
            return _plan(needs="focus",
                         message="Click the destination on the floor plan and I will move it there.")
        return _plan(message="I could not work out where you want it moved to. Name a wall "
                             "(“the left wall”), a side of the room, or click the plan.")

    aisle, clearance = _thresholds(inputs["rules"])
    width, height, doors = inputs["width"], inputs["height"], inputs["doors"]
    subjects = matches[:intent["count"] or MAX_PER_TURN]

    ops, detail, stuck = [], [], []
    working = [dict(p) for p in placements]
    for subject in subjects:
        others = [p for p in working if p["id"] != subject["id"]]
        subject_item = {**item, "w": subject["w"], "h": subject["h"]}
        # The bound is rebuilt per subject: an acceptor closes over the item's
        # own size, and the assets being moved need not be the same size.
        _, _, subject_accept = _target(intent["location"], subject_item, inputs, placements)
        spot = _place_near(preferred, subject_item, others, doors, width, height, aisle,
                           clearance, accept=subject_accept)
        if spot is None:
            stuck.append(subject["label"])
            continue
        x, y = spot
        ops.append({"kind": "move_placement", "placement_id": subject["id"], "to": [x, y]})
        detail.append(f"{subject['label']} → ({x:.2f} m, {y:.2f} m)")
        for p in working:
            if p["id"] == subject["id"]:
                p["x"], p["y"] = x, y

    if not ops:
        return _plan(message=f"Nothing could move {phrase} — there is no position there that keeps "
                             f"a {aisle:.2f} m aisle and stays clear of the exits, so I left "
                             f"everything where it is.")
    message = f"Moved {len(ops)} × {name} {phrase}."
    if stuck:
        message += f" {', '.join(stuck)} had no legal position there and stayed put."
    return _plan(ops=ops, message=message, detail=detail)


def _plan_clear(inputs):
    placements = inputs["placements"]
    if not placements:
        return _plan(message="The floor plan is already empty.")
    ops = [{"kind": "remove_placement", "placement_id": p["id"]} for p in placements]
    return _plan(ops=ops,
                 message=f"Cleared all {len(ops)} placed assets. Say “rearrange” and I will "
                         f"generate a compliant layout again.")


def _plan_rearrange(intent, inputs):
    # "rearrange for 150 guests" re-solves against a new headcount; the router
    # writes it to the project so the occupant-load check measures the same
    # number the seating was generated for.
    return _plan(ops=[{"kind": "rearrange", "occupancy": intent.get("guests")}],
                 message="Re-running the heuristic constraint solver.")


# ------------------------------------------------------------------ entry point


def plan_command(intent, inputs, assets_by_name):
    """Command -> operations. Pure: reads inputs, writes nothing."""
    action = intent.get("action")
    if action == "add":
        return _plan_add(intent, inputs, assets_by_name)
    if action == "remove":
        return _plan_remove(intent, inputs)
    if action == "move":
        return _plan_move(intent, inputs, assets_by_name)
    if action == "clear":
        return _plan_clear(inputs)
    if action == "rearrange":
        return _plan_rearrange(intent, inputs)
    return _plan(message="")


# ------------------------------------------------------------------ questions


def facts(inputs, summary):
    """Everything the assistant is allowed to state about this project.

    Assembled from the loaded geometry and the rule engine's own verdict, so an
    answer composed from this block cannot contain a number the engine did not
    produce.
    """
    width, height = inputs["width"], inputs["height"]
    placements = inputs["placements"]
    inventory = {}
    for p in placements:
        inventory[p.get("name", "Unknown")] = inventory.get(p.get("name", "Unknown"), 0) + 1
    seated = sum(SEATS.get(p.get("name", ""), 0) for p in placements)
    exits = [d for d in inputs["doors"] if str(d.get("type", "")).lower() in ("entrance", "exit")]

    return {
        "room": {"width_m": round(width, 2), "height_m": round(height, 2),
                 "area_sqm": round(width * height, 1)},
        "planned_guests": inputs.get("occupancy") or 0,
        "seats_placed": seated,
        "inventory": inventory,
        "exits": [{"wall": d.get("wall"), "width_m": d.get("width"), "type": d.get("type")}
                  for d in exits],
        "occupancy_class": summary.get("occupancy_class_label"),
        "load_factor_sqm_per_person": summary.get("load_factor"),
        "max_occupant_load": summary.get("max_occupant_load"),
        "compliance_score": summary.get("score"),
        "checks": [{"rule": c["rule_id"], "metric": c.get("metric"), "title": c["title"],
                    "status": c["status"], "detail": c["detail"]}
                   for c in summary.get("checks", [])],
        "rules": {metric: {"value": float(r.Frcode_Value), "unit": r.Frcode_Unit,
                           "section": r.Frcode_Section, "description": r.Frcode_Description}
                  for metric, r in inputs["rules"].items()},
    }


# Question keyword -> the rule metric that answers it, mirroring the wording
# planners used in the compliance NLP screen (English and Cebuano/Tagalog).
QUESTION_RULES = (
    (r"aisle|corridor|lapad|walkway|gap", "Aisle_Width_Min"),
    (r"clearance|obstruct|blocked|harang", "Exit_Clearance_Min"),
    (r"extinguisher|fire ext", "Extinguisher_Spacing_Max"),
    (r"travel|distansya|egress distance", "Travel_Dist_Max"),
    (r"dead[\s-]?end", "DeadEnd_Corridor_Max"),
    (r"exit width|door width|lapad sa pultahan", "Exit_Width_Min"),
)


def answer_question(question, data):
    """Deterministic answer from the facts block. No model, no invention."""
    q = (question or "").lower()
    room, checks = data["room"], data["checks"]

    for pattern, metric in QUESTION_RULES:
        if re.search(pattern, q):
            rule = data["rules"].get(metric)
            if not rule:
                return f"The {metric.replace('_', ' ').lower()} rule is not configured on this system yet."
            check = next((c for c in checks if c.get("metric") == metric), None)
            answer = (f"{rule['description']} Enforced threshold: {rule['value']} "
                      f"{rule['unit'] or ''} ({rule['section']}).").replace("  ", " ")
            if check:
                answer += f" This layout: {check['status'].upper()} — {check['detail']}"
            return answer

    if re.search(r"how many (?:people|guests|persons|tao)|capacity|occupan|pila ka tao", q):
        parts = [f"The rule engine rates this {room['area_sqm']} sqm room at "
                 f"{data['max_occupant_load']} people"]
        if data["load_factor_sqm_per_person"]:
            parts.append(f" at {data['load_factor_sqm_per_person']} sqm per person "
                         f"({data['occupancy_class']})")
        parts.append(f". You have planned for {data['planned_guests']} guests, and the assets "
                     f"placed so far seat {data['seats_placed']}.")
        return "".join(parts)

    if re.search(r"how many|what.*(?:placed|assets|inventory)|ilan|pila", q):
        if not data["inventory"]:
            return "Nothing is placed on this floor plan yet."
        listing = ", ".join(f"{n} × {name}" for name, n in sorted(data["inventory"].items()))
        return (f"Placed right now: {listing}. Those seat {data['seats_placed']} of your "
                f"{data['planned_guests']} guests.")

    if re.search(r"complian|score|violation|pass|fail|safe|legal|ra ?9514", q):
        failing = [c for c in checks if c["status"] == "fail"]
        head = f"This layout scores {data['compliance_score']}% against RA 9514."
        if not failing:
            return head + " Every rule the engine checks currently passes."
        return head + " Failing: " + "; ".join(f"{c['title']} — {c['detail']}" for c in failing)

    if re.search(r"exit|labasan|door", q):
        if not data["exits"]:
            return "This venue has no egress doors defined yet — add them in the Layout Editor."
        listing = ", ".join(f"{e['type']} {e['width_m']} m on the {e['wall']} wall"
                            for e in data["exits"])
        return f"This venue has {len(data['exits'])} egress openings: {listing}."

    if re.search(r"size|dimension|how big|area|sqm|square", q):
        return (f"The room is {room['width_m']} m × {room['height_m']} m "
                f"({room['area_sqm']} sqm) as the compliance engine measures it.")

    return ("I can answer questions about this room's size, its occupant load, what is placed, "
            "the RA 9514 thresholds (aisle, exit clearance, exit width, travel distance, "
            "extinguisher coverage), and why this layout scores what it does. I can also add, "
            "move or remove assets — try “add 4 tables near the stage”.")


def seating(inputs):
    """Seats the placed assets provide, against the headcount planned for.

    A room's legal occupant load and its seated capacity are different numbers
    — the review screen shows both, so this travels alongside the engine's
    verdict rather than being inferred from it.
    """
    placed = inputs["placements"]
    return {
        "seats_placed": sum(SEATS.get(p.get("name", ""), 0) for p in placed),
        "planned_guests": int(inputs.get("occupancy") or 0),
        "assets_placed": len(placed),
    }


def suggestions(inputs, summary):
    """Starter prompts grounded in this project's actual state."""
    placements = inputs["placements"]
    seated = sum(SEATS.get(p.get("name", ""), 0) for p in placements)
    guests = int(inputs.get("occupancy") or 0)
    out = []
    if guests and seated < guests:
        out.append(f"Seat the remaining {guests - seated} guests")
    if not any("Booth" in p.get("name", "") for p in placements):
        out.append("Add 4 exhibition booths along the left wall")
    if any(c["status"] == "fail" for c in summary.get("checks", [])):
        out.append("Why is this layout failing?")
    else:
        out.append("How many people can this room legally hold?")
    out.append("Move the buffet to the back")
    return out[:4]
