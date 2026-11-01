// A recording can continue sampling after every visible person has stopped.
// Keep the last changed frame, so playback ends with the visible action.
export function playbackFrameCount(frames = []) {
  let count = frames.length;
  while (count > 1) {
    const current = frames[count - 1];
    const previous = frames[count - 2];
    if (current.length !== previous.length || current.some((value, index) => value !== previous[index])) break;
    count -= 1;
  }
  return count;
}
