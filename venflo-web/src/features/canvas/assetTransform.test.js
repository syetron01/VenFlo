import { describe, expect, it } from 'vitest';
import { assetLabelPosition, readAssetTransform, transformPlacement, validTransformBox } from './assetTransform';

describe('asset transform geometry', () => {
  it('converts centre-based Konva scaling to persisted metre dimensions and top-left coordinates', () => {
    const node = { x: () => 125, y: () => 112.5, scaleX: () => 1.5, scaleY: () => 2, rotation: () => -270 };
    expect(transformPlacement(readAssetTransform(node, { w: 2, h: 1 }))).toEqual({
      AsstP_X: 3.5, AsstP_Y: 3.5, AsstP_Width: 3, AsstP_Height: 2, AsstP_Rotation: 90,
    });
  });
  it('checks rotated corners against the venue under a panned and zoomed viewport', () => {
    const view = { x: -50, y: 30, zoom: 200 }, room = { width: 20, height: 15 };
    expect(validTransformBox({ x: 200, y: 230, width: 100, height: 50, rotation: Math.PI / 2 }, view, room)).toBe(true);
    expect(validTransformBox({ x: -40, y: 40, width: 100, height: 50, rotation: Math.PI / 2 }, view, room)).toBe(false);
    expect(validTransformBox({ x: 200, y: 230, width: 5, height: 50, rotation: 0 }, view, room)).toBe(false);
    expect(validTransformBox({ x: 200, y: 230, width: -100, height: 50, rotation: 0 }, view, room)).toBe(false);
  });
  it('keeps the label underneath the rotated footprint instead of rotating its position around the asset', () => {
    const initial = assetLabelPosition({ x: 4, y: 3, w: 4, h: 1, rotation: 0 });
    const rotated = assetLabelPosition({ x: 4, y: 3, w: 4, h: 1, rotation: 90 });
    expect(initial.x).toBe(rotated.x);
    expect(rotated.y - initial.y).toBeCloseTo(37.5);
  });
});
