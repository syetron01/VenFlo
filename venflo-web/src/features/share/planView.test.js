import { describe, expect, it } from 'vitest';
import { clampScale, clampView, fitScale, panBy, planViewportHeight, zoomAround } from './planView';

describe('planView', () => {
  it('fits the venue inside the box', () => {
    // Height is the constraint: 260 px / 15 m beats 360 px / 20 m.
    expect(fitScale({ width: 20, height: 15 }, { width: 400, height: 300 }, 20)).toBeCloseTo(17.33);
  });

  it('clamps zoom to the supported factor range', () => {
    expect(clampScale(0.001, 10)).toBeCloseTo(5);
    expect(clampScale(999, 10)).toBeCloseTo(40);
  });

  it('zooms around the pointer so the point under it stays put', () => {
    const view = { x: 0, y: 0, scale: 10 };
    const next = zoomAround(view, 2, { x: 100, y: 50 });
    expect(next.scale).toBeCloseTo(20);
    expect(next.x).toBeCloseTo(-100);
    expect(next.y).toBeCloseTo(-50);
    // The scene point under the pointer (5 m) still lands at screen 50.
    expect(next.scale * 5 + next.y).toBeCloseTo(50);
  });

  it('pans without changing scale', () => {
    expect(panBy({ x: 1, y: 2, scale: 3 }, 4, -5)).toEqual({ x: 5, y: -3, scale: 3 });
  });

  it('keeps the plan reachable when panning far away', () => {
    const venue = { width: 20, height: 15 };
    const box = { width: 400, height: 300 };
    expect(clampView({ x: -99999, y: -99999, scale: 10 }, venue, box).x).toBe(48 - 200);
    expect(clampView({ x: 99999, y: 99999, scale: 10 }, venue, box).x).toBe(352);
  });

  it('sizes the plan viewport by column width with a viewport ceiling', () => {
    expect(planViewportHeight(360, 700)).toBe(280);   // phone: floor
    expect(planViewportHeight(700, 900)).toBe(504);   // tablet: proportional
    expect(planViewportHeight(660, 800)).toBe(475);   // desktop column
    expect(planViewportHeight(800, 420)).toBe(280);   // landscape phone: ceiling floors it
  });
});
