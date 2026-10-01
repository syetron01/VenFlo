"""Project version snapshots — frozen layout history.

The builders at the top are pure: they turn loaded project state into the
snapshot payload, the diff between two snapshots, the stored change text,
and the CSV export. The async writers at the bottom are the only parts that
touch the database.
"""

import csv
import io
import json
from datetime import datetime, timezone

SNAPSHOT_FORMAT = 1
MOVE_EPSILON = 0.01      # metres — below this a relocation is float noise
ROTATION_EPSILON = 1     # degrees
CSV_HEADER = ["Version", "Date", "Layout accuracy", "Safety compliance",
              "Optimization", "Changes"]


def _fmt_metric(value):
    """CSV cell for a nullable metric: blank, never a fake zero."""
    return "" if value is None else f"{float(value):g}"


def _parsed(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (TypeError, ValueError):
            return None
    return value


def build_snapshot(project, inputs, summary, status):
    """Freeze the layout exactly as the engine measured it. Pure.

    `inputs` is `compliance.router.load_engine_inputs` output, so the frozen
    geometry is the resolved one (custom dimensions over template), and a
    snapshot cannot drift from what the checker saw.
    """
    return {
        "format": SNAPSHOT_FORMAT,
        "geometry": {
            "width": float(inputs["width"]),
            "height": float(inputs["height"]),
            "doors": inputs["doors"],
            "windows": inputs["windows"],
            "venue_type_id": project.Vntyp_ID,
        },
        "placements": [
            {
                "id": p["id"],
                "asset_id": p.get("asset_id"),
                "x": float(p["x"]),
                "y": float(p["y"]),
                "rotation": float(p["rotation"] or 0),
                "width": float(p["w"]),
                "height": float(p["h"]),
                "label": p["label"],
            }
            for p in inputs["placements"]
        ],
        "occupancy": inputs["occupancy"],
        "occupancy_class": (
            (summary or {}).get("occupancy_class")
            or inputs["project"].Proj_OccupancyClass
        ),
        "safety_score": (summary or {}).get("score"),
        "status": status,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
    }


def status_from_violations(violations):
    """The same Safe / Warning / Violation derivation `_persist_check` uses."""
    if any(v.get("Vltn_Severity") == "critical" for v in violations):
        return "violation"
    return "warning" if violations else "safe"


def _placement_index(snapshot):
    return {p["id"]: p for p in snapshot.get("placements", [])}


def _moved(before, after):
    return (
        abs(before["x"] - after["x"]) > MOVE_EPSILON
        or abs(before["y"] - after["y"]) > MOVE_EPSILON
        or abs((before.get("rotation") or 0) - (after.get("rotation") or 0)) > ROTATION_EPSILON
    )


def _opening_changes(kind, before, after):
    changes = []
    before_by_id = {o["id"]: o for o in before}
    after_by_id = {o["id"]: o for o in after}
    added = len(set(after_by_id) - set(before_by_id))
    removed = len(set(before_by_id) - set(after_by_id))
    if added:
        changes.append(f"added {added} {kind}{'s' if added != 1 else ''}")
    if removed:
        changes.append(f"removed {removed} {kind}{'s' if removed != 1 else ''}")
    for oid in set(before_by_id) & set(after_by_id):
        old_w = float(before_by_id[oid].get("width") or 0)
        new_w = float(after_by_id[oid].get("width") or 0)
        if abs(old_w - new_w) > MOVE_EPSILON:
            changes.append(
                f"{'widened' if new_w > old_w else 'narrowed'} {kind} {old_w:g} → {new_w:g} m")
    return changes


def diff_snapshots(previous, current):
    """Human phrases for what changed between two snapshots.

    `previous is None` describes the first version instead of an empty diff —
    the baseline row still has to say what it contains.
    """
    if previous is None:
        g = current["geometry"]
        n = len(current["placements"])
        return [f"Initial layout · {n} asset{'s' if n != 1 else ''} · {g['width']:g}×{g['height']:g} m"]

    changes = []
    before = _placement_index(previous)
    after = _placement_index(current)
    added = len(set(after) - set(before))
    removed = len(set(before) - set(after))
    moved = sum(1 for pid in set(before) & set(after) if _moved(before[pid], after[pid]))
    if added:
        changes.append(f"added {added} asset{'s' if added != 1 else ''}")
    if removed:
        changes.append(f"removed {removed} asset{'s' if removed != 1 else ''}")
    if moved:
        changes.append(f"moved {moved} asset{'s' if moved != 1 else ''}")

    pg, cg = previous["geometry"], current["geometry"]
    if (pg["width"], pg["height"]) != (cg["width"], cg["height"]):
        changes.append(
            f"resized room {pg['width']:g}×{pg['height']:g} → {cg['width']:g}×{cg['height']:g} m")
    changes.extend(_opening_changes("door", pg.get("doors", []), cg.get("doors", [])))
    changes.extend(_opening_changes("window", pg.get("windows", []), cg.get("windows", [])))

    if previous.get("occupancy") != current.get("occupancy"):
        changes.append(f"expected guests {previous.get('occupancy')} → {current.get('occupancy')}")
    if previous.get("occupancy_class") != current.get("occupancy_class"):
        changes.append(
            "occupancy classification "
            f"{previous.get('occupancy_class')} → {current.get('occupancy_class')}")
    if pg.get("venue_type_id") != cg.get("venue_type_id"):
        changes.append("venue template changed")
    return changes


def compose_changes(changes, note=None):
    """The stored `ProjV_Changes` text: auto phrases plus the planner's note."""
    text = " · ".join(changes) if changes else "No layout changes"
    note = (note or "").strip()
    return f"{text} — Note: {note}" if note else text


def needs_baseline(version_count, placement_count):
    """A project earns its first version only once a real layout exists."""
    return version_count == 0 and placement_count > 0


def project_has_layout(project, placements):
    """True when there is something to snapshot.

    The engine always resolves *some* geometry (it falls back to a 20×15
    room), so "has layout" is judged on stored state instead: custom
    dimensions, a venue template, or at least one asset.
    """
    custom = _parsed(project.Proj_CustomDimensions) or {}
    return (
        bool(custom.get("width") or custom.get("height"))
        or project.Vntyp_ID is not None
        or bool(placements)
    )


def versions_to_csv(versions):
    """The export, matching the mobile columns exactly (nulls are blank)."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(CSV_HEADER)
    for v in versions:
        writer.writerow([
            v.ProjV_Version,
            v.ProjV_CreatedAt.date().isoformat() if v.ProjV_CreatedAt else "",
            _fmt_metric(v.ProjV_LayoutAccuracy),
            _fmt_metric(v.ProjV_SafetyCompliance),
            _fmt_metric(v.ProjV_Optimization),
            v.ProjV_Changes or "",
        ])
    return buf.getvalue()
