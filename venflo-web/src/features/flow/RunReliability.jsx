import { useState } from 'react';
import TablePagination, { pageSlice } from '../../components/TablePagination';
const number = (value) => typeof value === 'number' && Number.isFinite(value)
  ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value) : '—';

const METRICS = {
  evacuation_elapsed_time: 'Evacuation elapsed (s)',
  evacuation_travel_time: 'Evacuation movement (s)',
  avg_time_to_zone: 'Time to destination (s)',
  max_crowd_count: 'Peak watched-zone crowd',
  crowd_reach_percent: 'Destination reached (%)',
};

export default function RunReliability({ analytics }) {
  const [trialsPage,setTrialsPage]=useState(1);
  const provenance = analytics?.reproducibility;
  const trials = analytics?.trials;
  if (!provenance && !trials) return null;
  const config = provenance?.config || {};
  const seed = config.seed ?? provenance?.parameters?.seed;
  const rows = Object.entries(trials?.summary || {}).filter(([key]) => METRICS[key]);
  const trialRecords=trials?.records||[];
  const pagedTrials=pageSlice(trialRecords,trialsPage);
  return (
    <section aria-label="Run reliability" className="mt-4 min-w-0 border-t border-venflo-border pt-4 text-xs leading-relaxed text-venflo-text">
      <h3 className="text-sm font-bold">{trials ? 'Repeat-trial results' : 'Saved run settings'}</h3>
      <p className="mt-1 break-words">{analytics.engine || 'Unknown solver'} · Seed {seed ?? 'not recorded'} · Model {provenance?.model_revision || 'not recorded'}</p>
      {trials && <>
        <p className="mt-2 font-semibold">{trials.complete_count} of {trials.count} trials complete. Playback, heatmap and headline metrics show trial {trials.representative_trial}.</p>
        {!trials.same_engine && <p className="mt-2 text-venflo-red">Trials used different solvers. Pooled ranges are unavailable; review each outcome.</p>}
        <div className="mt-3 overflow-x-auto" tabIndex={0} aria-label="Trial outcomes">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">All trial outcomes, including incomplete and invalid results</caption>
            <thead><tr className="border-b border-venflo-border">
              <th className="py-2 pr-3">Seed</th><th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Not placed</th><th className="py-2">Lost</th>
            </tr></thead>
            <tbody>{pagedTrials.map((trial) => <tr key={trial.index} className="border-b border-venflo-border">
              <td className="py-2 pr-3">{trial.seed}</td><td className="py-2 pr-3">{trial.quality.status}</td>
              <td className="py-2 pr-3">{number(trial.metrics.spawn_failed_count)}</td><td className="py-2">{number(trial.metrics.ejected_count)}</td>
            </tr>)}</tbody>
          </table>
          <TablePagination page={trialsPage} total={trialRecords.length} onPageChange={setTrialsPage} />
        </div>
        {rows.length > 0 && <div className="mt-3 space-y-2">
          <p className="font-semibold">Ranges across complete trials</p>
          {rows.map(([key, stats]) => <p key={key}>{METRICS[key]}: {number(stats.min)}–{number(stats.max)}
            {' '}· Mean {number(stats.mean)} · n={stats.n}</p>)}
        </div>}
        <p className="mt-3 text-venflo-text-soft">Seed variation measures sensitivity within this model. These ranges do not measure venue accuracy or provide confidence bounds.</p>
        {config.speed_std_mps === 0 && <p className="mt-2 text-venflo-text-soft">Walking speeds are uniform. The builtin solver may return identical repeat trials; JuPedSim can still vary starting positions.</p>}
      </>}
      {provenance && <details className="mt-3">
        <summary className="cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-venflo-blue">Saved inputs and provenance</summary>
        <dl className="mt-3 space-y-2">
          <div><dt className="font-semibold">Walking speed centre / variation</dt><dd>{number(config.desired_speed_mps)} / {number(config.speed_std_mps)} m/s</dd></div>
          <div><dt className="font-semibold">Personal-space response</dt><dd>{number(config.personal_space_scale)}× pedestrian repulsion</dd></div>
          <div><dt className="font-semibold">Input basis</dt><dd>{config.calibration_source === 'observations' ? 'Venue observations (not independently validated)' : 'Planning assumptions'}</dd></div>
          {config.calibration_notes && <div><dt className="font-semibold">Observation source and notes</dt><dd className="whitespace-pre-wrap break-words">{config.calibration_notes}</dd></div>}
          <div><dt className="font-semibold">Inputs and configuration fingerprint (SHA256)</dt><dd className="break-all font-mono text-[11px]">{provenance.input_sha256}</dd></div>
        </dl>
      </details>}
      {trials && <details className="mt-3">
        <summary className="cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-venflo-blue">Per-trial evidence</summary>
        <div className="mt-3 space-y-3">{trials.records.map((trial) => <div key={trial.index}>
          <p className="font-semibold">Trial {trial.index} · {trial.engine} · Seed {trial.seed}</p>
          <p>Evacuation elapsed: {number(trial.metrics.evacuation_elapsed_time)}s · Not confirmed outside: {number(trial.metrics.not_evacuated_count)}</p>
          {trial.quality.warnings?.map((warning) => <p key={warning} className="mt-1">{warning}</p>)}
          <p className="mt-1 break-all font-mono text-[11px]">{trial.input_sha256}</p>
        </div>)}</div>
      </details>}
    </section>
  );
}
