"""Shared formatting for generated reports."""

from datetime import date, datetime


def csv_cell(value):
    """Guard against spreadsheet formula injection from free text."""
    text = "" if value is None else str(value)
    return f"'{text}" if text[:1] in ("=", "+", "-", "@") else text


def fmt_metric(value):
    """Null stays null; the caller decides how to label missing values."""
    return None if value is None else value


def display_metric(value, suffix=""):
    """Human label for report tables: missing values are never shown as 0."""
    return "Not measured" if value is None else f"{value}{suffix}"


def slug(name):
    keep = [c if (c.isalnum() or c in "-_") else "-" for c in (name or "layout")]
    return "".join(keep).strip("-")[:60] or "layout"


def format_timestamp(value, fallback="Not recorded"):
    if value is None:
        return fallback
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)
