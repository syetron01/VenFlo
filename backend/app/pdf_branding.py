"""Shared branding helpers for ReportLab PDF exports."""

from pathlib import Path

from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, Spacer

LOGO_PATH = Path(__file__).resolve().parent / "assets" / "logo.png"


def brand_header(title: str, subtitle: str, title_style, subtitle_style) -> list:
    """Return flowables for the centered VenFlo logo, report title, and subtitle."""
    items = []
    if LOGO_PATH.is_file():
        logo = Image(str(LOGO_PATH), width=17.5 * mm, height=13 * mm, kind="proportional", mask="auto")
        logo.hAlign = "CENTER"
        items.append(logo)
        items.append(Spacer(1, 2 * mm))
    items.append(Paragraph(title, title_style))
    items.append(Paragraph(subtitle, subtitle_style))
    return items
