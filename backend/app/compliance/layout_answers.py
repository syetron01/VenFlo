"""Read-only layout answers available even when the language model is offline."""
import re
from collections import Counter


def layout_fact_reply(query, inputs):
    """Return saved facts and their measurements, never a compliance inference."""
    if not inputs:
        return None
    q = query.lower()
    if re.search(r"\b(required|requirement|legal|allowed|minimum|maximum|must|should|safe|comply|compliant|enough|can i|could i)\b", q):
        return None
    placements = inputs.get("placements") or []
    dimensions = bool(re.search(r"\b(size|dimensions?|width|height|length|wide|long|big|area|square|sqm|sukat|laki)\b", q))
    location = bool(re.search(r"\b(where|location|position|located|saan)\b", q))
    count = bool(re.search(r"\b(how many|number of|count|ilan|list)\b", q))
    if dimensions and re.search(r"\b(room|hall|venue|floor|layout|space)\b", q) and not re.search(r"\b(aisles?|exits?|doors?|tables?|booths?|stage)\b", q):
        w, h = float(inputs["width"]), float(inputs["height"])
        text = f"The saved venue dimensions are {w:g} × {h:g} m."
        boundary = inputs.get("boundary") or {}
        if boundary.get("kind", "rectangular") == "rectangular" and not boundary.get("architecture"):
            text += f" Its rectangular floor area is {w * h:g} m²."
        else:
            text += " Those dimensions describe its bounding box; walls and excluded floor can reduce usable area."
        return text, [text]
    if (count or location) and re.search(r"\b(doors?|exits?|entrances?)\b", q):
        doors = inputs.get("doors") or []
        kind = "exit" if re.search(r"\bexits?\b", q) else "entrance" if re.search(r"\bentrances?\b", q) else None
        selected = [d for d in doors if kind is None or d.get("type") == kind]
        title = {"exit": "designated exit doors", "entrance": "entrance doors", None: "doors"}[kind]
        details = [f"{d.get('id') or 'Door'}: {d.get('type') or 'standard'} on the {d.get('wall') or 'recorded boundary'}"
                   + (f", {float(d['width']):g} m wide" if d.get('width') is not None else "") for d in selected[:12]]
        return f"The saved layout has {len(selected)} {title}." + (" " + "; ".join(details) + "." if details else ""), details[:4]
    # Match project asset names as well as instance labels, including common plurals.
    terms = {word.rstrip('s') for word in re.findall(r"[a-z]+", q) if len(word) >= 4}
    generic = {"where", "what", "which", "many", "number", "count", "list", "size", "dimension", "width", "height", "length", "wide", "long", "located", "location", "position", "show", "tell", "have", "there", "this", "layout", "floor", "plan", "asset", "furniture", "room", "venue"}
    terms -= generic
    named = [p for p in placements if len(p.get('label') or '') >= 3 and re.search(
        rf"(?<!\w){re.escape(p['label'].lower())}(?!\w)", q)]
    selected = named or [p for p in placements if terms & {word.rstrip('s') for word in re.findall(
        r"[a-z]+", f"{p.get('name', '')} {p.get('label', '')}".lower()) if len(word) >= 4}]
    if selected and (count or location or dimensions):
        groups = Counter(p.get("name") or "Unnamed asset" for p in selected)
        inventory = ", ".join(f"{amount} × {name}" for name, amount in groups.items())
        if count and not location and not dimensions:
            return f"The saved layout contains {inventory} ({len(selected)} placed assets in total).", [inventory]
        details = []
        for p in selected[:8]:
            label = p.get("label") or p.get("name") or "Asset"
            detail = f"{label}: {float(p['w']):g} × {float(p['h']):g} m" if dimensions else label
            cfg = p.get("config")
            if isinstance(cfg, dict) and cfg.get("chairs") is not None:
                detail += f" ({int(cfg['chairs'])} chairs)"
            if location:
                detail += f" at x={float(p['x']):g}, y={float(p['y']):g} m from the venue's top-left corner"
            details.append(detail)
        suffix = f" Showing {len(details)} of {len(selected)} matching assets." if len(selected) > len(details) else ""
        return "; ".join(details) + "." + suffix, details[:4]
    if (count and re.search(r"\b(assets?|furniture|items?|objects?)\b", q)) or re.search(r"\b(what.*(?:in|on).*(?:layout|plan|room)|layout overview|describe.*(?:layout|room))\b", q):
        groups = Counter(p.get("name") or "Unnamed asset" for p in placements)
        details = [f"{amount} × {name}" for name, amount in groups.items()]
        return f"The saved layout contains {len(placements)} placed assets." + (" " + "; ".join(details[:12]) + "." if details else ""), details[:4]
    return None
