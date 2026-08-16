import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Rect, Text, Circle, Shape } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import {
  createRunAsync, fetchRunsAsync, fetchAnalyticsAsync, setCurrentRun,
} from '../../store/simulationSlice';
import { fetchNotifications } from '../../store/notificationSlice';
import { simulationApi } from '../../api/endpoints';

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

/* Event-phase presets → canonical KB Sim_EventPhase names for the engine */
const phases = [
  { value: 'reg', label: '8:00 — Registration Queue', name: 'Registration', food: 5, cr: 15, exit: 80, speed: 0.5 },
  { value: 'lunch', label: '1:30 — Lunch Break', name: 'Lunch Break', food: 60, cr: 25, exit: 15, speed: 1 },
  { value: 'rush', label: '3:15 — Keynote Announcement Rush', name: 'Keynote Rush', food: 5, cr: 5, exit: 90, speed: 2 },
  { value: 'close', label: '5:00 — Event Close / Egress', name: 'Event Close', food: 0, cr: 5, exit: 95, speed: 1 },
];

const SPEED_FACTORS = { '0.5x': 0.5, '1x': 1, '2x': 2, '4x': 4 };

function formatSimTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export default function Simulation() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { projects, placements } = useSelector((state) => state.projects);
  const { assets, venueTypes } = useSelector((state) => state.assets);
  const { currentUser } = useSelector((state) => state.auth);
  const { fireCodeRules } = useSelector((state) => state.compliance);
  const { runs, analytics, currentRunId, status } = useSelector((state) => state.simulation);

  const project = projects.find((p) => String(p.Proj_ID) === String(id));

  const [phase, setPhase] = useState('lunch');
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState('1x');
  const [foodPct, setFoodPct] = useState(60);
  const [crPct, setCrPct] = useState(25);
  const [exitPct, setExitPct] = useState(15);
  const [speedMult, setSpeedMult] = useState(1);
  // Hazard scenario — configuration over the same engine, never a second model.
  const [scenario, setScenario] = useState('none');
  const [blockedExits, setBlockedExits] = useState([]);
  const [shelter, setShelter] = useState(null);
  // Attendees to simulate. The single most important input, and it was not on
  // this screen at all — it lived in project settings.
  const [occupancy, setOccupancy] = useState(100);
  // Which zone a placed marker overrides. Markers previously carried no zone,
  // so the engine ignored every one of them.
  const [spawnZone, setSpawnZone] = useState('food');
  const [addingSpawn, setAddingSpawn] = useState(false);
  const [spawnPoints, setSpawnPoints] = useState([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [toast, setToast] = useState('');

  const currentPhase = phases.find((p) => p.value === phase) || phases[1];
  const zoneTotal = foodPct + crPct + exitPct;

  // Event Close is an evacuation: everyone heads for a door, so a
  // food/comfort/exit split is meaningless and the control is hidden.
  const isEvacuationPhase = currentPhase.name === 'Event Close';

  // RA 9514 occupant-load ceiling for this floor area, from the live rule set
  // rather than a hardcoded constant.
  const loadFactor = Number(
    fireCodeRules.find((r) => r.Frcode_Metric === 'Occupant_Load_Factor')?.Frcode_CurrentValue
  ) || 0.65;
  const codeMax = Math.floor((bpWidth * bpHeight) / loadFactor) || null;

  /* Adjust one destination share and rebalance the others proportionally, so
     the split always totals 100. The previous UI made the user hit exactly
     100 by hand before the Run button would unlock. */
  const rebalance = (key, value) => {
    const next = Math.max(0, Math.min(100, value));
    const others = [
      { key: 'food', val: foodPct, set: setFoodPct },
      { key: 'comfort', val: crPct, set: setCrPct },
      { key: 'exit', val: exitPct, set: setExitPct },
    ].filter((o) => o.key !== key);
    const remaining = 100 - next;
    const otherTotal = others.reduce((sum, o) => sum + o.val, 0);
    const shares = otherTotal > 0
      ? others.map((o) => Math.round((o.val / otherTotal) * remaining))
      : others.map(() => Math.round(remaining / others.length));
    // Give any rounding remainder to the first slider so the total is exact.
    shares[0] += remaining - shares.reduce((a, b) => a + b, 0);
    ({ food: setFoodPct, comfort: setCrPct, exit: setExitPct })[key](next);
    others.forEach((o, i) => o.set(Math.max(0, shares[i])));
  };
  const run = analytics[currentRunId] || null;

  const applyPreset = (value) => {
    const p = phases.find((ph) => ph.value === value);
    if (!p) return;
    setPhase(value);
    setFoodPct(p.food);
    setCrPct(p.cr);
    setExitPct(p.exit);
    setSpeedMult(p.speed);
  };

  /* ---- Blueprint geometry (read-only view of the project's layout) ---- */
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

  // Seed the attendee count from the project once it loads.
  useEffect(() => {
    if (project?.Proj_Occupancy) setOccupancy(project.Proj_Occupancy);
  }, [project?.Proj_Occupancy]);

  /* ---- Load placements + runs on mount; auto-select the latest run ---- */
  useEffect(() => {
    if (id) {
      dispatch(fetchPlacementsAsync(Number(id)));
      dispatch(fetchRunsAsync(Number(id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const list = runs[id] || [];
    const valid = list.some((r) => String(r.Sim_ID) === String(currentRunId));
    if (list.length > 0 && !valid) {
      const latest = list[0];
      dispatch(setCurrentRun(latest.Sim_ID));
      dispatch(fetchAnalyticsAsync({ runId: latest.Sim_ID, includeTimesteps: true }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runs, currentRunId]);

  /* ---- Playback: advance frame index on an interval ---- */
  const timesteps = run?.timesteps;
  useEffect(() => {
    if (!playing || !timesteps?.frames?.length) return undefined;
    const interval = setInterval(() => {
      setStepIndex((prev) => {
        const next = prev + (SPEED_FACTORS[speed] || 1);
        if (next >= timesteps.frames.length - 1) {
          setPlaying(false);
          return timesteps.frames.length - 1;
        }
        return next;
      });
    }, 50);
    return () => clearInterval(interval);
  }, [playing, speed, timesteps]);

  /* ---- Run the engine ---- */
  const handleRun = async () => {
    if (status === 'loading') return;
    try {
      const res = await dispatch(createRunAsync({
        projId: Number(id),
        config: {
          Sim_EventPhase: currentPhase.name,
          Sim_ZoneDistribution: { food: foodPct, comfort: crPct, exit: exitPct },
          Sim_SpeedMultiplier: speedMult,
          Sim_Occupancy: occupancy,
          Sim_SpawnPoints: spawnPoints,
          Sim_Hazard: scenario === 'none' && blockedExits.length === 0
            ? null
            : { scenario, blocked_exits: blockedExits },
        },
      })).unwrap();
      setStepIndex(0);
      setPlaying(true);
      const m = res.data.metrics;
      const hz = res.data.hazard;
      const scenarioNote = hz && hz.scenario !== 'none'
        ? ` · ${hz.label}${hz.blocked_exits?.length ? ` (${hz.blocked_exits.length} exit blocked)` : ''}`
        : '';
      const rsetNote = m.rset != null
        ? ` · RSET ${m.rset}s${m.rset_delay ? ` (${m.rset_travel}s travel + ${m.rset_delay}s delay)` : ''}`
        : '';
      // A high ejection count means the crowd model broke down at this
      // density, NOT that the venue failed. Saying so prevents a model limit
      // being read as a capacity finding.
      const ejected = m.ejected_count || 0;
      const unreliable = ejected > m.agent_count * 0.1;
      setToast(unreliable
        ? `Result unreliable — ${ejected} of ${m.agent_count} agents were lost through the geometry at this density. Lower the attendee count.`
        : `Run complete — ${m.agent_count} agents · ${m.crowd_reach_percent}% reached${scenarioNote}${rsetNote}`);
      setTimeout(() => setToast(''), unreliable ? 6000 : 3200);
      dispatch(fetchNotifications());
    } catch (err) {
      // Tier gating is gone; a failure here is a real error.
      setToast(err?.message || 'Simulation failed — is the backend running?');
      setTimeout(() => setToast(''), 2800);
    }
  };

  /* ---- Spawn point click-to-place ---- */
  const handleCanvasClick = (e) => {
    if (!addingSpawn) return;
    if (e.target !== e.target.getStage()) return;
    const pos = e.target.getStage().getPointerPosition();
    const mx = (pos.x - offsetX) / scale;
    const my = (pos.y - offsetY) / scale;
    if (mx < 0 || my < 0 || mx > bpWidth || my > bpHeight) return;
    setSpawnPoints((prev) => [
      ...prev.filter((sp) => sp.zone !== spawnZone),
      { zone: spawnZone, x: Math.round(mx * 10) / 10, y: Math.round(my * 10) / 10 },
    ]);
    setAddingSpawn(false);
  };

  const clearCrowd = () => {
    setStepIndex(0);
    setPlaying(false);
    setSpawnPoints([]);
  };

  if (!project) return <div className="text-center py-12"><p className="text-venflo-text-soft">Project not found.</p></div>;

  /* ---- Playback frame + zone coloring ---- */
  const frameIndex = Math.min(Math.floor(stepIndex), (timesteps?.frames?.length || 1) - 1);
  const frame = timesteps?.frames?.[frameIndex] || [];
  const primaryZone = run?.phase === 'Event Close' ? 'exit'
    : run?.phase === 'Registration' ? 'registration'
    : run?.phase === 'Keynote Rush' ? 'stage' : 'food';
  const zoneCenters = primaryZone === 'exit'
    ? (run?.zoneAnchors?.exits || [])
    : [run?.zoneAnchors?.[primaryZone] || [0, 0]];
  const isAtZone = (x, y) => zoneCenters.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= 36);
  const activeDots = frame.length / 2;
  const simSeconds = stepIndex * (timesteps?.stride || 5) * (timesteps?.dt || 0.1);
  const totalFrames = Math.max(1, (timesteps?.frames?.length || 1) - 1);

  const drawCrowd = (ctx) => {
    for (let i = 0; i < frame.length; i += 2) {
      const x = frame[i] * scale;
      const y = frame[i + 1] * scale;
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isAtZone(frame[i], frame[i + 1]) ? '#1A2B6D' : '#1E8E5A';
      ctx.fill();
    }
  };

  return (
    <div>
      {/* ===== PAGE HEADER ===== */}
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex flex-col gap-[3px]">
          <div className="text-[11px] text-venflo-text-soft font-semibold">
            Project List / <b className="text-venflo-blue">{project.Proj_Name}</b>
          </div>
          <div className="text-[19px] font-bold text-venflo-text">Simulation</div>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => {
              setToast('Export is available in Flow Analytics.');
              setTimeout(() => setToast(''), 2800);
            }}
            className="bg-white border border-venflo-border rounded-lg px-3.5 py-2 text-xs font-semibold text-venflo-text flex items-center gap-1.5 hover:bg-[#F7F8FC]"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 3h9l5 5v13a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.6"/></svg>
            Export Run
          </button>
          <Link to={`/planner/projects/${id}/flow-analytics`} className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 hover:bg-[#132057]">
            Continue to Flow Analytics
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6h8M6 2l4 4-4 4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        </div>
      </div>

      {/* ===== EVENT BAR ===== */}
      <div className="bg-white border border-venflo-border rounded-xl px-4 py-2.5 flex items-center justify-between mb-3.5 flex-wrap gap-3.5">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex flex-col gap-[5px]">
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Event Type / Phase</label>
            <select value={phase} onChange={(e) => applyPreset(e.target.value)} className="border border-venflo-border rounded-lg px-2.5 py-2 text-[12.5px] text-venflo-text bg-white min-w-[230px]">
              {phases.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>
          {run && (
            <div className="text-[11px] text-venflo-text-soft font-semibold">
              Viewing run: <b className="text-venflo-text">{run.phase}</b>
            </div>
          )}
        </div>
        <div className={`flex items-center gap-[7px] text-[11.5px] font-bold py-[7px] px-3 rounded-[20px] ${playing ? 'bg-venflo-green-tint text-venflo-green' : 'bg-venflo-accent-light text-[#8A6413]'}`}>
          <span className={`w-[7px] h-[7px] rounded-full ${playing ? 'bg-venflo-green animate-pulse' : 'bg-venflo-accent'}`} />
          {playing ? 'Simulating — playback running' : 'Paused — playback stopped'}
        </div>
      </div>

      {/* ===== SIM BODY ===== */}
      <div className="flex gap-3.5 items-stretch">
        {/* FLOOR PANEL (flex-1) */}
        <div className="flex-1 flex flex-col gap-3.5 min-w-0">
          {/* Canvas */}
          <div ref={canvasContainerRef} className="bg-white border border-venflo-border rounded-xl relative overflow-hidden flex-1" style={{ minHeight: '520px' }}>
            <div className="absolute inset-0" style={{
              backgroundImage: 'linear-gradient(rgba(26,43,109,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(26,43,109,0.07) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }} />
            <div className="absolute top-4 left-1/2 -translate-x-1/2 text-[11px] font-bold text-venflo-text-soft tracking-[0.04em] whitespace-nowrap">
              {project.Proj_VenueName || 'VENUE'} — LIVE SIMULATION
            </div>

            {canvasSize.w > 0 && (
              <Stage width={canvasSize.w} height={canvasSize.h}
                onClick={handleCanvasClick}
                onTap={handleCanvasClick}
                style={{ cursor: addingSpawn ? 'crosshair' : 'default' }}
              >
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
                      const asset = assets.find((a) => String(a.Asset_ID) === String(p.AsstP_AssetID));
                      if (!asset) return null;
                      const w = (p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * scale;
                      const h = (p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * scale;
                      const color = asset.Asset_Color || '#888888';
                      return (
                        <Group key={p.AsstP_ID} x={p.AsstP_X * scale} y={p.AsstP_Y * scale} listening={false}>
                          <Rect width={w} height={h} fill={color + '1F'} stroke="#1B1D29" strokeWidth={1.5} cornerRadius={2} />
                          <Text text={p.AsstP_Label || asset.Asset_Name || ''} fontSize={9} fill="#1B1D29"
                            width={w} height={h} align="center" verticalAlign="middle" wrap="char" fontStyle="bold" />
                        </Group>
                      );
                    })}
                    {/* Spawn point markers */}
                    {spawnPoints.map((sp, i) => (
                      <Group key={i} x={sp.x * scale} y={sp.y * scale} listening={false}>
                        <Circle radius={7} fill="#1A2B6D" />
                        <Circle radius={12} stroke="#1A2B6D" strokeWidth={1.2} dash={[2, 2]} />
                      </Group>
                    ))}
                    {/* Crowd dots — one Shape pass for 600 dots */}
                    {frame.length > 0 && (
                      <Shape listening={false} sceneFunc={drawCrowd} />
                    )}
                  </Group>
                </Layer>
              </Stage>
            )}

            {/* Crowd count */}
            <div className="absolute bottom-3.5 left-3.5 bg-white border border-venflo-border rounded-lg shadow-[0_6px_18px_rgba(10,15,40,0.10)] px-3 py-2 flex items-center gap-2 text-[11.5px] font-bold text-venflo-text">
              <span className="w-2 h-2 rounded-full bg-venflo-green" /> {activeDots} in room · {run?.agentCount ?? 0} agents in run
            </div>

            {/* Spawn hint */}
            {addingSpawn && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 bg-venflo-blue text-white text-[11px] font-bold px-3 py-1.5 rounded-lg shadow-lg">
                Click the floor plan to place the spawn point
              </div>
            )}
          </div>

          {/* Timeline */}
          <div className="bg-white border border-venflo-border rounded-xl px-4 py-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Event Timeline</div>
              <div className="text-[13px] font-bold text-venflo-blue">{formatSimTime(simSeconds)} <span className="text-venflo-text-soft font-semibold">/ {formatSimTime(totalFrames * (timesteps?.stride || 5) * (timesteps?.dt || 0.1))}</span></div>
            </div>
            <div className="relative h-[34px]">
              <div className="absolute top-[15px] left-0 right-0 h-1 bg-venflo-border rounded" />
              <div className="absolute top-[15px] left-0 h-1 bg-venflo-blue rounded" style={{ width: `${totalFrames ? (stepIndex / totalFrames) * 100 : 0}%` }} />
              {[
                { left: '5%', label: '8:00 Reg' },
                { left: '38%', label: '1:30 Lunch' },
                { left: '70%', label: '3:15 Rush' },
                { left: '95%', label: '5:00 Close' },
              ].map((p, i) => (
                <div key={i} className="absolute top-0 -translate-x-1/2 flex flex-col items-center gap-1" style={{ left: p.left }}>
                  <div className="w-0.5 h-3.5 mt-1.5 bg-venflo-border" />
                  <div className="text-[9.5px] font-bold whitespace-nowrap text-venflo-text-soft">{p.label}</div>
                </div>
              ))}
              <input
                type="range" min="0" max={totalFrames} step="1"
                value={Math.min(Math.round(stepIndex), totalFrames)}
                onChange={(e) => { setPlaying(false); setStepIndex(Number(e.target.value)); }}
                className="absolute top-0 left-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
          </div>

          {/* Playback bar */}
          <div className="flex items-center justify-between flex-wrap gap-3.5">
            <div className="flex items-center gap-2">
              <button onClick={() => { setPlaying(false); setStepIndex(0); }} className="w-[34px] h-[34px] rounded-lg border border-venflo-border bg-white flex items-center justify-center cursor-pointer text-venflo-text hover:bg-[#F7F8FC]" title="Reset">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12a8 8 0 118 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/><path d="M4 6v6h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <button
                onClick={() => setPlaying(!playing)}
                disabled={!timesteps?.frames?.length}
                className="w-10 h-10 rounded-full bg-venflo-blue border-none text-white flex items-center justify-center cursor-pointer hover:bg-[#132057] disabled:opacity-40 disabled:cursor-not-allowed"
                title={playing ? 'Pause' : 'Play'}
              >
                {playing ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="white"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="white"><path d="M5 4l14 8-14 8V4z" /></svg>
                )}
              </button>
              <button onClick={() => setStepIndex(totalFrames)} className="w-[34px] h-[34px] rounded-lg border border-venflo-border bg-white flex items-center justify-center cursor-pointer text-venflo-text hover:bg-[#F7F8FC]" title="Skip to end">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M5 5l10 7-10 7V5z" fill="currentColor"/><rect x="17" y="5" width="2.4" height="14" fill="currentColor"/></svg>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Playback Speed</label>
              <div className="flex border border-venflo-border rounded-lg overflow-hidden">
                {['0.5x', '1x', '2x', '4x'].map((s) => (
                  <button key={s} onClick={() => setSpeed(s)}
                    className={`px-3 py-[7px] text-[11.5px] font-bold cursor-pointer border-r border-venflo-border last:border-r-0 ${speed === s ? 'bg-venflo-blue text-white' : 'text-venflo-text-soft'}`}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: EVENT CONFIG PANEL (312px) */}
        <div className="w-[312px] min-w-[312px] bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 py-3.5 border-b border-venflo-border flex items-center justify-between">
            <div className="text-[13px] font-bold text-venflo-text">Event Config — {currentPhase.label.split(' — ')[1] || currentPhase.label}</div>
          </div>
          <div className="p-4 overflow-y-auto flex-1">
            {/* ---- Hazard scenario ------------------------------------- */}
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">Scenario</div>
            <div className="grid grid-cols-3 gap-1.5 mb-2.5">
              {[
                { key: 'none', label: 'Normal', icon: '🚶' },
                { key: 'fire', label: 'Fire', icon: '🔥' },
                { key: 'earthquake', label: 'Quake', icon: '🌐' },
              ].map((sc) => (
                <button key={sc.key}
                  onClick={() => { setScenario(sc.key); if (sc.key === 'none') setBlockedExits([]); }}
                  className={`rounded-lg border py-2 text-[11px] font-bold transition-colors ${
                    scenario === sc.key
                      ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                      : 'border-venflo-border text-venflo-text-soft hover:bg-[#F7F8FC]'
                  }`}>
                  <span className="block text-[13px] leading-none mb-1">{sc.icon}</span>
                  {sc.label}
                </button>
              ))}
            </div>

            {scenario === 'fire' && (
              <div className="mb-3 rounded-lg border border-venflo-border bg-[#FCFCFD] p-2.5">
                <p className="text-[10.5px] text-venflo-text-soft leading-relaxed mb-2">
                  Mark the doors the fire makes unusable. Occupants re-route to whatever is left —
                  this is what exit separation (rule d2) exists to protect against.
                </p>
                {bpDoors.filter((d) => ['entrance', 'exit'].includes(String(d.type).toLowerCase())).map((d) => {
                  const on = blockedExits.includes(d.id);
                  return (
                    <label key={d.id} className="flex items-center gap-2 py-1 cursor-pointer">
                      <input type="checkbox" checked={on}
                        onChange={(e) => setBlockedExits((prev) =>
                          e.target.checked ? [...prev, d.id] : prev.filter((x) => x !== d.id))} />
                      <span className={`text-[11.5px] ${on ? 'font-bold text-venflo-red' : 'text-venflo-text'}`}>
                        {String(d.wall).charAt(0).toUpperCase() + String(d.wall).slice(1)} {d.type} · {d.width} m
                      </span>
                    </label>
                  );
                })}
                <p className="text-[10px] text-venflo-text-soft mt-1.5">
                  Adds a 60 s pre-movement delay. The last remaining exit cannot be blocked.
                </p>
              </div>
            )}

            {scenario === 'earthquake' && (
              <div className="mb-3 rounded-lg border border-venflo-border bg-[#FCFCFD] p-2.5">
                <p className="text-[10.5px] text-venflo-text-soft leading-relaxed">
                  Occupants shelter in place during ~45 s of shaking, then evacuate at reduced
                  speed over debris. <b>Structural response is not modelled</b> and no
                  survivability margin is implied.
                </p>
                <button
                  onClick={async () => {
                    try { setShelter(await simulationApi.shelterCoverage(id)); }
                    catch { setShelter(null); }
                  }}
                  className="mt-2 w-full rounded-lg border border-venflo-blue bg-venflo-navy-tint py-1.5 text-[11px] font-bold text-venflo-blue">
                  Check shelter coverage
                </button>
                {shelter && (
                  <div className="mt-2 text-[10.5px] leading-relaxed">
                    <div className={shelter.uncovered_percent > 30 ? 'text-venflo-red font-bold' : 'text-venflo-green font-bold'}>
                      {shelter.covered_percent}% of open floor is within {shelter.reach_m} m of sturdy cover
                    </div>
                    <div className="text-venflo-text-soft">
                      {shelter.shelter_count} table-like assets · advisory only, not an RA 9514 finding
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ---- Attendees -------------------------------------------- */}
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">Attendees</div>
            <div className="flex items-center gap-2 mb-1.5">
              <input type="range" min="10" max={Math.max(600, codeMax || 600)} step="10"
                value={occupancy} onChange={(e) => setOccupancy(parseInt(e.target.value, 10))}
                className="flex-1 accent-venflo-blue" />
              <input type="number" min="1" value={occupancy}
                onChange={(e) => setOccupancy(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-[62px] border border-venflo-border rounded-lg px-2 py-1 text-[12.5px] font-bold text-venflo-text outline-none" />
            </div>
            <div className="flex items-center justify-between text-[10.5px] mb-1">
              <span className="text-venflo-text-soft">
                Project expects {project?.Proj_Occupancy ?? '—'}
              </span>
              {codeMax != null && (
                <span className={occupancy > codeMax ? 'font-bold text-venflo-red' : 'text-venflo-text-soft'}>
                  RA 9514 max {codeMax}
                </span>
              )}
            </div>
            {codeMax != null && occupancy > codeMax && (
              <p className="text-[10.5px] text-venflo-red font-semibold mb-2.5">
                Over the code maximum for this floor area — the compliance check will flag it.
              </p>
            )}
            {occupancy > 600 && (
              <p className="text-[10.5px] text-venflo-text-soft mb-2.5">
                The engine simulates at most 600 agents; the run will report how many it placed.
              </p>
            )}

            {/* ---- Destination split (only meaningful when people are NOT
                    all heading for the door) -------------------------------- */}
            {!isEvacuationPhase && (
            <>
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">Where people go</div>
            <p className="text-[10.5px] text-venflo-text-soft leading-relaxed -mt-1 mb-2.5">Adjust one and the others rebalance automatically.</p>

            {[
              { key: 'food', label: 'Food Area', val: foodPct, swatch: 'bg-venflo-accent', accent: 'food' },
              { key: 'comfort', label: 'Comfort Room', val: crPct, swatch: 'bg-venflo-blue' },
              { key: 'exit', label: 'Exit', val: exitPct, swatch: 'bg-venflo-red', accent: 'exit' },
            ].map((z) => (
              <div key={z.label} className="mb-3.5">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-[7px] text-[12.5px] font-semibold text-venflo-text">
                    <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${z.swatch}`} />{z.label}
                  </div>
                  <div className="text-[12.5px] font-bold text-venflo-text">{z.val}%</div>
                </div>
                <input type="range" min="0" max="100" value={z.val}
                  onChange={(e) => rebalance(z.key, parseInt(e.target.value, 10))}
                  className={`w-full h-1 accent-venflo-blue disabled:opacity-40 ${z.accent === 'food' ? '[&::-webkit-slider-thumb]:bg-venflo-accent' : z.accent === 'exit' ? '[&::-webkit-slider-thumb]:bg-venflo-red' : ''}`} />
              </div>
            ))}

            </>
            )}

            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">How people move</div>
            <p className="text-[10.5px] text-venflo-text-soft leading-relaxed -mt-1 mb-2.5">
              Baseline walking speed is 1.3 m/s. A hazard scenario slows this further.
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { v: 0.5, label: 'Queuing', hint: 'shuffling in line' },
                { v: 1, label: 'Normal', hint: 'relaxed walking' },
                { v: 1.5, label: 'Hurried', hint: 'purposeful' },
                { v: 2, label: 'Rushing', hint: 'announcement rush' },
              ].map((o) => (
                <button key={o.v} onClick={() => setSpeedMult(o.v)}
                  title={`${o.hint} · ${(1.3 * o.v).toFixed(1)} m/s`}
                  className={`rounded-lg border py-1.5 text-[11px] font-bold transition-colors ${
                    speedMult === o.v
                      ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                      : 'border-venflo-border text-venflo-text-soft hover:bg-[#F7F8FC]'
                  }`}>
                  {o.label}
                  <span className="block text-[9.5px] font-semibold opacity-70">{(1.3 * o.v).toFixed(1)} m/s</span>
                </button>
              ))}
            </div>

            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">Zone locations</div>
            <p className="text-[10.5px] text-venflo-text-soft leading-relaxed -mt-1 mb-2.5">
              Optional. By default zones are found from your asset labels — place a marker only to
              override where a zone sits.
            </p>
            <div className="grid grid-cols-4 gap-1 mb-2">
              {['food', 'comfort', 'registration', 'stage'].map((z) => (
                <button key={z} onClick={() => setSpawnZone(z)}
                  className={`rounded-md border py-1 text-[10px] font-bold capitalize ${
                    spawnZone === z ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                                    : 'border-venflo-border text-venflo-text-soft'
                  }`}>{z === 'registration' ? 'reg' : z}</button>
              ))}
            </div>
            <div className="flex flex-col gap-1.5 mb-1.5">
              {spawnPoints.length === 0 && (
                <div className="flex items-center gap-2 px-2.5 py-2 border border-venflo-border rounded-lg text-xs text-venflo-text-soft">
                  Default spawn anchors in use (zone-based).
                </div>
              )}
              {spawnPoints.map((sp, i) => (
                <div key={i} className="flex items-center gap-2 px-2.5 py-2 border border-venflo-border rounded-lg text-xs">
                  <span className="w-2 h-2 rounded-full bg-venflo-blue flex-shrink-0" />
                  <span className="flex-1 font-semibold text-venflo-text capitalize">{sp.zone} — ({sp.x}m, {sp.y}m)</span>
                  <button
                    onClick={() => setSpawnPoints((prev) => prev.filter((_, j) => j !== i))}
                    className="text-venflo-text-soft cursor-pointer hover:text-venflo-red flex-shrink-0"
                    title="Remove"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setAddingSpawn(!addingSpawn)}
              className={`w-full border-[1.5px] border-dashed rounded-lg bg-none py-[9px] text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${addingSpawn ? 'bg-venflo-navy-tint border-venflo-blue text-venflo-blue' : 'border-venflo-border text-venflo-blue hover:bg-venflo-navy-tint hover:border-venflo-blue'}`}
            >
              {addingSpawn ? 'Click the floor plan to place…' : '+ Add Spawn Point'}
            </button>
          </div>
          <div className="px-4 py-3.5 border-t border-venflo-border flex flex-col gap-2">
            {(
              <button
                onClick={handleRun}
                disabled={status === 'loading'}
                className="w-full bg-venflo-blue border border-venflo-blue rounded-lg py-2.5 text-[12.5px] font-bold text-white cursor-pointer flex items-center justify-center gap-[7px] hover:bg-[#132057] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {status === 'loading' ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Simulating…
                  </>
                ) : (
                  'Run Simulation'
                )}
              </button>
            )}
            <button onClick={clearCrowd} className="w-full bg-venflo-red-tint border border-[#F3D3D3] rounded-lg py-2.5 text-[12.5px] font-bold text-venflo-red cursor-pointer flex items-center justify-center gap-[7px] hover:bg-[#FADEDE]">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
              Clear Active Crowd
            </button>
          </div>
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
