"""Report formatting + frozen-storage helpers.

Run with:  .venv/Scripts/python.exe -m pytest tests/test_reports_storage.py -v
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402

from app.reports import storage  # noqa: E402
from app.reports.format import csv_cell, display_metric, fmt_metric, slug  # noqa: E402


def test_csv_cell_guards_formula_prefixes():
    assert csv_cell("=SUM(A1)") == "'=SUM(A1)"
    assert csv_cell("+1") == "'+1"
    assert csv_cell("-1") == "'-1"
    assert csv_cell("@cmd") == "'@cmd"


def test_csv_cell_leaves_plain_text_and_none():
    assert csv_cell("v3 saved") == "v3 saved"
    assert csv_cell(None) == ""


def test_fmt_metric_preserves_none():
    assert fmt_metric(None) is None
    assert fmt_metric(0) == 0


def test_display_metric_labels_missing_values():
    assert display_metric(None) == "Not measured"
    assert display_metric(83.5, "%") == "83.5%"


def test_slug_is_filename_safe():
    assert slug("Grand Ballroom / 2nd Floor") == "Grand-Ballroom---2nd-Floor"
    assert slug("") == "layout"


def test_media_and_extension_by_format():
    assert storage.report_media_type("PDF") == "application/pdf"
    assert storage.report_media_type("CSV") == "text/csv"
    assert storage.report_extension("PDF") == "pdf"
    assert storage.report_extension("CSV") == "csv"


def test_save_then_read_is_byte_identical(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "REPORTS_DIR", tmp_path)
    data = b"%PDF-1.4 frozen snapshot"
    path = storage.save_report_bytes(42, "PDF", data)
    assert path.name == "report_42.pdf"
    assert storage.read_report_bytes(path) == data


def test_read_missing_report_raises(tmp_path, monkeypatch):
    monkeypatch.setattr(storage, "REPORTS_DIR", tmp_path)
    with pytest.raises(FileNotFoundError):
        storage.read_report_bytes(storage.report_path(99, "CSV"))
