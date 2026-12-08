"""Photo analysis progress and detected openings through the project handoff."""

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import cv2
import numpy as np
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.capture import router as routes
from app.capture.doorways import apply_doorways, locate_doorways
from app.capture.measure import CORNER_TARGETS
from app.capture.progress import MEDIA_TYPE
from app.capture.wall_rectification import rectified_wall_length
from app.models import CapturedPhoto, VenueCapture
from app.venue_types import resolve_geometry


def scan(slot, doorways):
    target = CORNER_TARGETS[slot]
    left, right = (125, 875) if target in ("front", "back") else (250, 750)
    return {
        "walls": [{
            "label": target, "orientation": "facing",
            "polygon": [[250, left], [250, right], [750, right], [750, left]],
            "floor_span": [[750, left], [750, right]],
        }],
        "doorways": doorways,
    }


def test_generate_stream_and_apply_openings_at_the_detected_coordinates(monkeypatch):
    capture = VenueCapture(Capture_ID=1, Capture_Status="Pending Review",
                           Capture_RefLengthM=2, Capture_RefPixels=200, Capture_RefImageWidth=1600)
    photos = {slot: CapturedPhoto(Photo_URL=f"/{slot}.jpg") for slot in CORNER_TARGETS}
    raw = dict.fromkeys(photos, b"fixture")
    loaded = dict.fromkeys(photos, ("image/jpeg", b"fixture"))
    project = SimpleNamespace(Proj_CustomDimensions=None)
    db = AsyncMock()
    expected = {
        "back": [{"wall": "back", "base": [[750, 250], [750, 312.5]], "style": "single"}],
        "front": [{"wall": "front", "base": [[750, 250], [750, 312.5]], "style": "double"}],
        "left": [{"wall": "left", "base": [[750, 312.5], [750, 375]], "style": "single"}],
    }

    async def segment(photos_for_model, photo_completed):
        assert photos_for_model == loaded
        scans = {}
        for slot, wall in CORNER_TARGETS.items():
            scans[slot] = scan(slot, expected.get(wall, []))
            if wall == "back":
                scans[slot]["walls"][0]["floor_span"] = None
            photo_completed()
        return scans

    monkeypatch.setattr(routes, "get_owned_project", AsyncMock(return_value=project))
    monkeypatch.setattr(routes, "_get_capture", AsyncMock(return_value=capture))
    monkeypatch.setattr(routes, "_photos_for", AsyncMock(return_value=photos))
    monkeypatch.setattr(routes, "_load_photos", lambda _: (loaded, raw))
    monkeypatch.setattr(routes, "_demo_dimensions", lambda: None)
    monkeypatch.setattr(routes, "image_size", lambda _: (1600, 1200))
    monkeypatch.setattr(routes, "analyse_capture", lambda _: {
        "per_corner": dict.fromkeys(photos, {"quality": {"usable": True}}),
    })
    monkeypatch.setattr(routes, "segment_walls", segment)

    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.require_premium] = lambda: SimpleNamespace(User_ID=1, User_Type="admin")
    app.dependency_overrides[routes.get_db] = lambda: db
    client = TestClient(app)
    path = "/capture/projects/1"

    unscaled = capture.Capture_RefLengthM
    capture.Capture_RefLengthM = None
    rejected = client.post(f"{path}/generate", headers={"Accept": MEDIA_TYPE})
    errors = [json.loads(line) for line in rejected.text.splitlines()]
    assert errors[-1]["type"] == "error" and errors[-1]["status"] == 422
    assert all(event.get("percent") != 100 for event in errors)
    assert client.post(f"{path}/generate").status_code == 422
    capture.Capture_RefLengthM = unscaled

    response = client.post(f"{path}/generate", headers={"Accept": MEDIA_TYPE})
    events = [json.loads(line) for line in response.text.splitlines()]
    assert [event["percent"] for event in events if event["type"] == "progress"] == [
        1, 10, 28, 47, 66, 85, 90, 95, 100,
    ]
    result = events[-1]["result"]
    assert [(d["wall"], d["position"], d["width"], d["type"]) for d in result["doors"]] == [
        ("bottom", 9.5, 1, "standard"), ("left", 6.5, 1, "standard"), ("top", 2.5, 1, "standard"),
    ]
    assert project.Proj_CustomDimensions is None
    assert client.post(f"{path}/apply").status_code == 200
    assert client.post(f"{path}/apply").status_code == 200

    template = SimpleNamespace(Vntyp_StructuralData={"floorplan": {"template": True}})
    resolved = resolve_geometry(project, template)
    assert resolved["floorplan"] is None
    assert [door["segment"] for door in resolved["doors"]] == [
        [9, 8, 10, 8], [0, 6, 0, 7], [2, 0, 3, 0],
    ]


def test_cropped_wall_retains_review_notice_without_placing_a_door():
    slot = "Front-Left"
    segmentation = {slot: scan(slot, [
        {"wall": "back", "base": [[750, 250], [750, 312.5]], "style": "single"},
    ])}
    measured = {slot: [{"label": "back", "orientation": "receding", "clipped": ["left"]}]}
    assert locate_doorways(segmentation, measured, {slot: (1600, 1200)}, 12, 8) == ([], ["back"])


def test_entered_depth_completes_a_capture_with_four_saved_traces(monkeypatch):
    traces = {}
    for slot, wall in CORNER_TARGETS.items():
        points = scan(slot, [])["walls"][0]["polygon"]
        if wall in ("left", "right"):
            points = [[250, 0], [250, 1000], [750, 1000], [750, 0]]
        traces[slot] = {"label": wall, "polygon": points}
    capture = VenueCapture(Capture_ID=1, Capture_Status="Pending Review",
                           Capture_RefLengthM=2, Capture_RefPixels=200, Capture_RefImageWidth=1600,
                           Capture_ManualWalls=traces)
    photos = {slot: CapturedPhoto(Photo_URL=f"/{slot}.jpg", Photo_Width=1600, Photo_Height=1200)
              for slot in traces}
    project = SimpleNamespace(Proj_CustomDimensions=None)
    segment = AsyncMock()
    monkeypatch.setattr(routes, "get_owned_project", AsyncMock(return_value=project))
    monkeypatch.setattr(routes, "_get_capture", AsyncMock(return_value=capture))
    monkeypatch.setattr(routes, "_photos_for", AsyncMock(return_value=photos))
    monkeypatch.setattr(routes, "_load_photos", lambda _: ({}, dict.fromkeys(photos, b"fixture")))
    monkeypatch.setattr(routes, "_demo_dimensions", lambda: None)
    monkeypatch.setattr(routes, "image_size", lambda _: (1600, 1200))
    monkeypatch.setattr(routes, "analyse_capture", lambda _: {
        "per_corner": dict.fromkeys(photos, {"quality": {"usable": True}}),
    })
    monkeypatch.setattr(routes, "segment_walls", segment)
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.require_premium] = lambda: SimpleNamespace(User_ID=1, User_Type="admin")
    app.dependency_overrides[routes.get_db] = lambda: AsyncMock()
    client = TestClient(app)
    path = "/capture/projects/1"

    blocked = client.post(f"{path}/generate")
    assert blocked.status_code == 422
    assert blocked.json()["detail"]["estimate"]["missing"] == ["depth"]
    response = client.post(f"{path}/generate", json={"depth": 19.5}, headers={"Accept": MEDIA_TYPE})
    event = json.loads(response.text.splitlines()[-1])
    result = event["result"]
    assert (result["width"], result["height"]) == (12, 19.5)
    assert result["capture"]["traced_walls"] == traces
    assert result["capture"]["diagnostics"]["estimate"]["manual_dimensions"] == {"depth": 19.5}
    segment.assert_not_awaited()
    assert client.post(f"{path}/apply").status_code == 200
    assert (project.Proj_CustomDimensions["width"], project.Proj_CustomDimensions["height"]) == (12, 19.5)
    assert project.Proj_CustomDimensions["capture_provenance"]["manual_dimensions"] == {"depth": 19.5}

    slot = "Front-Right"
    outline = traces[slot]["polygon"]
    reference = {"axis": "width", "length_m": 2, "points": [[600, 300], [600, 400]]}
    body = {"polygon": outline, "measurement": {"full_wall": False, "reference": reference}}
    assert client.put(f"{path}/walls/{slot}", json=body).status_code == 422
    body["measurement"]["full_wall"] = True
    saved = client.put(f"{path}/walls/{slot}", json=body)
    assert saved.status_code == 200
    assert saved.json()["traced_walls"][slot]["measurement"]["metres"] == 20
    result = client.post(f"{path}/generate").json()
    assert (result["width"], result["height"]) == (12, 20)
    assert any(reading["perspective_corrected"] for reading in result["measurements"])
    segment.assert_not_awaited()


@pytest.mark.parametrize("axis, endpoints, length", [
    ("width", [[3, 2, 0], [5, 2, 0]], 2),
    ("height", [[6, 1, 0], [6, 3, 0]], 2),
])
def test_rectifies_an_oblique_wall_using_a_reference_on_its_plane(axis, endpoints, length):
    size = (1600, 1200)
    camera = np.array([[1250, 0, 800], [0, 1250, 600], [0, 0, 1]], dtype=float)

    def project(points):
        pixels, _ = cv2.projectPoints(np.array(points, dtype=float),
                                      np.array([0.28, -0.45, 0.03]), np.array([-4., -2., 12.]),
                                      camera, None)
        return (pixels[:, 0] * 1000 / size)[:, ::-1].tolist()

    outline = project([[0, 0, 0], [10, 0, 0], [10, 4, 0], [0, 4, 0]])
    reference = {"axis": axis, "length_m": length, "points": project(endpoints)}
    assert rectified_wall_length(outline, size, reference) == pytest.approx(10, abs=0.01)


def test_replaces_legacy_placeholders_but_preserves_manually_added_door():
    manual = {"id": "manual", "wall": "left", "position": 2, "width": 1, "type": "exit"}
    custom = {
        "width": 12, "capture_provenance": {"kind": "photos"},
        "doors": [manual, {"id": "d1", "wall": "bottom", "position": 6, "width": 1.2,
                           "type": "entrance", "swing": "inward"}],
    }
    assert apply_doorways(custom, []) == [manual]


def test_upload_snap_method_and_delete_photo(monkeypatch):
    capture = SimpleNamespace(
        Capture_ID=9, Capture_Method="Upload", Capture_Status="Pending Review",
        Capture_RefLabel="door", Capture_RefLengthM=2.03, Capture_RefPixels=200,
        Capture_RefImageWidth=1600, Capture_RefEstimated=False,
        Capture_RefCorner="Back-Right", Capture_DefaultHeightUsed=2.03,
        Capture_ManualWalls={}, Capture_DerivedWidth=10.0,
        Capture_DerivedHeight=8.0, Capture_GeneratedPolygon=None,
        Capture_OverallConfidence="High", Capture_Diagnostics=None,
    )
    saved_photos = {}
    img = np.full((720, 960, 3), 180, dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", img)
    assert ok
    jpeg_bytes = buf.tobytes()

    async def fake_photos_for(_cap, _db):
        return dict(saved_photos)

    class FakeDB:
        def add(self, row):
            saved_photos[row.Photo_CornerLabel] = row

        async def delete(self, row):
            saved_photos.pop(row.Photo_CornerLabel, None)

        async def commit(self):
            pass

    monkeypatch.setattr(routes, "get_owned_project", AsyncMock(return_value=SimpleNamespace(Proj_ID=1)))
    monkeypatch.setattr(routes, "_get_capture", AsyncMock(return_value=capture))
    monkeypatch.setattr(routes, "_photos_for", fake_photos_for)
    monkeypatch.setattr(routes, "validate_venue_photo", AsyncMock(return_value={"is_venue": True}))
    monkeypatch.setattr(routes.storage, "save", lambda pid, c, ct, data: f"/capture/media/project-{pid}/capture/{c.lower()}.jpg")
    monkeypatch.setattr(routes.storage, "delete", lambda pid, c: None)

    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.require_premium] = lambda: SimpleNamespace(User_ID=1, User_Type="admin")
    app.dependency_overrides[routes.get_db] = lambda: FakeDB()
    client = TestClient(app)

    res = client.post(
        "/capture/projects/1/photos/Back-Right",
        files={"file": ("wall.jpg", jpeg_bytes, "image/jpeg")},
        data={"method": "Snap"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["capture"]["method"] == "Snap"
    assert "Back-Right" in body["capture"]["captured_corners"]
    assert body["calibration_cleared"] is True

    deleted = client.delete("/capture/projects/1/photos/Back-Right")
    assert deleted.status_code == 200
    assert "Back-Right" not in deleted.json()["capture"]["captured_corners"]


def test_upload_accepts_octet_stream_and_image_jpg_alias(monkeypatch):
    from app.capture import storage

    img = np.full((720, 960, 3), 180, dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", img)
    assert ok
    jpeg_bytes = buf.tobytes()

    assert storage.resolve_content_type("application/octet-stream", "photo.jpg", jpeg_bytes) == "image/jpeg"
    assert storage.resolve_content_type("image/jpg", "photo", jpeg_bytes) == "image/jpeg"
    assert storage.resolve_content_type("application/octet-stream", "blob", jpeg_bytes) == "image/jpeg"

    capture = SimpleNamespace(
        Capture_ID=9, Capture_Method="Upload", Capture_Status="Pending Review",
        Capture_RefLabel=None, Capture_RefLengthM=None, Capture_RefPixels=None,
        Capture_RefImageWidth=None, Capture_RefEstimated=False,
        Capture_RefCorner=None, Capture_DefaultHeightUsed=None,
        Capture_ManualWalls={}, Capture_DerivedWidth=None,
        Capture_DerivedHeight=None, Capture_GeneratedPolygon=None,
        Capture_OverallConfidence=None, Capture_Diagnostics=None,
    )
    saved_photos = {}

    async def fake_photos_for(_cap, _db):
        return dict(saved_photos)

    class FakeDB:
        def add(self, row):
            saved_photos[row.Photo_CornerLabel] = row

        async def commit(self):
            pass

    monkeypatch.setattr(routes, "get_owned_project", AsyncMock(return_value=SimpleNamespace(Proj_ID=1)))
    monkeypatch.setattr(routes, "_get_capture", AsyncMock(return_value=capture))
    monkeypatch.setattr(routes, "_photos_for", fake_photos_for)
    monkeypatch.setattr(routes, "validate_venue_photo", AsyncMock(return_value={"is_venue": True}))
    monkeypatch.setattr(routes.storage, "save", lambda pid, c, ct, data: f"/capture/media/project-{pid}/capture/{c.lower()}.jpg")

    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.require_premium] = lambda: SimpleNamespace(User_ID=1, User_Type="admin")
    app.dependency_overrides[routes.get_db] = lambda: FakeDB()
    client = TestClient(app)

    res = client.post(
        "/capture/projects/1/photos/Front-Left",
        files={"file": ("wall.jpg", jpeg_bytes, "application/octet-stream")},
    )
    assert res.status_code == 200
    assert "Front-Left" in res.json()["capture"]["captured_corners"]


def test_upload_rejects_unusable_and_non_venue_images_with_422(monkeypatch):
    def forbidden_save(*_args, **_kwargs):
        pytest.fail("Rejected uploads must not be saved to storage")

    monkeypatch.setattr(routes, "get_owned_project", AsyncMock(return_value=SimpleNamespace(Proj_ID=1)))
    monkeypatch.setattr(routes.storage, "save", forbidden_save)

    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.require_premium] = lambda: SimpleNamespace(User_ID=1, User_Type="admin")
    app.dependency_overrides[routes.get_db] = lambda: AsyncMock()
    client = TestClient(app)

    # 1. Unusable (too dark) image fails assess_quality -> 422
    dark = np.full((720, 960, 3), 5, dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", dark)
    assert ok
    res_dark = client.post(
        "/capture/projects/1/photos/Front-Left",
        files={"file": ("dark.jpg", buf.tobytes(), "image/jpeg")},
    )
    assert res_dark.status_code == 422
    assert "dark" in res_dark.json()["detail"].lower()

    # 2. Good quality image that fails venue-scene validation -> 422
    bright = np.full((720, 960, 3), 180, dtype=np.uint8)
    ok, buf2 = cv2.imencode(".jpg", bright)
    assert ok

    async def reject_non_venue(_mime, _data, _corner):
        return {"is_venue": False, "confidence": "high", "reason": "Shows a portrait selfie rather than a room."}

    monkeypatch.setattr(routes, "validate_venue_photo", reject_non_venue)
    res_non_venue = client.post(
        "/capture/projects/1/photos/Front-Left",
        files={"file": ("selfie.jpg", buf2.tobytes(), "image/jpeg")},
    )
    assert res_non_venue.status_code == 422
    assert "Not a valid venue photo" in res_non_venue.json()["detail"]
    assert "portrait selfie" in res_non_venue.json()["detail"]


def test_portrait_photo_calibration_allows_vertical_span_greater_than_width(monkeypatch):
    capture = VenueCapture(Capture_ID=1, Capture_Status="Pending Review")
    photos = {
        "Front-Left": CapturedPhoto(
            Photo_URL="/capture/media/project-1/capture/front-left.jpg",
            Photo_Width=1080,
            Photo_Height=1920,
        )
    }
    monkeypatch.setattr(routes, "get_owned_project", AsyncMock(return_value=SimpleNamespace(Proj_ID=1)))
    monkeypatch.setattr(routes, "_get_capture", AsyncMock(return_value=capture))
    monkeypatch.setattr(routes, "_photos_for", AsyncMock(return_value=photos))

    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[routes.require_premium] = lambda: SimpleNamespace(User_ID=1, User_Type="admin")
    app.dependency_overrides[routes.get_db] = lambda: AsyncMock()
    client = TestClient(app)

    # 1500 px door height in a 1080x1920 portrait photo (> width, < diagonal)
    ok = client.put(
        "/capture/projects/1/calibration",
        json={
            "length_m": 2.03,
            "pixels": 1500,
            "image_width": 1080,
            "corner": "Front-Left",
            "label": "Standard door leaf",
        },
    )
    assert ok.status_code == 200
    assert ok.json()["calibration"]["pixels"] == 1500

    # Impossible span exceeding the 1080x1920 diagonal (~2203 px) is rejected
    too_big = client.put(
        "/capture/projects/1/calibration",
        json={
            "length_m": 2.03,
            "pixels": 2500,
            "image_width": 1080,
            "image_height": 1920,
            "corner": "Front-Left",
        },
    )
    assert too_big.status_code == 422


def test_gemini_client_honors_settings_gemini_model(monkeypatch):
    from app.capture import gemini

    monkeypatch.setattr(gemini.settings, "GEMINI_MODEL", "gemini-4-custom-test")
    assert gemini._active_model() == "gemini-4-custom-test"
    assert "gemini-4-custom-test:generateContent" in gemini._endpoint(gemini._active_model())


def test_confirmed_planner_traces_measure_with_opencv_even_near_frame_edge(monkeypatch):
    from app.capture.measure import estimate_room
    from app.capture.vision import calibration_scale, wall_polygons

    size = (1600, 1200)
    scale = calibration_scale(2.0, 200.0, ref_image_width=1600)
    per_corner = {}
    for slot, target in CORNER_TARGETS.items():
        # Front/Back span 1200 px (12 m), Left/Right touch both frame edges 0..1000 (16 m)
        poly = [[250, 125], [250, 875], [750, 875], [750, 125]] if target in ("front", "back") else [
            [250, 0], [250, 1000], [750, 1000], [750, 0]
        ]
        per_corner[slot] = wall_polygons({
            "walls": [{
                "label": target,
                "orientation": "facing",
                "polygon": poly,
                "traced": True,
                "confirmed": True,
            }]
        }, size)

    room = estimate_room(per_corner, scale)
    assert room["ok"] is True
    assert room["width_m"] == pytest.approx(12.0, abs=0.1)
    assert room["depth_m"] == pytest.approx(16.0, abs=0.1)
    assert room["confidence"] == "low"
    assert any("reaches the photo edge" in w for w in room["warnings"])
