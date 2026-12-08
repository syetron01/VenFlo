// The capture flow's fixed vocabulary and pure decisions. Kept free of React
// and API calls so the guided behavior can be tested without a browser.

// Keep the two existing dimensions tied to the same saved photo-slot keys.
export const WALLS = [
  { key: 'Back-Right', wall: 'front', label: 'Front wall' },
  { key: 'Back-Left', wall: 'right', label: 'Right wall' },
  { key: 'Front-Left', wall: 'back', label: 'Back wall' },
  { key: 'Front-Right', wall: 'left', label: 'Left wall' },
];

export const STEPS = [
  { id: 'photos', label: 'Wall photos' },
  { id: 'scale', label: 'Confirm scale' },
  { id: 'walls', label: 'Wall traces' },
  { id: 'result', label: 'Snapshot' },
];

// Server stage -> the step that resolves it.
const STAGE_STEP = {
  photos: 'photos', calibration: 'scale', generate: 'walls',
  review: 'result', applied: 'result',
};

export function stageToStep(stage) {
  return STAGE_STEP[stage] || 'photos';
}

export function nextMissingWall(captured = []) {
  return WALLS.find((wall) => !captured.includes(wall.key))?.key ?? null;
}

export function wallLabel(key) {
  return WALLS.find((wall) => wall.key === key)?.label || 'Wall';
}

export function wallPhotoUrl(photo) {
  if (!photo?.url || !photo.uploaded_at) return photo?.url;
  return photo.url + '?v=' + encodeURIComponent(photo.uploaded_at);
}

export function wallWithMostOutlines(outlines, fallback) {
  return WALLS.reduce((best, { key }) =>
    (outlines?.[key]?.length || 0) > (outlines?.[best]?.length || 0) ? key : best, fallback);
}

export function stepAvailable(step, { capturedCount = 0, calibrated = false, hasResult = false } = {}) {
  if (step === 'photos') return true;
  if (step === 'scale') return capturedCount === WALLS.length;
  if (step === 'walls') return calibrated;
  return !!hasResult;
}

export function stepDone(step, { capturedCount = 0, calibrated = false, tracedCount = 0, hasResult = false } = {}) {
  if (step === 'photos') return capturedCount === WALLS.length;
  if (step === 'scale') return calibrated;
  if (step === 'walls') return tracedCount === WALLS.length || hasResult;
  return hasResult;
}

// Rebuild the result card from the stored capture after a reload: the generate
// response's rich fields live in Capture_Diagnostics, the derived block has
// the dimensions. Returns null until a room has been derived.
export function resultFromCapture(capture) {
  const derived = capture?.derived;
  if (!derived?.width) return null;
  const estimate = capture?.diagnostics?.estimate || {};
  return {
    width: derived.width,
    height: derived.height,
    confidence: String(derived.confidence || '').toLowerCase(),
    polygon: derived.polygon,
    rectangular: estimate.rectangular ?? true,
    reasoning: estimate.method || '',
    warnings: estimate.warnings || [],
    measurements: estimate.measurements || [],
    doors: capture.diagnostics?.doors,
    door_review_walls: capture.diagnostics?.door_review_walls || [],
  };
}
