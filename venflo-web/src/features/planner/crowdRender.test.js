import { describe, expect, it } from 'vitest';
import { computeProximityTints, matchFramePositions } from './crowdRender';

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

  it('classifies near-contact (blue) and contact (light red) directional angles', () => {
    // Person 0 at (0,0), Person 1 in contact at (0.4, 0), Person 2 near contact at (0, 0.8)
    const points = [0, 0, 0.4, 0, 0, 0.8];
    const tints = computeProximityTints(points);

    expect(tints[0].contact).toHaveLength(1);
    expect(tints[0].contact[0]).toBeCloseTo(0, 4);
    expect(tints[0].near).toHaveLength(1);
    expect(tints[0].near[0]).toBeCloseTo(Math.PI / 2, 4);
  });

});
