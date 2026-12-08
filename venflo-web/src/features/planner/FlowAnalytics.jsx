import { useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import {
  fetchRunsAsync, fetchAnalyticsAsync, exportRunAsync, deleteRunAsync, jobStatusUpdated, ACTIVE_JOB_STATUSES,
} from '../../store/simulationSlice';
import PremiumGate from '../../components/PremiumGate';
import { reportsApi, simulationApi } from '../../api/endpoints';
import { isOfflineError, OFFLINE_MESSAGE } from '../../api/client';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import CrowdChart from '../flow/CrowdChart';
import ZoneCrowdChart from '../flow/ZoneCrowdChart';
import FlowSnapshotCanvas from '../flow/FlowSnapshotCanvas';
import { TourButton } from '../../components/GuidedTour';
import { HEATMAP_TOUR_STEPS } from './screenTours';
import RunStatsCards from '../flow/RunStatsCards';
import ZoneBars from '../flow/ZoneBars';
import { crowdSeries, formatSeconds } from '../flow/heat';
import { toast } from '../../utils/toast';

function formatRunTime(iso, prefs) {
  return iso ? formatDateTime(iso, prefs) : '';
}

const EMPTY_RUNS = [];

export default function FlowAnalytics() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const requestedRunId = searchParams.get('run');
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const dtPrefs = useDateTimePrefs();
  const isFree = currentUser?.User_Tier === 'free';
  const { projects, placements } = useSelector((state) => state.projects);
  const { assets, venueTypes } = useSelector((state) => state.assets);
  const { runs, analytics, jobs, status } = useSelector((state) => state.simulation);
  const activeJob = jobs?.[id] || null;

  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const projectRuns = runs[id] || EMPTY_RUNS;
  const hasCachedRuns = runs[id] !== undefined;
  const hasCachedPlacements = placements[id] !== undefined;

  const [runId, setRunId] = useState(() => {
    if (requestedRunId) {
      const match = projectRuns.find((r) => String(r.Sim_ID) === String(requestedRunId));
      if (match) return match.Sim_ID;
    }
    return projectRuns[0]?.Sim_ID ?? null;
  });
  const [heatmapOn, setHeatmapOn] = useState(true);
  const [tab, setTab] = useState('stats');
  const [showExport, setShowExport] = useState(false);
  const [runLookup, setRunLookup] = useState({ projectId: null, status: 'loading' });
  const [lookupAttempt, setLookupAttempt] = useState(0);
  // Which zone's detail chart is open, set by the crowded-zone marker.
  const [selectedZone, setSelectedZone] = useState(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingRun, setDeletingRun] = useState(false);

  const handleDeleteSelectedRun = async () => {
    if (runId == null || deletingRun) return;
    const targetId = runId;
    setDeletingRun(true);
    try {
      await dispatch(deleteRunAsync({ projId: Number(id), runId: targetId })).unwrap();
      setConfirmDeleteOpen(false);
      const remaining = projectRuns.filter((r) => String(r.Sim_ID) !== String(targetId));
      setRunId(remaining[0]?.Sim_ID ?? null);
      toast.success('Simulation run deleted.');
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Could not delete simulation run.');
    } finally {
      setDeletingRun(false);
    }
  };

  /* ---- Load once per project; switching sections keeps the Redux snapshot. ---- */
  useEffect(() => {
    if (id && !hasCachedPlacements) dispatch(fetchPlacementsAsync(Number(id)));
  }, [id, dispatch, hasCachedPlacements]);

  useEffect(() => {
    if (!id || hasCachedRuns) return undefined;
    let active = true;
    setRunLookup({ projectId: id, status: 'loading' });
    dispatch(fetchRunsAsync(Number(id))).unwrap().then(
      () => { if (active) setRunLookup({ projectId: id, status: 'ready' }); },
      () => { if (active) setRunLookup({ projectId: id, status: 'error' }); },
    );
    return () => { active = false; };
  }, [id, dispatch, lookupAttempt, hasCachedRuns]);

  /* ---- If the planner navigated here while a simulation job was still
     finishing, keep watching it and refresh the run list once persisted. ---- */
  useEffect(() => {
    if (!id || !activeJob?.id || !ACTIVE_JOB_STATUSES.includes(activeJob.status)) return undefined;
    let active = true;
    const poll = async () => {
      try {
        const job = await simulationApi.job(Number(id), activeJob.id);
        if (!active) return;
        dispatch(jobStatusUpdated({ projId: Number(id), job }));
        if (job.status === 'completed') {
          const refreshed = await dispatch(fetchRunsAsync(Number(id))).unwrap();
          if (active && refreshed?.runs?.[0]?.Sim_ID != null) {
            setRunId(refreshed.runs[0].Sim_ID);
          }
          return;
        }
        if (ACTIVE_JOB_STATUSES.includes(job.status)) {
          timer = setTimeout(poll, 1000);
        }
      } catch {
        // Ignore transient poll errors while on Heat Map
      }
    };
    let timer = setTimeout(poll, 1000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, activeJob?.id, activeJob?.status, dispatch]);

  /* ---- Auto-select requested ?run= or the latest run ---- */
  const appliedQueryRunRef = useRef(null);
  useEffect(() => {
    if (requestedRunId && appliedQueryRunRef.current !== requestedRunId) {
      const match = projectRuns.find((r) => String(r.Sim_ID) === String(requestedRunId));
      if (match) {
        appliedQueryRunRef.current = requestedRunId;
        setRunId(match.Sim_ID);
        return;
      }
    }
    if (projectRuns.length > 0 && !projectRuns.some((r) => String(r.Sim_ID) === String(runId))) {
      setRunId(projectRuns[0].Sim_ID);
    } else if (projectRuns.length === 0 && runId != null) {
      setRunId(null);
    }
  }, [projectRuns, runId, requestedRunId]);

  /* ---- Fetch analytics for the selected run (reconcile stale flag with server once) ---- */
  const verifiedStaleRef = useRef(new Set());
  useEffect(() => {
    if (runId == null) return;
    const entry = analytics[runId];
    if (entry == null) {
      dispatch(fetchAnalyticsAsync({ runId }));
      return;
    }
    if (entry.stale && !verifiedStaleRef.current.has(runId)) {
      verifiedStaleRef.current.add(runId);
      dispatch(fetchAnalyticsAsync({ runId }));
    } else if (entry.stale === false) {
      verifiedStaleRef.current.delete(runId);
    }
  }, [runId, analytics, dispatch]);

  const isStale = Boolean(runId != null && analytics[runId]?.stale);
  useEffect(() => {
    if (!isStale) return undefined;
    const toastId = toast.warning(
      'Layout changed. These results describe an older layout. Run a new simulation to update the Heat Map.',
      { id: `flow-analytics-stale-${runId}`, duration: 6000 },
    );
    return () => toast.dismiss(toastId);
  }, [isStale, runId]);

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
      toast.error(isOfflineError(err) || err === OFFLINE_MESSAGE ? OFFLINE_MESSAGE : (err?.message || 'Could not generate the PDF report.'));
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
    } catch (err) {
      toast.error(isOfflineError(err) || err === OFFLINE_MESSAGE ? OFFLINE_MESSAGE : 'Export failed — is the backend running?');
    }
  };

  if (!project) return <div className="text-center py-12"><p className="text-venflo-text-soft">Project not found.</p></div>;

  /* ---- Selected run + analytics ---- */
  const selectedRun = projectRuns.find((r) => String(r.Sim_ID) === String(runId)) || null;
  const a = runId != null ? analytics[runId] || null : null;
  const report = a?.report || null;
  const heatmap = (a?.stale && !a?.layout) ? null : (a?.heatmap || null);
  const perMinute = a?.perMinute || [];
  const bottleneck = a?.bottleneck || report?.Far_Bottleneck || null;
  const agentCount = a?.agentCount ?? 0;
  const zoneDist = selectedRun?.Sim_ZoneDistribution || {};
  const { peakPoint } = crowdSeries(perMinute);

  /* Clicking the crowded-zone marker opens that zone's own chart. The marker
     used to render with `listening={false}`, so the click did nothing. */
  const openZone = (zone) => {
    if (!zone) return;
    setSelectedZone((current) => (current === zone ? null : zone));
    setTab('charts');
  };

  // After the hooks, never before them - an early return above would change the
  // hook order between tiers.
  if (isFree) {
    return (
      <PremiumGate title="Heat Map is a Premium feature">
        Density heatmaps, evacuation travel time, bottleneck analysis and the per-minute crowd chart
        come from a simulation run, which is Premium. Real-time RA 9514 compliance
        checking stays available on the Free plan.
      </PremiumGate>
    );
  }

  const runStatus = hasCachedRuns ? 'ready' : runLookup.projectId === id ? runLookup.status : 'loading';
  if (runStatus !== 'ready' || projectRuns.length === 0) {
    return (
      <div>
        <div className="mb-3.5">
          <div className="text-[11px] font-semibold text-venflo-text-soft">
            Project List / <b className="text-venflo-blue">{project.Proj_Name}</b>
          </div>
          <h1 className="mt-1 text-[19px] font-bold text-venflo-text">Heat Map</h1>
        </div>
        <div className="relative overflow-hidden rounded-xl border border-venflo-border bg-white">
          <div className="pointer-events-none select-none blur-[3px] opacity-70" aria-hidden="true">
            <FlowSnapshotCanvas
              project={project}
              venueTypes={venueTypes}
              placements={placements[id] || []}
              assets={assets}
              heatmapOn={false}
              preview
            />
          </div>
          <div className="absolute inset-0 flex items-center justify-center bg-white/20 p-4">
            <div className="w-full max-w-sm rounded-xl border border-venflo-border bg-white/95 px-6 py-7 text-center shadow-[0_12px_32px_rgba(10,15,40,0.14)]">
              {runStatus === 'loading' ? (
                <p role="status" className="text-sm font-semibold text-venflo-text">Checking simulation runs…</p>
              ) : runStatus === 'error' ? (
                <>
                  <h2 className="text-base font-bold text-venflo-text">Could not load simulation runs</h2>
                  <p className="mt-2 text-sm leading-relaxed text-venflo-text-soft">Try again to check whether this project has a completed run.</p>
                  <button type="button" onClick={() => setLookupAttempt((value) => value + 1)}
                    className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg bg-venflo-blue px-4 py-2 text-sm font-semibold text-white hover:bg-venflo-blue-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">
                    Retry
                  </button>
                </>
              ) : (
                <>
                  <h2 className="text-base font-bold text-venflo-text">Run a simulation to see the Heat Map</h2>
                  <p className="mt-2 text-sm leading-relaxed text-venflo-text-soft">This is a snapshot of your current venue layout. Run a simulation first to see crowd density and flow results.</p>
                  <Link to={`/planner/projects/${id}/simulation`}
                    className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg bg-venflo-blue px-4 py-2 text-sm font-semibold text-white hover:bg-venflo-blue-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">
                    Go to Simulation →
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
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
          <div className="text-[19px] font-bold text-venflo-text">Heat Map</div>
        </div>
        <div className="flex items-center gap-2.5">
          <TourButton steps={HEATMAP_TOUR_STEPS} activeTab={tab} onRequestTab={setTab} />
          {/* Export dropdown */}
          <div className="relative" data-tour="heatmap-export">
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
          <Link to={`/planner/projects/${id}/simulation`} data-tour="heatmap-back" className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 hover:bg-venflo-blue-light">
            Back to Simulation
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M10 6H2M6 2L2 6l4 4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        </div>
      </div>

      {/* ===== TOOLBAR ===== */}
      <div className="bg-white border border-venflo-border rounded-xl px-3.5 py-2.5 flex items-center justify-between mb-3.5 flex-wrap gap-3.5" data-tour="heatmap-toolbar">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex flex-col gap-[5px]" data-tour="heatmap-run">
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Simulation Run</label>
            <div className="flex items-center gap-1.5">
              <select
                value={String(runId ?? '')}
                onChange={(e) => setRunId(e.target.value ? Number(e.target.value) : null)}
                className="border border-venflo-border rounded-lg px-2.5 py-2 text-[12.5px] text-venflo-text bg-white min-w-[240px]"
              >
                {projectRuns.length === 0 && <option value="">No runs yet</option>}
                {projectRuns.map((r) => (
                  <option key={String(r.Sim_ID)} value={String(r.Sim_ID)}>
                    {r.Sim_EventPhase} — {formatRunTime(r.Sim_RunAt, dtPrefs)}
                  </option>
                ))}
              </select>
              {runId != null && (
                <button
                  type="button"
                  disabled={deletingRun}
                  aria-label="Delete selected run"
                  title="Delete selected run"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="h-[37px] w-[37px] rounded-lg border border-venflo-border bg-white flex items-center justify-center text-venflo-text-soft hover:border-[#F3D3D3] hover:bg-venflo-red-tint hover:text-venflo-red cursor-pointer disabled:opacity-40"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <label className="relative w-[38px] h-[21px] flex-shrink-0 cursor-pointer" data-tour="heatmap-overlay">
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
      <div className="flex flex-col lg:flex-row gap-3.5 items-stretch lg:h-[calc(100vh-220px)] lg:min-h-[480px] lg:max-h-[680px]">
        <FlowSnapshotCanvas
          key={runId ?? 'empty'}
          tourId="heatmap-canvas"
          layout={a?.layout}
          project={project}
          venueTypes={venueTypes}
          placements={placements[id] || []}
          assets={assets}
          heatmap={heatmap}
          bottleneck={bottleneck}
          heatmapOn={heatmapOn}
          onSelectBottleneck={openZone}
          bottleneckSelected={Boolean(selectedZone && selectedZone === bottleneck?.zone)}
        />

        {/* SIDE PANEL (312px, tabbed, independently scrollable) */}
        <div className="w-full lg:w-[312px] lg:min-w-[312px] lg:h-full min-h-0 bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden" data-tour="heatmap-panel">
          <div className="flex border-b border-venflo-border shrink-0">
            <button onClick={() => setTab('stats')} data-tour="heatmap-stats-tab" className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${tab === 'stats' ? 'text-venflo-blue border-venflo-blue' : 'text-venflo-text-soft border-transparent'}`}>Stats</button>
            <button onClick={() => setTab('charts')} data-tour="heatmap-charts-tab" className={`flex-1 text-center py-[13px] text-[12.5px] font-bold cursor-pointer border-b-2 transition-colors ${tab === 'charts' ? 'text-venflo-blue border-venflo-blue' : 'text-venflo-text-soft border-transparent'}`}>Charts</button>
          </div>

          {tab === 'stats' && (
            <div className="p-4 overflow-y-auto flex-1 min-h-0">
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
            <div className="p-4 overflow-y-auto flex-1 min-h-0">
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

              {/* Opened from the crowded-zone marker on the plan. */}
              {selectedZone && (
                <>
                  <div className="h-px bg-venflo-border my-3.5" />
                  <div className="mb-1.5">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[10.5px] font-bold uppercase tracking-[0.05em] text-venflo-text-soft">
                        Zone detail
                      </span>
                      <button type="button" onClick={() => setSelectedZone(null)}
                        className="rounded text-[11px] font-semibold text-venflo-blue hover:underline focus-visible:outline-2 focus-visible:outline-venflo-blue">
                        Close
                      </button>
                    </div>
                    <ZoneCrowdChart perMinute={perMinute} zone={selectedZone} />
                  </div>
                </>
              )}

              <div className="h-px bg-venflo-border my-3.5" />

              <ZoneBars
                zoneDist={zoneDist}
                agentCount={agentCount}
                perMinute={a?.perMinute}
                zoneAssets={a?.zoneAssets}
                zoneSources={a?.zoneSources}
                zoneAnchors={a?.zoneAnchors}
              />
            </div>
          )}
        </div>
      </div>

      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="heatmap-delete-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-venflo-border bg-white p-5 shadow-xl">
            <h2 id="heatmap-delete-title" className="text-[15px] font-bold text-venflo-text">
              Delete saved run?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-venflo-text-soft">
              This will permanently remove this simulation run, its heat map, and its playback recording from your account.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingRun}
                onClick={() => setConfirmDeleteOpen(false)}
                className="rounded-lg border border-venflo-border bg-white px-3.5 py-2 text-xs font-semibold text-venflo-text hover:bg-venflo-bg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRun}
                onClick={handleDeleteSelectedRun}
                className="rounded-lg bg-venflo-red border border-venflo-red px-3.5 py-2 text-xs font-bold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {deletingRun ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
