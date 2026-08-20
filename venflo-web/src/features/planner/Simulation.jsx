import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Rect, Text, Shape } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import {
  createRunAsync, fetchRunsAsync, fetchAnalyticsAsync, setCurrentRun,
} from '../../store/simulationSlice';
import { fetchNotifications } from '../../store/notificationSlice';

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

/* This screen runs ONE standardised evacuation: the alarm sounds while the room
   is full and everyone leaves by their nearest usable exit. The assumptions
   below are fixed rather than exposed as controls, so that every project's RSET
   is produced the same way and runs stay comparable with each other. They are
   documented in the setup panel instead — the planner can see exactly what the
   number was built from, which is what a BFP reviewer will ask.

   Values: `phase` is the canonical KB Sim_EventPhase name; `distribution`
   places the crowd around the food / comfort / entrance anchors at the moment
   the alarm sounds (everyone then heads for a door, so it decides who starts
   furthest from one); `speedMultiplier` scales the engine's 1.3 m/s baseline;
   `preMovement` is the conventional alerted-assembly allowance from fire
   engineering — not an RA 9514 value — and is the term that usually dominates
   RSET at a conference. */
const EVAC = {
  phase: 'Event Close',
  distribution: { food: 40, comfort: 25, exit: 35 },
  speedMultiplier: 1.3,
  preMovement: 60,
  baseSpeed: 1.3,
  defaultOccupancy: 100,
};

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

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState('1x');
  const [stepIndex, setStepIndex] = useState(0);
  const [toast, setToast] = useState('');

  const run = analytics[currentRunId] || null;

  // Attendees come from the project record rather than a control here — the
  // occupant load is a property of the event, not of this run.
  const occupancy = Number(project?.Proj_Occupancy) || EVAC.defaultOccupancy;
  // Everything before the first step is taken, which the engine adds to travel
  // time to report RSET.
  const totalDelay = EVAC.preMovement;
  const walkSpeed = EVAC.baseSpeed * EVAC.speedMultiplier;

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

  // RA 9514 occupant-load ceiling for this floor area, from the live rule set
  // rather than a hardcoded constant. Depends on the blueprint dimensions above.
  const loadFactor = Number(
    fireCodeRules.find((r) => r.Frcode_Metric === 'Occupant_Load_Factor')?.Frcode_CurrentValue
  ) || 0.65;
  const codeMax = Math.floor((bpWidth * bpHeight) / loadFactor) || null;

  // Egress doors — the engine routes occupants through entrances as well as
  // doors typed "exit" (see _resolve_anchors), so both count here.
  const egressDoors = bpDoors.filter((d) =>
    ['entrance', 'exit'].includes(String(d.type).toLowerCase()));
  const egressWidth = egressDoors.reduce((sum, d) => sum + (Number(d.width) || 0), 0);
  const doorLabel = (d) =>
    `${String(d.wall).charAt(0).toUpperCase()}${String(d.wall).slice(1)} ${d.type}`;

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
          Sim_EventPhase: EVAC.phase,
          Sim_ZoneDistribution: EVAC.distribution,
          Sim_SpeedMultiplier: EVAC.speedMultiplier,
          Sim_Occupancy: occupancy,
          Sim_SpawnPoints: [],
          // Sent explicitly so the pre-movement allowance the panel documents is
          // the one that runs — omitting it would let the backend fall back to
          // its own scenario default and quietly change RSET.
          Sim_Hazard: {
            scenario: 'none',
            blocked_exits: [],
            pre_movement_seconds: EVAC.preMovement,
            shelter_seconds: 0,
          },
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

  const clearCrowd = () => {
    setStepIndex(0);
    setPlaying(false);
  };

  if (!project) return <div className="text-center py-12"><p className="text-venflo-text-soft">Project not found.</p></div>;

  /* ---- Loaded-run headline numbers ----
     ASET here is the engine's documented v1 area approximation, not a fire
     model, so the margin is a planning indicator rather than a code finding. */
  const rset = run?.report?.Far_Rset ?? null;
  const aset = run?.report?.Far_Aset ?? null;
  const margin = rset != null && aset != null ? Math.round(aset - rset) : null;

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
  const totalFrames = Math.max(1, (timesteps?.frames?.length || 1) - 1);
  // Playback covers the simulated duration of ONE phase run, not the event day.
  const secondsPerFrame = (timesteps?.stride || 5) * (timesteps?.dt || 0.1);
  const simSeconds = stepIndex * secondsPerFrame;
  const totalSeconds = totalFrames * secondsPerFrame;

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
          <div className="text-[19px] font-bold text-venflo-text">Evacuation Simulation</div>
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

      {/* ===== RESULT BAR =====
          The panel on the right states the assumptions; this bar reports what
          the loaded run actually produced, so the two are never confused. */}
      <div className="bg-white border border-venflo-border rounded-xl px-4 py-2.5 flex items-center justify-between mb-3.5 flex-wrap gap-3.5">
        <div className="flex items-center gap-4 flex-wrap">
          {run ? (
            <>
              <div className="text-[11.5px] text-venflo-text-soft font-semibold">
                Viewing run: <b className="text-venflo-text">{run.phase}</b>
                {run.phase !== EVAC.phase && (
                  <span className="text-[#8A6413]"> — an older condition; run again for a full evacuation</span>
                )}
              </div>
              {rset != null ? (
                <div className="flex items-center gap-2 text-[11.5px] font-bold">
                  <span className="rounded-md bg-venflo-navy-tint text-venflo-blue px-2 py-1">
                    RSET {rset}s
                  </span>
                  <span className="rounded-md bg-[#F4F5F9] text-venflo-text-soft px-2 py-1">
                    ASET {aset ?? '—'}s
                  </span>
                  {margin != null && (
                    <span className={`rounded-md px-2 py-1 ${margin >= 0
                      ? 'bg-venflo-green-tint text-venflo-green'
                      : 'bg-venflo-red-tint text-venflo-red'}`}>
                      {margin >= 0 ? `${margin}s margin` : `${Math.abs(margin)}s short`}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-venflo-text-soft">
                  No RSET — nobody left the room in this run.
                </div>
              )}
            </>
          ) : (
            <div className="text-[11.5px] text-venflo-text-soft font-semibold">
              No run loaded — review the assumptions on the right and run the evacuation.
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
              {project.Proj_VenueName || 'VENUE'} — EVACUATION SIMULATION
            </div>

            {canvasSize.w > 0 && (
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

            {/* Elapsed simulated time — the scrubber is gone, so the clock
                lives on the floor where the crowd it describes is. */}
            <div className="absolute bottom-3.5 right-3.5 bg-white border border-venflo-border rounded-lg shadow-[0_6px_18px_rgba(10,15,40,0.10)] px-3 py-2 text-[11.5px] font-bold text-venflo-blue">
              {formatSimTime(simSeconds)}
              <span className="text-venflo-text-soft font-semibold"> / {formatSimTime(totalSeconds)} simulated</span>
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

        {/* RIGHT: EVACUATION SETUP PANEL (312px)
            Informational only. Every figure below is a fixed assumption of the
            standard evacuation run, written out so the planner — and whoever
            reviews the audit afterwards — can see what RSET was built from.
            Changing an assumption means changing the project itself (occupant
            load, blueprint, layout), not nudging a slider here, which is what
            keeps two runs of the same venue comparable. */}
        <div className="w-[312px] min-w-[312px] bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 py-3.5 border-b border-venflo-border">
            <div className="text-[13px] font-bold text-venflo-text">Evacuation Setup</div>
            <div className="text-[10.5px] text-venflo-text-soft mt-0.5">
              Standard full egress · {occupancy} occupants · {egressDoors.length} egress door
              {egressDoors.length === 1 ? '' : 's'}
            </div>
          </div>
          <div className="p-4 overflow-y-auto flex-1">
            {/* ---- What the run represents ------------------------------ */}
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">Condition</div>
            <div className="rounded-lg border border-venflo-border bg-[#FCFCFD] px-2.5 py-2">
              <div className="text-[12px] font-bold text-venflo-text">
                Full egress — the alarm sounds and everyone leaves
              </div>
              <p className="text-[10.5px] text-venflo-text-soft leading-relaxed mt-1">
                The room is occupied when the alarm sounds; every occupant then moves to their
                nearest usable exit. This is the run that produces RSET.
              </p>
            </div>

            {/* ---- Occupant load ----------------------------------------
                A property of the event, read from the project record. It is
                changed on the project, not here, so the layout, the compliance
                check and this simulation always describe the same crowd. */}
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">Occupant Load</div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[22px] font-bold text-venflo-text leading-none">{occupancy}</span>
              <span className="text-[11px] font-semibold text-venflo-text-soft">
                occupants{project?.Proj_Occupancy ? ' (from the project)' : ' (default)'}
              </span>
            </div>
            {codeMax != null && (
              <div className="flex items-center justify-between text-[10.5px] mt-1.5">
                <span className="text-venflo-text-soft">
                  {bpWidth} × {bpHeight} m at {loadFactor} m²/person
                </span>
                <span className={occupancy > codeMax ? 'font-bold text-venflo-red' : 'text-venflo-text-soft'}>
                  RA 9514 max {codeMax}
                </span>
              </div>
            )}
            {codeMax != null && occupancy > codeMax && (
              <p className="text-[10.5px] text-venflo-red font-semibold mt-1">
                Over the code maximum for this floor area — the compliance check will flag it.
              </p>
            )}
            {occupancy > 600 && (
              <p className="text-[10.5px] text-venflo-text-soft mt-1">
                The engine simulates at most 600 agents; the run reports how many it placed.
              </p>
            )}

            {/* ---- Egress routes ----------------------------------------
                Read from the blueprint. The engine routes occupants through
                entrances as well as doors typed "exit", so both are listed. */}
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">Egress Routes</div>
            <div className="flex flex-col gap-1 mb-1.5">
              {egressDoors.length === 0 && (
                <div className="px-2.5 py-2 border border-venflo-border rounded-lg text-[11px] text-venflo-text-soft">
                  No egress doors on this blueprint — add one in the layout canvas.
                </div>
              )}
              {egressDoors.map((d) => (
                <div key={d.id} className="flex items-center gap-2 px-2.5 py-1.5 border border-venflo-border rounded-lg">
                  <span className="w-1.5 h-1.5 rounded-full bg-venflo-green flex-shrink-0" />
                  <span className="flex-1 text-[11.5px] font-semibold text-venflo-text">
                    {doorLabel(d)}
                  </span>
                  <span className="text-[10.5px] font-semibold text-venflo-text-soft">{d.width} m</span>
                </div>
              ))}
            </div>
            {egressDoors.length > 0 && (
              <p className="text-[10.5px] text-venflo-text-soft leading-relaxed">
                {egressWidth.toFixed(2)} m of egress width in total. Every door is treated as
                available — a run with a door out of service is a separate exercise, and exit
                separation is checked by the compliance engine rather than here.
              </p>
            )}

            {/* ---- Fixed modelling assumptions --------------------------
                These are engine inputs. They are stated rather than exposed
                because an RSET is only meaningful next to the assumptions it
                was produced under. */}
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">Modelling Assumptions</div>
            <div className="rounded-lg border border-venflo-border divide-y divide-venflo-border">
              {[
                {
                  label: 'Time before anyone moves',
                  value: `${EVAC.preMovement}s`,
                  note: 'Alerted assembly — a briefed conference crowd hearing an announced alarm.',
                },
                {
                  label: 'Walking speed',
                  value: `${walkSpeed.toFixed(1)} m/s`,
                  note: `Purposeful egress, against the engine's ${EVAC.baseSpeed} m/s baseline.`,
                },
                {
                  label: 'Where the crowd starts',
                  value: `${EVAC.distribution.food}/${EVAC.distribution.comfort}/${EVAC.distribution.exit}`,
                  note: 'Split across the food area, comfort room and entrance — it decides who begins furthest from a door.',
                },
                {
                  label: 'Zone anchors',
                  value: 'From layout',
                  note: 'Zones are located from the labels on your placed assets.',
                },
              ].map((rowItem) => (
                <div key={rowItem.label} className="px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold text-venflo-text">{rowItem.label}</span>
                    <span className="text-[11.5px] font-bold text-venflo-blue whitespace-nowrap">{rowItem.value}</span>
                  </div>
                  <p className="text-[10px] text-venflo-text-soft leading-relaxed mt-0.5">{rowItem.note}</p>
                </div>
              ))}
            </div>
            <p className="text-[10.5px] text-venflo-text-soft leading-relaxed mt-1.5">
              RSET is reported as <b>{totalDelay}s delay + travel time</b>, with both halves shown
              separately. The delay is a conventional fire-engineering allowance, not an RA 9514
              value.
            </p>

            {/* ---- Honest limits ---------------------------------------- */}
            <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mt-4 mb-2">What This Does Not Model</div>
            <p className="text-[10.5px] text-venflo-text-soft leading-relaxed">
              Smoke, heat, visibility loss and structural response are outside the crowd model.
              ASET is the engine's documented v1 area approximation, so the margin against RSET is
              a planning indicator — not a code finding. Cited RA 9514 findings come from the
              compliance check.
            </p>
          </div>
          <div className="px-4 py-3.5 border-t border-venflo-border flex flex-col gap-2">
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
              ) : 'Run Evacuation'}
            </button>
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
