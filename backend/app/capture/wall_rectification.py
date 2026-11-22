"""Measure a traced rectangular wall with a reference on the same plane."""

import cv2
import numpy as np


def rectified_wall_length(polygon, image_size, reference):
    """Use the ordered wall corners and normalized [y, x] reference points."""
    width, height = image_size
    diagonal = np.hypot(width, height)

    def camera_points(points):
        pixels = np.asarray(points, dtype=np.float64)[:, ::-1] * (width, height) / 1000
        return (pixels - (width / 2, height / 2)) / diagonal

    wall = camera_points(polygon).astype(np.float32)
    if (wall.shape != (4, 2) or not cv2.isContourConvex(wall)
            or cv2.contourArea(wall, oriented=True) < 0.002
            or wall[0, 0] >= wall[1, 0] or wall[3, 0] >= wall[2, 0]
            or wall[0, 1] >= wall[3, 1] or wall[1, 1] >= wall[2, 1]):
        raise ValueError("Mark the four wall corners clockwise, starting at the top left.")

    unit_rectangle = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], dtype=np.float32)
    reference_points = camera_points(reference["points"])
    if np.linalg.norm(reference_points[1] - reference_points[0]) < 0.005:
        raise ValueError("Mark two distinct ends of the reference on this wall.")
    if any(cv2.pointPolygonTest(wall, tuple(point), True) < -0.002 for point in reference_points):
        raise ValueError("Keep both reference points inside the traced wall.")

    to_rectangle = cv2.getPerspectiveTransform(wall, unit_rectangle)
    rectified = cv2.perspectiveTransform(reference_points[None], to_rectangle)[0]
    across, up = np.abs(rectified[1] - rectified[0])
    if reference["axis"] == "width":
        if across < 0.02 or up > 0.04:
            raise ValueError("Mark the two ends of a horizontal width on this wall.")
        return reference["length_m"] / across

    if up < 0.02 or across > 0.04:
        raise ValueError("Mark the top and bottom of a vertical height on this wall.")

    # The rectified unit square gives independent fractions along each axis.
    # Recover their physical ratio from the image of the two orthogonal wall
    # axes, using square pixels and the centre of the image as principal point.
    to_image = cv2.getPerspectiveTransform(unit_rectangle, wall)
    horizontal, vertical = to_image[:, 0], to_image[:, 1]
    dot = float(horizontal[:2] @ vertical[:2])
    depth_change = horizontal[2] * vertical[2]
    if max(abs(horizontal[2]), abs(vertical[2])) < 0.025 and abs(dot) < (
            0.04 * np.linalg.norm(horizontal[:2]) * np.linalg.norm(vertical[:2])):
        # A near head-on view needs no focal-length estimate.
        aspect = np.linalg.norm(horizontal[:2]) / np.linalg.norm(vertical[:2])
    elif abs(depth_change) > 0.002 and 0.25**2 <= -dot / depth_change <= 5**2:
        focal_length = np.sqrt(-dot / depth_change)
        inverse_intrinsics = np.array([1 / focal_length, 1 / focal_length, 1])
        aspect = np.linalg.norm(horizontal * inverse_intrinsics) / np.linalg.norm(vertical * inverse_intrinsics)
    else:
        raise ValueError("This angle needs a known horizontal width on the wall. Choose Width or enter the room dimension.")
    return reference["length_m"] / up * aspect
