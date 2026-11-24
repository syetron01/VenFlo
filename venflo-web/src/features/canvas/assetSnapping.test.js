import { describe, expect, it } from 'vitest';
import { snapAssetDrag } from './assetSnapping';

const room = { width: 20, height: 15 };

describe('snapAssetDrag', () => {
  it('snaps asset left edge and center to a stationary asset with alignment guides', () => {
    const res = snapAssetDrag({
      moving: [{ id: 1, x: 1, y: 5, w: 2, h: 1, rotation: 0 }],
      stationary: [{ id: 2, x: 5, y: 1, w: 2, h: 1, rotation: 0 }],
      room,
      rawDelta: { x: 3.92, y: 0 }, // raw left = 4.92, within threshold of 5.0
      zoom: 100,
      scale: 25,
      gridEnabled: false,
    });
    expect(res.dx).toBeCloseTo(4, 3); // snapped left to 5.0
    // Both outer edges (left=5, right=7) and center (cx=6) align for equal-width assets
    expect(res.guides.some((g) => g.axis === 'x' && g.value === 5)).toBe(true);
    expect(res.guides.some((g) => g.axis === 'x' && g.value === 6)).toBe(true);
    expect(res.guides.some((g) => g.axis === 'x' && g.value === 7)).toBe(true);
  });

  it('snaps flush edge-to-opposite-edge (side-by-side)', () => {
    const res = snapAssetDrag({
      moving: [{ id: 1, x: 1, y: 2, w: 2, h: 1, rotation: 0 }],
      stationary: [{ id: 2, x: 5, y: 2, w: 2, h: 1, rotation: 0 }],
      room,
      rawDelta: { x: 6.1, y: 0 }, // raw left = 7.1, near stationary right = 7.0
      zoom: 100,
      scale: 25,
      gridEnabled: false,
    });
    expect(res.dx).toBeCloseTo(6, 3); // left lands flush at 7.0
  });

  it('snaps to equal spacing matching an adjacent pair of assets', () => {
    // Asset A: x=[2..4], Asset B: x=[5.5..7.5] -> gap = 1.5 m
    // Dragging Asset C near x=9.05 (should snap to 7.5 + 1.5 = 9.0)
    const res = snapAssetDrag({
      moving: [{ id: 3, x: 1, y: 4, w: 2, h: 1, rotation: 0 }],
      stationary: [
        { id: 1, x: 2, y: 4, w: 2, h: 1, rotation: 0 },
        { id: 2, x: 5.5, y: 4, w: 2, h: 1, rotation: 0 },
      ],
      room,
      rawDelta: { x: 8.1, y: 0 }, // raw left = 9.1, target = 9.0
      zoom: 100,
      scale: 25,
      gridEnabled: false,
    });
    expect(res.dx).toBeCloseTo(8, 3); // left = 9.0
    expect(res.guides.some((g) => g.kind === 'spacing' && Math.abs(g.gap - 1.5) < 1e-6)).toBe(true);
  });

  it('snaps flush to venue walls and venue centerlines', () => {
    // Near venue horizontal center (room width = 20 -> cx = 10)
    const centerRes = snapAssetDrag({
      moving: [{ id: 1, x: 1, y: 2, w: 2, h: 1, rotation: 0 }],
      stationary: [],
      room,
      rawDelta: { x: 8.1, y: 0 }, // raw left = 9.1 -> cx = 10.1, snaps cx to 10.0 -> left = 9.0
      zoom: 100,
      scale: 25,
      gridEnabled: false,
    });
    expect(centerRes.dx).toBeCloseTo(8, 3);
    expect(centerRes.guides.some((g) => g.kind === 'center' && g.axis === 'x')).toBe(true);

    // Near left wall (x = 0)
    const wallRes = snapAssetDrag({
      moving: [{ id: 1, x: 2, y: 2, w: 2, h: 1, rotation: 0 }],
      stationary: [],
      room,
      rawDelta: { x: -1.9, y: 0 }, // raw left = 0.1 -> snaps to 0.0
      zoom: 100,
      scale: 25,
      gridEnabled: false,
    });
    expect(wallRes.dx).toBeCloseTo(-2, 3);
    expect(wallRes.guides.some((g) => g.kind === 'wall' && g.axis === 'x' && g.value === 0)).toBe(true);
  });

  it('glides smoothly when no magnet is in range and bypasses all snapping when free (Alt)', () => {
    const glideRes = snapAssetDrag({
      moving: [{ id: 1, x: 1, y: 1, w: 2, h: 1, rotation: 0 }],
      stationary: [],
      room,
      rawDelta: { x: 1.32, y: 2.18 },
      zoom: 100,
      scale: 25,
      gridEnabled: true,
    });
    expect(glideRes.dx).toBe(1.32);
    expect(glideRes.dy).toBe(2.18);
    expect(glideRes.guides).toEqual([]);

    const freeRes = snapAssetDrag({
      moving: [{ id: 1, x: 1, y: 1, w: 2, h: 1, rotation: 0 }],
      stationary: [{ id: 2, x: 2.3, y: 3.2, w: 2, h: 1, rotation: 0 }],
      room,
      rawDelta: { x: 1.32, y: 2.18 },
      free: true,
      gridEnabled: true,
    });
    expect(freeRes.dx).toBe(1.32);
    expect(freeRes.dy).toBe(2.18);
    expect(freeRes.guides).toEqual([]);
  });

  it('retains a previously acquired magnet within hysteresis release distance', () => {
    const first = snapAssetDrag({
      moving: [{ id: 1, x: 1, y: 5, w: 2, h: 1, rotation: 0 }],
      stationary: [{ id: 2, x: 5, y: 1, w: 2, h: 1, rotation: 0 }],
      room,
      rawDelta: { x: 3.9, y: 0 }, // dist 0.10 <= 0.30
      zoom: 100,
      scale: 25,
      gridEnabled: false,
    });
    expect(first.nextState.xId).toBe('asset-x-2-ll');

    // Move slightly beyond acquire threshold (0.30) but inside 1.5x release (0.45)
    const held = snapAssetDrag({
      moving: [{ id: 1, x: 1, y: 5, w: 2, h: 1, rotation: 0 }],
      stationary: [{ id: 2, x: 5, y: 1, w: 2, h: 1, rotation: 0 }],
      room,
      rawDelta: { x: 3.65, y: 0 }, // dist 0.35 > 0.30, <= 0.45
      zoom: 100,
      scale: 25,
      gridEnabled: false,
      state: first.nextState,
    });
    expect(held.dx).toBeCloseTo(4, 3);
    expect(held.nextState.xId).toBe('asset-x-2-ll');
  });
});
