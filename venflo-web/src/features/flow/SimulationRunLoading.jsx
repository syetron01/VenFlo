import { useEffect, useState } from 'react';

const TIPS = [
  'Placed assets shape the paths people can take.',
  'Visitor counts determine how many people use each asset group.',
  'Service times and visit durations come from the asset settings.',
  'Arrival and departure periods determine when people start moving.',
  'The recording will be ready to inspect before you press Play.',
];

const STAGES = {
  queued: 'Waiting for a simulation slot', starting: 'Starting simulation',
  engine: 'Selecting the simulation engine', geometry: 'Checking the walkable layout',
  seating: 'Finding seats and standing space', placing: 'Placing people', packing: 'Placing people',
  journeys: 'Preparing paths and activities', simulating: 'Simulating movement',
  aggregating: 'Preparing the recording', recording: 'Preparing the recording',
  calculated: 'Preparing the recording', saving: 'Saving your recording',
  completed: 'Loading your recording', fallback: 'Switching to the available engine',
  trial: 'Preparing the next trial',
};

export default function SimulationRunLoading({
  job, onCancel, cancelling = false, notifyOnComplete = false, onToggleNotify,
}) {
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * TIPS.length));
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const clock = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    const tips = setInterval(() => setTipIndex((index) => (index + 1) % TIPS.length), 4500);
    return () => { clearInterval(clock); clearInterval(tips); };
  }, []);
  const progress = job?.progress || {};
  const simSeconds = progress.simulated_seconds;
  const horizon = progress.horizon_seconds;
  const fraction = job?.stage === 'simulating' && horizon > 0 ? Math.min(100, 100 * simSeconds / horizon) : null;
  const isCancelling = cancelling || job?.status === 'cancelling';
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/70 backdrop-blur-[6px] px-6">
      <div role="status" aria-live="polite" className="w-full max-w-sm text-center">
        <div className="mx-auto mb-5 h-10 w-10 rounded-full border-[3px] border-venflo-blue/15 border-t-venflo-blue motion-safe:animate-spin" aria-hidden="true" />
        <p className="text-lg font-bold text-venflo-blue">Preparing simulation</p>
        {job && <p className="mt-2 text-sm font-semibold text-venflo-text">{isCancelling ? 'Stopping simulation…'
          : job.connection_error || STAGES[job.stage] || 'Preparing the recording'}</p>}
        {job && <p className="mt-1 text-xs text-venflo-text-soft">{job.scenario} · {job.population} people</p>}
        {progress.trial_count > 1 && <p className="mt-2 text-xs font-semibold text-venflo-text">Trial {progress.trial_index} of {progress.trial_count} · Seed {progress.seed}</p>}
        <p className="mt-2 min-h-10 text-xs leading-relaxed text-venflo-text-soft">{TIPS[tipIndex]}</p>
        <div role="progressbar" aria-label="Simulation preparation progress"
          aria-valuenow={fraction ?? undefined} aria-valuemin={fraction == null ? undefined : 0}
          aria-valuemax={fraction == null ? undefined : 100}
          aria-valuetext={fraction == null ? STAGES[job?.stage] || 'Preparing the recording'
            : `${simSeconds.toFixed(1)} of ${horizon} simulated seconds; the run may finish earlier`}
          className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-venflo-blue/10">
          <div className={`${fraction == null ? 'simulation-progress-track w-1/3 ' : ''}h-full rounded-full bg-venflo-blue`}
            style={fraction == null ? undefined : { width: `${fraction}%` }} />
        </div>
        {fraction != null && <div className="mt-3 text-xs tabular-nums text-venflo-text">
          <p>{simSeconds.toFixed(1)} / {horizon}s simulated · May finish earlier</p>
          {progress.arrival ? <>
            <p className="mt-1">{progress.arrival.admitted} admitted · {progress.arrival.waiting_to_enter} waiting to enter</p>
            <p className="mt-1">{progress.arrival.seated} seated · {progress.arrival.standing} standing · {progress.arrival.settling} still settling</p>
          </> : <p className="mt-1">{progress.active_agents ?? 0} moving · {progress.pending_agents ?? 0} waiting · {progress.exited_agents ?? 0} exited</p>}
          {progress.ejected_agents > 0 && <p className="mt-1 text-venflo-red">{progress.ejected_agents} people lost through the geometry; result requires review.</p>}
        </div>}
        <p className="mt-3 text-[11px] text-venflo-text-soft" aria-live="off">{elapsed}s elapsed · Larger crowds and longer periods take more time.</p>
        {/* The run already continues in the background; this only decides
            whether the bell gets an entry when it finishes. Checked on exit:
            setting it while the overlay is up latches it, and pressing it
            before the run starts is just a default. */}
        {job?.id && onToggleNotify && (
          <label className={`mt-4 flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
            notifyOnComplete ? 'border-venflo-blue bg-venflo-blue-tint text-venflo-blue' : 'border-venflo-border bg-white text-venflo-text hover:bg-venflo-bg'
          }`}>
            <input
              type="checkbox"
              className="mt-0.5 h-3.5 w-3.5 accent-venflo-blue"
              checked={notifyOnComplete}
              disabled={isCancelling}
              onChange={(event) => onToggleNotify(event.target.checked)}
            />
            <span>
              {notifyOnComplete ? 'We’ll notify you when this finishes' : 'Notify me when this finishes'}
              <span className="mt-0.5 block text-[11px] font-normal leading-snug text-venflo-text-soft">
                {notifyOnComplete
                  ? 'You can leave this page — the run keeps going and the bell will tell you when it’s ready.'
                  : 'Untick and leave the page open if you’d rather watch it finish.'}
              </span>
            </span>
          </label>
        )}
        {job?.id && <p className="mt-2 text-[10px] font-mono text-venflo-text-soft">Run reference: {job.id.slice(0, 12)}</p>}
        {job?.id && <button type="button" onClick={onCancel}
          disabled={isCancelling || job.status === 'saving' || job.status === 'completed'}
          className="mt-4 rounded-lg border border-venflo-border bg-white px-4 py-2 text-xs font-semibold text-venflo-text hover:bg-venflo-red-tint disabled:opacity-50 disabled:cursor-not-allowed">
          {isCancelling ? 'Cancelling…' : 'Cancel simulation'}
        </button>}
      </div>
    </div>
  );
}
