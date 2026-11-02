import { describe, expect, it } from 'vitest';
import { playbackFrameCount, playbackStepAtTime } from './playbackTimeline';

describe('playback timeline', () => {
  it('ends after the last visible change, including when people leave the room', () => {
    expect(playbackFrameCount([[1, 1], [2, 2], [2, 2], [2, 2]])).toBe(2);
    expect(playbackFrameCount([[1, 1], [], []])).toBe(2);
    expect(playbackFrameCount([[], []])).toBe(1);
  });

  it('ignores small settling jitter at the end of a recording', () => {
    expect(playbackFrameCount([[0, 0], [1, 1], [1.01, 0.99], [1, 1.01]])).toBe(2);
  });

  it('seeks to the last recorded frame at or before the chosen time', () => {
    const times = [0.1, 2, 9];
    expect(playbackStepAtTime(times, 0)).toBe(0);
    expect(playbackStepAtTime(times, 1.5)).toBe(1);
    expect(playbackStepAtTime(times, 2)).toBe(2);
    expect(playbackStepAtTime(times, 9)).toBe(3);
  });
});
