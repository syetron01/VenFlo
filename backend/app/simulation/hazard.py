"""
Hazard scenarios for evacuation simulation.

A hazard is CONFIGURATION over the existing Social Force Model, not a separate
engine. Building `fire_engine.py` and `earthquake_engine.py` would double the
validation burden and neither would be as trustworthy as the one engine that
is already checked against RiMEA Tests 6 and 12 and Wuppertal 2018.

A hazard can change four things:

  blocked_exits         doors made unusable — the defining feature of a fire
                        evacuation. Occupants must re-route to what remains,
                        which is exactly what rule d2 (exit separation ≥ ½ the
                        room diagonal) exists to protect against.
  speed_modifier        walking speed scale — debris underfoot after a quake,
                        smoke reducing visibility.
  pre_movement_seconds  delay before anyone starts moving. Fire engineering
                        defines RSET as detection + alarm + pre-movement +
                        travel; the engine measures travel only. At a
                        conference people finish conversations and look for
                        their bag first, and this term usually dominates.
  shelter_seconds       a period during which occupants do NOT evacuate.

That last one is why earthquake is modelled the way it is here.

EARTHQUAKE — WHAT THIS DOES AND DOES NOT MODEL
----------------------------------------------
During shaking the correct behaviour is Drop, Cover, Hold On — NOT evacuation.
Flowing agents toward doors while the ground moves would simulate the wrong
behaviour and produce a confident-looking number for something this model
cannot represent. So the shaking period is treated as a delay before egress
begins, and the useful question during it — "does everyone have sturdy cover
within reach?" — is answered separately as a geometric coverage check, in the
same deterministic style as the fire-extinguisher rule.

This module does NOT model falling debris, ceiling fixtures, structural
response or collapse. No survivability verdict is derived from it, and none
should be inferred.
"""

from dataclasses import dataclass, field

# Named scenarios the UI offers. Values are defaults a planner can override.
SCENARIOS = {
    "none": {
        "label": "Normal egress",
        "description": "Orderly departure with every exit available.",
        "speed_modifier": 1.0,
        "pre_movement_seconds": 0.0,
        "shelter_seconds": 0.0,
    },
    "fire": {
        "label": "Fire",
        "description": (
            "One or more exits are unusable and occupants re-route to what "
            "remains. Pre-movement reflects the delay between alarm and "
            "first movement."
        ),
        "speed_modifier": 1.0,
        # 60 s is a conventional office/assembly pre-movement allowance for an
        # alerted, unfamiliar population. Admin-tunable, not a code value.
        "pre_movement_seconds": 60.0,
        "shelter_seconds": 0.0,
    },
    "earthquake": {
        "label": "Earthquake",
        "description": (
            "Occupants shelter in place during shaking, then evacuate over "
            "debris. Structural response is NOT modelled."
        ),
        # Slower going: debris underfoot and aftershock caution.
        "speed_modifier": 0.7,
        "pre_movement_seconds": 15.0,
        # Strong-motion duration for a damaging event; the egress model does
        # not run during this window.
        "shelter_seconds": 45.0,
    },
}

MAX_DELAY_SECONDS = 600.0


@dataclass
class Hazard:
    scenario: str = "none"
    blocked_exits: list = field(default_factory=list)
    speed_modifier: float = 1.0
    pre_movement_seconds: float = 0.0
    shelter_seconds: float = 0.0
    # Blocks that were asked for but not applied, because honouring them would
    # have left no way out. Reported rather than dropped: a run whose record
    # says "both exits blocked" but which simulated with both open is a lie
    # about the only number anyone cares about.
    blocked_ignored: list = field(default_factory=list)

    def resolve_against(self, doors):
        """Drop any block that would leave the room with no egress at all.

        Called once, before the geometry is built, so blocked_exits afterwards
        is exactly what the simulation ran with.
        """
        _, ignored = usable_exits(doors, self.blocked_exits)
        if ignored:
            self.blocked_ignored = ignored
            self.blocked_exits = [d for d in self.blocked_exits if d not in ignored]
        return self

    @property
    def delay_seconds(self) -> float:
        """Time before travel begins — added to travel time to report RSET."""
        return self.shelter_seconds + self.pre_movement_seconds

    @property
    def is_active(self) -> bool:
        return (self.scenario != "none" or bool(self.blocked_exits)
                or self.delay_seconds > 0 or self.speed_modifier != 1.0)

    def to_dict(self) -> dict:
        return {
            "scenario": self.scenario,
            "label": SCENARIOS.get(self.scenario, {}).get("label", self.scenario),
            "blocked_exits": list(self.blocked_exits),
            "speed_modifier": self.speed_modifier,
            "pre_movement_seconds": self.pre_movement_seconds,
            "shelter_seconds": self.shelter_seconds,
            "delay_seconds": self.delay_seconds,
            "blocked_ignored": list(self.blocked_ignored),
        }


def parse_hazard(raw) -> Hazard:
    """Build a Hazard from untrusted request input.

    Falls back to scenario defaults for anything not supplied, and clamps every
    numeric field — this feeds a CPU-bound simulation, so an unbounded delay or
    a zero speed modifier must not be reachable from the API.
    """
    if not isinstance(raw, dict):
        return Hazard()

    scenario = str(raw.get("scenario") or "none")
    if scenario not in SCENARIOS:
        scenario = "none"
    defaults = SCENARIOS[scenario]

    def num(key, lo, hi):
        value = raw.get(key)
        if value is None:
            value = defaults[key]
        try:
            value = float(value)
        except (TypeError, ValueError):
            value = defaults[key]
        return max(lo, min(hi, value))

    blocked = raw.get("blocked_exits") or []
    if not isinstance(blocked, (list, tuple)):
        blocked = []
    # Door IDs are opaque strings; de-duplicate and cap so a caller cannot pass
    # a pathological list.
    blocked = list(dict.fromkeys(str(d) for d in blocked))[:32]

    return Hazard(
        scenario=scenario,
        blocked_exits=blocked,
        speed_modifier=num("speed_modifier", 0.25, 2.0),
        pre_movement_seconds=num("pre_movement_seconds", 0.0, MAX_DELAY_SECONDS),
        shelter_seconds=num("shelter_seconds", 0.0, MAX_DELAY_SECONDS),
    )


def usable_exits(doors, blocked_exits):
    """Doors still available for egress.

    A blocked door remains a physical opening in the wall — the geometry does
    not change — it simply stops being a destination. If a hazard would block
    every exit the block is ignored and reported, because a simulation with no
    reachable exit produces no information at all; "there is no way out" is a
    finding for the compliance engine, not a crowd model.
    """
    blocked = set(blocked_exits or [])
    if not blocked:
        return list(doors), []
    remaining = [d for d in doors if str(d.get("id")) not in blocked]
    if not remaining:
        # Refuse to block the last way out, and say which blocks were dropped.
        return list(doors), sorted(blocked)
    return remaining, []


def cover_assessment(width, height, placements, reach_m=2.0):
    """Earthquake shelter-in-place coverage — a geometric check, not a flow model.

    During shaking the actionable question a layout tool can answer is whether
    occupants can reach sturdy cover. Sampled on a 1 m grid over open floor:
    a cell is covered when a table-like placement lies within `reach_m`.

    Deliberately advisory: RA 9514 is the Fire Code and contains no clause on
    seismic cover, so this must never be presented alongside cited fire-code
    findings as though it carried the same authority.
    """
    STURDY = ("table", "desk", "counter", "bar", "station")
    shelters = [
        p for p in placements
        if any(k in f"{p.get('label') or ''} {p.get('name') or ''}".lower() for k in STURDY)
    ]

    covered = 0
    total = 0
    uncovered_points = []
    y = 0.5
    while y < height:
        x = 0.5
        while x < width:
            # Skip cells inside furniture — nobody stands there.
            inside = any(p["x"] <= x <= p["x"] + p["w"] and p["y"] <= y <= p["y"] + p["h"]
                         for p in placements)
            if not inside:
                total += 1
                near = any(
                    max(s["x"] - x, 0.0, x - (s["x"] + s["w"])) ** 2
                    + max(s["y"] - y, 0.0, y - (s["y"] + s["h"])) ** 2 <= reach_m ** 2
                    for s in shelters
                )
                if near:
                    covered += 1
                elif len(uncovered_points) < 200:
                    uncovered_points.append([round(x, 1), round(y, 1)])
            x += 1.0
        y += 1.0

    pct = round(100.0 * covered / total, 1) if total else None
    return {
        "reach_m": reach_m,
        "shelter_count": len(shelters),
        "sampled_cells": total,
        "covered_cells": covered,
        "covered_percent": pct,
        "uncovered_percent": round(100.0 - pct, 1) if pct is not None else None,
        "uncovered_points": uncovered_points,
        "advisory": (
            "Shelter coverage is advisory. RA 9514 is the Fire Code and does "
            "not specify seismic cover; this is not a cited code finding."
        ),
    }
