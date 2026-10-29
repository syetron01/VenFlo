const inputClass = 'w-full rounded-lg border border-venflo-border bg-white px-2.5 py-2 text-base sm:text-sm text-venflo-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue disabled:opacity-50';

export default function SimulationCalibration({ value, onChange, walkingSpeed, onSpeedChange, disabled }) {
  const update = (key) => (event) => onChange({ ...value, [key]: event.target.value });
  return (
    <details className="mt-5 border-t border-venflo-border pt-4 text-sm text-venflo-text">
      <summary className="cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-venflo-blue">Advanced calibration</summary>
      <p className="mt-3 text-xs leading-relaxed text-venflo-text-soft">Settings are saved with the run. Replace assumptions with measured venue data as it becomes available.</p>
      <div className="mt-4 space-y-4">
        <div>
          <label htmlFor="sim-speed" className="mb-1 block text-xs font-semibold">Assumed desired walking speed (m/s)</label>
          <input id="sim-speed" type="number" min="0.3" max="2.2" step="0.1" value={walkingSpeed}
            onChange={onSpeedChange} disabled={disabled} className={inputClass} aria-describedby="sim-speed-help" />
          <p id="sim-speed-help" className="mt-1 text-xs leading-relaxed text-venflo-text-soft">Default centre: 1.3 m/s. Measure walking time over a known distance.</p>
        </div>
        <div>
          <label htmlFor="sim-speed-std" className="mb-1 block text-xs font-semibold">Walking speed variation (m/s)</label>
          <input id="sim-speed-std" type="number" min="0" max="0.5" step="0.05" value={value.speedStd}
            onChange={update('speedStd')} disabled={disabled} className={inputClass} aria-describedby="sim-variation-help" />
          <p id="sim-variation-help" className="mt-1 text-xs leading-relaxed text-venflo-text-soft">Standard deviation; 0 gives everyone the same speed. Normal samples are clipped to 0.3–2.2 m/s. Default 0.15 is an assumption.</p>
        </div>
        <div>
          <label htmlFor="sim-personal-space" className="mb-1 block text-xs font-semibold">Personal-space response</label>
          <input id="sim-personal-space" type="number" min="0.5" max="2" step="0.1" value={value.personalSpace}
            onChange={update('personalSpace')} disabled={disabled} className={inputClass} aria-describedby="sim-space-help" />
          <p id="sim-space-help" className="mt-1 text-xs leading-relaxed text-venflo-text-soft">1 uses the solver's default pedestrian repulsion. Higher values strengthen avoidance; this is a multiplier, not a distance.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="sim-seed" className="mb-1 block text-xs font-semibold">Random seed</label>
            <input id="sim-seed" type="number" min="0" max="4294967295" step="1" value={value.seed}
              onChange={update('seed')} disabled={disabled} className={inputClass} />
          </div>
          <div>
            <label htmlFor="sim-trials" className="mb-1 block text-xs font-semibold">Repeat trials</label>
            <select id="sim-trials" value={value.trialCount} onChange={update('trialCount')} disabled={disabled} className={inputClass}>
              <option value="1">1 trial</option><option value="3">3 trials</option><option value="5">5 trials</option>
            </select>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-venflo-text-soft">Repeats use consecutive seeds on the same saved layout. Playback shows trial 1; all outcomes appear in the summary. Trials share the calculation time limit.</p>
        <div>
          <label htmlFor="sim-calibration-source" className="mb-1 block text-xs font-semibold">Input basis</label>
          <select id="sim-calibration-source" value={value.source} onChange={update('source')} disabled={disabled} className={inputClass}>
            <option value="assumptions">Planning assumptions</option><option value="observations">Venue observations</option>
          </select>
        </div>
        <div>
          <label htmlFor="sim-calibration-notes" className="mb-1 block text-xs font-semibold">Observation source and notes{value.source === 'observations' ? ' (required)' : ''}</label>
          <textarea id="sim-calibration-notes" value={value.notes} onChange={update('notes')} disabled={disabled}
            maxLength={500} rows={3} required={value.source === 'observations'} className={inputClass}
            placeholder="Event/date, measured distance and time, sample size, or assumptions used." />
        </div>
        <p className="text-xs leading-relaxed text-venflo-text-soft">Check door clear widths in the floor plan and service times in asset settings. Recording observations does not establish predictive accuracy; compare a separate event or drill before making that claim.</p>
      </div>
    </details>
  );
}
