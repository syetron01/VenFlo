import { memo, useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Text, Circle, Shape, Rect } from 'react-konva';
import SimulationReadiness from '../flow/SimulationReadiness';
import SimulationAssetEffects from '../flow/SimulationAssetEffects';
import SimulationRunLoading from '../flow/SimulationRunLoading';
import SimulationCalibration from './SimulationCalibration';
import ArrivalOutcome from '../flow/ArrivalOutcome';
import { DEFAULT_CALIBRATION, calibrationError, calibrationRequest } from './simulationSettings';
import AssetFootprint from '../canvas/AssetFootprint';
import BlueprintVenue from '../canvas/BlueprintVenue';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import {
  createRunAsync, fetchCapabilitiesAsync, fetchRunsAsync, fetchAnalyticsAsync,
  deleteRunAsync, cancelRunAsync, jobStatusUpdated, ACTIVE_JOB_STATUSES,
} from '../../store/simulationSlice';
import { simulationApi } from '../../api/endpoints';
import { isOfflineError, OFFLINE_MESSAGE } from '../../api/client';
import { fetchNotifications } from '../../store/notificationSlice';
import { geometryBounds, resolveVenueGeometry } from '../../utils/venueGeometry';
import { runCaveats } from '../../utils/runCaveats';
import { setSimulationRecording, simulationDebug, startSimulationDebug, summarizeRecording } from './simulationDebug';
import { TourButton } from '../../components/GuidedTour';
import { SIMULATION_TOUR_STEPS } from './screenTours';
import { playbackFrameCount, playbackStepAtTime } from './playbackTimeline';
import { drawGlassyCrowd, matchFramePositions } from './crowdRender';
import Alert from '../../components/Alert';
import { toast } from '../../utils/toast';

/* Canonical scenario vocabulary (asset-driven rework) plus the legacy phase
 * names the engine still resolves, so runs recorded before the rework render
 * with the same primary-zone highlight as new ones. */
const SCENARIO_NAMES = ['Arrival & Settling', 'Evacuation'];
const LEGACY_SCENARIO_ALIASES = {
  Registration: 'Arrival & Settling',
  'Event Close': 'Evacuation',
};

const ZONE_MARKER_COLORS = {
  exit: '#D33B3B',
  checkin: '#1A2B6D',
};

function canonicalScenario(name) {
  if (!name) return null;
  if (SCENARIO_NAMES.includes(name)) return name;
  return LEGACY_SCENARIO_ALIASES[name] || null;
}

function primaryZoneFor(phase) {
  const scenario = canonicalScenario(phase);
  if (scenario === 'Arrival & Settling') return 'registration';
  return 'exit';
}

const MemoBlueprintVenue = memo(BlueprintVenue);

const SPEED_FACTORS = { '0.5x': 0.5, '1x': 1, '2x': 2, '4x': 4 };

function formatSimTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function formatRunTimestamp(iso) {
  if (!iso) return 'Saved run';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Saved run';
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function extractFinalPositions(timesteps) {
  const lastFrame = timesteps?.frames?.at(-1) || [];
  const settled = [];
  for (let i = 0; i + 1 < lastFrame.length; i += 2) {
    settled.push([lastFrame[i], lastFrame[i + 1]]);
  }
  return settled;
}

export default function Simulation() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { projects, placements } = useSelector((state) => state.projects);
  const { assets, venueTypes } = useSelector((state) => state.assets);
  const { currentUser } = useSelector((state) => state.auth);
  const { runs, analytics, capabilities, capabilitiesLoading, capabilitiesError, jobs } = useSelector((state) => state.simulation);
  const job = jobs?.[id];

  const isFree = currentUser?.User_Tier === 'free';
  const project = projects.find((p) => String(p.Proj_ID) === String(id));

  const [scenarioName, setScenarioName] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState('1x');
  const [peopleCount, setPeopleCount] = useState('');
  const populationEdited = useRef(false);
  const [arrivalMinutes, setArrivalMinutes] = useState('10');
  const [preMovementSeconds, setPreMovementSeconds] = useState('0');
  const [walkingSpeedMps, setWalkingSpeedMps] = useState('1.3');
  const [calibration, setCalibration] = useState(DEFAULT_CALIBRATION);
  const [stepIndex, setStepIndex] = useState(0);
  const [playheadSeconds, setPlayheadSeconds] = useState(null);
  const [runError, setRunError] = useState('');
  const [checkingLayout, setCheckingLayout] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [confirmRerunOpen, setConfirmRerunOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [loadingRunId, setLoadingRunId] = useState(null);
  const [confirmDeleteRunId, setConfirmDeleteRunId] = useState(null);
  const [deletingRunId, setDeletingRunId] = useState(null);
  const [arrivalPositions, setArrivalPositions] = useState(null);
  const [runIdByScenario, setRunIdByScenario] = useState({});
  const [preparedRunId, setPreparedRunId] = useState(null);
  const runningRef = useRef(false);
  const watcherRef = useRef(null);
  const [cancelling, setCancelling] = useState(false);
  /* "Notify me when done" — off by default; the run itself is unaffected.
     Remembered per project so the choice survives leaving this screen, which
     is the whole point: the planner ticks it, navigates away, and comes back. */
  const notifyKey = `venflo.simulation.notify.${id}`;
  const [notifyOnComplete, setNotifyOnComplete] = useState(() => {
    try { return localStorage.getItem(notifyKey) === '1'; } catch { return false; }
  });
  const setNotify = (on) => {
    setNotifyOnComplete(on);
    try { localStorage.setItem(notifyKey, on ? '1' : '0'); } catch { /* Storage may be disabled. */ }
    // Tell the server too: the run is already under way, so the flag must be
    // patched onto the job the completion handler reads, not the spent request.
    const running = jobs?.[id];
    if (running?.id && ACTIVE_JOB_STATUSES.includes(running.status)) {
      simulationApi.setJobNotify(Number(id), running.id, on).catch(() => {});
    }
  };
  const drawnFrameRef = useRef(null);
  const crowdLayerRef = useRef(null);
  const matchCacheRef = useRef({ key: '', targets: null });
  const stepIndexRef = useRef(stepIndex);
  if (!playing) stepIndexRef.current = stepIndex;
  const playheadRef = useRef(playheadSeconds);
  if (!playing) playheadRef.current = playheadSeconds;
  const assetsById = useMemo(
    () => new Map(assets.map((a) => [String(a.Asset_ID), a])),
    [assets]
  );

  useEffect(() => {
    startSimulationDebug(id);
    simulationDebug('environment', { viewport: { width: window.innerWidth, height: window.innerHeight },
      devicePixelRatio: window.devicePixelRatio, visibility: document.visibilityState });
    const onVisibility = () => simulationDebug('page.visibility', { visibility: document.visibilityState });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      simulationDebug('session.closed', { projectId: id });
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [id]);

  const cap = capabilities[id];
  const capLoading = !isFree && Boolean(capabilitiesLoading?.[id]) && !cap;
  const capError = !isFree && !cap ? capabilitiesError?.[id] : null;
  const scenarios = useMemo(() => cap?.scenarios || [], [cap]);
  const currentScenario = scenarios.find((s) => s.name === scenarioName) || null;
  const readiness = currentScenario?.readiness;
  const layoutBlocked = readiness?.ready === false;
  const affectedAssets = new Set([...(readiness?.blockers || []), ...(readiness?.warnings || [])]
    .flatMap((issue) => issue.asset_ids || []).map(String));
  const run = preparedRunId == null ? null : analytics[preparedRunId] || null;
  /* The stored run row carries the distribution the primary-zone highlight
   * reads (the analytics payload does not). */
  const selectedRunRow = (runs[id] || []).find((r) => String(r.Sim_ID) === String(preparedRunId)) || null;

  const capKeys = useMemo(() => currentScenario?.keys || [], [currentScenario]);
  const infoKeys = capKeys.filter((k) => k.key === 'checkin');
  const population = Number(peopleCount);
  const validPopulation = Number.isInteger(population) && population > 0 && population <= (cap?.max_simulated_people || 600);
  const validSpeed = Number(walkingSpeedMps) >= 0.3 && Number(walkingSpeedMps) <= 2.2;
  const validMinutes = (value, allowZero = false) => Number.isFinite(Number(value))
    && value !== '' && Number(value) >= (allowZero ? 0 : 1) && Number(value) <= 25;
  const calibrationMessage = calibrationError(calibration);
  const configValid = validPopulation && validSpeed && !calibrationMessage && (
    scenarioName === 'Arrival & Settling' ? validMinutes(arrivalMinutes)
      : scenarioName === 'Evacuation' ? preMovementSeconds !== ''
        && Number.isInteger(Number(preMovementSeconds))
        && Number(preMovementSeconds) >= 0 && Number(preMovementSeconds) <= 900 : false
  );
  const configMessage = capLoading || capError ? ''
    : !currentScenario ? 'Choose a scenario to prepare a simulation.'
    : !validPopulation ? `Enter a whole population between 1 and ${cap?.max_simulated_people || 600}.`
      : !validSpeed ? 'Set a walking speed between 0.3 and 2.2 m/s.'
        : calibrationMessage ? calibrationMessage
        : !configValid ? scenarioName === 'Arrival & Settling' ? 'Enter an arrival period from 1 to 25 minutes.'
          : scenarioName === 'Evacuation' ? 'Enter a whole pre-movement delay from 0 to 900 seconds.'
            : 'Check the scenario settings.' : '';

  useEffect(() => {
    simulationDebug('setup.changed', { scenario: scenarioName, population: peopleCount,
      arrivalMinutes, preMovementSeconds, walkingSpeedMps, configValid,
      layoutReady: readiness?.ready ?? null, layoutBlockers: readiness?.blockers || [] });
  }, [scenarioName, peopleCount, arrivalMinutes, preMovementSeconds, walkingSpeedMps, configValid, readiness, cap]);

  useEffect(() => {
    if (cap?.occupancy != null && peopleCount === '' && !populationEdited.current) {
      setPeopleCount(String(cap.occupancy));
    }
  }, [cap?.occupancy, peopleCount]);

  const changePopulation = (value) => {
    populationEdited.current = true;
    setPeopleCount(value);
  };

  const applyScenario = (value) => {
    const s = scenarios.find((sc) => sc.name === value);
    if (!s) return;
    setScenarioName(value);
    setRunError('');
    setPreparedRunId(runIdByScenario[value] ?? null);
    setPlaying(false);
    setStepIndex(0);
    setPlayheadSeconds(null);
  };

  /* Default the scenario once the capability model arrives; the planner's later choice is kept. */
  useEffect(() => {
    if (!scenarios.length || scenarios.some((s) => s.name === scenarioName)) return;
    const preferred = scenarios.find((s) => s.name === 'Arrival & Settling') || scenarios[0];
    setScenarioName(preferred.name);
  }, [scenarios, scenarioName]);

  /* Each marker comes from the same resolved asset anchor used by the engine. */
  const capabilityAnchors = [];
  capKeys.forEach((k) => {
    (k.anchors || []).forEach((point, idx) => {
      capabilityAnchors.push({ id: `${k.key}-${idx}`, key: k.key,
        label: k.label, point, first: idx === 0 });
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
    const container = canvasContainerRef.current;
    if (!container) return undefined;
    const measure = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      setCanvasSize((previous) => previous.w === w && previous.h === h ? previous : { w, h });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(container);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [project?.Proj_ID]);

  const bounds = useMemo(() => {
    const base = geometryBounds(resolvedGeometry);
    // Reserve 2.2 m outside the venue so people entering/exiting 2 m outside doors stay visible.
    const padM = bpDoors.length ? 2.2 : 0;
    return {
      minX: base.minX - padM,
      minY: base.minY - padM,
      maxX: base.maxX + padM,
      maxY: base.maxY + padM,
    };
  }, [resolvedGeometry, bpDoors.length]);
  const contentW = Math.max(bounds.maxX - bounds.minX, 1);
  const contentH = Math.max(bounds.maxY - bounds.minY, 1);
  const topPad = 56;
  const bottomPad = 48;
  const availW = Math.max(canvasSize.w - 64, 1);
  const availH = Math.max(canvasSize.h - topPad - bottomPad, 1);
  const scale = Math.min(
    Math.max(availW / contentW, 1),
    Math.max(availH / contentH, 1)
  );
  const offsetX = (canvasSize.w - contentW * scale) / 2 - bounds.minX * scale;
  const offsetY = topPad + (availH - contentH * scale) / 2 - bounds.minY * scale;

  useEffect(() => {
    simulationDebug('canvas.measured', { widthPx: canvasSize.w, heightPx: canvasSize.h,
      venueWidthM: bpWidth, venueHeightM: bpHeight, scalePxPerM: scale, offsetX, offsetY });
    if (!canvasSize.w || !canvasSize.h) simulationDebug('canvas.not-visible', {
      message: 'Canvas has no measured size; crowd dots cannot be drawn yet.',
    }, 'warn');
  }, [canvasSize.w, canvasSize.h, bpWidth, bpHeight, scale, offsetX, offsetY]);

  /* Load saved runs and auto-restore the latest completed recording so
   * returning users (or another device) can replay immediately without re-running. */
  useEffect(() => {
    let active = true;
    if (id) {
      setPreparedRunId(null);
      setArrivalPositions(null);
      setRunIdByScenario({});
      setHistoryOpen(false);
      setConfirmDeleteRunId(null);
      setLoadingRunId(null);
      setPlaying(false);
      setStepIndex(0);
      setPlayheadSeconds(null);
      dispatch(fetchPlacementsAsync(Number(id)));
      // The capability model is premium-gated server-side and every control it
      // feeds is locked for free users, so don't ask for it on the free tier.
      if (!isFree) {
        dispatch(fetchCapabilitiesAsync(Number(id)));
        dispatch(fetchRunsAsync(Number(id))).unwrap().then(async ({ runs: savedRuns }) => {
          if (!active || !Array.isArray(savedRuns) || !savedRuns.length) return;
          const completed = savedRuns.filter((r) => r.has_analytics !== false);
          if (!completed.length) return;
          const byScenario = {};
          for (const item of completed) {
            const canon = canonicalScenario(item.Sim_EventPhase);
            if (canon && !byScenario[canon]) byScenario[canon] = item.Sim_ID;
          }
          setRunIdByScenario(byScenario);
          const arrivalId = byScenario['Arrival & Settling'];
          const preferredId = arrivalId ?? byScenario.Evacuation ?? completed[0].Sim_ID;
          const preferredPhase = arrivalId ? 'Arrival & Settling' : canonicalScenario(completed[0].Sim_EventPhase);
          if (preferredId != null && !runningRef.current) {
            setLoadingRunId(preferredId);
            try {
              const { data } = await dispatch(fetchAnalyticsAsync({ runId: preferredId, includeTimesteps: true })).unwrap();
              if (!active || runningRef.current) return;
              setPreparedRunId(preferredId);
              if (preferredPhase) setScenarioName((prev) => prev || preferredPhase);
              if ((data?.phase === 'Arrival & Settling' || arrivalId === preferredId) && !data?.stale) {
                const settled = extractFinalPositions(data?.timesteps);
                if (settled.length) setArrivalPositions(settled);
              }
            } catch {
              // Non-fatal: user can still run a fresh simulation.
            } finally {
              if (active) setLoadingRunId(null);
            }
          }
        }).catch(() => {});
      }
    }
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isFree]);

  useEffect(() => {
    if (!historyOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setHistoryOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [historyOpen]);

  /* ---- Playback: elapsed simulation time drives the slider and frame ---- */
  const timesteps = run?.stale ? null : run?.timesteps;
  const visibleFrameCount = useMemo(() => playbackFrameCount(timesteps?.frames || []), [timesteps]);
  const frameTimes = useMemo(() => {
    const interval = Number(timesteps?.stride) * Number(timesteps?.dt);
    const fallback = Number.isFinite(interval) && interval > 0 ? interval : 0.5;
    let previous = 0;
    return timesteps?.frames?.slice(0, visibleFrameCount).map((_, index) => {
      const provided = timesteps.frame_times?.[index];
      const time = typeof provided === 'number' && Number.isFinite(provided) && provided >= previous
        ? provided : previous + fallback;
      previous = time;
      return time;
    }) || [];
  }, [timesteps, visibleFrameCount]);
  useEffect(() => {
    if (!playing) return undefined;
    if (!frameTimes.length) {
      simulationDebug('playback.no-frames', { runId: preparedRunId }, 'warn');
      setPlaying(false);
      return undefined;
    }
    const duration = frameTimes.at(-1);
    const startSeconds = playheadRef.current ?? (stepIndexRef.current ? frameTimes[stepIndexRef.current - 1] : 0);
    if (startSeconds >= duration) {
      simulationDebug('playback.finished', { runId: preparedRunId, stepIndex: frameTimes.length,
        frameCount: frameTimes.length, elapsedSimulationSeconds: duration });
      setPlaying(false);
      return undefined;
    }
    let startedAt = null;
    const speed = SPEED_FACTORS[playbackRate] || 1;
    let lastFrame = stepIndexRef.current;
    let lastUiSync = 0;
    let rafId = null;

    const tick = (now) => {
      if (startedAt === null) {
        startedAt = now;
        lastUiSync = now;
      }
      const seconds = Math.min(duration, startSeconds + (now - startedAt) * speed / 1000);
      const nextFrame = playbackStepAtTime(frameTimes, seconds);
      playheadRef.current = seconds;
      if (nextFrame !== lastFrame) {
        if (nextFrame < 3 || nextFrame % 25 === 0 || seconds >= duration) {
          simulationDebug('playback.frame-advanced', { runId: preparedRunId, from: lastFrame,
            to: nextFrame, elapsedSimulationSeconds: seconds, visibility: document.visibilityState });
        }
        lastFrame = nextFrame;
        stepIndexRef.current = nextFrame;
      }
      crowdLayerRef.current?.batchDraw();
      if (seconds >= duration) {
        setStepIndex(lastFrame);
        setPlayheadSeconds(seconds);
        simulationDebug('playback.finished', { runId: preparedRunId, stepIndex: frameTimes.length,
          frameCount: frameTimes.length, elapsedSimulationSeconds: duration });
        setPlaying(false);
        return;
      }
      if (now - lastUiSync >= 80) {
        lastUiSync = now;
        setStepIndex(lastFrame);
        setPlayheadSeconds(seconds);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => { if (rafId != null) cancelAnimationFrame(rafId); };
    // The clock restarts only when playback starts or its rate/recording changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, playbackRate, frameTimes, preparedRunId]);

  useEffect(() => {
    if (!isRunning) return undefined;
    const started = performance.now();
    const timer = setInterval(() => simulationDebug('request.pending', {
      elapsedMs: Math.round(performance.now() - started), visibility: document.visibilityState,
      message: 'Watching the background simulation job. Current stage and counts are in job.progress.',
    }), 10000);
    return () => clearInterval(timer);
  }, [isRunning]);

  /* ---- Run the engine ---- */
  const recheckLayout = async () => {
    setCheckingLayout(true);
    setRunError('');
    try {
      await Promise.all([
        dispatch(fetchPlacementsAsync(Number(id))).unwrap(),
        dispatch(fetchCapabilitiesAsync(Number(id))).unwrap(),
      ]);
    } catch (err) {
      setRunError(typeof err === 'string' ? err : err?.message || 'Could not check the layout. Please try again.');
    } finally {
      setCheckingLayout(false);
    }
  };

  const requestRun = () => {
    if (runningRef.current || isFree || !currentScenario || !configValid || layoutBlocked || checkingLayout) return;
    // A stale run is already flagged in Playback as "Layout changed. Run a new
    // simulation to update playback." — running again is the only fix, so skip
    // the "Run simulation again?" confirmation and start the new run directly.
    if (run && !run.stale) {
      setConfirmRerunOpen(true);
      return;
    }
    handleRun();
  };

  const handleRun = async ({ resumeJobId } = {}) => {
    if (runningRef.current || isFree || (!resumeJobId &&
        (!currentScenario || !configValid || layoutBlocked || checkingLayout))) return;
    runningRef.current = true;
    setSimulationRecording(null);
    simulationDebug('run.requested', { scenario: scenarioName, population,
      layoutReady: readiness?.ready ?? null,
      room: { widthM: bpWidth, heightM: bpHeight, doors: bpDoors },
      placements: (placements[id] || []).map((p) => ({ id: p.AsstP_ID, assetId: p.AsstP_AssetID,
        x: p.AsstP_X, y: p.AsstP_Y, width: p.AsstP_Width, height: p.AsstP_Height, rotation: p.AsstP_Rotation })),
      assetEffects: cap?.asset_effects || [] });
    setIsRunning(true);
    setPlaying(false);
    setPreparedRunId(null);
    setStepIndex(0);
    setPlayheadSeconds(null);
    setRunError('');
    setCancelling(false);
    if (!resumeJobId) dispatch(jobStatusUpdated({ projId: Number(id), job: null }));
    let watcher;
    try {
      watcher = dispatch(createRunAsync({
        projId: Number(id),
        jobId: resumeJobId,
        config: {
          Sim_EventPhase: currentScenario?.name,
          Sim_ZoneDistribution: {},
          Sim_Occupancy: population,
          Sim_ArrivalWindowS: scenarioName === 'Arrival & Settling' ? Number(arrivalMinutes) * 60 : undefined,
          Sim_PreMovementDelayS: scenarioName === 'Evacuation' ? Number(preMovementSeconds) : undefined,
          Sim_DesiredSpeedMps: Number(walkingSpeedMps),
          Sim_SpawnPoints: [],
          Sim_InitialPositions: scenarioName === 'Evacuation' && arrivalPositions?.length ? arrivalPositions : undefined,
          // The run is a background job either way; this asks the server to
          // raise a notification when it finishes.
          Sim_NotifyOnComplete: notifyOnComplete,
          ...calibrationRequest(calibration),
        },
      }));
      watcherRef.current = watcher;
      const res = await watcher.unwrap();
      if (watcherRef.current !== watcher) return;
      if (!Array.isArray(res.data.timesteps?.frames) || !res.data.timesteps.frames.length) {
        simulationDebug('recording.missing', { runId: res.data.run?.Sim_ID ?? null,
          engine: res.data.engine ?? null, quality: res.data.quality ?? null }, 'error');
        throw new Error('The server returned no playback recording. Review the run in Heat Map and try again.');
      }
      const recording = summarizeRecording(res.data.timesteps);
      setSimulationRecording(res.data.timesteps);
      simulationDebug('recording.received', { runId: res.data.run.Sim_ID, scenario: res.data.phase,
        engine: res.data.engine ?? null, engineFallback: res.data.engine_fallback ?? null,
        metrics: res.data.metrics, quality: res.data.quality ?? null,
        model: res.data.reproducibility?.model_revision ?? null,
        modelParameters: res.data.reproducibility?.parameters ?? null,
        inputFingerprint: res.data.reproducibility?.input_sha256 ?? null, recording });
      if (res.data.execution) simulationDebug('recording.execution', res.data.execution);
      if (recording.invalidFrames || recording.invalidTimes ||
          (recording.recordedTimeCount && recording.recordedTimeCount !== recording.frameCount)) {
        simulationDebug('recording.invalid-data', { recording }, 'warn');
      }
      if (recording.invalidFrames) {
        throw new Error('The simulation returned invalid playback coordinates. Copy the simulation debug report for support.');
      }
      if (recording.identicalFrames) {
        simulationDebug('recording.identical-frames', { frameCount: recording.frameCount,
          message: 'All recorded frames have the same coordinates; check the configured timing and outcome.' }, 'warn');
      }
      const runPhase = res.data.phase || currentScenario?.name;
      if (runPhase === 'Arrival & Settling') {
        const settled = extractFinalPositions(res.data.timesteps);
        if (settled.length) setArrivalPositions(settled);
      }
      if (runPhase) {
        setRunIdByScenario((prev) => ({ ...prev, [runPhase]: res.data.run.Sim_ID }));
      }
      setPreparedRunId(res.data.run.Sim_ID);
      dispatch(fetchRunsAsync(Number(id)));
      setStepIndex(0);
      setPlayheadSeconds(null);
      setPlaying(false);
      const m = res.data.metrics;
      const rsetNote = m.evacuation_travel_time != null ? ` · Travel time ${m.evacuation_travel_time}s` : '';
      // A high ejection count means the crowd model broke down at this
      // density, NOT that the venue failed. Saying so prevents a model limit
      // being read as a capacity finding.
      const quality = res.data.quality;
      const unreliable = quality?.warnings?.length > 0;
      if (unreliable) {
        toast.warning(`Run ${quality.status}: ${quality.warnings.join(' ')}`, { duration: 6000 });
      } else {
        toast.success(`Simulation ready — ${m.agent_count} people prepared. Press Play to watch.${rsetNote}`);
      }
      dispatch(fetchNotifications());
    } catch (err) {
      if (watcherRef.current !== watcher) return;
      if (err?.name === 'AbortError') return;
      // Redux's rejectWithValue unwraps the API's detail as a string. Keep
      // validation/layout errors visible until the planner can act on them.
      const offline = isOfflineError(err) || err === OFFLINE_MESSAGE;
      setRunError(offline ? OFFLINE_MESSAGE : (typeof err === 'string' ? err : err?.message || 'Simulation failed. Please try again.'));
      simulationDebug('run.failed', { error: typeof err === 'string' ? err : {
        name: err?.name, message: err?.message, stack: err?.stack } }, 'error');
      if (!offline) dispatch(fetchCapabilitiesAsync(Number(id)));
    } finally {
      if (watcherRef.current === watcher) {
        runningRef.current = false;
        setIsRunning(false);
        setCancelling(false);
        watcherRef.current = null;
      }
    }
  };

  useEffect(() => {
    let active = true;
    runningRef.current = false;
    setIsRunning(false);
    setCancelling(false);
    if (!isFree && id) {
      simulationApi.latestJob(Number(id)).then((latest) => {
        if (!active || !latest) return;
        dispatch(jobStatusUpdated({ projId: Number(id), job: latest }));
        // The job is the source of truth while a run is in flight: it is the
        // one the completion handler will read, so show what it actually holds
        // rather than what this browser remembered.
        if (ACTIVE_JOB_STATUSES.includes(latest.status) && typeof latest.notify_on_complete === 'boolean') {
          setNotifyOnComplete(latest.notify_on_complete);
          try { localStorage.setItem(notifyKey, latest.notify_on_complete ? '1' : '0'); } catch { /* optional */ }
        }
        let pendingId;
        try { pendingId = sessionStorage.getItem(`venflo.simulation.job.${Number(id)}`); } catch { /* Optional hint. */ }
        if (ACTIVE_JOB_STATUSES.includes(latest.status) || latest.status === 'completed' && pendingId === latest.id) {
          simulationDebug('job.reconnected', latest);
          handleRun({ resumeJobId: latest.id });
        } else if (pendingId === latest.id && latest.error) {
          simulationDebug('job.interrupted', latest, 'warn');
          setRunError(latest.error);
        }
      }).catch((err) => {
        if (active) simulationDebug('job.recovery-check-failed', { message: err.message }, 'warn');
      });
    }
    return () => {
      active = false;
      watcherRef.current?.abort();
      watcherRef.current = null;
    };
    // A project change starts a new watcher; ordinary setup edits must not reconnect it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isFree]);

  const cancelRun = async () => {
    if (!job?.id || cancelling) return;
    setCancelling(true);
    try {
      await dispatch(cancelRunAsync({ projId: Number(id), jobId: job.id })).unwrap();
    } catch (err) {
      setRunError(typeof err === 'string' ? err : 'Could not cancel. Please try again.');
      setCancelling(false);
    }
  };

  const clearCrowd = () => {
    simulationDebug('playback.cleared', { runId: preparedRunId, stepIndex });
    setStepIndex(0);
    setPlayheadSeconds(null);
    setPlaying(false);
    setPreparedRunId(null);
    if (scenarioName) {
      setRunIdByScenario((prev) => ({ ...prev, [scenarioName]: null }));
    }
  };

  const loadHistoryRun = async (historyRun) => {
    if (!historyRun || isRunning) return;
    const runId = historyRun.Sim_ID;
    setLoadingRunId(runId);
    setRunError('');
    try {
      const existing = analytics[runId];
      const data = existing?.timesteps
        ? existing
        : (await dispatch(fetchAnalyticsAsync({ runId, includeTimesteps: true })).unwrap()).data;
      const canon = canonicalScenario(historyRun.Sim_EventPhase);
      if (canon && scenarios.some((s) => s.name === canon)) {
        setScenarioName(canon);
        setRunIdByScenario((prev) => ({ ...prev, [canon]: runId }));
      }
      if (canon === 'Arrival & Settling' && !data?.stale) {
        const settled = extractFinalPositions(data?.timesteps);
        if (settled.length) setArrivalPositions(settled);
      }
      setPreparedRunId(runId);
      setStepIndex(0);
      setPlayheadSeconds(null);
      setPlaying(false);
      setHistoryOpen(false);
    } catch (err) {
      setRunError(typeof err === 'string' ? err : err?.message || 'Could not load saved simulation.');
    } finally {
      setLoadingRunId(null);
    }
  };

  const rerunHistoryRun = async (historyRun) => {
    if (!historyRun || isRunning) return;
    const canon = canonicalScenario(historyRun.Sim_EventPhase);
    if (!canon || !scenarios.some((s) => s.name === canon)) return;
    const runId = historyRun.Sim_ID;
    setLoadingRunId(runId);
    try {
      let data = analytics[runId];
      if (!data) {
        data = (await dispatch(fetchAnalyticsAsync({ runId, includeTimesteps: false })).unwrap()).data;
      }
      const savedConfig = data?.reproducibility?.config || {};
      const savedPop = data?.integrity?.requestedOccupancy ?? data?.agentCount;
      if (savedPop != null && Number(savedPop) > 0) {
        populationEdited.current = true;
        setPeopleCount(String(savedPop));
      }
      if (canon === 'Arrival & Settling' && savedConfig.arrival_window_s != null) {
        setArrivalMinutes(String(Math.max(1, Math.round(Number(savedConfig.arrival_window_s) / 60))));
      }
      if (canon === 'Evacuation' && savedConfig.pre_movement_delay_s != null) {
        setPreMovementSeconds(String(Math.max(0, Math.round(Number(savedConfig.pre_movement_delay_s)))));
      }
      if (savedConfig.desired_speed_mps != null) {
        setWalkingSpeedMps(String(savedConfig.desired_speed_mps));
      }
      setScenarioName(canon);
      setHistoryOpen(false);
      setConfirmRerunOpen(true);
    } catch {
      setScenarioName(canon);
      setHistoryOpen(false);
      setConfirmRerunOpen(true);
    } finally {
      setLoadingRunId(null);
    }
  };

  const deleteHistoryRun = async (historyRun) => {
    if (!historyRun || isRunning || deletingRunId != null) return;
    const runId = historyRun.Sim_ID;
    setDeletingRunId(runId);
    setRunError('');
    try {
      await dispatch(deleteRunAsync({ projId: Number(id), runId })).unwrap();
      setConfirmDeleteRunId(null);
      if (String(preparedRunId) === String(runId)) {
        setPreparedRunId(null);
        setStepIndex(0);
        setPlayheadSeconds(null);
        setPlaying(false);
      }
      setRunIdByScenario((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(next)) {
          if (String(v) === String(runId)) delete next[k];
        }
        return next;
      });
      if (canonicalScenario(historyRun.Sim_EventPhase) === 'Arrival & Settling') {
        setArrivalPositions(null);
      }
      toast.success('Simulation run deleted.');
    } catch (err) {
      setRunError(typeof err === 'string' ? err : err?.message || 'Could not delete simulation run.');
    } finally {
      setDeletingRunId(null);
    }
  };

  const projectRuns = useMemo(
    () => (runs[id] || []).filter((r) => r.has_analytics !== false),
    [runs, id]
  );
  const filteredHistoryRuns = useMemo(
    () => (historyFilter === 'all'
      ? projectRuns
      : projectRuns.filter((r) => canonicalScenario(r.Sim_EventPhase) === historyFilter)),
    [projectRuns, historyFilter]
  );

  if (!project) return <div className="text-center py-12"><p className="text-venflo-text-soft">Project not found.</p></div>;

  /* ---- Playback frame + zone coloring ---- */
  const previewFrame = !timesteps && scenarioName === 'Evacuation' && arrivalPositions?.length
    ? arrivalPositions.flat()
    : null;
  const frame = !timesteps ? (previewFrame || []) : stepIndex === 0
    ? (timesteps.prepared_frame || timesteps.frames?.[0] || [])
    : (timesteps.frames?.[Math.min(stepIndex - 1, timesteps.frames.length - 1)] || []);
  const primaryZone = primaryZoneFor(run?.phase, selectedRunRow?.Sim_ZoneDistribution);
  const primaryAnchors = run?.zoneAssets?.[primaryZone];
  const zoneCenters = (primaryAnchors && primaryAnchors.length)
    ? primaryAnchors
    : primaryZone === 'exit'
      ? (run?.zoneAnchors?.exits || [])
      : [run?.zoneAnchors?.[primaryZone] || [0, 0]];
  const isAtZone = (x, y) => zoneCenters.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= 36);
  const activeDots = frame.length / 2;
  const simSeconds = playheadSeconds ?? (stepIndex ? frameTimes[stepIndex - 1] || 0 : 0);
  const totalFrames = visibleFrameCount;
  const runSeconds = frameTimes.at(-1) || 0;
  /* Seated occupants are drawn but are not walkers, so the on-canvas counter
     reads the nearest chart snapshot rather than implying every dot is moving. */
  const snapshot = stepIndex === 0 ? null : (run?.perMinute || []).reduce(
    (best, r) => (best === null || Math.abs(r.t - simSeconds) < Math.abs(best.t - simSeconds) ? r : best),
    null
  );
  const caveats = runCaveats(run);
  const recordedArrivalWindow = run?.reproducibility?.config?.arrival_window_s;
  const arrivalPeriodChanged = run?.phase === 'Arrival & Settling' &&
    recordedArrivalWindow != null && Number(arrivalMinutes) * 60 !== Number(recordedArrivalWindow);

  const drawCrowd = (ctx) => {
    const activeStep = playing ? stepIndexRef.current : stepIndex;
    // Arrival staging packs all n guests onto the handful of entrance slots.
    // Drawing that prepared frame stacks dozens of dots per slot; keep the
    // canvas clean until playback starts and the recorded arrivals appear.
    if (activeStep === 0 && timesteps?.preview_kind === 'arrival-staging') return;
    const frames = timesteps?.frames || [];
    const frameIds = timesteps?.frame_ids || [];
    const preparedFrame = timesteps?.prepared_frame || frames[0] || [];
    const preparedIds = timesteps?.prepared_ids || frameIds[0] || null;
    const liveSeconds = playing
      ? (playheadRef.current ?? (activeStep ? frameTimes[activeStep - 1] || 0 : 0))
      : simSeconds;

    let frameAIdx = activeStep === 0 ? -1 : Math.min(activeStep - 1, frames.length - 1);
    let frameBIdx = frameAIdx;
    let frameA = !timesteps ? (previewFrame || []) : activeStep === 0
      ? preparedFrame
      : (frames[frameAIdx] || []);
    let idsA = !timesteps ? null : activeStep === 0
      ? preparedIds
      : (frameIds[frameAIdx] || null);
    let frameB = frameA;
    let idsB = idsA;
    let alpha = 0;

    if (timesteps && frames.length && frameTimes.length) {
      if (liveSeconds === 0 && activeStep === 0) {
        frameA = preparedFrame;
        idsA = preparedIds;
        frameB = preparedFrame;
        idsB = preparedIds;
        alpha = 0;
      } else if (liveSeconds <= frameTimes[0] && frameTimes[0] > 0) {
        if (timesteps.preview_kind === 'arrival-staging') {
          // Staged preview holds all n guests at the entrance while frames[0] only has initial arrivals.
          frameAIdx = 0;
          frameBIdx = 0;
          frameA = frames[0];
          idsA = frameIds[0] || null;
          frameB = frames[0];
          idsB = idsA;
          alpha = 0;
        } else {
          frameAIdx = -1;
          frameBIdx = 0;
          frameA = preparedFrame;
          idsA = preparedIds;
          frameB = frames[0];
          idsB = frameIds[0] || null;
          alpha = Math.min(1, Math.max(0, liveSeconds / frameTimes[0]));
        }
      } else {
        // Binary-search bracketing recorded frames for smooth 60 FPS interpolation.
        let lo = 0;
        let hi = frameTimes.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (frameTimes[mid] <= liveSeconds) lo = mid;
          else hi = mid - 1;
        }
        frameAIdx = lo;
        frameA = frames[lo] || preparedFrame;
        idsA = frameIds[lo] || preparedIds;
        if (lo + 1 < frames.length && frameTimes[lo + 1] > frameTimes[lo]) {
          frameBIdx = lo + 1;
          frameB = frames[lo + 1];
          idsB = frameIds[lo + 1] || null;
          alpha = Math.min(1, Math.max(0, (liveSeconds - frameTimes[lo]) / (frameTimes[lo + 1] - frameTimes[lo])));
        } else {
          frameBIdx = lo;
          frameB = frameA;
          idsB = idsA;
          alpha = 0;
        }
      }
    }

    const drawKey = `${preparedRunId}:${activeStep}:${canvasSize.w}:${canvasSize.h}`;
    if (drawnFrameRef.current !== drawKey && (activeStep < 3 || activeStep % 25 === 0 || activeStep === totalFrames)) {
      drawnFrameRef.current = drawKey;
      simulationDebug('canvas.draw', { runId: preparedRunId, stepIndex: activeStep, totalFrames,
        people: frameA.length / 2, sampleCoordinatesM: frameA.slice(0, 12),
        canvasWidthPx: canvasSize.w, canvasHeightPx: canvasSize.h, scalePxPerM: scale });
    }

    // Keep the dot smaller than the model's body spacing. The old 0.24 m
    // radius (0.48 m diameter) was larger than the 0.36 m separation target,
    // so dots overlapped even when the visual separation succeeded.
    const radius = Math.max(2.6, Math.min(6.5, 0.16 * scale));
    let targets = null;
    if (alpha > 0 && frameA !== frameB && frameB.length) {
      const matchKey = `${preparedRunId}:${frameAIdx}:${frameBIdx}`;
      if (matchCacheRef.current.key !== matchKey) {
        matchCacheRef.current = { key: matchKey, targets: matchFramePositions(frameA, frameB, undefined, idsA, idsB) };
      }
      targets = matchCacheRef.current.targets;
    }

    const pointsM = new Array(frameA.length);
    for (let i = 0; i < frameA.length; i += 2) {
      const idx = i >> 1;
      let mx = frameA[i];
      let my = frameA[i + 1];
      const target = targets?.[idx];
      if (target) {
        mx += (target[0] - mx) * alpha;
        my += (target[1] - my) * alpha;
      }
      pointsM[i] = mx;
      pointsM[i + 1] = my;
    }

    const coordsPx = new Array(frameA.length);
    for (let i = 0; i < pointsM.length; i += 2) {
      coordsPx[i] = pointsM[i] * scale;
      coordsPx[i + 1] = pointsM[i + 1] * scale;
    }

    drawGlassyCrowd(ctx, coordsPx, radius);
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
          <TourButton steps={SIMULATION_TOUR_STEPS} />
          <Link to={`/planner/projects/${id}/heatmap`} data-tour="simulation-next" className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 hover:bg-venflo-blue-light">
            Continue to Heat Map
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6h8M6 2l4 4-4 4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        </div>
      </div>

      {/* ===== EVENT BAR ===== */}
      <div className="bg-white border border-venflo-border rounded-xl px-4 py-2.5 flex items-center justify-between mb-3.5 flex-wrap gap-3.5" data-tour="simulation-toolbar">
        <div className="flex items-center gap-3.5 flex-wrap min-w-0">
          <div className="flex items-center gap-2.5" data-tour="simulation-scenario">
            <label htmlFor="sim-scenario-select" className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase shrink-0">Scenario</label>
            <select id="sim-scenario-select" value={scenarioName || ''} onChange={(e) => applyScenario(e.target.value)} disabled={scenarios.length === 0 || isRunning} className="border border-venflo-border rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-venflo-text bg-white min-w-[210px] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-venflo-blue">
              {scenarios.length === 0 && <option value="">{isFree ? 'Premium scenarios' : 'Loading scenarios…'}</option>}
              {scenarios.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
            {isRunning && job?.id && (
              <button
                type="button"
                aria-label="Stop current simulation"
                onClick={cancelRun}
                disabled={cancelling || job.status === 'cancelling' || job.status === 'saving' || job.status === 'completed'}
                className="rounded-lg border border-[#F3D3D3] bg-venflo-red-tint px-2.5 py-1.5 text-[11.5px] font-semibold text-venflo-red hover:bg-[#FADEDE] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {cancelling || job.status === 'cancelling' ? 'Stopping…' : 'Stop'}
              </button>
            )}
          </div>

          {currentScenario && (
            <div className="hidden md:flex items-center gap-2 text-[11px] text-venflo-text-soft border-l border-venflo-border pl-3.5">
              <span className="font-semibold text-venflo-text">{validPopulation ? `${population} people` : 'Set population'}</span>
              <span>·</span>
              <span>{walkingSpeedMps} m/s</span>
              {run && (
                <>
                  <span>·</span>
                  <span>Run: <b className="text-venflo-text">{run.phase}</b></span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 ml-auto">
          {!isFree && (
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              disabled={isRunning}
              className="flex items-center gap-1.5 rounded-lg border border-venflo-border bg-white px-3 py-1.5 text-[11.5px] font-semibold text-venflo-text hover:bg-venflo-bg cursor-pointer disabled:opacity-50"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M3 3v5h5M12 7v5l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Run History</span>
              {projectRuns.length > 0 && (
                <span className="rounded-full bg-venflo-navy-tint px-1.5 py-0.2 text-[10px] font-bold text-venflo-blue">
                  {projectRuns.length}
                </span>
              )}
            </button>
          )}
          <div className={`flex items-center gap-[7px] text-[11.5px] font-bold py-1.5 px-3 rounded-full ${playing ? 'bg-venflo-green-tint text-venflo-green' : 'bg-venflo-accent-light text-[#8A6413]'}`}>
            <span className={`w-[7px] h-[7px] rounded-full ${playing ? 'bg-venflo-green animate-pulse' : 'bg-venflo-accent'}`} />
            {isRunning ? 'Preparing' : playing ? 'Playing back' : run ? stepIndex > 0 ? 'Paused' : 'Ready to play' : 'Ready to prepare'}
          </div>
        </div>
      </div>

      {/* ===== SIM BODY ===== */}
      <div className="flex flex-col xl:flex-row gap-3.5 items-stretch">
        {/* FLOOR PANEL (flex-1) */}
        <div className="flex-1 flex flex-col gap-3.5 min-w-0">
          {/* Canvas */}
          <div ref={canvasContainerRef} aria-label="Simulation canvas" data-tour="simulation-canvas" aria-busy={isRunning} className="bg-white border border-venflo-border rounded-xl relative overflow-hidden flex-1" style={{ minHeight: '540px' }}>
            <div className="absolute inset-0" style={{
              backgroundImage: 'linear-gradient(rgba(26,43,109,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(26,43,109,0.07) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }} />
            <div className="absolute top-3.5 left-1/2 -translate-x-1/2 text-[11px] font-bold text-venflo-text-soft tracking-[0.04em] whitespace-nowrap pointer-events-none">
              {project.Proj_VenueName || 'VENUE'} — CROWD PLAYBACK
            </div>

            {canvasSize.w > 0 && (
              <Stage width={canvasSize.w} height={canvasSize.h}>
                <Layer listening={false}>
                  <Group x={offsetX} y={offsetY}>
                    <MemoBlueprintVenue
                      width={bpWidth} height={bpHeight}
                      doors={bpDoors} windows={bpWindows}
                      columns={resolvedGeometry.columns}
                      partitions={resolvedGeometry.partitions}
                      boundary={resolvedGeometry.boundary}
                      scale={scale}
                      interactive={false}
                      dimensions={false}
                    />
                    {/* Placed assets — read-only */}
                    {(placements[id] || []).map((p) => {
                      const asset = assetsById.get(String(p.AsstP_AssetID));
                      if (!asset) return null;
                      const w = (p.AsstP_Width || asset.Asset_Dimensions?.width || 1) * scale;
                      const h = (p.AsstP_Height || asset.Asset_Dimensions?.height || 1) * scale;
                      return (
                        <Group key={p.AsstP_ID} x={p.AsstP_X * scale} y={p.AsstP_Y * scale} listening={false}>
                          {/* Rotation about the asset centre — the crowd engine
                              now routes around the same footprint. */}
                          <AssetFootprint asset={asset} width={w} height={h} config={p.AsstP_Config ?? null} rotation={p.AsstP_Rotation || 0}
                            showLabel={false}>
                            {affectedAssets.has(String(p.AsstP_ID)) && (
                              <Rect width={w} height={h} stroke={layoutBlocked ? '#D33B3B' : '#805000'} strokeWidth={2} dash={[5, 3]} listening={false} />
                            )}
                          </AssetFootprint>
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
                  </Group>
                </Layer>
                <Layer ref={crowdLayerRef} listening={false}>
                  <Group x={offsetX} y={offsetY}>
                    {/* Crowd dots — dedicated layer + batched 2-pass Shape */}
                    {(timesteps || previewFrame) && (
                      <Shape listening={false} sceneFunc={drawCrowd} />
                    )}
                  </Group>
                </Layer>
              </Stage>
            )}

            {isRunning && (
              <SimulationRunLoading
                job={job}
                cancelling={cancelling}
                onCancel={cancelRun}
                notifyOnComplete={notifyOnComplete}
                onToggleNotify={setNotify}
              />
            )}
          </div>

          {/* Playback — one phase's recorded run, not an agenda for the day */}
          <div className="bg-white border border-venflo-border rounded-xl px-4 py-3.5" data-tour="simulation-playback">
            {runError && (
              <div role="alert" className="mb-3 rounded-lg border border-[#F3D3D3] bg-venflo-red-tint p-3 text-xs text-venflo-red leading-relaxed">
                <p>{runError}</p>
                <Link to={`/planner/projects/${id}/editor`} className="inline-block mt-2 font-semibold underline">Review floor plan</Link>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Playback</span>
                {run && <span className="rounded-full bg-venflo-navy-tint px-2 py-0.5 text-[10.5px] font-semibold text-venflo-blue">{run.phase}</span>}
                <span
                  data-testid="simulation-crowd-count"
                  className="inline-flex items-center gap-1.5 rounded-full border border-venflo-border bg-venflo-bg/70 px-2.5 py-0.5 text-[11px] font-semibold text-venflo-text"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${run?.stale ? 'bg-venflo-accent' : 'bg-venflo-green'}`} />
                  {run?.stale ? (
                    <>Playback paused · {run?.agentCount ?? 0} occupants simulated</>
                  ) : !run && previewFrame ? (
                    <>{activeDots} settled from Arrival &amp; Settling · ready for Evacuation</>
                  ) : (
                    <>
                      {activeDots} {run && stepIndex === 0 ? 'people prepared' : 'in room'}
                      {snapshot ? <> · <b>{snapshot.active}</b> walking · {snapshot.seated ?? 0} seated</> : null}
                      · {run?.agentCount ?? 0} occupants simulated
                    </>
                  )}
                </span>
              </div>
              <div className="text-[13px] font-bold tabular-nums text-venflo-blue">{formatSimTime(simSeconds)} <span className="text-venflo-text-soft font-semibold">/ {formatSimTime(runSeconds)}</span></div>
            </div>
            {run?.stale && (
              <Alert variant="warning" className="mb-2.5">
                Layout changed. Run a new simulation to update playback.
              </Alert>
            )}
            {arrivalPeriodChanged && (
              <Alert variant="warning" className="mb-2.5">
                Arrival period changed. Run Simulation again to update this playback.
              </Alert>
            )}
            <p className="text-[11px] text-venflo-text-soft mb-2.5">
              {run
                ? (
                  <>
                    Recorded run of the <b className="text-venflo-text">{run.phase}</b> phase — {formatSimTime(runSeconds)} of simulated time.
                    {run.phase === 'Arrival & Settling' && recordedArrivalWindow != null && <> Arrivals were scheduled across {formatSimTime(Number(recordedArrivalWindow))}.</>}
                    {!run.stale && stepIndex === 0 && (
                      <span className="ml-1 font-medium text-venflo-text">
                        {timesteps?.preview_kind === 'arrival-staging'
                          ? 'People staged at the entrance — press Play to start arrivals.'
                          : 'People are placed — press Play to start the recording.'}
                      </span>
                    )}
                  </>
                )
                : 'Configure the scenario and click Run Simulation to record a playback.'}
            </p>
            <div className="relative h-[18px]">
              <div className="absolute top-[7px] left-0 right-0 h-1.5 bg-venflo-border rounded-full" />
              <div className="absolute top-[7px] left-0 h-1.5 bg-venflo-blue rounded-full" style={{ width: `${runSeconds ? (simSeconds / runSeconds) * 100 : 0}%` }} />
              <input
                aria-label="Playback position" disabled={!run || isRunning}
                type="range" min="0" max={runSeconds || 1} step="any"
                value={Math.min(simSeconds, runSeconds || 1)}
                onChange={(e) => {
                  const seconds = Number(e.target.value);
                  const target = playbackStepAtTime(frameTimes, seconds);
                  simulationDebug('playback.seek', { runId: preparedRunId, from: stepIndex, to: target, seconds });
                  setPlaying(false);
                  setStepIndex(target);
                  setPlayheadSeconds(seconds);
                }}
                className="absolute top-0 left-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            {/* Transport controls & Playback Rate in one clean bar */}
            <div className="mt-3 pt-3 border-t border-venflo-border flex flex-wrap items-center justify-between gap-3" data-tour="simulation-transport">
              <div className="flex items-center gap-2">
                <button disabled={!run || isRunning} onClick={() => { simulationDebug('playback.reset', { runId: preparedRunId, from: stepIndex }); setPlaying(false); setStepIndex(0); setPlayheadSeconds(null); }} className="w-9 h-9 rounded-lg border border-venflo-border bg-white flex items-center justify-center cursor-pointer text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-40 disabled:cursor-not-allowed" title="Reset">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M4 12a8 8 0 118 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/><path d="M4 6v6h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </button>
                <button
                  onClick={() => { simulationDebug(playing ? 'playback.pause' : 'playback.play', { runId: preparedRunId,
                    stepIndex, totalFrames, playbackRate, simulationSeconds: simSeconds });
                    if (stepIndex >= totalFrames) { setStepIndex(0); setPlayheadSeconds(null); } setPlaying(!playing); }}
                  disabled={!timesteps?.frames?.length || isRunning}
                  className="w-10 h-10 rounded-full bg-venflo-blue border-none text-white flex items-center justify-center cursor-pointer hover:bg-venflo-blue-light disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue"
                  title={playing ? 'Pause' : 'Play'}
                >
                  {playing ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><path d="M5 4l14 8-14 8V4z" /></svg>
                  )}
                </button>
                <button disabled={!run || isRunning} onClick={() => { simulationDebug('playback.skip-to-end', { runId: preparedRunId, from: stepIndex, to: totalFrames }); setPlaying(false); setStepIndex(totalFrames); setPlayheadSeconds(null); }} className="w-9 h-9 rounded-lg border border-venflo-border bg-white flex items-center justify-center cursor-pointer text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-40 disabled:cursor-not-allowed" title="Skip to end">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M5 5l10 7-10 7V5z" fill="currentColor"/><rect x="17" y="5" width="2.4" height="14" fill="currentColor"/></svg>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase" title="How fast the recording is replayed. Does not change the simulation.">Speed</label>
                <div className="flex border border-venflo-border rounded-lg overflow-hidden">
                  {['0.5x', '1x', '2x', '4x'].map((s) => (
                    <button key={s} onClick={() => { simulationDebug('playback.rate-changed', { from: playbackRate, to: s, stepIndex }); setPlaybackRate(s); }}
                      className={`px-2.5 py-1.5 text-[11px] font-bold cursor-pointer border-r border-venflo-border last:border-r-0 ${playbackRate === s ? 'bg-venflo-blue text-white' : 'text-venflo-text-soft hover:bg-[#F7F8FC]'}`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {run && <ArrivalOutcome counts={run.arrival} />}
            {caveats.length > 0 && (
              <ul className="mt-2.5 pt-2.5 border-t border-venflo-border text-[10.5px] text-venflo-text-soft leading-relaxed list-disc pl-4">
                {caveats.map((c) => <li key={c}>{c}</li>)}
              </ul>
            )}
          </div>
        </div>

        {/* RIGHT: EVENT CONFIG PANEL (340px, sticky so scrolling to Playback never leaves an empty column) */}
        <div className="w-full xl:w-[340px] xl:min-w-[340px] xl:sticky xl:top-4 xl:max-h-[calc(100vh-32px)] bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden" data-tour="simulation-setup">
          <div className="px-4 py-3 border-b border-venflo-border flex items-center justify-between gap-2 shrink-0">
            <div className="text-[13px] font-bold text-venflo-text truncate">Event Config</div>
            {currentScenario && (
              <span className="shrink-0 rounded-full bg-venflo-navy-tint px-2.5 py-0.5 text-[10.5px] font-semibold text-venflo-blue truncate max-w-[170px]">
                {currentScenario.name}
              </span>
            )}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <fieldset disabled={isRunning} className="p-3.5 min-w-0 space-y-3">
            <SimulationReadiness readiness={readiness} projectId={id} checking={checkingLayout} onRecheck={recheckLayout} />
            <SimulationAssetEffects effects={cap?.asset_effects} scenario={currentScenario?.name} overriddenZones={new Set()} />
            {isFree && (
              <div className="bg-venflo-navy-tint border border-venflo-blue/20 rounded-xl p-3 text-[11.5px] leading-relaxed">
                <div className="font-bold text-venflo-blue mb-1">🔒 Premium feature</div>
                <div className="text-venflo-text-soft">
                  Crowd simulation and heatmaps are Premium-only. Upgrade to run live crowd trials.
                </div>
              </div>
            )}
            {currentScenario ? (
              <>
                <div className="rounded-xl border border-venflo-border bg-venflo-bg/50 p-3 space-y-3">
                  <p className="text-[11px] text-venflo-text-soft leading-relaxed">{currentScenario.note}</p>

                  <div className="pt-2.5 border-t border-venflo-border/70" data-tour="simulation-population">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label htmlFor="sim-population" className="text-[11px] font-bold text-venflo-text">People in this run</label>
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-venflo-text-soft">
                        {cap?.occupancy != null && peopleCount !== String(cap.occupancy) && !isFree ? (
                          <button
                            type="button"
                            onClick={() => changePopulation(String(cap.occupancy))}
                            className="text-venflo-blue hover:underline cursor-pointer"
                          >
                            Use est. ({cap.occupancy})
                          </button>
                        ) : (
                          <span>Est. {cap?.occupancy ?? '—'}</span>
                        )}
                        <span>·</span>
                        <span>
                          Max {cap?.max_simulated_people || 600}
                          {cap?.venue_max_capacity != null && cap.venue_max_capacity < (cap.solver_max_simulated_people || 600)
                            ? ' (venue limit)'
                            : ''}
                        </span>
                      </div>
                    </div>
                    <input id="sim-population" type="number" min="1" max={cap?.max_simulated_people || 600} step="1"
                      value={peopleCount} onChange={(e) => changePopulation(e.target.value)}
                      disabled={isFree}
                      className="w-full border border-venflo-border rounded-lg bg-white px-2.5 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-venflo-blue" />
                  </div>

                  {scenarioName === 'Arrival & Settling' && (() => {
                    const checkinCount = infoKeys.reduce((sum, k) => sum + (k.count || 0), 0);
                    const arrivalMinNum = validMinutes(arrivalMinutes) ? Number(arrivalMinutes) : null;
                    const totalHorizonMin = arrivalMinNum != null ? Math.min(30, arrivalMinNum + 5) : null;
                    const arrivalPct = totalHorizonMin ? Math.round((arrivalMinNum / totalHorizonMin) * 100) : 67;
                    const checkinService = Number(infoKeys[0]?.service_s) || 10;
                    const registrationCapacity = checkinCount && arrivalMinNum != null
                      ? Math.floor(checkinCount * (arrivalMinNum * 60) / checkinService) : null;
                    return (
                      <div className="pt-2.5 border-t border-venflo-border/70 space-y-2.5">
                        <div className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                          checkinCount > 0
                            ? 'border-venflo-blue/20 bg-venflo-navy-tint/60 text-venflo-text'
                            : 'border-venflo-border bg-white text-venflo-text-soft'
                        }`}>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${checkinCount > 0 ? 'bg-venflo-blue' : 'bg-venflo-text-soft/60'}`} />
                            <span className="font-semibold truncate">
                              {checkinCount > 0 ? `Check-in queue · ${checkinCount} desk${checkinCount > 1 ? 's' : ''}` : 'Direct entry · No check-in desk'}
                            </span>
                          </div>
                          {checkinCount === 0 && (
                            <Link to={`/planner/projects/${id}/editor`} className="shrink-0 text-[10.5px] font-semibold text-venflo-blue hover:underline">
                              Add desk
                            </Link>
                          )}
                        </div>

                        {registrationCapacity != null && validPopulation
                          && population > registrationCapacity && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[10.5px] leading-snug text-amber-950">
                            Registration capacity: {checkinCount} desk{checkinCount === 1 ? '' : 's'} ×
                            one guest every {checkinService}s serves about {registrationCapacity} guests in {arrivalMinNum} min.
                            {' '}{population - registrationCapacity} may still be queueing or waiting to enter.
                            Add desks or lengthen the arrival period.
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="sim-arrival" className="block text-[11px] font-bold text-venflo-text">Arrival period (minutes)</label>
                            <div className="flex items-center gap-1">
                              {['5', '10', '15', '20'].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  disabled={isFree}
                                  onClick={() => setArrivalMinutes(preset)}
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                    String(arrivalMinutes) === preset
                                      ? 'border-venflo-blue bg-venflo-navy-tint text-venflo-blue'
                                      : 'border-venflo-border bg-white text-venflo-text-soft hover:bg-venflo-bg hover:text-venflo-text'
                                  }`}
                                >
                                  {preset}m
                                </button>
                              ))}
                            </div>
                          </div>
                          <input id="sim-arrival" type="number" min="1" max="25" step="1" value={arrivalMinutes}
                            onChange={(e) => setArrivalMinutes(e.target.value)} disabled={isFree}
                            className="w-full border border-venflo-border rounded-lg bg-white px-2.5 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-venflo-blue" />
                        </div>

                        <div className="rounded-lg border border-venflo-border/80 bg-white px-2.5 py-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="font-semibold text-venflo-text-soft">Run timeline</span>
                            <span className="font-bold tabular-nums text-venflo-text">
                              {totalHorizonMin != null ? `${formatSimTime(totalHorizonMin * 60)} max` : 'Set 1–25 min'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-venflo-bg overflow-hidden flex">
                            <div className="bg-venflo-blue transition-all duration-200" style={{ width: `${arrivalMinNum != null ? arrivalPct : 0}%` }} />
                            <div className="bg-venflo-accent/70 flex-1" />
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-venflo-text-soft">
                            <span>{arrivalMinNum != null ? `${arrivalMinNum}m staggered entry` : 'Entry window'}</span>
                            <span>+5m settle buffer</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {scenarioName === 'Evacuation' && (
                    <div className="pt-2.5 border-t border-venflo-border/70 space-y-1.5">
                      <p className="text-[11px] font-semibold text-venflo-text">All {population || 0} people are instructed to leave.</p>
                      <label htmlFor="sim-delay" className="block text-[11px] font-bold text-venflo-text">Pre-movement delay (seconds)</label>
                      <input id="sim-delay" type="number" min="0" max="900" step="1" value={preMovementSeconds}
                        onChange={(e) => setPreMovementSeconds(e.target.value)} disabled={isFree}
                        className="w-full border border-venflo-border rounded-lg bg-white px-2.5 py-2 text-xs focus-visible:outline-2 focus-visible:outline-venflo-blue" />
                      <p className="text-[10.5px] text-venflo-text-soft">Zero starts movement immediately. Does not model alarm or smoke.</p>
                      {arrivalPositions?.length ? (
                        <p className="text-[10.5px] font-medium text-venflo-blue">
                          Using {Math.min(population || arrivalPositions.length, arrivalPositions.length)} placed positions from Arrival &amp; Settling.
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-venflo-blue/15 bg-venflo-navy-tint/70 p-3 text-[10.5px] text-venflo-text-soft space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-venflo-text">Preflight</span>
                    <span className={`font-semibold ${readiness?.ready === false ? 'text-amber-700' : 'text-venflo-green'}`}>
                      {readiness?.ready === false ? 'Needs attention' : 'Ready'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Crowd</span>
                    <span className="font-semibold text-venflo-text">{validPopulation ? `${population} people` : `1–${cap?.max_simulated_people || 600}`}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Speed / Horizon</span>
                    <span className="font-semibold text-venflo-text">
                      {walkingSpeedMps} m/s · {scenarioName === 'Arrival & Settling' && validMinutes(arrivalMinutes)
                        ? formatSimTime(Math.min(30, Number(arrivalMinutes) + 5) * 60)
                        : '30 min max'}
                    </span>
                  </div>
                </div>
              </>
            ) : capError ? (
              <div className="rounded-lg border border-venflo-red/30 bg-venflo-red-tint/45 px-3 py-2.5 text-[11.5px] text-venflo-text space-y-2">
                <p className="font-semibold text-venflo-red">{capError}</p>
                <button
                  type="button"
                  onClick={() => dispatch(fetchCapabilitiesAsync(Number(id)))}
                  className="rounded-md border border-venflo-border bg-white px-2.5 py-1 text-[11px] font-semibold text-venflo-text hover:bg-venflo-bg"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-venflo-navy-tint text-[11.5px] text-venflo-text-soft leading-relaxed">
                {!isFree && (
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-venflo-blue/25 border-t-venflo-blue motion-safe:animate-spin" aria-hidden="true" />
                )}
                <span>{isFree ? 'Scenario setup is part of Premium.' : 'Loading scenario options…'}</span>
              </div>
            )}

            <SimulationCalibration value={calibration} onChange={setCalibration} walkingSpeed={walkingSpeedMps}
              onSpeedChange={(e) => setWalkingSpeedMps(e.target.value)} disabled={isFree} />
            </fieldset>
          </div>
          <div className="shrink-0 px-4 py-3.5 border-t border-venflo-border bg-white flex flex-col gap-2">
            {configMessage && (
              <p id="simulation-config-message" className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[11px] leading-snug text-amber-950">
                {configMessage}
              </p>
            )}
            <button type="button" onClick={requestRun} data-tour="simulation-run"
              disabled={isFree || !currentScenario || !configValid || isRunning || layoutBlocked || checkingLayout}
              aria-describedby={[configMessage && 'simulation-config-message', readiness && 'simulation-readiness'].filter(Boolean).join(' ') || undefined}
              className="w-full rounded-xl bg-venflo-blue border border-venflo-blue py-3 text-[13px] font-bold text-white flex items-center justify-center gap-2 shadow-sm hover:bg-venflo-blue-light cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue transition-colors">
              {isRunning ? (
                <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" aria-hidden="true" />
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4l14 8-14 8V4z" /></svg>
              )}
              {isFree ? 'Run Simulation (Premium)' : isRunning ? 'Preparing simulation…' : 'Run Simulation'}
            </button>
            {isRunning && job?.id && (
              <button
                type="button"
                onClick={cancelRun}
                disabled={cancelling || job.status === 'cancelling' || job.status === 'saving' || job.status === 'completed'}
                className="w-full rounded-lg border border-[#F3D3D3] bg-venflo-red-tint py-2 text-[12px] font-bold text-venflo-red cursor-pointer hover:bg-[#FADEDE] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {cancelling || job.status === 'cancelling' ? 'Stopping simulation…' : 'Stop simulation'}
              </button>
            )}
            <button disabled={isRunning || !run} onClick={clearCrowd} data-tour="simulation-clear" className="w-full bg-venflo-red-tint border border-[#F3D3D3] rounded-lg py-2 text-[12px] font-bold text-venflo-red cursor-pointer flex items-center justify-center gap-[7px] hover:bg-[#FADEDE] disabled:opacity-40 disabled:cursor-not-allowed">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
              Clear Active Crowd
            </button>
          </div>
        </div>
      </div>

      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/35"
          role="dialog"
          aria-modal="true"
          aria-label="Run History"
          onClick={(e) => { if (e.target === e.currentTarget) setHistoryOpen(false); }}
        >
          <div className="h-full w-full max-w-md bg-white border-l border-venflo-border shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-venflo-border flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-bold text-venflo-text">Run History</h2>
                <p className="text-[11px] text-venflo-text-soft mt-0.5">
                  {projectRuns.length === 0
                    ? 'No saved simulations yet'
                    : `${projectRuns.length} saved run${projectRuns.length === 1 ? '' : 's'} synced to your account`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Run History"
                onClick={() => setHistoryOpen(false)}
                className="w-8 h-8 rounded-lg border border-venflo-border bg-white flex items-center justify-center text-venflo-text-soft hover:bg-venflo-bg cursor-pointer"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-venflo-border flex items-center gap-1.5 flex-wrap bg-venflo-bg/40">
              {[
                { key: 'all', label: 'All' },
                { key: 'Arrival & Settling', label: 'Arrival & Settling' },
                { key: 'Evacuation', label: 'Evacuation' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setHistoryFilter(tab.key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                    historyFilter === tab.key
                      ? 'bg-venflo-blue text-white'
                      : 'bg-white border border-venflo-border text-venflo-text-soft hover:text-venflo-text'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {filteredHistoryRuns.length === 0 ? (
                <div className="rounded-xl border border-dashed border-venflo-border p-6 text-center text-xs text-venflo-text-soft leading-relaxed">
                  No saved simulation runs match this filter. Configure a scenario and click <b>Run Simulation</b> to save one.
                </div>
              ) : filteredHistoryRuns.map((item) => {
                const isViewing = String(item.Sim_ID) === String(preparedRunId);
                const isBusy = loadingRunId === item.Sim_ID || deletingRunId === item.Sim_ID;
                const confirmingDelete = String(confirmDeleteRunId) === String(item.Sim_ID);
                const canon = canonicalScenario(item.Sim_EventPhase);
                const canRerun = Boolean(canon && scenarios.some((s) => s.name === canon));
                return (
                  <div
                    key={item.Sim_ID}
                    className={`rounded-xl border p-3 transition-colors ${
                      isViewing
                        ? 'border-venflo-blue bg-venflo-navy-tint/50'
                        : 'border-venflo-border bg-white hover:border-venflo-blue/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[12.5px] font-bold text-venflo-text truncate">{item.Sim_EventPhase}</span>
                          {isViewing && (
                            <span className="rounded-full bg-venflo-blue px-2 py-0.5 text-[9.5px] font-bold text-white">
                              Viewing
                            </span>
                          )}
                          {!canRerun && (
                            <span className="rounded-full bg-venflo-bg px-2 py-0.5 text-[9.5px] font-semibold text-venflo-text-soft border border-venflo-border">
                              Legacy
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-venflo-text-soft mt-0.5">
                          {formatRunTimestamp(item.Sim_RunAt)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy || isRunning}
                        aria-label={`Delete ${item.Sim_EventPhase} run`}
                        onClick={() => setConfirmDeleteRunId(confirmingDelete ? null : item.Sim_ID)}
                        className="w-7 h-7 rounded-lg border border-transparent text-venflo-text-soft hover:border-[#F3D3D3] hover:bg-venflo-red-tint hover:text-venflo-red flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
                        title="Delete run"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    </div>
                    {confirmingDelete ? (
                      <div className="mt-2.5 rounded-lg border border-[#F3D3D3] bg-venflo-red-tint/60 p-2.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-venflo-red">Delete this saved run?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteRunId(null)}
                            className="rounded-md border border-venflo-border bg-white px-2.5 py-1 text-[11px] font-semibold text-venflo-text hover:bg-venflo-bg cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => deleteHistoryRun(item)}
                            className="rounded-md bg-venflo-red border border-venflo-red px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
                          >
                            {deletingRunId === item.Sim_ID ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy || isRunning}
                          onClick={() => loadHistoryRun(item)}
                          className="flex-1 rounded-lg bg-venflo-blue text-white px-3 py-1.5 text-[11.5px] font-semibold hover:bg-venflo-blue-light cursor-pointer disabled:opacity-50"
                        >
                          {loadingRunId === item.Sim_ID ? 'Loading…' : isViewing ? 'Reload Playback' : 'View / Play'}
                        </button>
                        {canRerun && (
                          <button
                            type="button"
                            disabled={isBusy || isRunning}
                            onClick={() => rerunHistoryRun(item)}
                            className="rounded-lg border border-venflo-border bg-white px-3 py-1.5 text-[11.5px] font-semibold text-venflo-text hover:bg-venflo-bg cursor-pointer disabled:opacity-50"
                          >
                            Re-run
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {confirmRerunOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-rerun-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-venflo-border bg-white p-5 shadow-xl">
            <h2 id="confirm-rerun-title" className="text-[15px] font-bold text-venflo-text">
              Run simulation again?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-venflo-text-soft">
              A simulation has already been run. Running it again will replace the current playback and start a new simulation run.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRerunOpen(false)}
                className="rounded-lg border border-venflo-border bg-white px-3.5 py-2 text-xs font-semibold text-venflo-text hover:bg-venflo-bg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmRerunOpen(false);
                  handleRun();
                }}
                className="rounded-lg bg-venflo-blue border border-venflo-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-venflo-blue-light cursor-pointer"
              >
                Run Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
