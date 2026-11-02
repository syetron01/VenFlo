// A recording can continue sampling after every visible person has stopped.
// Compare against the final frame so centimetre-scale settling jitter does not
// extend playback long after the crowd has visibly stopped.
export function playbackFrameCount(frames = []) {
  if (frames.length < 2) return frames.length;
  const final = frames.at(-1);
  for (let index = frames.length - 2; index >= 0; index -= 1) {
    const earlier = frames[index];
    if (earlier.length !== final.length || earlier.some((value, coordinate) => Math.abs(value - final[coordinate]) > 0.03)) {
      return index + 2;
    }
  }
  return 1;
}

// The playhead represents elapsed seconds, while the canvas shows the most
// recent recorded frame. Seeking between samples must never jump to the future.
export function playbackStepAtTime(frameTimes, seconds) {
  let low = 0;
  let high = frameTimes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (frameTimes[middle] <= seconds) low = middle + 1;
    else high = middle;
  }
  return low;
}
