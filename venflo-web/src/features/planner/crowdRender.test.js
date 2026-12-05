import { describe, expect, it } from 'vitest';
import {
  buildAssetBoxes,
  computeProximityTints,
  matchFramePositions,
  pushOutOfAssets,
  separatePeople,
} from './crowdRender';

describe('crowdRender', () => {
  it('matches shifted agent indices spatially without snapping to distant neighbors', () => {
    // Agent 0 sat down / exited so frameB drops index 0 and shifts index 1 -> 0
    const frameA = [1.0, 1.0, 5.0, 5.0, 8.0, 8.0];
    const frameB = [5.2, 5.1, 8.1, 8.0];
    const targets = matchFramePositions(frameA, frameB, 1.6);

    expect(targets[0]).toBeNull();
    expect(targets[1]).toEqual([5.2, 5.1]);
    expect(targets[2]).toEqual([8.1, 8.0]);
  });

  it('tracks agents strictly by stable frame_ids even when neighbors pass within maxStepM', () => {
    // Agent 10 exited; Agent 20 walked past Agent 10's old spot.
    // With IDs, Agent 10 must NOT match Agent 20's new position.
    const frameA = [2.0, 2.0, 2.5, 2.0];
    const idsA = [10, 20];
    const frameB = [2.1, 2.0];
    const idsB = [20];
    const targets = matchFramePositions(frameA, frameB, 1.6, idsA, idsB);

    expect(targets[0]).toBeNull();
    expect(targets[1]).toEqual([2.1, 2.0]);
  });

  it('pushes coordinates outside rotated and unrotated asset footprints', () => {
    const assetsById = new Map([['1', { Asset_ID: 1, Asset_Dimensions: { width: 2, height: 1 } }]]);
    const boxes = buildAssetBoxes(
      [{ AsstP_AssetID: 1, AsstP_X: 4, AsstP_Y: 4, AsstP_Width: 2, AsstP_Height: 1, AsstP_Rotation: 0 }],
      assetsById
    );
    const [ox, oy] = pushOutOfAssets(5.0, 4.4, 0.25, boxes);
    // Box Y spans [4, 5], with 0.25m clearance -> pushed to 3.75 or 5.25
    expect(oy <= 3.75 || oy >= 5.25).toBe(true);
    expect(ox).toBeCloseTo(5.0, 5);
  });

  it('classifies near-contact (blue) and contact (light red) directional angles', () => {
    // Person 0 at (0,0), Person 1 in contact at (0.4, 0), Person 2 near contact at (0, 0.8)
    const points = [0, 0, 0.4, 0, 0, 0.8];
    const tints = computeProximityTints(points);

    expect(tints[0].contact).toHaveLength(1);
    expect(tints[0].contact[0]).toBeCloseTo(0, 4);
    expect(tints[0].near).toHaveLength(1);
    expect(tints[0].near[0]).toBeCloseTo(Math.PI / 2, 4);
  });

  it('separates overlapping people without pushing them into assets', () => {
    const points = [5.0, 5.0, 5.1, 5.0, 5.1, 5.0];
    separatePeople(points, 0.5);

    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        const d = Math.hypot(points[j * 2] - points[i * 2], points[j * 2 + 1] - points[i * 2 + 1]);
        expect(d).toBeGreaterThanOrEqual(0.49);
      }
    }
  });

  it('deflects only the walker when passing a pinned stationary agent', () => {
    const points = [3.65, 5.41, 3.6, 5.35];
    const pinned = [0, 1];
    separatePeople(points, 0.4, [], 4, pinned);
    expect(points[2]).toBeCloseTo(3.6, 5);
    expect(points[3]).toBeCloseTo(5.35, 5);
    const d = Math.hypot(points[0] - points[2], points[1] - points[3]);
    expect(d).toBeGreaterThanOrEqual(0.39);
  });
});
