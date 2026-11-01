import type { Timesteps } from '../../api/types';

// The engine may keep recording after all visible movement has stopped.
export function playbackFrameCount(frames: number[][]): number {
  let count = frames.length;
  while (count > 1) {
    const current = frames[count - 1];
    const previous = frames[count - 2];
    if (current.length !== previous.length || current.some((value, index) => value !== previous[index])) break;
    count -= 1;
  }
  return count;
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
