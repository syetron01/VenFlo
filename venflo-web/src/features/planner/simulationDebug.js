// Diagnostics are scoped to this browser's simulation page. No credentials,
// raw network headers, or full trajectories are recorded.
const MAX_EVENTS = 500;
let current = null;

export function startSimulationDebug(projectId) {
  const session = { projectId: String(projectId), startedAt: new Date().toISOString(), events: [] };
  let recording = null;
  current = session;
  if (typeof window !== 'undefined') {
    window.VenFloSimulationDebug = {
      report: () => JSON.stringify({ ...session, exportedAt: new Date().toISOString(),
        userAgent: navigator.userAgent }, null, 2),
      fullRecording: () => JSON.stringify(recording),
    };
    session.setRecording = (value) => { recording = value; };
  }
  simulationDebug('session.started', {
    projectId: session.projectId,
    instructions: 'Copy the report with copy(window.VenFloSimulationDebug.report()). To include every playback coordinate, use copy(window.VenFloSimulationDebug.fullRecording()).',
  });
  return session;
}

export function setSimulationRecording(recording) {
  current?.setRecording?.(recording);
}

export function simulationDebug(event, details = {}, level = 'info') {
  if (!current) return;
  const entry = { time: new Date().toISOString(), event, ...details };
  current.events.push(entry);
  if (current.events.length > MAX_EVENTS) current.events.shift();
  const method = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'info';
  console[method](`[VenFlo Simulation] ${event}`, details);
}

export function summarizeRecording(timesteps) {
  const frames = Array.isArray(timesteps?.frames) ? timesteps.frames : [];
  const times = Array.isArray(timesteps?.frame_times) ? timesteps.frame_times : [];
  const sample = (frame) => Array.isArray(frame) ? {
    people: frame.length / 2,
    coordinates: frame.slice(0, 12),
    malformed: frame.length % 2 !== 0 || frame.some((value) => !Number.isFinite(value)),
  } : { malformed: true };
  const indices = [...new Set([0, Math.floor(frames.length / 2), frames.length - 1])]
    .filter((index) => index >= 0 && index < frames.length);
  const first = frames[0];
  const identicalFrames = frames.length > 0 && Array.isArray(first) && frames.every((frame) =>
    Array.isArray(frame) && frame.length === first.length && frame.every((value, index) => value === first[index]));
  const invalidFrames = frames.reduce((count, frame) => count + (sample(frame).malformed ? 1 : 0), 0);
  const invalidTimes = times.reduce((count, time, index) => count +
    (!Number.isFinite(time) || time < 0 || (index > 0 && time < times[index - 1]) ? 1 : 0), 0);
  let maxGap = 0;
  times.forEach((time, index) => {
    if (index && Number.isFinite(time) && Number.isFinite(times[index - 1])) {
      maxGap = Math.max(maxGap, time - times[index - 1]);
    }
  });
  return {
    frameCount: frames.length, dt: timesteps?.dt ?? null, stride: timesteps?.stride ?? null,
    recordedTimeCount: times.length, firstTime: times[0] ?? null, lastTime: times.at(-1) ?? null,
    maximumRecordedGapSeconds: maxGap, invalidFrames, invalidTimes, identicalFrames,
    previewKind: timesteps?.preview_kind ?? null, prepared: sample(timesteps?.prepared_frame),
    samples: indices.map((index) => ({ index, time: times[index] ?? null, ...sample(frames[index]) })),
  };
}
