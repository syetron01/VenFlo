import { describe, expect, it } from 'vitest';
import { playbackFrameCount } from './playbackTimeline';

describe('playback timeline', () => {
  it('ends after the last visible change, including when people leave the room', () => {
    expect(playbackFrameCount([[1, 1], [2, 2], [2, 2], [2, 2]])).toBe(2);
    expect(playbackFrameCount([[1, 1], [], []])).toBe(2);
    expect(playbackFrameCount([[], []])).toBe(1);
  });
});
