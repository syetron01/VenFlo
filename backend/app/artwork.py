"""Catalog artwork validation. Images never define physical asset geometry."""
import base64
import binascii

ARTWORK_KEYS = {
    "round-table", "rectangular-table", "folding-chair", "lounge-sofa",
    "cocktail-table", "stage-small", "stage-large", "exhibition-booth",
    "registration-desk", "buffet-station", "exit-sign", "extinguisher",
    "direction-sign",
    "dynamic-round-table", "dynamic-rectangular-table",
    "dynamic-square-table", "dynamic-oval-table",
}


def validate_artwork_key(value):
    if value is not None and value not in ARTWORK_KEYS:
        raise ValueError("Choose an artwork from the catalog.")
    return value


def validate_artwork_image(value):
    if value is None:
        return None
    svg_prefix = "data:image/svg+xml;base64,"
    if value.startswith(svg_prefix):
        if len(value) > 1_400_000:
            raise ValueError("Choose an SVG smaller than 1 MB.")
        try:
            raw = base64.b64decode(value[len(svg_prefix):], validate=True)
        except (ValueError, binascii.Error) as exc:
            raise ValueError("SVG artwork could not be read.") from exc
        from app.svg_artwork import sanitize_svg
        return svg_prefix + base64.b64encode(sanitize_svg(raw)).decode("ascii")
    prefix = "data:image/png;base64,"
    if not value.startswith(prefix) or len(value) > 2_800_000:
        raise ValueError("Artwork must be a static SVG (up to 1 MB) or PNG image (up to 2 MB).")
    try:
        raw = base64.b64decode(value[len(prefix):], validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ValueError("Artwork image could not be read.") from exc
    if not raw.startswith(b"\x89PNG\r\n\x1a\n") or len(raw) > 2 * 1024 * 1024:
        raise ValueError("Artwork must be a PNG image smaller than 2 MB.")
    import cv2
    import numpy as np
    # Check dimensions before decoding to avoid allocating a giant pixel array.
    if len(raw) < 24 or raw[12:16] != b"IHDR":
        raise ValueError("Artwork PNG is incomplete.")
    width = int.from_bytes(raw[16:20], "big")
    height = int.from_bytes(raw[20:24], "big")
    if not (1 <= width <= 2048 and 1 <= height <= 2048):
        raise ValueError("Artwork dimensions must be between 1 and 2048 pixels.")
    pixels = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    if pixels is None:
        raise ValueError("Artwork image could not be read.")
    # Re-encode: stored/public artwork contains pixels, not uploaded metadata.
    ok, encoded = cv2.imencode(".png", pixels)
    if not ok or encoded.nbytes > 2 * 1024 * 1024:
        raise ValueError("Artwork image could not be saved within the 2 MB limit.")
    return prefix + base64.b64encode(encoded.tobytes()).decode("ascii")
