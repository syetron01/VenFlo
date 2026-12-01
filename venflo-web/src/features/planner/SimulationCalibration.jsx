const inputClass = 'w-full rounded-lg border border-venflo-border bg-white px-2.5 py-2 text-base sm:text-sm text-venflo-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue disabled:opacity-50';

const CALIBRATION_PRESETS = [
  { id: 'standard', label: 'Standard', speed: '1.3', speedStd: '0.15', personalSpace: '1' },
  { id: 'brisk', label: 'Brisk / Dense', speed: '1.4', speedStd: '0.2', personalSpace: '0.8' },
  { id: 'leisurely', label: 'Leisurely', speed: '1.0', speedStd: '0.25', personalSpace: '1.2' },
];

export default function SimulationCalibration({ value, onChange, walkingSpeed, onSpeedChange, disabled }) {
  const update = (key) => (event) => onChange({ ...value, [key]: event.target.value });
  const applyPreset = (preset) => {
    onSpeedChange({ target: { value: preset.speed } });
    onChange({ ...value, speedStd: preset.speedStd, personalSpace: preset.personalSpace });
  };
  return (
    <details className="group mt-3.5 rounded-xl border border-venflo-border bg-venflo-bg/40 text-sm text-venflo-text overflow-hidden">
      <summary className="list-none [&::-webkit-details-marker]:hidden flex items-center justify-between gap-2 px-3 py-2.5 bg-white hover:bg-venflo-navy-tint/50 cursor-pointer select-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-venflo-blue">
        <span className="flex items-center gap-2 min-w-0">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="text-venflo-blue shrink-0" aria-hidden="true">
            <path d="M4 7h16M4 17h16M9 4v6M15 14v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <span className="text-xs font-bold text-venflo-text">Advanced calibration</span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          <span className="rounded-md bg-venflo-bg px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-venflo-text-soft">
            {walkingSpeed} m/s · {value.trialCount}×
          </span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="text-venflo-text-soft transition-transform duration-150 group-open:rotate-180" aria-hidden="true">
            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </summary>
      <div className="px-3 pb-3 pt-2.5 border-t border-venflo-border/70">
      <p className="text-xs leading-relaxed text-venflo-text-soft">Settings are saved with the run. Replace assumptions with measured venue data as it becomes available.</p>
      <div className="mt-3">
        <span className="mb-1.5 block text-[11px] font-semibold text-venflo-text-soft">Quick profiles</span>
        <div className="grid grid-cols-3 gap-1.5">
          {CALIBRATION_PRESETS.map((preset) => {
            const active = String(walkingSpeed) === preset.speed
              && String(value.speedStd) === preset.speedStd
              && String(value.personalSpace) === preset.personalSpace;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                onClick={() => applyPreset(preset)}
                className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  active
                    ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                    : 'border-venflo-border bg-white text-venflo-text-soft hover:bg-venflo-bg hover:text-venflo-text'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-3.5 space-y-3.5">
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
      </div>
    </details>
  );
}
