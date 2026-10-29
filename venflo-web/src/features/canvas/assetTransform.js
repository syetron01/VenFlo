export const MIN_ASSET_SIZE = 0.2;

const rounded = (value, digits = 3) => Number(value.toFixed(digits));

export function readAssetTransform(node, size, scale = 25) {
  const w = size.w * Math.abs(node.scaleX()), h = size.h * Math.abs(node.scaleY());
  return { x: node.x() / scale - w / 2, y: node.y() / scale - h / 2,
    w, h, rotation: ((node.rotation() % 360) + 360) % 360 };
}

export function transformPlacement(value) {
  return { AsstP_X: rounded(value.x), AsstP_Y: rounded(value.y),
    AsstP_Width: rounded(value.w), AsstP_Height: rounded(value.h),
    AsstP_Rotation: rounded(value.rotation, 1) % 360 };
}

// Konva's transformer box is in absolute canvas pixels, with radians for
// rotation. Check every corner in room metres, including the live pan/zoom.
export function validTransformBox(box, view, room, scale = 25) {
  const factor = view.zoom / 100 * scale;
  if (![box.x, box.y, box.width, box.height, box.rotation].every(Number.isFinite)
    || box.width / factor < MIN_ASSET_SIZE || box.height / factor < MIN_ASSET_SIZE) return false;
  const cos = Math.cos(box.rotation), sin = Math.sin(box.rotation);
  return [[0, 0], [box.width, 0], [box.width, box.height], [0, box.height]].every(([dx, dy]) => {
    const x = (box.x + dx * cos - dy * sin - view.x) / factor;
    const y = (box.y + dx * sin + dy * cos - view.y) / factor;
    return x >= -1e-6 && y >= -1e-6 && x <= room.width + 1e-6 && y <= room.height + 1e-6;
  });
}

export function assetLabelPosition({ x, y, w, h, rotation = 0 }, scale = 25) {
  const radians = rotation * Math.PI / 180;
  const boundingHeight = Math.abs(Math.sin(radians)) * w + Math.abs(Math.cos(radians)) * h;
  return { x: (x + w / 2) * scale, y: (y + h / 2 + boundingHeight / 2) * scale + 5 };
}
