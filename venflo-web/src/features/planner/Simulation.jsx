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

/* Event-phase presets → canonical KB Sim_EventPhase names for the engine.
 *
 * Crowd Distribution is a DESTINATION / PARTICIPATION split of the occupants,
 * and it means something different in each phase — so each phase declares its
 * own sliders and its own Sim_ZoneDistribution keys rather than reusing one set
 * of three sliders whose meaning silently inverted from phase to phase.
 *
 * `derived: true` marks the residual share (100% minus the rest). It is shown
 * read-only so the split always adds up without the planner balancing it. */
const phases = [
  {
    value: 'reg', label: 'Registration Queue', name: 'Registration', speed: 0.5,
    distribution: null,
    note: 'Everyone queues at the registration desk, then takes a seat — there is no split to set for this phase.',
  },
  {
    value: 'lunch', label: 'Lunch Break', name: 'Lunch Break', speed: 1,
    note: 'Where each seated guest goes during the break. Guests who queue at the buffet return to their own seat afterwards.',
    distribution: [
      { key: 'food', label: 'Queue at the buffet', value: 60, swatch: 'bg-venflo-accent' },
      { key: 'comfort', label: 'Go to the comfort room', value: 25, swatch: 'bg-venflo-blue' },
      { key: 'exit', label: 'Leave the venue', value: 15, swatch: 'bg-venflo-red' },
    ],
  },
  {
    value: 'rush', label: 'Keynote Announcement Rush', name: 'Keynote Rush', speed: 2,
    note: 'Share of seated occupants who stand up and move to the stage. Everyone else stays in their seat.',
    distribution: [
      { key: 'stage', label: 'Rush the stage', value: 90, swatch: 'bg-venflo-blue' },
      { key: 'seated', label: 'Stay seated', value: 10, swatch: 'bg-venflo-border', derived: true },
    ],
  },
  {
    value: 'close', label: 'Event Close / Egress', name: 'Event Close', speed: 1,
    note: 'Share of seated occupants who evacuate. The rest stay seated and are reported as having not evacuated.',
    distribution: [
      { key: 'exit', label: 'Evacuate to the nearest exit', value: 95, swatch: 'bg-venflo-red' },
      { key: 'seated', label: 'Stay seated', value: 5, swatch: 'bg-venflo-border', derived: true },
    ],
  },
];

/* Zone anchors the planner can relocate by clicking the floor plan. These are
 * NOT spawn points — they tell the engine where the buffet / stage / desk /
 * comfort room actually is when the label match cannot find it. */
const ANCHOR_ZONES = [
  { key: 'food', label: 'Buffet / food area' },
  { key: 'comfort', label: 'Comfort room' },
  { key: 'registration', label: 'Registration desk' },
  { key: 'stage', label: 'Stage' },
];

function defaultDistribution(phaseDef) {
  const out = {};
  (phaseDef.distribution || []).forEach((z) => { out[z.key] = z.value; });
  return out;
}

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
  const { runs, analytics, currentRunId, status } = useSelector((state) => state.simulation);

  const isFree = currentUser?.User_Tier === 'free';
  const project = projects.find((p) => String(p.Proj_ID) === String(id));

  const [phase, setPhase] = useState('lunch');
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState('1x');
  const [dist, setDist] = useState(() => defaultDistribution(phases[1]));
  const [speedMult, setSpeedMult] = useState(1);
  const [addingAnchor, setAddingAnchor] = useState(false);
  const [anchorZone, setAnchorZone] = useState('food');
  const [zoneAnchors, setZoneAnchors] = useState([]);
  // Hazard scenario — configuration over the same engine, never a second model.
  const [scenario, setScenario] = useState('none');
  const [blockedExits, setBlockedExits] = useState([]);
  const [shelter, setShelter] = useState(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [toast, setToast] = useState('');

  const currentPhase = phases.find((p) => p.value === phase) || phases[1];
  const run = analytics[currentRunId] || null;

  /* Derived shares ("stay seated") are always the remainder, so a phase with a
   * single participation slider can never be left at an invalid total. */
  const sliders = currentPhase.distribution || [];
  const editable = sliders.filter((z) => !z.derived);
  const editableTotal = editable.reduce((sum, z) => sum + (dist[z.key] ?? 0), 0);
  const effectiveDist = { ...dist };
  sliders.filter((z) => z.derived).forEach((z) => {
    effectiveDist[z.key] = Math.max(0, 100 - editableTotal);
  });
  const zoneTotal = sliders.length
    ? sliders.reduce((sum, z) => sum + (effectiveDist[z.key] ?? 0), 0)
    : 100;

  const applyPreset = (value) => {
    const p = phases.find((ph) => ph.value === value);
    if (!p) return;
    setPhase(value);
    setDist(defaultDistribution(p));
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
        const next = prev + (SPEED_FACTORS[playbackRate] || 1);
        if (next >= timesteps.frames.length - 1) {
          setPlaying(false);
          return timesteps.frames.length - 1;
        }
        return next;
      });
    }, 50);
    return () => clearInterval(interval);
  }, [playing, playbackRate, timesteps]);

  /* ---- Run the engine ---- */
  const handleRun = async () => {
    if (zoneTotal !== 100 || status === 'loading' || isFree) return;
    try {
      const res = await dispatch(createRunAsync({
        projId: Number(id),
        config: {
          Sim_EventPhase: currentPhase.name,
          // Phase-specific keys — see `phases` above
          Sim_ZoneDistribution: sliders.length ? effectiveDist : {},
          Sim_SpeedMultiplier: speedMult,
          // Sim_SpawnPoints carries the zone-anchor overrides; each entry must
          // include its `zone` or the engine has nothing to match it against.
          Sim_SpawnPoints: zoneAnchors,
          // Omitted entirely for a normal run so the stored run carries no
          // hazard at all, rather than an explicit 'none' that reads like a
          // scenario someone chose.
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
      // The engine refuses to block the last way out — a room with no reachable
      // exit produces no information. Say so rather than letting the planner
      // believe the block was applied.
      const refused = hz?.blocked_ignored?.length
        ? ` · ${hz.blocked_ignored.length} block(s) ignored: blocking every exit leaves nothing to simulate`
        : '';
      // RSET is pre-movement + travel. Show the split whenever a hazard
      // contributed a delay, so the delay never hides inside the total.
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
        : `Run complete — ${m.agent_count} agents · ${m.crowd_reach_percent}% reached zone${scenarioNote}${rsetNote}${refused}`);
      setTimeout(() => setToast(''), unreliable ? 6000 : 3200);
      dispatch(fetchNotifications());
    } catch (err) {
      setToast(err?.status === 402
        ? 'Premium subscription required to run simulations.'
        : 'Simulation failed — is the backend running?');
      setTimeout(() => setToast(''), 2800);
    }
  };

  /* ---- Zone anchor click-to-place (one override per zone) ---- */
  const handleCanvasClick = (e) => {
    if (!addingAnchor) return;
    if (e.target !== e.target.getStage()) return;
    const pos = e.target.getStage().getPointerPosition();
    const mx = (pos.x - offsetX) / scale;
    const my = (pos.y - offsetY) / scale;
    if (mx < 0 || my < 0 || mx > bpWidth || my > bpHeight) return;
    const point = { zone: anchorZone, x: Math.round(mx * 10) / 10, y: Math.round(my * 10) / 10 };
    setZoneAnchors((prev) => [...prev.filter((a) => a.zone !== anchorZone), point]);
    setAddingAnchor(false);
  };

  const clearCrowd = () => {
    setStepIndex(0);
    setPlaying(false);
    setZoneAnchors([]);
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
  const runSeconds = totalFrames * (timesteps?.stride || 5) * (timesteps?.dt || 0.1);
  /* Seated occupants are drawn but are not walkers, so the on-canvas counter
     reads the nearest chart snapshot rather than implying every dot is moving. */
  const snapshot = (run?.perMinute || []).reduce(
    (best, r) => (best === null || Math.abs(r.t - simSeconds) < Math.abs(best.t - simSeconds) ? r : best),
    null
  );
  const integrity = run?.integrity || {};
  const runCaveats = [
    integrity.unseatedCount
      ? `${integrity.unseatedCount} occupant(s) had no seat and were simulated standing`
      : null,
    integrity.seatedStaticCount
      ? (run?.phase === 'Event Close'
        ? `${integrity.seatedStaticCount} occupant(s) stayed seated and did not evacuate`
        : `${integrity.seatedStaticCount} occupant(s) stayed seated and took no part in this phase`)
      : null,
    integrity.ejectedCount
      ? `${integrity.ejectedCount} agent(s) lost to the geometry — excluded from the results`
      : null,
    integrity.spawnFailedCount
      ? `${integrity.spawnFailedCount} agent(s) could not be placed`
      : null,
  ].filter(Boolean);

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
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Event Phase</label>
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
          {playing ? 'Playing back' : 'Paused'}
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
              {project.Proj_VenueName || 'VENUE'} — CROWD PLAYBACK
            </div>

            {canvasSize.w > 0 && (
              <Stage width={canvasSize.w} height={canvasSize.h}
                onClick={handleCanvasClick}
                onTap={handleCanvasClick}
                style={{ cursor: addingAnchor ? 'crosshair' : 'default' }}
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
                    {/* Zone anchor overrides */}
                    {zoneAnchors.map((sp) => (
                      <Group key={sp.zone} x={sp.x * scale} y={sp.y * scale} listening={false}>
                        <Circle radius={7} fill="#1A2B6D" />
                        <Circle radius={12} stroke="#1A2B6D" strokeWidth={1.2} dash={[2, 2]} />
                        <Text text={sp.zone} fontSize={9} fill="#1A2B6D" fontStyle="bold"
                          x={14} y={-5} />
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
              <span className="w-2 h-2 rounded-full bg-venflo-green" />
              {activeDots} in room
              {snapshot ? <> · <b>{snapshot.active}</b> walking · {snapshot.seated ?? 0} seated</> : null}
              · {run?.agentCount ?? 0} occupants simulated
            </div>

            {/* Zone anchor hint */}
            {addingAnchor && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 bg-venflo-blue text-white text-[11px] font-bold px-3 py-1.5 rounded-lg shadow-lg">
                Click the floor plan to set the {ANCHOR_ZONES.find((z) => z.key === anchorZone)?.label} anchor
              </div>
            )}
          </div>

          {/* Playback — one phase's recorded run, not an agenda for the day */}
          <div className="bg-white border border-venflo-border rounded-xl px-4 py-3.5">
            <div className="flex items-center justify-between mb-1">
              <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Playback</div>
              <div className="text-[13px] font-bold text-venflo-blue">{formatSimTime(simSeconds)} <span className="text-venflo-text-soft font-semibold">/ {formatSimTime(runSeconds)}</span></div>
            </div>
            <p className="text-[10.5px] text-venflo-text-soft mb-2">
              {run
                ? <>Recorded run of the <b className="text-venflo-text">{run.phase}</b> phase — {formatSimTime(runSeconds)} of simulated time. Each phase is simulated on its own; this bar is not an event-day agenda.</>
                : 'Run a phase to record a playback.'}
            </p>
            <div className="relative h-[18px]">
              <div className="absolute top-[8px] left-0 right-0 h-1 bg-venflo-border rounded" />
              <div className="absolute top-[8px] left-0 h-1 bg-venflo-blue rounded" style={{ width: `${totalFrames ? (stepIndex / totalFrames) * 100 : 0}%` }} />
              <input
                type="range" min="0" max={totalFrames} step="1"
                value={Math.min(Math.round(stepIndex), totalFrames)}
                onChange={(e) => { setPlaying(false); setStepIndex(Number(e.target.value)); }}
                className="absolute top-0 left-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            {runCaveats.length > 0 && (
              <ul className="mt-2.5 pt-2.5 border-t border-venflo-border text-[10.5px] text-venflo-text-soft leading-relaxed list-disc pl-4">
                {runCaveats.map((c) => <li key={c}>{c}</li>)}
              </ul>
            )}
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
              <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase" title="How fast the recording is replayed. Does not change the simulation.">Playback Rate</label>
              <div className="flex border border-venflo-border rounded-lg overflow-hidden">
                {['0.5x', '1x', '2x', '4x'].map((s) => (
                  <button key={s} onClick={() => setPlaybackRate(s)}
                    className={`px-3 py-[7px] text-[11.5px] font-bold cursor-pointer border-r border-venflo-border last:border-r-0 ${playbackRate === s ? 'bg-venflo-blue text-white' : 'text-venflo-text-soft'}`}>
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
            <div className="text-[13px] font-bold text-venflo-text">Event Config — {currentPhase.label}</div>
          </div>
          <div className="p-4 overflow-y-auto flex-1">
            {isFree && (
              <div className="bg-venflo-navy-tint border border-venflo-blue/20 rounded-lg p-3 mb-4 text-[11.5px] leading-relaxed">
                <div className="font-bold text-venflo-blue mb-1">🔒 Premium feature</div>
                <div className="text-venflo-text-soft">
                  Crowd simulation and heatmaps are Premium-only. Upgrade to run live crowd trials.
                </div>
              </div>
            )}
            {/* ---- Hazard scenario ------------------------------------- */}
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">Scenario</div>
            <div className="grid grid-cols-3 gap-1.5 mb-2.5">
              {[
                { key: 'none', label: 'Normal', icon: '🚶' },
                { key: 'fire', label: 'Fire', icon: '🔥' },
                { key: 'earthquake', label: 'Quake', icon: '🌐' },
              ].map((sc) => (
                <button key={sc.key} disabled={isFree}
                  onClick={() => { setScenario(sc.key); if (sc.key === 'none') setBlockedExits([]); }}
                  className={`rounded-lg border py-2 text-[11px] font-bold transition-colors disabled:opacity-50 ${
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
                      <input type="checkbox" checked={on} disabled={isFree}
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
                <button disabled={isFree}
                  onClick={async () => {
                    try { setShelter(await simulationApi.shelterCoverage(id)); }
                    catch { setShelter(null); }
                  }}
                  className="mt-2 w-full rounded-lg border border-venflo-blue bg-venflo-navy-tint py-1.5 text-[11px] font-bold text-venflo-blue disabled:opacity-50">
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

            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">Crowd Distribution</div>
            <p className="text-[10.5px] text-venflo-text-soft leading-relaxed -mt-1 mb-2.5">{currentPhase.note}</p>

            {sliders.map((z) => (
              <div key={z.key} className="mb-3.5">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-[7px] text-[12.5px] font-semibold text-venflo-text">
                    <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${z.swatch}`} />{z.label}
                  </div>
                  <div className="text-[12.5px] font-bold text-venflo-text">{effectiveDist[z.key] ?? 0}%</div>
                </div>
                {z.derived ? (
                  <div className="text-[10.5px] text-venflo-text-soft">Whatever is left over — no chair is vacated.</div>
                ) : (
                  <input type="range" min="0" max="100" value={dist[z.key] ?? 0} disabled={isFree}
                    onChange={(e) => setDist((prev) => ({ ...prev, [z.key]: parseInt(e.target.value, 10) }))}
                    className={`w-full h-1 accent-venflo-blue disabled:opacity-40 ${z.key === 'food' ? '[&::-webkit-slider-thumb]:bg-venflo-accent' : z.key === 'exit' ? '[&::-webkit-slider-thumb]:bg-venflo-red' : ''}`} />
                )}
              </div>
            ))}

            {sliders.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-venflo-navy-tint text-[11.5px] text-venflo-text-soft leading-relaxed">
                No distribution for this phase.
              </div>
            ) : editable.length > 1 ? (
              <div className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-bold mt-1 ${zoneTotal === 100 ? 'bg-venflo-green-tint text-venflo-green' : 'bg-venflo-red-tint text-venflo-red'}`}>
                Total: {zoneTotal}%{zoneTotal === 100 ? ' — valid split' : ' — must equal 100% to play'}
              </div>
            ) : null}

            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">Crowd Walking Speed</div>
            <p className="text-[10.5px] text-venflo-text-soft leading-relaxed -mt-1 mb-2.5">How fast people move inside the simulation — 2× for an announcement rush, 0.5× for a slow queue. This is the only control that changes the physics; Playback Rate only changes how fast you watch it.</p>
            <div className="flex items-center gap-2.5">
              <input type="range" min="0.25" max="3" step="0.25" value={speedMult} disabled={isFree}
                onChange={(e) => setSpeedMult(parseFloat(e.target.value))}
                className="flex-1 accent-venflo-blue disabled:opacity-40" />
              <span className="text-xs font-bold w-[38px] text-right flex-shrink-0 text-venflo-text">{speedMult}×</span>
            </div>

            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">Zone Anchors</div>
            <p className="text-[10.5px] text-venflo-text-soft leading-relaxed -mt-1 mb-2.5">
              The engine finds each zone from the placed asset labels. Set an anchor here to override where a zone is when the label match gets it wrong. Occupants start from their seats, not from these points.
            </p>
            <div className="flex flex-col gap-1.5 mb-1.5">
              {zoneAnchors.length === 0 && (
                <div className="flex items-center gap-2 px-2.5 py-2 border border-venflo-border rounded-lg text-xs text-venflo-text-soft">
                  Zones resolved from asset labels (default).
                </div>
              )}
              {zoneAnchors.map((sp) => (
                <div key={sp.zone} className="flex items-center gap-2 px-2.5 py-2 border border-venflo-border rounded-lg text-xs">
                  <span className="w-2 h-2 rounded-full bg-venflo-blue flex-shrink-0" />
                  <span className="flex-1 font-semibold text-venflo-text">
                    {ANCHOR_ZONES.find((z) => z.key === sp.zone)?.label || sp.zone} — ({sp.x}m, {sp.y}m)
                  </span>
                  <button
                    onClick={() => setZoneAnchors((prev) => prev.filter((a) => a.zone !== sp.zone))}
                    className="text-venflo-text-soft cursor-pointer hover:text-venflo-red flex-shrink-0"
                    title="Remove"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
                  </button>
                </div>
              ))}
            </div>
            <select
              value={anchorZone}
              onChange={(e) => setAnchorZone(e.target.value)}
              disabled={isFree}
              className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-xs text-venflo-text bg-white mb-1.5 disabled:opacity-40"
            >
              {ANCHOR_ZONES.map((z) => <option key={z.key} value={z.key}>{z.label}</option>)}
            </select>
            <button
              onClick={() => setAddingAnchor(!addingAnchor)}
              disabled={isFree}
              className={`w-full border-[1.5px] border-dashed rounded-lg bg-none py-[9px] text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${addingAnchor ? 'bg-venflo-navy-tint border-venflo-blue text-venflo-blue' : 'border-venflo-border text-venflo-blue hover:bg-venflo-navy-tint hover:border-venflo-blue'}`}
            >
              {addingAnchor ? 'Click the floor plan to place…' : 'Set Zone Anchor'}
            </button>
          </div>
          <div className="px-4 py-3.5 border-t border-venflo-border flex flex-col gap-2">
            {isFree ? (
              <button disabled className="w-full bg-venflo-border rounded-lg py-2.5 text-[12.5px] font-bold text-venflo-text-soft cursor-not-allowed">
                🔒 Run Simulation (Premium)
              </button>
            ) : (
              <button
                onClick={handleRun}
                disabled={zoneTotal !== 100 || status === 'loading'}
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
