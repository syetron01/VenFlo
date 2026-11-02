import type { Timesteps } from '../../api/types';

// The engine may keep recording after all visible movement has stopped.
// Compare with the final frame so centimetre-scale settling jitter does not
// extend playback long after the crowd has visibly stopped.
export function playbackFrameCount(frames: number[][]): number {
  if (frames.length < 2) return frames.length;
  const final = frames[frames.length - 1];
  for (let index = frames.length - 2; index >= 0; index -= 1) {
    const earlier = frames[index];
    if (earlier.length !== final.length || earlier.some((value, coordinate) => Math.abs(value - final[coordinate]) > 0.03)) {
      return index + 2;
    }
  }
  return 1;
}

export function playbackFrameTimes(timesteps: Timesteps | null, count: number): number[] {
  if (!timesteps) return [];
  const interval = timesteps.stride * timesteps.dt;
  const fallback = Number.isFinite(interval) && interval > 0 ? interval : 0.5;
  let previous = 0;
  return timesteps.frames.slice(0, count).map((_, index) => {
    const provided = timesteps.frame_times?.[index];
    const time = typeof provided === 'number' && Number.isFinite(provided) && provided >= previous
      ? provided : previous + fallback;
    previous = time;
    return time;
  });
}

// Return the number of recorded frames at or before an elapsed time.
export function playbackStepAtTime(frameTimes: number[], seconds: number): number {
  let low = 0;
  let high = frameTimes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (frameTimes[middle] <= seconds) low = middle + 1;
    else high = middle;
  }
  return low;
}
