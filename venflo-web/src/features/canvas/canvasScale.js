export const CANVAS_SCALE = 25;
// A readable metric length whose on-screen size follows the live viewport.
export function getCanvasScale(zoom, viewportWidth, pixelsPerMetre = CANVAS_SCALE) {
  const unit = pixelsPerMetre * zoom / 100;
  const target = viewportWidth < 640 ? 48 : 80;
  const choices = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50];
  const metres = choices.findLast((value) => value * unit <= target) ?? choices[0];
  return { metres, pixels: metres * unit };
}
