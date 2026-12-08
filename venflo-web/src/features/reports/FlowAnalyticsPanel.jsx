import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchRunsAsync, fetchAnalyticsAsync } from '../../store/simulationSlice';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import CrowdChart from '../flow/CrowdChart';
import FlowSnapshotCanvas from '../flow/FlowSnapshotCanvas';
import RunLimitations from '../flow/RunLimitations';
import RunStatsCards from '../flow/RunStatsCards';
import ZoneBars from '../flow/ZoneBars';

export default function FlowAnalyticsPanel({ project, generating, onGenerate }) {
  const dispatch = useDispatch();
  const prefs = useDateTimePrefs();
  const { runs, analytics, status } = useSelector((state) => state.simulation);
  const { placements } = useSelector((state) => state.projects);
  const { assets, venueTypes } = useSelector((state) => state.assets);

  const completedRuns = (runs[project.Proj_ID] || []).filter((r) => r.has_analytics);
  const [runId, setRunId] = useState(null);

  useEffect(() => {
    dispatch(fetchRunsAsync(project.Proj_ID));
    dispatch(fetchPlacementsAsync(project.Proj_ID));
  }, [dispatch, project.Proj_ID]);

  useEffect(() => {
    if (completedRuns.length > 0
        && !completedRuns.some((r) => String(r.Sim_ID) === String(runId))) {
      setRunId(completedRuns[0].Sim_ID);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runs, runId]);

  useEffect(() => {
    if (runId != null) {
      dispatch(fetchAnalyticsAsync({ runId }));
    }
  }, [dispatch, runId]);

  if (completedRuns.length === 0) {
    return (
      <div className="rounded-xl border border-venflo-border bg-white p-10 text-center">
        <div className="text-3xl mb-2">📊</div>
        <p className="text-[14px] font-bold text-venflo-text">No completed simulation run</p>
        <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
          A heat map report can only be generated from a completed simulation run.
          Run a phase in Simulation first, then come back here to inspect and export it.
        </p>
        <Link
          to={`/planner/projects/${project.Proj_ID}/simulation`}
          className="mt-4 inline-block rounded-lg bg-venflo-blue px-4 py-2 text-[12.5px] font-bold text-white hover:bg-venflo-blue-light"
        >
          Go to Simulation →
        </Link>
      </div>
    );
  }

  const selectedRun = completedRuns.find((r) => String(r.Sim_ID) === String(runId)) || null;
  const a = runId != null ? analytics[runId] || null : null;
  const report = a?.report || null;
  const heatmap = a?.stale ? null : a?.heatmap || null;
  const perMinute = a?.perMinute || [];
  const bottleneck = a?.bottleneck || report?.Far_Bottleneck || null;
  const agentCount = a?.agentCount ?? 0;
  const zoneDist = selectedRun?.Sim_ZoneDistribution || {};
  const runLabel = selectedRun
    ? `${selectedRun.Sim_EventPhase}${selectedRun.Sim_RunAt ? ` — ${formatDateTime(selectedRun.Sim_RunAt, prefs)}` : ''}`
    : '';

  return (
    <div className="flex flex-col gap-4">
      {/* Controls */}
      <div className="rounded-xl border border-venflo-border bg-white px-4 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <label htmlFor="report-run" className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">
            Completed Run
          </label>
          <select
            id="report-run"
            value={String(runId ?? '')}
            onChange={(e) => setRunId(e.target.value ? Number(e.target.value) : null)}
            className="border border-venflo-border rounded-lg px-2.5 py-2 text-[12.5px] text-venflo-text bg-white min-w-[260px]"
          >
            {completedRuns.map((r) => (
              <option key={String(r.Sim_ID)} value={String(r.Sim_ID)}>
                {r.Sim_EventPhase}{r.Sim_RunAt ? ` — ${formatDateTime(r.Sim_RunAt, prefs)}` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onGenerate({ Rprt_Type: 'Flow Analytics', Rprt_Format: 'CSV', Sim_ID: Number(runId) })}
            disabled={generating || runId == null}
            className="rounded-lg border border-venflo-border px-3.5 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
          >
            {generating ? 'Generating…' : 'Export CSV'}
          </button>
          <button
            onClick={() => onGenerate({ Rprt_Type: 'Flow Analytics', Rprt_Format: 'PDF', Sim_ID: Number(runId) })}
            disabled={generating || runId == null}
            className="rounded-lg bg-venflo-blue px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-venflo-blue-light disabled:opacity-50"
          >
            {generating ? 'Generating…' : 'Export PDF'}
          </button>
        </div>
      </div>

      {status === 'loading' && !a && (
        <div className="rounded-xl border border-venflo-border bg-white p-6 text-[12.5px] text-venflo-text-soft">
          Loading the run snapshot…
        </div>
      )}
      {status === 'failed' && !a && (
        <div className="rounded-xl border border-venflo-border bg-white p-6 text-center">
          <p className="text-[13px] font-bold text-venflo-text">Could not load this run</p>
          <button
            onClick={() => runId != null && dispatch(fetchAnalyticsAsync({ runId }))}
            className="mt-3 rounded-lg border border-venflo-border px-4 py-2 text-[12.5px] font-semibold text-venflo-text hover:bg-venflo-gray-50"
          >
            Try again
          </button>
        </div>
      )}

      {a && (
        <>
          <div className="flex gap-4 items-stretch">
            <FlowSnapshotCanvas
              layout={a?.layout}
              project={project}
              venueTypes={venueTypes}
              placements={placements[project.Proj_ID] || []}
              assets={assets}
              heatmap={heatmap}
              bottleneck={bottleneck}
              heatmapOn
            />

            <div className="w-[312px] min-w-[312px] rounded-xl border border-venflo-border bg-white p-4 overflow-y-auto max-h-[640px]">
              <h2 className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">
                Run Configuration
              </h2>
              <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-[12px] mb-4">
                <dt className="text-venflo-text-soft font-semibold">Run</dt><dd className="text-venflo-text">{runLabel || '—'}</dd>
                <dt className="text-venflo-text-soft font-semibold">Phase</dt><dd className="text-venflo-text">{a.phase || selectedRun?.Sim_EventPhase || '—'}</dd>
                <dt className="text-venflo-text-soft font-semibold">Walking speed</dt>
                <dd className="text-venflo-text">
                  {a?.reproducibility?.config?.desired_speed_mps != null
                    ? `${a.reproducibility.config.desired_speed_mps} m/s`
                    : selectedRun?.Sim_SpeedMultiplier != null
                      ? `${selectedRun.Sim_SpeedMultiplier}×`
                      : '—'}
                </dd>
                <dt className="text-venflo-text-soft font-semibold">Agents</dt><dd className="text-venflo-text">{agentCount || 'Not measured'}</dd>
              </dl>
              <div className="mb-4">
                <ZoneBars
                  zoneDist={zoneDist}
                  agentCount={agentCount}
                  perMinute={a?.perMinute}
                  zoneAssets={a?.zoneAssets}
                  zoneSources={a?.zoneSources}
                  zoneAnchors={a?.zoneAnchors}
                />
              </div>
              <h2 className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">
                Measured Metrics
              </h2>
              <RunStatsCards report={report} agentCount={agentCount} simulation={a} />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="rounded-xl border border-venflo-border bg-white p-4">
              <h2 className="text-[13px] font-bold text-venflo-text mb-2.5">Walking Crowd Over Time</h2>
              <CrowdChart perMinute={perMinute} />
            </section>
            <section className="rounded-xl border border-venflo-border bg-white p-4">
              <h2 className="text-[13px] font-bold text-venflo-text mb-2.5">Limitations</h2>
              <RunLimitations analytics={a} />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
