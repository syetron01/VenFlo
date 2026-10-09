import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Rect, Text, Circle, Shape } from 'react-konva';
import BlueprintVenue from '../canvas/BlueprintVenue';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import {
  createRunAsync, fetchRunsAsync, fetchCapabilitiesAsync, fetchAnalyticsAsync, setCurrentRun,
} from '../../store/simulationSlice';
import { fetchNotifications } from '../../store/notificationSlice';
import { resolveVenueGeometry } from '../../utils/venueGeometry';
import { runCaveats } from '../../utils/runCaveats';

/* Canonical scenario vocabulary (asset-driven rework) plus the legacy phase
 * names the engine still resolves, so runs recorded before the rework render
 * with the same primary-zone highlight as new ones. */
const SCENARIO_NAMES = ['Arrival & Settling', 'Circulation & Activity', 'Disperse', 'Evacuation'];
const LEGACY_SCENARIO_ALIASES = {
  Registration: 'Arrival & Settling',
  'Lunch Break': 'Circulation & Activity',
  'Keynote Rush': 'Circulation & Activity',
  'Event Close': 'Evacuation',
};

/* Starter split for Circulation & Activity, applied only to the keys the
 * layout can actually serve. The residual share ("stay seated") absorbs the
 * rest, so the split always totals 100 without the planner balancing it. */
const CIRCULATION_DEFAULTS = { food: 60, booth: 15, stage: 10, comfort: 10, exit: 5 };

/* Capability key → the zone name the engine matches a click-to-place override
 * against. `checkin` anchors the registration zone; the residual keys carry no
 * anchor and `exit` is deliberately absent — exits are the venue doors. */
const OVERRIDE_ZONE_FOR_KEY = {
  checkin: 'registration',
  food: 'food',
  booth: 'booth',
  stage: 'stage',
  comfort: 'comfort',
};

const ZONE_SWATCHES = {
  food: 'bg-venflo-accent',
  booth: 'bg-venflo-green',
  stage: 'bg-venflo-blue',
  comfort: 'bg-venflo-blue',
  exit: 'bg-venflo-red',
  checkin: 'bg-venflo-blue',
  seated: 'bg-venflo-border',
  stay: 'bg-venflo-border',
};

const ZONE_MARKER_COLORS = {
  food: '#E0A82E',
  booth: '#1E8E5A',
  stage: '#1A2B6D',
  comfort: '#1A2B6D',
  exit: '#D33B3B',
  checkin: '#1A2B6D',
};

/* Fallback labels for overrides set under an earlier scenario. */
const ZONE_LABELS = {
  registration: 'Registration desk',
  food: 'Buffet / food area',
  booth: 'Exhibition booths',
  stage: 'Stage',
  comfort: 'Comfort room',
};

/* Circulation's watched zone is its largest participating activity bucket,
 * checked in the engine's tie-break order; exits lead when nobody takes part. */
const CIRCULATION_PARTICIPANT_ORDER = ['booth', 'stage', 'food', 'comfort'];

function canonicalScenario(name) {
  if (!name) return null;
  if (SCENARIO_NAMES.includes(name)) return name;
  return LEGACY_SCENARIO_ALIASES[name] || null;
}

function primaryZoneFor(phase, distribution) {
  const scenario = canonicalScenario(phase);
  if (scenario === 'Arrival & Settling') return 'registration';
  if (scenario === 'Disperse' || scenario === 'Evacuation') return 'exit';
  if (scenario === 'Circulation & Activity') {
    const dist = distribution || {};
    let best = null;
    CIRCULATION_PARTICIPANT_ORDER.forEach((zone) => {
      const share = Number(dist[zone] || 0);
      if (share > 0 && (best === null || share > Number(dist[best] || 0))) best = zone;
    });
    return best || 'exit';
  }
  return 'exit';
}

/* Per-scenario slider defaults. Arrival has no split; the exit scenarios lead
 * with the evacuees and derive the stay share. */
function defaultDistribution(scenario) {
  if (!scenario) return {};
  if (scenario.name === 'Disperse' || scenario.name === 'Evacuation') return { exit: 95 };
  if (scenario.name === 'Arrival & Settling') return {};
  const out = {};
  (scenario.keys || []).forEach((k) => {
    if (k.residual || k.available === false || k.key === 'checkin') return;
    if (CIRCULATION_DEFAULTS[k.key] != null) out[k.key] = CIRCULATION_DEFAULTS[k.key];
  });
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
  const { runs, analytics, capabilities, currentRunId, status } = useSelector((state) => state.simulation);

  const isFree = currentUser?.User_Tier === 'free';
  const project = projects.find((p) => String(p.Proj_ID) === String(id));

  const [scenarioName, setScenarioName] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState('1x');
  const [dist, setDist] = useState({});
  const [speedMult, setSpeedMult] = useState(1);
  const [addingAnchor, setAddingAnchor] = useState(false);
  const [anchorZone, setAnchorZone] = useState('food');
  const [zoneAnchors, setZoneAnchors] = useState([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [toast, setToast] = useState('');

  const cap = capabilities[id];
  const scenarios = useMemo(() => cap?.scenarios || [], [cap]);
  const currentScenario = scenarios.find((s) => s.name === scenarioName) || null;
  const run = analytics[currentRunId] || null;
  /* The stored run row carries the distribution the primary-zone highlight
   * reads (the analytics payload does not). */
  const selectedRunRow = (runs[id] || []).find((r) => String(r.Sim_ID) === String(currentRunId)) || null;

  /* Capability keys for the selected scenario. Gated activities
   * (available: false) get no slider — the layout cannot serve them — and the
   * informational `checkin` row is shown but never part of the split. */
  const capKeys = currentScenario?.keys || [];
  const infoKeys = capKeys.filter((k) => k.key === 'checkin');
  const sliderKeys = capKeys.filter((k) => !k.residual && k.available !== false && k.key !== 'checkin');
  const derivedKeys = capKeys.filter((k) => k.residual);
  const sliders = [...sliderKeys, ...derivedKeys];

  /* Derived shares ("stay seated" / "stay inside") are always the remainder, so
   * a scenario with a single participation slider can never sit at an invalid
   * total without the planner balancing it. */
  const editable = sliderKeys;
  const editableTotal = editable.reduce((sum, k) => sum + (dist[k.key] ?? 0), 0);
  const effectiveDist = { ...dist };
  derivedKeys.forEach((k) => {
    effectiveDist[k.key] = Math.max(0, 100 - editableTotal);
  });
  const zoneTotal = sliders.length
    ? sliders.reduce((sum, k) => sum + (effectiveDist[k.key] ?? 0), 0)
    : 100;

  const applyScenario = (value) => {
    const s = scenarios.find((sc) => sc.name === value);
    if (!s) return;
    setScenarioName(value);
    setDist(defaultDistribution(s));
    setSpeedMult(1);
    setAddingAnchor(false);
  };

  /* Default the scenario (and its per-key slider defaults) once the capability
   * model arrives; the planner's later choice is kept. */
  useEffect(() => {
    if (!scenarios.length || scenarios.some((s) => s.name === scenarioName)) return;
    const preferred = scenarios.find((s) => s.name === 'Circulation & Activity') || scenarios[0];
    setScenarioName(preferred.name);
    setDist(defaultDistribution(preferred));
    setSpeedMult(1);
    setAddingAnchor(false);
  }, [scenarios, scenarioName]);

  /* Override-capable zones for the selected scenario: every activity key the
   * engine can anchor, gated or not, minus the residual shares. */
  const anchorOptions = useMemo(() => {
    const out = [];
    (currentScenario?.keys || []).forEach((k) => {
      const zone = OVERRIDE_ZONE_FOR_KEY[k.key];
      if (zone && !out.some((o) => o.zone === zone)) out.push({ zone, label: k.label });
    });
    return out;
  }, [currentScenario]);

  useEffect(() => {
    if (anchorOptions.length && !anchorOptions.some((o) => o.zone === anchorZone)) {
      setAnchorZone(anchorOptions[0].zone);
    }
  }, [anchorOptions, anchorZone]);

  const zoneLabel = (zone) => (
    anchorOptions.find((o) => o.zone === zone)?.label || ZONE_LABELS[zone] || zone
  );

  /* Every anchor the engine resolved for the selected scenario, minus zones the
   * planner has overridden — the override marker replaces that zone's list. */
  const overriddenZones = new Set(zoneAnchors.map((a) => a.zone));
  const capabilityAnchors = [];
  capKeys.forEach((k) => {
    const zone = OVERRIDE_ZONE_FOR_KEY[k.key] || k.key;
    if (overriddenZones.has(zone)) return;
    (k.anchors || []).forEach((point, idx) => {
      capabilityAnchors.push({ id: `${k.key}-${idx}`, key: k.key, label: k.label, point, first: idx === 0 });
    });
  });

  /* ---- Blueprint geometry (read-only view of the project's layout) ---- */
  const venueType = project?.Proj_VenueTypeID
    ? venueTypes.find((vt) => String(vt.VenuT_ID) === String(project.Proj_VenueTypeID))
    : null;
  const resolvedGeometry = resolveVenueGeometry(project, venueType);
  const bpWidth = resolvedGeometry.width;
  const bpHeight = resolvedGeometry.height;
  const bpDoors = resolvedGeometry.doors;
  const bpWindows = resolvedGeometry.windows;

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
      // The capability model is premium-gated server-side and every control it
      // feeds is locked for free users, so don't ask for it on the free tier.
      if (!isFree) dispatch(fetchCapabilitiesAsync(Number(id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isFree]);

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
    if (!currentScenario || zoneTotal !== 100 || status === 'loading' || isFree) return;
    try {
      const res = await dispatch(createRunAsync({
        projId: Number(id),
        config: {
          Sim_EventPhase: currentScenario.name,
          // The scenario's own key set. Arrival has no split: post an empty
          // object rather than the informational `checkin` key (that
          // scenario's accepted key is `queue`, which the engine ignores).
          Sim_ZoneDistribution: sliders.length ? effectiveDist : {},
          Sim_SpeedMultiplier: speedMult,
          // Sim_SpawnPoints carries the zone-anchor overrides; each entry must
          // include its `zone` or the engine has nothing to match it against.
          Sim_SpawnPoints: zoneAnchors,
        },
      })).unwrap();
      setStepIndex(0);
      setPlaying(true);
      const m = res.data.metrics;
      // RSET is the measured travel time for an evacuation phase, and null for
      // any phase where nobody left — so it is only shown when it means something.
      const rsetNote = m.rset != null ? ` · RSET ${m.rset}s` : '';
      // A high ejection count means the crowd model broke down at this
      // density, NOT that the venue failed. Saying so prevents a model limit
      // being read as a capacity finding.
      const ejected = m.ejected_count || 0;
      const unreliable = ejected > m.agent_count * 0.1;
      setToast(unreliable
        ? `Result unreliable — ${ejected} of ${m.agent_count} agents were lost through the geometry at this density. Lower the attendee count.`
        : `Run complete — ${m.agent_count} agents · ${m.crowd_reach_percent}% reached zone${rsetNote}`);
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
  const primaryZone = primaryZoneFor(run?.phase, selectedRunRow?.Sim_ZoneDistribution);
  const primaryAnchors = run?.zoneAssets?.[primaryZone];
  const zoneCenters = (primaryAnchors && primaryAnchors.length)
    ? primaryAnchors
    : primaryZone === 'exit'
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
  const caveats = runCaveats(run);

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
          <Link to={`/planner/projects/${id}/flow-analytics`} className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 hover:bg-venflo-blue-light">
            Continue to Flow Analytics
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6h8M6 2l4 4-4 4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        </div>
      </div>

      {/* ===== EVENT BAR ===== */}
      <div className="bg-white border border-venflo-border rounded-xl px-4 py-2.5 flex items-center justify-between mb-3.5 flex-wrap gap-3.5">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex flex-col gap-[5px]">
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Scenario</label>
            <select value={scenarioName || ''} onChange={(e) => applyScenario(e.target.value)} disabled={scenarios.length === 0} className="border border-venflo-border rounded-lg px-2.5 py-2 text-[12.5px] text-venflo-text bg-white min-w-[230px] disabled:opacity-60">
              {scenarios.length === 0 && <option value="">{isFree ? 'Premium scenarios' : 'Loading scenarios…'}</option>}
              {scenarios.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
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
                      columns={resolvedGeometry.columns}
                      boundary={resolvedGeometry.boundary}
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
                          {/* Rotation about the asset centre — the crowd engine
                              now routes around the same footprint. */}
                          <Group x={w / 2} y={h / 2} offsetX={w / 2} offsetY={h / 2}
                            rotation={p.AsstP_Rotation || 0}>
                            <Rect width={w} height={h} fill={color + '1F'} stroke="#1B1D29" strokeWidth={1.5} cornerRadius={2} />
                            <Text text={p.AsstP_Label || asset.Asset_Name || ''} fontSize={9} fill="#1B1D29"
                              width={w} height={h} align="center" verticalAlign="middle" wrap="char" fontStyle="bold" />
                          </Group>
                        </Group>
                      );
                    })}
                    {/* Resolved activity anchors — where the run would place
                        each zone today. An overridden zone shows only the
                        override marker below. */}
                    {capabilityAnchors.map((a) => (
                      <Group key={a.id} x={a.point[0] * scale} y={a.point[1] * scale} listening={false}>
                        <Circle radius={4} fill={ZONE_MARKER_COLORS[a.key] || '#1A2B6D'} stroke="#FFFFFF" strokeWidth={1} />
                        {a.first && (
                          <Text text={a.label} fontSize={9} fill="#6B7280" fontStyle="bold" x={9} y={-4} />
                        )}
                      </Group>
                    ))}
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
                Click the floor plan to set the {zoneLabel(anchorZone)} anchor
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
            {caveats.length > 0 && (
              <ul className="mt-2.5 pt-2.5 border-t border-venflo-border text-[10.5px] text-venflo-text-soft leading-relaxed list-disc pl-4">
                {caveats.map((c) => <li key={c}>{c}</li>)}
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
                className="w-10 h-10 rounded-full bg-venflo-blue border-none text-white flex items-center justify-center cursor-pointer hover:bg-venflo-blue-light disabled:opacity-40 disabled:cursor-not-allowed"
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
            <div className="text-[13px] font-bold text-venflo-text">Event Config{currentScenario ? ` — ${currentScenario.name}` : ''}</div>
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
            {currentScenario ? (
              <>
                <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase mb-2">Crowd Distribution</div>
                <p className="text-[10.5px] text-venflo-text-soft leading-relaxed -mt-1 mb-2.5">{currentScenario.note}</p>

                {/* Arrival's check-in desk is informational: everyone queues,
                    so there is no destination split to set. */}
                {infoKeys.map((k) => (
                  <div key={k.key} className="mb-3.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-[7px] text-[12.5px] font-semibold text-venflo-text">
                        <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${ZONE_SWATCHES[k.key] || 'bg-venflo-blue'}`} />{k.label}
                      </div>
                      <div className="text-[11px] font-bold text-venflo-text-soft">
                        {k.source === 'asset' ? `${k.count} placed` : k.source === 'override' ? 'Override set' : 'None placed'}
                      </div>
                    </div>
                    <div className="text-[10.5px] text-venflo-text-soft leading-relaxed">
                      {k.source === 'asset'
                        ? `Attendees queue at ${k.count === 1 ? 'the placed desk' : `the ${k.count} placed desks`}, then take a seat — no split to set.`
                        : 'No desk is placed, so attendees head straight to their seats — no split to set.'}
                    </div>
                  </div>
                ))}

                {sliders.map((z) => (
                  <div key={z.key} className="mb-3.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-[7px] text-[12.5px] font-semibold text-venflo-text">
                        <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${ZONE_SWATCHES[z.key] || 'bg-venflo-blue'}`} />{z.label}
                      </div>
                      <div className="text-[12.5px] font-bold text-venflo-text">{effectiveDist[z.key] ?? 0}%</div>
                    </div>
                    {z.residual ? (
                      <div className="text-[10.5px] text-venflo-text-soft">
                        Whatever is left over — {z.key === 'stay' ? 'they remain inside the venue.' : 'they stay in their seats.'}
                      </div>
                    ) : (
                      <input type="range" min="0" max="100" value={dist[z.key] ?? 0} disabled={isFree}
                        onChange={(e) => setDist((prev) => ({ ...prev, [z.key]: parseInt(e.target.value, 10) }))}
                        className={`w-full h-1 accent-venflo-blue disabled:opacity-40 ${z.key === 'food' ? '[&::-webkit-slider-thumb]:bg-venflo-accent' : z.key === 'exit' ? '[&::-webkit-slider-thumb]:bg-venflo-red' : ''}`} />
                    )}
                  </div>
                ))}

                {editable.length > 1 ? (
                  <div className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-bold mt-1 ${zoneTotal === 100 ? 'bg-venflo-green-tint text-venflo-green' : 'bg-venflo-red-tint text-venflo-red'}`}>
                    Total: {zoneTotal}%{zoneTotal === 100 ? ' — valid split' : ' — must equal 100% to play'}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-venflo-navy-tint text-[11.5px] text-venflo-text-soft leading-relaxed">
                {isFree ? 'Scenario setup is part of Premium.' : 'Loading scenario options…'}
              </div>
            )}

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
                  Zones resolved from placed assets (default).
                </div>
              )}
              {zoneAnchors.map((sp) => (
                <div key={sp.zone} className="flex items-center gap-2 px-2.5 py-2 border border-venflo-border rounded-lg text-xs">
                  <span className="w-2 h-2 rounded-full bg-venflo-blue flex-shrink-0" />
                  <span className="flex-1 font-semibold text-venflo-text">
                    {zoneLabel(sp.zone)} — ({sp.x}m, {sp.y}m)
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
            {anchorOptions.length > 0 ? (
              <>
                <select
                  value={anchorZone}
                  onChange={(e) => setAnchorZone(e.target.value)}
                  disabled={isFree}
                  className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-xs text-venflo-text bg-white mb-1.5 disabled:opacity-40"
                >
                  {anchorOptions.map((z) => <option key={z.zone} value={z.zone}>{z.label}</option>)}
                </select>
                <button
                  onClick={() => setAddingAnchor(!addingAnchor)}
                  disabled={isFree}
                  className={`w-full border-[1.5px] border-dashed rounded-lg bg-none py-[9px] text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${addingAnchor ? 'bg-venflo-navy-tint border-venflo-blue text-venflo-blue' : 'border-venflo-border text-venflo-blue hover:bg-venflo-navy-tint hover:border-venflo-blue'}`}
                >
                  {addingAnchor ? 'Click the floor plan to place…' : 'Set Zone Anchor'}
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-venflo-navy-tint text-[11.5px] text-venflo-text-soft leading-relaxed">
                This scenario follows the venue&apos;s doors and seats — there is no activity anchor to override.
              </div>
            )}
          </div>
          <div className="px-4 py-3.5 border-t border-venflo-border flex flex-col gap-2">
            {isFree ? (
              <button disabled className="w-full bg-venflo-border rounded-lg py-2.5 text-[12.5px] font-bold text-venflo-text-soft cursor-not-allowed">
                🔒 Run Simulation (Premium)
              </button>
            ) : (
              <button
                onClick={handleRun}
                disabled={!currentScenario || zoneTotal !== 100 || status === 'loading'}
                className="w-full bg-venflo-blue border border-venflo-blue rounded-lg py-2.5 text-[12.5px] font-bold text-white cursor-pointer flex items-center justify-center gap-[7px] hover:bg-venflo-blue-light disabled:opacity-40 disabled:cursor-not-allowed"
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
