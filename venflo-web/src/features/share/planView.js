/* Pure view-transform math for the public floor plan viewport.
 *
 * The scene is drawn in metres; `scale` converts metres to viewport pixels.
 * `x`/`y` are the pan offset in pixels. Zoom is always clamped relative to the
 * fitted scale, so "fits the whole room on screen" is the floor and 4x that is
 * the ceiling — the plan can never be lost off-screen entirely.
 */

export const MIN_FACTOR = 0.5;
export const MAX_FACTOR = 4;

export function fitScale(venue, box, padding = 20) {
  const w = Math.max(1, box.width - padding * 2);
  const h = Math.max(1, box.height - padding * 2);
  return Math.min(w / Math.max(venue.width, 0.01), h / Math.max(venue.height, 0.01));
}

export function clampScale(scale, fit) {
  return Math.min(fit * MAX_FACTOR, Math.max(fit * MIN_FACTOR, scale));
}

/** Scale by `factor` while keeping the scene point under `point` stationary. */
export function zoomAround(view, factor, point) {
  const scale = view.scale * factor;
  const k = scale / view.scale;
  return {
    x: point.x - (point.x - view.x) * k,
    y: point.y - (point.y - view.y) * k,
    scale,
  };
}

export function panBy(view, dx, dy) {
  return { x: view.x + dx, y: view.y + dy, scale: view.scale };
}

/** Keep at least `margin` pixels of the plan reachable in every direction. */
export function clampView(view, venue, box, margin = 48) {
  const scaledW = venue.width * view.scale;
  const scaledH = venue.height * view.scale;
  return {
    ...view,
    x: Math.min(box.width - margin, Math.max(margin - scaledW, view.x)),
    y: Math.min(box.height - margin, Math.max(margin - scaledH, view.y)),
  };
}

/** Viewport height for the plan at a given column width.
 *
 * Phones get a comfortable floor; tablets and desktop columns grow with the
 * column but never past a ceiling, and never past two-thirds of the viewport —
 * a plan taller than the screen is useless to the one-handed viewer it serves.
 */
export function planViewportHeight(width, viewportHeight) {
  const target = width * 0.72;
  const ceiling = Math.min(560, Math.max(280, viewportHeight * 0.66));
  return Math.round(Math.min(Math.max(target, 280), ceiling));
}
