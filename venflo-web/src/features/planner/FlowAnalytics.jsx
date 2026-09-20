import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Rect, Text, Circle } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import { fetchRunsAsync, fetchAnalyticsAsync, exportRunAsync } from '../../store/simulationSlice';
import PremiumGate from '../../components/PremiumGate';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

const DEFAULT_BLUEPRINT = (w, h) => ({
  width: w,
  height: h,
  doors: [
    { id: 'd1', wall: 'bottom', position: w / 2, width: 1.2, type: 'entrance', hinge: 'left', swing: 'inward' },
    { id: 'd2', wall: 'top', position: w * 0.75, width: 0.91, type: 'exit', hinge: 'left', swing: 'outward' },
  ],
  windows: [
    { id: 'w1', wall: 'left', position: h * 0.25, width: 1.5 },
    { id: 'w2', wall: 'left', position: h * 0.75, width: 1.5 },
    { id: 'w3', wall: 'right', position: h * 0.25, width: 1.5 },
    { id: 'w4', wall: 'right', position: h * 0.75, width: 1.5 },
  ],
});

/* Low→high congestion ramp (matches the toolbar legend) */
const HEAT_RAMP = [
  { t: 0.2, c: '#2255C7' },
  { t: 0.4, c: '#4FA8E8' },
  { t: 0.6, c: '#E0A82E' },
  { t: 0.8, c: '#E8722C' },
  { t: 1.0, c: '#D33B3B' },
];

function heatColor(v) {
  if (v <= 0) return null;
  for (const s of HEAT_RAMP) if (v <= s.t) return s.c;
  return '#D33B3B';
}

function formatSeconds(sec) {
  if (sec == null) return '—';
  if (sec < 60) return `${Math.round(sec * 10) / 10}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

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

  /* ---- Blueprint geometry (read-only) ---- */
  const venueType = project?.Proj_VenueTypeID
    ? venueTypes.find((vt) => String(vt.VenuT_ID) === String(project.Proj_VenueTypeID))
    : null;
  const vtDims = venueType?.VenuT_Dimensions || { width: 20, height: 15 };
  const custom = project?.Proj_CustomDimensions || {};
  const bpWidth = custom.width || vtDims.width || 20;
  const bpHeight = custom.height || vtDims.height || 15;
  const bpDoors = custom.doors || DEFAULT_BLUEPRINT(bpWidth, bpHeight).doors;
  const bpWindows = custom.windows || DEFAULT_BLUEPRINT(bpWidth, bpHeight).windows;

  /* ---- Canvas fit (same math as ConstraintAnalysis) ---- */
  const canvasContainerRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const measure = () => {
      if (canvasContainerRef.current) {
        setCanvasSize({
          w: canvasContainerRef.current.clientWidth,
          h: canvasContainerRef.current.clientHeight,
        });
      }
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const totalW = bpWidth + 2.6;
  const totalH = bpHeight + 3.6;
  const scale = Math.min(
    Math.max((canvasSize.w - 40) / totalW, 1),
    Math.max((canvasSize.h - 40) / totalH, 1)
  );
  const offsetX = (canvasSize.w - totalW * scale) / 2 + 1.2 * scale;
  const offsetY = (canvasSize.h - totalH * scale) / 2 + 1.4 * scale;

  const handleExportCsv = async () => {
    if (runId == null) return;
    setShowExport(false);
    try {
      const res = await dispatch(exportRunAsync(runId)).unwrap();
      const blob = new Blob([res.csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `flow-analytics-run-${runId}.csv`;
      a.click();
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

  const zoneDist = selectedRun?.Sim_ZoneDistribution || { food: 0, comfort: 0, exit: 0 };
  const reachedCount = report?.Far_CrowdReachPercent != null
    ? Math.round((report.Far_CrowdReachPercent / 100) * agentCount)
    : null;
  const density = report?.Far_MaxCrowdCount != null && agentCount > 0
    ? report.Far_MaxCrowdCount / agentCount
    : null;
  const rset = report?.Far_Rset ?? null;
  const aset = report?.Far_Aset ?? null;

  /* ---- Chart series (crowd count over sim time) ---- */
  const chartW = 280;
  const chartH = 150;
  const plotL = 26, plotR = 270, plotT = 8, plotB = 120;
  const maxActive = Math.max(1, ...perMinute.map((p) => p.active));
  const chartPoints = perMinute.map((p, i) => {
    const x = plotL + (perMinute.length > 1 ? (i / (perMinute.length - 1)) * (plotR - plotL) : 0);
    const y = plotB - (p.active / maxActive) * (plotB - plotT);
    return { x, y, ...p };
  });
  const peakPoint = chartPoints.reduce((best, p) => (p.active > (best?.active ?? 0) ? p : best), null);
  const polyline = chartPoints.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath = chartPoints.length > 0
    ? `M${chartPoints[0].x},${plotB} L${chartPoints.map((p) => `${p.x},${p.y}`).join(' L')} L${chartPoints[chartPoints.length - 1].x},${plotB} Z`
    : '';

  const zoneLabel = (z) => ({ food: 'Food Area', comfort: 'Comfort Room', exit: 'Exit' }[z] || z);

  // After the hooks, never before them - an early return above would change the
  // hook order between tiers.
  if (isFree) {
    return (
      <PremiumGate title="Flow Analytics is a Premium feature">
        Density heatmaps, RSET, bottleneck analysis and the per-minute crowd chart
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
                  onClick={() => {
                    setShowExport(false);
                    setToast('PDF export — coming in the reporting phase.');
                    setTimeout(() => setToast(''), 2800);
                  }}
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
        {/* CANVAS */}
        <div ref={canvasContainerRef} className="flex-1 bg-white border border-venflo-border rounded-xl relative overflow-hidden" style={{ minHeight: '640px' }}>
          <div className="absolute inset-0" style={{
            backgroundImage: 'linear-gradient(rgba(26,43,109,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(26,43,109,0.07) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }} />
          <div className="absolute top-4 left-1/2 -translate-x-1/2 text-[11px] font-bold text-venflo-text-soft tracking-[0.04em] flex items-center gap-1.5 whitespace-nowrap">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 2v20M4.5 6l15 12M19.5 6l-15 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
            {(project.Proj_VenueName || 'VENUE').toUpperCase()} · POST-RUN SNAPSHOT
          </div>

          {projectRuns.length === 0 && (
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
          )}

          {canvasSize.w > 0 && projectRuns.length > 0 && (
            <Stage width={canvasSize.w} height={canvasSize.h}>
              <Layer>
                <Group x={offsetX} y={offsetY}>
                  <BlueprintVenue
                    width={bpWidth} height={bpHeight}
                    doors={bpDoors} windows={bpWindows}
                    scale={scale}
                    interactive={false}
                  />
                  {/* Placed assets — read-only */}
                  {(placements[id] || []).map((p) => {
                    const asset = assets.find((as) => String(as.Asset_ID) === String(p.AsstP_AssetID));
                    if (!asset) return null;
                    const w = (p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * scale;
                    const h = (p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * scale;
                    const color = asset.Asset_Color || '#888888';
                    return (
                      <Group key={p.AsstP_ID} x={p.AsstP_X * scale} y={p.AsstP_Y * scale} listening={false}>
                        {/* Rotation about the asset centre — what the simulation
                            engine treated as an obstacle when the run was made. */}
                        <Group x={w / 2} y={h / 2} offsetX={w / 2} offsetY={h / 2}
                          rotation={p.AsstP_Rotation || 0}>
                          <Rect width={w} height={h} fill={color + '1F'} stroke="#1B1D29" strokeWidth={1.5} cornerRadius={2} />
                          <Text text={p.AsstP_Label || asset.Asset_Name || ''} fontSize={9} fill="#1B1D29"
                            width={w} height={h} align="center" verticalAlign="middle" wrap="char" fontStyle="bold" />
                        </Group>
                      </Group>
                    );
                  })}
                  {/* Heatmap overlay — one rect per 1 m cell */}
                  {heatmapOn && heatmap?.grid && (
                    <Group listening={false}>
                      {heatmap.grid.map((v, i) => {
                        const color = heatColor(heatmap.max > 0 ? v / heatmap.max : 0);
                        if (!color) return null;
                        const cx = i % heatmap.gx;
                        const cy = Math.floor(i / heatmap.gx);
                        return (
                          <Rect
                            key={i}
                            x={cx * heatmap.cell * scale}
                            y={cy * heatmap.cell * scale}
                            width={heatmap.cell * scale}
                            height={heatmap.cell * scale}
                            fill={color}
                            opacity={0.45}
                          />
                        );
                      })}
                    </Group>
                  )}
                  {/* Bottleneck marker */}
                  {bottleneck?.cell && (
                    <Group listening={false} x={bottleneck.cell[0] * scale} y={bottleneck.cell[1] * scale}>
                      <Circle radius={5} fill="#D33B3B" />
                      <Circle radius={10} stroke="#D33B3B" strokeWidth={1.4} dash={[3, 2]} />
                      <Group x={12} y={-8}>
                        <Rect width={64} height={16} fill="white" opacity={0.92} cornerRadius={3} />
                        <Text width={64} height={16} align="center" verticalAlign="middle"
                          text={`${bottleneck.count} peak`} fontSize={9} fill="#D33B3B" fontStyle="bold" />
                      </Group>
                    </Group>
                  )}
                </Group>
              </Layer>
            </Stage>
          )}

          {/* Heatmap hint */}
          {bottleneck && (
            <div className="absolute bottom-3.5 left-3.5 bg-white border border-venflo-border rounded-lg shadow-[0_6px_18px_rgba(10,15,40,0.10)] px-3 py-2 text-[11px] font-semibold text-venflo-text max-w-[250px] leading-relaxed">
              Heaviest congestion near the <b className="text-venflo-red">{bottleneck.zone}</b> zone —
              {bottleneck.count} agents packed a single 1 m² cell at {formatSeconds((bottleneck.step || 0) * 0.1)}.
            </div>
          )}

          {/* Scale bar */}
          <div className="absolute bottom-4 right-4 flex items-center gap-2 text-[10px] text-venflo-text-soft font-semibold">
            <div className="flex items-center">
              <span className="w-[26px] h-1 bg-venflo-text inline-block" />
              <span className="w-[26px] h-1 bg-venflo-border border border-venflo-text inline-block" />
            </div>
            0&nbsp;&nbsp;&nbsp;5m
          </div>
        </div>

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

              {report && (
                <>
                  <div className="border border-venflo-border rounded-lg p-3 flex flex-col gap-[5px] mb-2.5">
                    <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center mb-0.5">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#1A2B6D" strokeWidth="1.7"/><path d="M12 7v5l3.5 2" stroke="#1A2B6D" strokeWidth="1.7" strokeLinecap="round"/></svg>
                    </div>
                    <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">Avg. Time to Reach Zone</div>
                    <div className="text-xl font-bold text-venflo-text">{formatSeconds(report.Far_AvgTimeToZone)}</div>
                    <div className="text-[11px] text-venflo-text-soft leading-relaxed">Mean arrival time of the crowd that reached its zone</div>
                  </div>

                  <div className="border border-venflo-border rounded-lg p-3 flex flex-col gap-[5px] mb-2.5">
                    <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center mb-0.5">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M12 2l8 4.5v9L12 20l-8-4.5v-9L12 2z" stroke="#1A2B6D" strokeWidth="1.6" strokeLinejoin="round"/></svg>
                    </div>
                    <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">% of Crowd That Reached Zone</div>
                    <div className="text-xl font-bold text-venflo-text">{report.Far_CrowdReachPercent != null ? `${report.Far_CrowdReachPercent}%` : '—'}</div>
                    <div className={`text-[11px] leading-relaxed ${(report.Far_CrowdReachPercent ?? 0) >= 80 ? 'text-venflo-green font-semibold' : 'text-venflo-red font-semibold'}`}>
                      {reachedCount != null ? `${reachedCount} of ${agentCount} attendees` : 'No arrival data'}
                    </div>
                  </div>

                  <div className="border border-venflo-border rounded-lg p-3 flex flex-col gap-[5px] mb-2.5">
                    <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center mb-0.5">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3" stroke="#1A2B6D" strokeWidth="1.6"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="#1A2B6D" strokeWidth="1.6" strokeLinecap="round"/><circle cx="17" cy="9" r="2.4" stroke="#1A2B6D" strokeWidth="1.4"/><path d="M15.5 20c0-2.6 1.6-4.8 3.9-5.6" stroke="#1A2B6D" strokeWidth="1.4" strokeLinecap="round"/></svg>
                    </div>
                    <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">Max Crowd Count (Single Zone)</div>
                    <div className="text-xl font-bold text-venflo-text">{report.Far_MaxCrowdCount ?? '—'}</div>
                    <div className={`text-[11px] leading-relaxed ${density != null && density > 0.5 ? 'text-venflo-red font-semibold' : 'text-venflo-green font-semibold'}`}>
                      {density != null
                        ? `${Math.round(density * 100)}% of the crowd in one zone ${density > 0.5 ? '— above comfortable density' : '— within comfortable density'}`
                        : 'No crowd data'}
                    </div>
                  </div>

                  <div className="border border-venflo-border rounded-lg p-3 flex flex-col gap-[5px] mb-2.5">
                    <div className="w-7 h-7 rounded-[7px] bg-venflo-navy-tint flex items-center justify-center mb-0.5">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12h13M13 6l6 6-6 6" stroke="#1A2B6D" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </div>
                    <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">Distance to Nearest Exit</div>
                    <div className="text-xl font-bold text-venflo-text">{report.Far_NearestExitDist != null ? `${report.Far_NearestExitDist} m` : '—'}</div>
                    <div className="text-[11px] text-venflo-text-soft leading-relaxed">Average straight-line distance from spawn to nearest exit</div>
                  </div>

                  <div className={`border rounded-lg p-3 flex flex-col gap-[5px] ${rset == null ? 'border-venflo-border' : rset < aset ? 'border-venflo-green/40 bg-venflo-green-tint' : 'border-venflo-red/40 bg-venflo-red-tint'}`}>
                    <div className="flex items-center justify-between mb-0.5">
                      <div className="text-[10px] font-bold text-venflo-text-soft tracking-[0.03em] uppercase">Evacuation — RSET vs ASET</div>
                      {rset != null && (
                        <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-full ${rset < aset ? 'bg-venflo-green text-white' : 'bg-venflo-red text-white'}`}>
                          {rset < aset ? 'PASS' : 'AT RISK'}
                        </span>
                      )}
                    </div>
                    <div className="text-xl font-bold text-venflo-text">
                      {rset != null ? `${formatSeconds(rset)} vs ${formatSeconds(aset)}` : '—'}
                    </div>
                    <div className="text-[11px] leading-relaxed text-venflo-text-soft">
                      {rset != null
                        ? `${rset < aset ? 'All occupants evacuated within the available safe egress time.' : 'Evacuation exceeds the available safe egress time — revise the layout.'}`
                        : 'Run an Event Close simulation to compute the evacuation time.'}
                    </div>
                  </div>
                </>
              )}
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
                {chartPoints.length === 0 ? (
                  <div className="text-xs text-venflo-text-soft bg-venflo-bg rounded-lg p-3">No time-series data for this run.</div>
                ) : (
                  <svg viewBox="0 0 280 150" width="100%" height="140">
                    <line x1={plotL} y1={plotT} x2={plotL} y2={plotB} stroke="#E2E5EE" strokeWidth="1" />
                    <line x1={plotL} y1={plotB} x2={plotR} y2={plotB} stroke="#E2E5EE" strokeWidth="1" />
                    <line x1={plotL} y1={(plotB + plotT) / 2} x2={plotR} y2={(plotB + plotT) / 2} stroke="#E2E5EE" strokeWidth="1" strokeDasharray="3 3" />
                    <text x={plotL - 5} y={plotT + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">{maxActive}</text>
                    <text x={plotL - 5} y={(plotB + plotT) / 2 + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">{Math.round(maxActive / 2)}</text>
                    <text x={plotL - 5} y={plotB + 4} fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">0</text>
                    <path d={areaPath} fill="rgba(26,43,109,0.10)" />
                    <polyline points={polyline} fill="none" stroke="#1A2B6D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    {peakPoint && <circle cx={peakPoint.x} cy={peakPoint.y} r="3.5" fill="#D33B3B" />}
                    <text x={plotL} y="135" fontSize="9" fill="#6B7280" fontWeight="600">0s</text>
                    {chartPoints.length > 2 && (
                      <text x={(plotL + plotR) / 2} y="135" fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="middle">
                        {formatSeconds(chartPoints[Math.floor(chartPoints.length / 2)].t)}
                      </text>
                    )}
                    <text x={plotR} y="135" fontSize="9" fill="#6B7280" fontWeight="600" textAnchor="end">
                      {formatSeconds(chartPoints[chartPoints.length - 1].t)}
                    </text>
                  </svg>
                )}
              </div>

              <div className="h-px bg-venflo-border my-3.5" />

              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <div className="text-xs font-bold text-venflo-text">% of Crowd per Area</div>
                  <div className="text-[10.5px] font-bold bg-venflo-navy-tint text-venflo-blue px-[7px] py-[3px] rounded-xl">{agentCount} total</div>
                </div>
                {(['food', 'comfort', 'exit']).map((z) => (
                  <div key={z} className="flex flex-col gap-[5px] mb-3">
                    <div className="flex items-center justify-between text-[11.5px]">
                      <div className="flex items-center gap-[7px] font-semibold text-venflo-text">
                        <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${z === 'food' ? 'bg-venflo-accent' : z === 'comfort' ? 'bg-venflo-blue' : 'bg-venflo-red'}`} />{zoneLabel(z)}
                      </div>
                      <div className="font-bold text-venflo-text">{Math.round(zoneDist[z] || 0)}%</div>
                    </div>
                    <div className="h-[7px] bg-venflo-bg rounded overflow-hidden">
                      <div className={`h-full rounded ${z === 'food' ? 'bg-venflo-accent' : z === 'comfort' ? 'bg-venflo-blue' : 'bg-venflo-red'}`} style={{ width: `${Math.min(100, zoneDist[z] || 0)}%` }} />
                    </div>
                  </div>
                ))}
                <p className="text-[10px] text-venflo-text-soft leading-relaxed mt-1.5">
                  Zone distribution configured for this run (crowd split at spawn).
                </p>
              </div>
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
