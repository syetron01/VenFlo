"""What a replaced photo or a reset invalidates on a capture.

Calibration stores a pixel span measured on one specific photo. Nothing about
that pair is portable: retake the photo and the span no longer points at
anything, start over and it describes a room that is gone. These rules live
here — pure, no database — so the router does only I/O and the invariants are
unit-testable.
"""


def clear_derived(capture):
    """Drop the derived room. Anything measured from the old photos is stale."""
    capture.Capture_DerivedWidth = None
    capture.Capture_DerivedHeight = None
    capture.Capture_GeneratedPolygon = None
    capture.Capture_OverallConfidence = None
    capture.Capture_Diagnostics = None


def clear_calibration(capture):
    """Drop the scale reference. Every derived number rests on it."""
    capture.Capture_RefLengthM = None
    capture.Capture_RefPixels = None
    capture.Capture_RefImageWidth = None
    capture.Capture_RefEstimated = False
    capture.Capture_RefLabel = None
    capture.Capture_RefCorner = None
    capture.Capture_DefaultHeightUsed = None


def set_calibration_ref(capture, *, length_m, pixels, image_width, label,
                        estimated, corner=None):
    """Record a confirmed reference and the corner it was measured on."""
    capture.Capture_RefLengthM = length_m
    capture.Capture_RefPixels = pixels
    capture.Capture_RefImageWidth = image_width
    capture.Capture_RefEstimated = estimated
    capture.Capture_RefLabel = label
    capture.Capture_RefCorner = corner
    capture.Capture_DefaultHeightUsed = length_m


def replace_photo(capture, corner):
    """A corner photo was replaced. Returns True when the scale was cleared.

    The trace drawn on this corner is meaningless on the new photo, and so is
    any derived room; if this was the calibration's own photo, the scale goes
    too and the planner re-confirms it. The capture also leaves Confirmed: it
    no longer describes the photos on file.
    """
    traced = dict(capture.Capture_ManualWalls or {})
    if corner in traced:
        traced.pop(corner)
        capture.Capture_ManualWalls = traced or None

    clear_derived(capture)
    capture.Capture_Status = "Pending Review"

    if capture.Capture_RefCorner and capture.Capture_RefCorner == corner:
        clear_calibration(capture)
        return True
    return False


def reset_capture(capture):
    """Start over: photos are deleted by the router; everything measured from
    them — scale included — goes with them."""
    clear_derived(capture)
    clear_calibration(capture)
    capture.Capture_ManualWalls = None
    capture.Capture_Status = "Pending Review"
