"""Normalize uploaded vector artwork to self-contained, static SVG."""
import math
import re
import xml.etree.ElementTree as ET

SVG_NS = "http://www.w3.org/2000/svg"
XLINK_NS = "http://www.w3.org/1999/xlink"
ET.register_namespace("", SVG_NS)

TAGS = set("svg g defs path rect circle ellipse line polyline polygon text tspan title desc linearGradient radialGradient stop clipPath mask pattern use symbol marker filter feGaussianBlur feOffset feFlood feColorMatrix feBlend feComposite feMerge feMergeNode feDropShadow".split())
PROPERTIES = set("fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset opacity color clip-path clip-rule mask filter flood-color flood-opacity color-interpolation-filters font-family font-size font-style font-weight text-anchor dominant-baseline visibility display vector-effect stop-color stop-opacity marker-start marker-end marker-mid".split())
ATTRIBUTES = PROPERTIES | set("id class viewBox preserveAspectRatio width height x y x1 y1 x2 y2 cx cy r rx ry d points transform dx dy rotate textLength lengthAdjust gradientUnits gradientTransform spreadMethod offset fx fy fr clipPathUnits maskUnits maskContentUnits patternUnits patternContentUnits patternTransform refX refY markerWidth markerHeight markerUnits orient stdDeviation in in2 result mode operator type values k1 k2 k3 k4 edgeMode filterUnits primitiveUnits".split())
LOCAL_ID = r"[A-Za-z0-9_.:-]+"
LOCAL_URL = re.compile(rf"url\(\s*['\"]?(#{LOCAL_ID})['\"]?\s*\)", re.I)
SELECTOR = re.compile(r"[.#]?[A-Za-z_][\w-]*\Z")
UNSAFE_VALUE = re.compile(r"\\|(?:https?|javascript|data|file):|//|@|expression\s*\(", re.I)


def _value(value):
    if UNSAFE_VALUE.search(value):
        raise ValueError("SVG artwork must not contain external links or executable styles.")
    if re.search(r"url\s*\(", value, re.I):
        if not LOCAL_URL.fullmatch(value.strip()):
            raise ValueError("SVG artwork may reference only definitions inside the same file.")
        return f"url({LOCAL_URL.fullmatch(value.strip()).group(1)})"
    return value


def _declarations(style):
    result = {}
    for declaration in style.split(";"):
        if not declaration.strip():
            continue
        name, separator, value = declaration.partition(":")
        if not separator:
            raise ValueError("SVG styles could not be read. Export a plain SVG.")
        name = name.strip().lower()
        value = re.sub(r"\s*!important\s*$", "", value.strip(), flags=re.I)
        # Validate even discarded properties, so imports/links cannot hide there.
        value = _value(value)
        if name in PROPERTIES:
            result[name] = value
    return result


def _stylesheet(text):
    text = re.sub(r"/\*.*?\*/", "", text or "", flags=re.S)
    rules = []
    while text.strip():
        match = re.match(r"\s*([^{}]+)\{([^{}]*)\}", text)
        if not match:
            raise ValueError("SVG styles could not be read. Export a plain SVG with inline styles.")
        declarations = _declarations(match.group(2))
        for selector in match.group(1).split(","):
            selector = selector.strip()
            if not SELECTOR.fullmatch(selector):
                raise ValueError("SVG styles use unsupported selectors. Export a plain SVG with inline styles.")
            specificity = 2 if selector.startswith("#") else 1 if selector.startswith(".") else 0
            rules.append((specificity, selector, declarations))
            if len(rules) > 512:
                raise ValueError("SVG artwork has too many style rules. Simplify it before uploading.")
        text = text[match.end():]
    return rules


def _matches(node, selector):
    if selector.startswith("#"):
        return node.get("id") == selector[1:]
    if selector.startswith("."):
        return selector[1:] in node.get("class", "").split()
    return node.tag.rsplit("}", 1)[-1] == selector


def _length(value):
    match = re.fullmatch(r"\s*([\d.+eE-]+)\s*(px|pt|mm|cm|in|pc)?\s*", value or "")
    if not match:
        raise ValueError("SVG needs a viewBox or numeric width and height.")
    return float(match.group(1)) * {None: 1, "px": 1, "pt": 96 / 72, "mm": 96 / 25.4, "cm": 96 / 2.54, "in": 96, "pc": 16}[match.group(2)]


def sanitize_svg(raw):
    if len(raw) > 1024 * 1024:
        raise ValueError("Choose an SVG smaller than 1 MB.")
    try:
        text = raw.decode("utf-8-sig")
        if re.search(r"<!\s*(?:DOCTYPE|ENTITY)|<\?xml-stylesheet", text, re.I):
            raise ValueError("SVG artwork must not include document types, entities, or external stylesheets.")
        root = ET.fromstring(text)
    except (UnicodeError, ET.ParseError) as exc:
        raise ValueError("SVG artwork could not be read. Upload a valid SVG file.") from exc
    if root.tag not in ("svg", f"{{{SVG_NS}}}svg"):
        raise ValueError("Upload a valid SVG file with an svg root element.")

    rules = []
    count = 0

    def clean(node, depth=0):
        nonlocal count
        count += 1
        if count > 5000 or depth > 64:
            raise ValueError("SVG artwork is too complex. Simplify it before uploading.")
        tag = node.tag.rsplit("}", 1)[-1]
        namespace = node.tag[1:].split("}", 1)[0] if node.tag.startswith("{") else ""
        if namespace not in ("", SVG_NS) or tag == "metadata":
            return False  # discard editor metadata and foreign namespaces
        if tag == "style":
            rules.extend(_stylesheet(node.text))
            if len(rules) > 512:
                raise ValueError("SVG artwork has too many style rules. Simplify it before uploading.")
            return False
        if tag not in TAGS:
            raise ValueError(f"SVG element '{tag}' is unsupported. Use static vector shapes and text.")
        node.tag = f"{{{SVG_NS}}}{tag}"
        attributes = {}
        for name, value in node.attrib.items():
            local = name.rsplit("}", 1)[-1]
            if local.lower().startswith("on") or name == "{http://www.w3.org/XML/1998/namespace}base":
                raise ValueError("SVG artwork must not contain scripts or event handlers.")
            if name.startswith("{") and name != f"{{{XLINK_NS}}}href":
                continue
            if local == "href":
                if tag != "use" or not re.fullmatch(rf"#{LOCAL_ID}", value):
                    raise ValueError("SVG artwork may reference only definitions inside the same file.")
                attributes["href"] = value
            elif local == "style":
                attributes["style"] = value
            elif local in ATTRIBUTES:
                attributes[local] = _value(value)
        node.attrib.clear()
        node.attrib.update(attributes)
        for child in list(node):
            if not clean(child, depth + 1):
                node.remove(child)
        return True

    clean(root)
    rules.sort(key=lambda rule: rule[0])  # stable order within specificity
    ids = {}
    for node in root.iter():
        identifier = node.get("id")
        if identifier:
            if not re.fullmatch(LOCAL_ID, identifier) or identifier in ids:
                raise ValueError("SVG definitions must have unique, simple IDs.")
            ids[identifier] = node
        for _, selector, declarations in rules:
            if _matches(node, selector):
                node.attrib.update(declarations)
        node.attrib.update(_declarations(node.attrib.pop("style", "")))

    # Bound internal <use> expansion and reject recursive references.
    budget = 0

    def check_references(node, ancestors=(), depth=0):
        nonlocal budget
        budget += 1
        if budget > 20000 or depth > 128 or node in ancestors:
            raise ValueError("SVG definitions contain recursive or overly complex references.")
        target = node.get("href")
        if target:
            definition = ids.get(target[1:])
            if definition is None:
                raise ValueError("SVG artwork references a missing definition.")
            check_references(definition, (*ancestors, node), depth + 1)
        for child in node:
            check_references(child, (*ancestors, node), depth + 1)

    check_references(root)
    try:
        bounds = [float(part) for part in re.split(r"[\s,]+", root.get("viewBox", "").strip())] if root.get("viewBox") else [0, 0, _length(root.get("width")), _length(root.get("height"))]
        if len(bounds) != 4 or not all(math.isfinite(n) and abs(n) <= 1_000_000 for n in bounds) or min(bounds[2:]) <= 0:
            raise ValueError
    except (ValueError, OverflowError) as exc:
        raise ValueError("SVG needs a valid viewBox or positive numeric width and height.") from exc
    root.set("viewBox", " ".join(f"{n:g}" for n in bounds))
    scale = 1024 / max(bounds[2:])
    root.set("width", f"{bounds[2] * scale:g}")
    root.set("height", f"{bounds[3] * scale:g}")
    root.set("preserveAspectRatio", "xMidYMid meet")
    output = ET.tostring(root, encoding="utf-8")
    if len(output) > 1024 * 1024:
        raise ValueError("SVG artwork is too complex. Simplify it before uploading.")
    return output
