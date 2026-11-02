import { describe, expect, it } from 'vitest';
import { resizePopulation } from './populationCounts';

describe('population changes', () => {
  it('lets a smaller trial keep whole activity counts and all-person departures', () => {
    const result = resizePopulation('500', '7', { booth: '250', food: '150', stage: '100' }, '500');
    expect(result.departing).toBe('7');
    expect(result.counts).toEqual({ booth: '4', food: '2', stage: '1' });
  });
  it('keeps an explicit smaller departure and activity allocation', () => {
    expect(resizePopulation('500', '100', { booth: '20', food: '10' }, '30'))
      .toEqual({ departing: '30', counts: { booth: '20', food: '10' } });
  });
  it('clamps a departure that exceeds the smaller population', () => {
    expect(resizePopulation('500', '10', { booth: '0' }, '20').departing).toBe('10');
  });
  it('keeps cleared or invalid inputs available for correction', () => {
    for (const next of ['', '0', '-1', '1.5']) {
      expect(resizePopulation('500', next, { booth: '250' }, '500')).toEqual({ counts: { booth: '250' }, departing: '500' });
    }
  });
});
