import { describe, expect, it } from 'vitest';
import {
  WALLS, nextMissingWall, resultFromCapture, stageToStep, stepAvailable, stepDone,
} from './captureFlow';

describe('captureFlow', () => {
  it('maps server stages onto the four steps', () => {
    expect(stageToStep('photos')).toBe('photos');
    expect(stageToStep('calibration')).toBe('scale');
    expect(stageToStep('generate')).toBe('walls');
    expect(stageToStep('review')).toBe('result');
    expect(stageToStep('applied')).toBe('result');
    expect(stageToStep(undefined)).toBe('photos');
  });

  it('walks walls in shooting order using the existing photo-slot keys', () => {
    expect(WALLS.map((wall) => wall.label)).toEqual(['Front wall', 'Right wall', 'Back wall', 'Left wall']);
    expect(nextMissingWall([])).toBe('Back-Right');
    expect(nextMissingWall(['Back-Right'])).toBe('Back-Left');
    expect(nextMissingWall(WALLS.map(({ key }) => key))).toBeNull();
  });

  it('gates forward jumps on the inputs each step needs', () => {
    expect(stepAvailable('photos', {})).toBe(true);
    expect(stepAvailable('scale', { capturedCount: 3 })).toBe(false);
    expect(stepAvailable('scale', { capturedCount: 4 })).toBe(true);
    expect(stepAvailable('walls', { calibrated: false })).toBe(false);
    expect(stepAvailable('walls', { calibrated: true })).toBe(true);
    expect(stepAvailable('result', { calibrated: false, hasResult: false })).toBe(false);
    expect(stepAvailable('result', { calibrated: true, hasResult: false })).toBe(false);
    expect(stepAvailable('result', { calibrated: true, hasResult: true })).toBe(true);
  });

  it('marks steps done from capture state', () => {
    expect(stepDone('photos', { capturedCount: 4 })).toBe(true);
    expect(stepDone('photos', { capturedCount: 3 })).toBe(false);
    expect(stepDone('scale', { calibrated: true })).toBe(true);
    expect(stepDone('walls', { tracedCount: 4 })).toBe(true);
    expect(stepDone('result', { hasResult: true })).toBe(true);
    expect(stepDone('result', { hasResult: false })).toBe(false);
  });

  it('rebuilds the result card after a reload from the stored capture', () => {
    const capture = {
      derived: { width: 20, height: 12, confidence: 'High', polygon: [[0, 0]] },
      diagnostics: {
        estimate: {
          method: 'Median of two facing readings',
          warnings: ['front: the wall was cut off'],
          measurements: [{ label: 'front', metres: 20 }],
          rectangular: true,
        },
      },
    };
    const r = resultFromCapture(capture);
    expect(r.width).toBe(20);
    expect(r.height).toBe(12);
    expect(r.confidence).toBe('high');
    expect(r.reasoning).toContain('Median');
    expect(r.warnings).toEqual(['front: the wall was cut off']);
    expect(r.measurements).toHaveLength(1);
  });

  it('returns null when nothing has been derived', () => {
    expect(resultFromCapture(null)).toBeNull();
    expect(resultFromCapture({ derived: null })).toBeNull();
    expect(resultFromCapture({ derived: { width: null } })).toBeNull();
  });
});
