// The capture flow's fixed vocabulary and pure decisions. Kept free of React
// and API calls so the guided behavior can be tested without a browser.

// Shooting order. Each corner is assigned the wall it must face square-on: a
// diagonal corner shot leaves every wall oblique and therefore unmeasurable.
export const CORNERS = [
  { key: 'Front-Left', n: 1, wall: 'back' },
  { key: 'Front-Right', n: 2, wall: 'left' },
  { key: 'Back-Right', n: 3, wall: 'front' },
  { key: 'Back-Left', n: 4, wall: 'right' },
];

export const STEPS = [
  { id: 'photos', label: 'Photograph' },
  { id: 'scale', label: 'Confirm scale' },
  { id: 'result', label: 'Review' },
];

// Server stage -> the step that resolves it. "generate" stays on the scale
// step: it means a scale is set but nothing is measured yet, which is the
// retry state, not a result.
const STAGE_STEP = {
  photos: 'photos', calibration: 'scale', generate: 'scale',
  review: 'result', applied: 'result',
};

export function stageToStep(stage) {
  return STAGE_STEP[stage] || 'photos';
}

export function nextMissingCorner(captured = []) {
  return CORNERS.find((c) => !captured.includes(c.key))?.key ?? null;
}

export function stepAvailable(step, { capturedCount = 0, calibrated = false } = {}) {
  if (step === 'photos') return true;
  if (step === 'scale') return capturedCount === CORNERS.length;
  return calibrated;
}

export function stepDone(step, { capturedCount = 0, calibrated = false, hasResult = false } = {}) {
  if (step === 'photos') return capturedCount === CORNERS.length;
  if (step === 'scale') return calibrated;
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
  };
}
