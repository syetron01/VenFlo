"""Photo storage for venue capture.

KB `26-chapter3-technology-stack-specifications.md` puts captured photos in
Google Cloud Storage. That needs a bucket and credentials this checkout does
not have, so files land on local disk under a configurable root and the stored
Photo_URL is a path this API serves. The interface is deliberately the two
functions a GCS backend would also implement, so swapping is a change here and
nowhere else.

Photos are content-addressed by project and corner, so re-shooting a corner
overwrites it rather than accumulating orphans.
"""

import mimetypes
import os
import re
from pathlib import Path

ROOT = Path(os.getenv("VENFLO_MEDIA_ROOT", "media")).resolve()
ALLOWED = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MIME_ALIASES = {"image/jpg": "image/jpeg", "image/pjpeg": "image/jpeg"}
MAX_BYTES = 12 * 1024 * 1024        # a phone photo; anything larger is a mistake


def sniff_image_type(data: bytes) -> str | None:
    """Detect JPEG/PNG/WebP from magic bytes when client MIME headers are generic."""
    if not data:
        return None
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def resolve_content_type(content_type: str | None, filename: str | None, data: bytes) -> str | None:
    """Normalize MIME aliases and fall back to filename / magic bytes for generic uploads."""
    normalized = (content_type or "").split(";")[0].strip().lower()
    normalized = MIME_ALIASES.get(normalized, normalized)
    if normalized in ALLOWED:
        return normalized
    guessed = (mimetypes.guess_type(filename or "")[0] or "").lower()
    guessed = MIME_ALIASES.get(guessed, guessed)
    if guessed in ALLOWED:
        return guessed
    sniffed = sniff_image_type(data)
    if sniffed in ALLOWED:
        return sniffed
    return normalized or guessed or None

_SAFE = re.compile(r"[^a-z0-9_-]+")


def _safe(part):
    return _SAFE.sub("-", str(part).lower()).strip("-") or "x"


def validate(content_type, size):
    """Reject what cannot be a corner photo before any of it is written."""
    if content_type not in ALLOWED:
        raise ValueError(
            f"Unsupported image type '{content_type}'. Use JPEG, PNG or WebP.")
    if size <= 0:
        raise ValueError("The uploaded file was empty.")
    if size > MAX_BYTES:
        raise ValueError(
            f"Image is {size // (1024 * 1024)} MB; the limit is {MAX_BYTES // (1024 * 1024)} MB.")


def save(proj_id, corner, content_type, data):
    """Write one corner photo, replacing any previous shot of that corner."""
    validate(content_type, len(data))
    folder = ROOT / f"project-{_safe(proj_id)}" / "capture"
    folder.mkdir(parents=True, exist_ok=True)
    # Drop older shots of this corner regardless of their extension.
    for old in folder.glob(f"{_safe(corner)}.*"):
        old.unlink(missing_ok=True)
    path = folder / f"{_safe(corner)}{ALLOWED[content_type]}"
    path.write_bytes(data)
    return f"/capture/media/project-{_safe(proj_id)}/capture/{path.name}"


def delete(proj_id, corner):
    """Remove any stored photo file for a project corner."""
    folder = ROOT / f"project-{_safe(proj_id)}" / "capture"
    if not folder.is_dir():
        return
    for old in folder.glob(f"{_safe(corner)}.*"):
        old.unlink(missing_ok=True)


def read(url):
    """Load bytes back for a stored photo URL, or None if it has gone."""
    rel = url.split("/capture/media/", 1)[-1]
    path = (ROOT / rel).resolve()
    # Containment check: a stored URL must never escape the media root.
    if not str(path).startswith(str(ROOT)) or not path.is_file():
        return None
    return path.read_bytes()


def resolve(relative):
    """Absolute path for a media-relative URL, or None if it escapes the root."""
    path = (ROOT / relative).resolve()
    if not str(path).startswith(str(ROOT)) or not path.is_file():
        return None
    return path
