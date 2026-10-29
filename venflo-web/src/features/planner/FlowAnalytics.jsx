import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import { fetchRunsAsync, fetchAnalyticsAsync, exportRunAsync } from '../../store/simulationSlice';
import PremiumGate from '../../components/PremiumGate';
import { reportsApi } from '../../api/endpoints';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import CrowdChart from '../flow/CrowdChart';
import FlowSnapshotCanvas from '../flow/FlowSnapshotCanvas';
import RunStatsCards from '../flow/RunStatsCards';
import ZoneBars from '../flow/ZoneBars';
import { crowdSeries, formatSeconds } from '../flow/heat';

function formatRunTime(iso, prefs) {
  return iso ? formatDateTime(iso, prefs) : '';
}

export default function FlowAnalytics() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const dtPrefs = useDateTimePrefs();
  const isFree = currentUser?.User_Tier === 'free';
  const { projects, placements } = useSelector((state) => state.projects);
  const { assets, venueTypes } = useSelector((state) => state.assets);
  const { runs, analytics, status } = useSelector((state) => state.simulation);

  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const projectRuns = runs[id] || [];

  const [runId, setRunId] = useState(null);
  const [heatmapOn, setHeatmapOn] = useState(true);
  const [tab, setTab] = useState('stats');
  const [showExport, setShowExport] = useState(false);
  const [toast, setToast] = useState('');

  /* ---- Load runs + placements on mount ---- */
  useEffect(() => {
    if (id) {
      dispatch(fetchPlacementsAsync(Number(id)));
      dispatch(fetchRunsAsync(Number(id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /* ---- Auto-select the latest run ---- */
  useEffect(() => {
    if (projectRuns.length > 0 && !projectRuns.some((r) => String(r.Sim_ID) === String(runId))) {
      setRunId(projectRuns[0].Sim_ID);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectRuns, runId]);

  /* ---- Fetch analytics for the selected run ---- */
  useEffect(() => {
    if (runId != null) {
      dispatch(fetchAnalyticsAsync({ runId }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  const handleExportPdf = async () => {
    if (runId == null) return;
    setShowExport(false);
    try {
      // Frozen Heat Map snapshot; also appears in the Reports history.
      const report = await reportsApi.generate(Number(id), {
        Rprt_Type: 'Flow Analytics',
        Rprt_Format: 'PDF',
        Sim_ID: Number(runId),
      });
      await reportsApi.download(report.Rprt_ID, `heat-map-run-${runId}.pdf`);
    } catch (err) {
      setToast(err?.message || 'Could not generate the PDF report.');
      setTimeout(() => setToast(''), 3200);
    }
  };

  const handleExportCsv = async () => {
    if (runId == null) return;
    setShowExport(false);
    try {
      const res = await dispatch(exportRunAsync(runId)).unwrap();
      const blob = new Blob([res.csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `heat-map-run-${runId}.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch {
      setToast('Export failed — is the backend running?');
      setTimeout(() => setToast(''), 2800);
    }
  };

  if (!project) return <div className="text-center py-12"><p className="text-venflo-text-soft">Project not found.</p></div>;

  /* ---- Selected run + analytics ---- */
  const selectedRun = projectRuns.find((r) => String(r.Sim_ID) === String(runId)) || null;
  const a = runId != null ? analytics[runId] || null : null;
  const report = a?.report || null;
  const heatmap = a?.heatmap || null;
  const perMinute = a?.perMinute || [];
  const bottleneck = a?.bottleneck || report?.Far_Bottleneck || null;
  const agentCount = a?.agentCount ?? 0;
  const zoneDist = selectedRun?.Sim_ZoneDistribution || {};
  const { peakPoint } = crowdSeries(perMinute);

  // After the hooks, never before them - an early return above would change the
  // hook order between tiers.
  if (isFree) {
    return (
      <PremiumGate title="Flow Analytics is a Premium feature">
        Density heatmaps, evacuation travel time, bottleneck analysis and the per-minute crowd chart
        come from a simulation run, which is Premium. Real-time RA 9514 compliance
        checking stays available on the Free plan.
      </PremiumGate>
    );
  }

  return (
    <div>
      {/* ===== PAGE HEADER ===== */}
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex flex-col gap-[3px]">
          <div className="text-[11px] text-venflo-text-soft font-semibold">
            Project List / <b className="text-venflo-blue">{project.Proj_Name}</b>
          </div>
          <div className="text-[19px] font-bold text-venflo-text">Flow Analytics</div>
        </div>
        <div className="flex items-center gap-2.5">
          {/* Export dropdown */}
          <div className="relative">
            <button onClick={() => setShowExport(!showExport)} className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M12 3v12M7 10l5 5 5-5M4 20h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
              Export
              <svg width="10" height="5" viewBox="0 0 10 6" fill="none"><path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.6"/></svg>
            </button>
            {showExport && (
              <div className="absolute top-full right-0 mt-1.5 bg-white border border-venflo-border rounded-lg shadow-[0_10px_26px_rgba(10,15,40,0.14)] min-w-[170px] z-20 overflow-hidden">
                <div
                  onClick={handleExportPdf}
                  className="px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-text cursor-pointer flex items-center gap-2 hover:bg-venflo-navy-tint hover:text-venflo-blue"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 3h9l5 5v13a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.6"/></svg>
                  Export as PDF (report)
                </div>
                <div onClick={handleExportCsv} className="px-3.5 py-2.5 text-[12.5px] font-semibold text-venflo-text cursor-pointer flex items-center gap-2 hover:bg-venflo-navy-tint hover:text-venflo-blue">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="1.5" stroke="currentColor" strokeWidth="1.6"/><path d="M3 9h18M9 9v11" stroke="currentColor" strokeWidth="1.4"/></svg>
                  Export as CSV (raw data)
                </div>
              </div>
            )}
          </div>
          <Link to={`/planner/projects/${id}/simulation`} className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 hover:bg-venflo-blue-light">
            Back to Simulation
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M10 6H2M6 2L2 6l4 4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        </div>
      </div>

      {/* ===== TOOLBAR ===== */}
      <div className="bg-white border border-venflo-border rounded-xl px-3.5 py-2.5 flex items-center justify-between mb-3.5 flex-wrap gap-3.5">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex flex-col gap-[5px]">
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Simulation Run</label>
            <select
              value={String(runId ?? '')}
              onChange={(e) => setRunId(e.target.value)}
              className="border border-venflo-border rounded-lg px-2.5 py-2 text-[12.5px] text-venflo-text bg-white min-w-[240px]"
            >
              {projectRuns.length === 0 && <option value="">No runs yet</option>}
              {projectRuns.map((r) => (
                <option key={String(r.Sim_ID)} value={String(r.Sim_ID)}>
                  {r.Sim_EventPhase} — {formatRunTime(r.Sim_RunAt, dtPrefs)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2.5">
            <label className="relative w-[38px] h-[21px] flex-shrink-0 cursor-pointer">
              <input type="checkbox" checked={heatmapOn} onChange={(e) => setHeatmapOn(e.target.checked)} className="sr-only" />
              <span className={`absolute inset-0 rounded-[20px] transition-colors ${heatmapOn ? 'bg-venflo-blue' : 'bg-[#CBD0DE]'}`}>
                <span className={`absolute w-[15px] h-[15px] bg-white rounded-full top-[3px] transition-transform ${heatmapOn ? 'left-[20px]' : 'left-[3px]'}`} />
              </span>
            </label>
            <span className="text-[12.5px] font-semibold text-venflo-text">Heatmap overlay</span>
          </div>
          <div className="flex items-center gap-2 text-[10.5px] text-venflo-text-soft font-semibold">
            Low
            <div className="w-[100px] h-2 rounded" style={{ background: 'linear-gradient(90deg, #2255C7 0%, #4FA8E8 25%, #E0A82E 55%, #E8722C 78%, #D33B3B 100%)' }} />
            High
          </div>
        </div>
        <div className="flex items-center gap-[7px] bg-venflo-blue-tint text-venflo-blue text-[11.5px] font-bold py-[7px] px-3 rounded-[20px]">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 2v20M4.5 6l15 12M19.5 6l-15 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
          Frozen snapshot — {a?.phase || selectedRun?.Sim_EventPhase || '—'} run
        </div>
      </div>

      {/* ===== BODY: canvas + side panel ===== */}
      <div className="flex gap-3.5 items-stretch">
        {projectRuns.length === 0 ? (
          <div className="flex-1 bg-white border border-venflo-border rounded-xl relative overflow-hidden" style={{ minHeight: '640px' }}>
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center max-w-[300px]">
                <div className="text-3xl mb-2">📊</div>
                <div className="text-[13.5px] font-bold text-venflo-text mb-1.5">No simulation runs yet</div>
                <p className="text-[11.5px] text-venflo-text-soft leading-relaxed mb-3">
                  Run a crowd simulation from the Simulation screen, then come back here to inspect the heatmap and flow metrics.
                </p>
                <Link to={`/planner/projects/${id}/simulation`} className="inline-block bg-venflo-blue text-white text-[11.5px] font-bold px-4 py-2 rounded-lg hover:bg-venflo-blue-light">
                  Go to Simulation →
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <FlowSnapshotCanvas
            layout={a?.layout}
            project={project}
            venueTypes={venueTypes}
            placements={placements[id] || []}
            assets={assets}
            heatmap={heatmap}
            bottleneck={bottleneck}
            heatmapOn={heatmapOn}
          />
        )}

        {/* SIDE PANEL (312px, tabbed) */}
        <div className="w-[312px] min-w-[312px] bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden">
          <div className="flex border-b border-venflo-border">
            <button onClick={() => setTab('stats')} className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${tab === 'stats' ? 'text-venflo-blue border-venflo-blue' : 'text-venflo-text-soft border-transparent'}`}>Stats</button>
            <button onClick={() => setTab('charts')} className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${tab === 'charts' ? 'text-venflo-blue border-venflo-blue' : 'text-venflo-text-soft border-transparent'}`}>Charts</button>
          </div>

          {tab === 'stats' && (
            <div className="p-4 overflow-y-auto flex-1">
              <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">Run Statistics</div>
              {status === 'loading' && !report && (
                <div className="text-xs text-venflo-text-soft bg-venflo-bg rounded-lg p-3">Loading analytics…</div>
              )}
              {!report && status !== 'loading' && (
                <div className="text-xs text-venflo-text-soft bg-venflo-bg rounded-lg p-3">
                  No analytics for this run yet.
                </div>
              )}
              {report && <RunStatsCards report={report} agentCount={agentCount} simulation={a} />}
            </div>
          )}

          {tab === 'charts' && (
            <div className="p-4 overflow-y-auto flex-1">
              <div className="mb-1.5">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="text-xs font-bold text-venflo-text" title="Occupants on their feet. Seated occupants count toward the occupant load but not toward congestion.">Walking Crowd Over Time</div>
                  {peakPoint && (
                    <div className="text-[10.5px] font-bold text-venflo-red bg-venflo-red-tint px-[7px] py-[3px] rounded-xl">
                      Peak: {peakPoint.active} @ {formatSeconds(peakPoint.t)}
                    </div>
                  )}
                </div>
                <CrowdChart perMinute={perMinute} />
              </div>

              <div className="h-px bg-venflo-border my-3.5" />

              <ZoneBars zoneDist={zoneDist} agentCount={agentCount} />
            </div>
          )}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-venflo-blue text-white text-[12.5px] font-semibold px-5 py-3 rounded-xl shadow-[0_12px_28px_rgba(10,15,40,0.35)] z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
