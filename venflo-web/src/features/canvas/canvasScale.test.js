import { describe, expect, it } from 'vitest';
import { getCanvasScale } from './canvasScale';

describe('canvas scale', () => {
  it('shows an accurate metric length at different zoom levels', () => {
    for (const zoom of [10, 50, 100, 350, 800]) {
      const scale = getCanvasScale(zoom, 1280);
      expect(scale.pixels).toBeCloseTo(scale.metres * 25 * zoom / 100);
      expect(scale.pixels).toBeLessThanOrEqual(80);
      expect(scale.pixels).toBeGreaterThan(0);
    }
  });
  it('uses a shorter scale on narrow screens', () => {
    const desktop = getCanvasScale(100, 1280), mobile = getCanvasScale(100, 390);
    expect(mobile.pixels).toBeLessThan(desktop.pixels);
    expect(mobile.pixels).toBeLessThanOrEqual(48);
  });
});
