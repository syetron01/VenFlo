import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Stage, Layer, Group, Text, Circle, Shape, Rect } from 'react-konva';
import SimulationReadiness from '../flow/SimulationReadiness';
import SimulationAssetEffects from '../flow/SimulationAssetEffects';
import SimulationRunLoading from '../flow/SimulationRunLoading';
import SimulationCalibration from './SimulationCalibration';
import RunReliability from '../flow/RunReliability';
import ArrivalOutcome from '../flow/ArrivalOutcome';
import { DEFAULT_CALIBRATION, calibrationError, calibrationRequest } from './simulationSettings';
import AssetFootprint from '../canvas/AssetFootprint';
import BlueprintVenue from '../canvas/BlueprintVenue';
import { fetchPlacementsAsync } from '../../store/projectSlice';
import {
  createRunAsync, fetchCapabilitiesAsync, cancelRunAsync, jobStatusUpdated, ACTIVE_JOB_STATUSES,
} from '../../store/simulationSlice';
import { simulationApi } from '../../api/endpoints';
import { fetchNotifications } from '../../store/notificationSlice';
import { resolveVenueGeometry } from '../../utils/venueGeometry';
import { runCaveats } from '../../utils/runCaveats';
import { setSimulationRecording, simulationDebug, startSimulationDebug, summarizeRecording } from './simulationDebug';
import { playbackFrameCount, playbackStepAtTime } from './playbackTimeline';
import { resizePopulation } from './populationCounts';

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

const ZONE_MARKER_COLORS = {
  food: '#E0A82E',
  booth: '#1E8E5A',
  stage: '#1A2B6D',
  comfort: '#1A2B6D',
  exit: '#D33B3B',
  checkin: '#1A2B6D',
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
  const { runs, analytics, capabilities, jobs } = useSelector((state) => state.simulation);
  const job = jobs?.[id];

  const isFree = currentUser?.User_Tier === 'free';
  const project = projects.find((p) => String(p.Proj_ID) === String(id));

  const [scenarioName, setScenarioName] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState('1x');
  const [peopleCount, setPeopleCount] = useState('');
  const populationEdited = useRef(false);
  const populationDraft = useRef(null);
  const [activityCounts, setActivityCounts] = useState({ food: 0, booth: 0, stage: 0 });
  const [departingCount, setDepartingCount] = useState('');
  const [arrivalMinutes, setArrivalMinutes] = useState('');
  const [departureMinutes, setDepartureMinutes] = useState('');
  const [preMovementSeconds, setPreMovementSeconds] = useState('0');
  const [walkingSpeedMps, setWalkingSpeedMps] = useState('1.3');
  const [calibration, setCalibration] = useState(DEFAULT_CALIBRATION);
  const [stepIndex, setStepIndex] = useState(0);
  const [playheadSeconds, setPlayheadSeconds] = useState(null);
  const [toast, setToast] = useState('');
  const [runError, setRunError] = useState('');
  const [checkingLayout, setCheckingLayout] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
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
  const activityKeys = useMemo(() => (cap?.activity_groups || []).filter((group) =>
    capKeys.some((k) => k.key === group.key && k.available)), [cap, capKeys]);
  const configuredActivityCounts = Object.fromEntries(activityKeys.map((k) => [k.key, Number(activityCounts[k.key] || 0)]));
  const population = Number(peopleCount);
  const activityTotal = Object.values(configuredActivityCounts).reduce((sum, value) => sum + value, 0);
  const validPopulation = Number.isInteger(population) && population > 0 && population <= (cap?.max_simulated_people || 600);
  const validSpeed = Number(walkingSpeedMps) >= 0.3 && Number(walkingSpeedMps) <= 2.2;
  const validMinutes = (value, allowZero = false) => Number.isFinite(Number(value))
    && value !== '' && Number(value) >= (allowZero ? 0 : 1) && Number(value) <= 25;
  const calibrationMessage = calibrationError(calibration);
  const configValid = validPopulation && validSpeed && !calibrationMessage && (
    scenarioName === 'Arrival & Settling' ? validMinutes(arrivalMinutes) :
      scenarioName === 'Circulation & Activity' ? activityTotal <= population
        && activityKeys.every((k) => activityCounts[k.key] !== '' && Number.isInteger(Number(activityCounts[k.key])) && Number(activityCounts[k.key]) >= 0) :
        scenarioName === 'Disperse' ? Number.isInteger(Number(departingCount))
          && departingCount !== '' && Number(departingCount) >= 0
          && Number(departingCount) <= population && validMinutes(departureMinutes, true) :
          scenarioName === 'Evacuation' ? preMovementSeconds !== ''
            && Number.isInteger(Number(preMovementSeconds))
            && Number(preMovementSeconds) >= 0 && Number(preMovementSeconds) <= 900 : false
  );
  const configMessage = !currentScenario ? 'Choose a scenario to prepare a simulation.'
    : !validPopulation ? `Enter a whole population between 1 and ${cap?.max_simulated_people || 600}.`
      : !validSpeed ? 'Set a walking speed between 0.3 and 2.2 m/s.'
        : calibrationMessage ? calibrationMessage
        : !configValid ? scenarioName === 'Arrival & Settling' ? 'Enter an arrival period from 1 to 25 minutes.'
          : scenarioName === 'Disperse' ? 'Enter the number leaving and a departure period from 0 to 25 minutes.'
            : scenarioName === 'Evacuation' ? 'Enter a whole pre-movement delay from 0 to 900 seconds.'
              : 'Visitor counts must be whole people and cannot exceed the population.'
          : scenarioName === 'Circulation & Activity' && activityTotal === 0
            ? activityKeys.length === 0
              ? 'No destination assets are configured in this layout. Add a service point, browsing stop or gathering point, or choose another scenario to simulate movement.'
              : 'No visitors assigned. Enter visitors for a placed asset group to simulate movement.' : '';

  const activityCountsKey = JSON.stringify(configuredActivityCounts);
  useEffect(() => {
    simulationDebug('setup.changed', { scenario: scenarioName, population: peopleCount,
      activityCounts: JSON.parse(activityCountsKey), arrivalMinutes, departureMinutes,
      departingCount, preMovementSeconds, walkingSpeedMps, configValid,
      layoutReady: readiness?.ready ?? null, layoutBlockers: readiness?.blockers || [],
      availableGroups: activityKeys.map((group) => ({ key: group.key, label: group.label,
        assets: group.assets.map((asset) => ({ id: asset.id, name: asset.name })) })) });
  }, [scenarioName, peopleCount, activityCountsKey, arrivalMinutes, departureMinutes,
    departingCount, preMovementSeconds, walkingSpeedMps, configValid, readiness, cap, activityKeys]);

  useEffect(() => {
    if (cap?.occupancy != null && peopleCount === '' && !populationEdited.current) {
      setPeopleCount(String(cap.occupancy));
      setDepartingCount(String(cap.occupancy));
    }
  }, [cap?.occupancy, peopleCount]);

  const changePopulation = (value) => {
    populationEdited.current = true;
    const base = populationDraft.current ?? { peopleCount, activityCounts, departingCount };
    populationDraft.current = base;
    const resized = resizePopulation(base.peopleCount, value, base.activityCounts, base.departingCount);
    setActivityCounts(resized.counts);
    setDepartingCount(resized.departing);
    setPeopleCount(value);
  };

  const applyScenario = (value) => {
    const s = scenarios.find((sc) => sc.name === value);
    if (!s) return;
    setScenarioName(value);
    setActivityCounts({ food: 0, booth: 0, stage: 0 });
    setDepartingCount(peopleCount);
    setRunError('');
    setPreparedRunId(null);
    setPlaying(false);
    setStepIndex(0);
    setPlayheadSeconds(null);
  };

  /* Default the scenario (and its per-key slider defaults) once the capability
   * model arrives; the planner's later choice is kept. */
  useEffect(() => {
    if (!scenarios.length || scenarios.some((s) => s.name === scenarioName)) return;
    const preferred = scenarios.find((s) => s.name === 'Circulation & Activity') || scenarios[0];
    setScenarioName(preferred.name);
  }, [scenarios, scenarioName]);

  /* Each marker comes from the same resolved asset anchor used by the engine. */
  const capabilityAnchors = [];
  capKeys.forEach((k) => {
    const group = scenarioName === 'Circulation & Activity' ? activityKeys.find((g) => g.key === k.key) : null;
    if (scenarioName === 'Circulation & Activity' && !group) return;
    (k.anchors || []).forEach((point, idx) => {
      capabilityAnchors.push({ id: `${k.key}-${idx}`, key: k.key,
        label: group?.assets[idx]?.name || k.label, point, first: group ? true : idx === 0 });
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

  const totalW = bpWidth + 2.6;
  const totalH = bpHeight + 3.6;
  const scale = Math.min(
    Math.max((canvasSize.w - 40) / totalW, 1),
    Math.max((canvasSize.h - 40) / totalH, 1)
  );
  const offsetX = (canvasSize.w - totalW * scale) / 2 + 1.2 * scale;
  const offsetY = (canvasSize.h - totalH * scale) / 2 + 1.4 * scale;

  useEffect(() => {
    simulationDebug('canvas.measured', { widthPx: canvasSize.w, heightPx: canvasSize.h,
      venueWidthM: bpWidth, venueHeightM: bpHeight, scalePxPerM: scale, offsetX, offsetY });
    if (!canvasSize.w || !canvasSize.h) simulationDebug('canvas.not-visible', {
      message: 'Canvas has no measured size; crowd dots cannot be drawn yet.',
    }, 'warn');
  }, [canvasSize.w, canvasSize.h, bpWidth, bpHeight, scale, offsetX, offsetY]);

  /* Start with an empty crowd; Run explicitly prepares this page's recording. */
  useEffect(() => {
    if (id) {
      setPreparedRunId(null);
      setPlaying(false);
      setStepIndex(0);
      setPlayheadSeconds(null);
      dispatch(fetchPlacementsAsync(Number(id)));
      // The capability model is premium-gated server-side and every control it
      // feeds is locked for free users, so don't ask for it on the free tier.
      if (!isFree) dispatch(fetchCapabilitiesAsync(Number(id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isFree]);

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
    const startSeconds = playheadSeconds ?? (stepIndex ? frameTimes[stepIndex - 1] : 0);
    if (startSeconds >= duration) {
      simulationDebug('playback.finished', { runId: preparedRunId, stepIndex: frameTimes.length,
        frameCount: frameTimes.length, elapsedSimulationSeconds: duration });
      setPlaying(false);
      return undefined;
    }
    const startedAt = performance.now();
    const speed = SPEED_FACTORS[playbackRate] || 1;
    let lastFrame = stepIndex;
    const timer = setInterval(() => {
      const seconds = Math.min(duration, startSeconds + (performance.now() - startedAt) * speed / 1000);
      const nextFrame = playbackStepAtTime(frameTimes, seconds);
      if (nextFrame !== lastFrame) {
        if (nextFrame < 3 || nextFrame % 25 === 0 || seconds >= duration) {
          simulationDebug('playback.frame-advanced', { runId: preparedRunId, from: lastFrame,
            to: nextFrame, elapsedSimulationSeconds: seconds, visibility: document.visibilityState });
        }
        lastFrame = nextFrame;
        setStepIndex(nextFrame);
      }
      setPlayheadSeconds(seconds);
      if (seconds >= duration) {
        clearInterval(timer);
        simulationDebug('playback.finished', { runId: preparedRunId, stepIndex: frameTimes.length,
          frameCount: frameTimes.length, elapsedSimulationSeconds: duration });
        setPlaying(false);
      }
    }, 50);
    return () => clearInterval(timer);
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

  const handleRun = async ({ resumeJobId } = {}) => {
    if (runningRef.current || isFree || (!resumeJobId &&
        (!currentScenario || !configValid || layoutBlocked || checkingLayout))) return;
    runningRef.current = true;
    setSimulationRecording(null);
    simulationDebug('run.requested', { scenario: scenarioName, population,
      visitorCount: activityTotal, layoutReady: readiness?.ready ?? null,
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
    setToast('');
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
          Sim_ActivityCounts: scenarioName === 'Circulation & Activity' ? configuredActivityCounts : undefined,
          Sim_DepartingCount: scenarioName === 'Disperse' ? Number(departingCount) : undefined,
          Sim_ArrivalWindowS: scenarioName === 'Arrival & Settling' ? Number(arrivalMinutes) * 60 : undefined,
          Sim_DepartureWindowS: scenarioName === 'Disperse' ? Number(departureMinutes) * 60 : undefined,
          Sim_PreMovementDelayS: scenarioName === 'Evacuation' ? Number(preMovementSeconds) : undefined,
          Sim_DesiredSpeedMps: Number(walkingSpeedMps),
          Sim_SpawnPoints: [],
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
      if (res.data.phase === 'Circulation & Activity' && res.data.metrics?.participant_count === 0 &&
          res.data.metrics?.seated_static_count > 0 && !res.data.metrics?.spawn_failed_count) {
        simulationDebug('recording.no-participants', { stationaryPeople: res.data.metrics.seated_static_count,
          requestedPeople: res.data.metrics.requested_occupancy,
          message: 'No people were assigned to visit an asset group; this recording has no participant movement.' }, 'warn');
      } else if (recording.identicalFrames) {
        simulationDebug('recording.identical-frames', { frameCount: recording.frameCount,
          message: 'All recorded frames have the same coordinates; check the configured timing and outcome.' }, 'warn');
      }
      setPreparedRunId(res.data.run.Sim_ID);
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
      setToast(unreliable
        ? `Run ${quality.status}: ${quality.warnings.join(' ')}`
        : `Simulation ready — ${m.agent_count} people prepared. Press Play to watch.${rsetNote}`);
      setTimeout(() => setToast(''), unreliable ? 6000 : 3200);
      dispatch(fetchNotifications());
    } catch (err) {
      if (watcherRef.current !== watcher) return;
      if (err?.name === 'AbortError') return;
      // Redux's rejectWithValue unwraps the API's detail as a string. Keep
      // validation/layout errors visible until the planner can act on them.
      setRunError(typeof err === 'string' ? err : err?.message || 'Simulation failed. Please try again.');
      simulationDebug('run.failed', { error: typeof err === 'string' ? err : {
        name: err?.name, message: err?.message, stack: err?.stack } }, 'error');
      dispatch(fetchCapabilitiesAsync(Number(id)));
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
  };

  if (!project) return <div className="text-center py-12"><p className="text-venflo-text-soft">Project not found.</p></div>;

  /* ---- Playback frame + zone coloring ---- */
  const frame = !timesteps ? [] : stepIndex === 0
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
  const stationaryRun = run?.phase === 'Circulation & Activity' &&
    run.integrity?.participantCount === 0 && (run.integrity?.seatedStaticCount || 0) > 0 &&
    !run.integrity?.spawnFailedCount;
  const recordedArrivalWindow = run?.reproducibility?.config?.arrival_window_s;
  const arrivalPeriodChanged = run?.phase === 'Arrival & Settling' &&
    recordedArrivalWindow != null && Number(arrivalMinutes) * 60 !== Number(recordedArrivalWindow);

  const drawCrowd = (ctx) => {
    const drawKey = `${preparedRunId}:${stepIndex}:${canvasSize.w}:${canvasSize.h}`;
    if (drawnFrameRef.current !== drawKey && (stepIndex < 3 || stepIndex % 25 === 0 || stepIndex === totalFrames)) {
      drawnFrameRef.current = drawKey;
      simulationDebug('canvas.draw', { runId: preparedRunId, stepIndex, totalFrames,
        people: frame.length / 2, sampleCoordinatesM: frame.slice(0, 12),
        canvasWidthPx: canvasSize.w, canvasHeightPx: canvasSize.h, scalePxPerM: scale });
    }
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
          <Link to={`/planner/projects/${id}/flow-analytics`} className="bg-venflo-blue text-white border border-venflo-blue rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 hover:bg-venflo-blue-light">
            Continue to Heat Map
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6h8M6 2l4 4-4 4" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        </div>
      </div>

      {/* ===== EVENT BAR ===== */}
      <div className="bg-white border border-venflo-border rounded-xl px-4 py-2.5 flex items-center justify-between mb-3.5 flex-wrap gap-3.5">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex flex-col gap-[5px]">
            <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Scenario</label>
            <select value={scenarioName || ''} onChange={(e) => applyScenario(e.target.value)} disabled={scenarios.length === 0 || isRunning} className="border border-venflo-border rounded-lg px-2.5 py-2 text-[12.5px] text-venflo-text bg-white min-w-[230px] disabled:opacity-60">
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
          {isRunning ? 'Preparing' : playing ? 'Playing back' : run ? stepIndex > 0 ? 'Paused' : 'Ready to play' : 'Ready to prepare'}
        </div>
      </div>

      {/* ===== SIM BODY ===== */}
      <div className="flex flex-col xl:flex-row gap-3.5 items-stretch">
        {/* FLOOR PANEL (flex-1) */}
        <div className="flex-1 flex flex-col gap-3.5 min-w-0">
          {/* Canvas */}
          <div ref={canvasContainerRef} aria-label="Simulation canvas" aria-busy={isRunning} className="bg-white border border-venflo-border rounded-xl relative overflow-hidden flex-1" style={{ minHeight: '520px' }}>
            <div className="absolute inset-0" style={{
              backgroundImage: 'linear-gradient(rgba(26,43,109,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(26,43,109,0.07) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }} />
            <div className="absolute top-4 left-1/2 -translate-x-1/2 text-[11px] font-bold text-venflo-text-soft tracking-[0.04em] whitespace-nowrap">
              {project.Proj_VenueName || 'VENUE'} — CROWD PLAYBACK
            </div>

            {canvasSize.w > 0 && (
              <Stage width={canvasSize.w} height={canvasSize.h}>
                <Layer>
                  <Group x={offsetX} y={offsetY}>
                    <BlueprintVenue
                      width={bpWidth} height={bpHeight}
                      doors={bpDoors} windows={bpWindows}
                      columns={resolvedGeometry.columns}
                      partitions={resolvedGeometry.partitions}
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
                      return (
                        <Group key={p.AsstP_ID} x={p.AsstP_X * scale} y={p.AsstP_Y * scale} listening={false}>
                          {/* Rotation about the asset centre — the crowd engine
                              now routes around the same footprint. */}
                          <AssetFootprint asset={asset} width={w} height={h} rotation={p.AsstP_Rotation || 0}
                            label={p.AsstP_Label || asset.Asset_Name || ''}>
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
                    {/* Crowd dots — one Shape pass for 600 dots */}
                    {frame.length > 0 && (
                      <Shape listening={false} sceneFunc={drawCrowd} />
                    )}
                  </Group>
                </Layer>
              </Stage>
            )}

            {/* Crowd count */}
            <div data-testid="simulation-crowd-count" className="absolute bottom-3.5 left-3.5 bg-white border border-venflo-border rounded-lg shadow-[0_6px_18px_rgba(10,15,40,0.10)] px-3 py-2 flex items-center gap-2 text-[11.5px] font-bold text-venflo-text">
              <span className="w-2 h-2 rounded-full bg-venflo-green" />
              {activeDots} {run && stepIndex === 0 ? 'people prepared' : 'in room'}
              {snapshot ? <> · <b>{snapshot.active}</b> walking · {snapshot.seated ?? 0} seated</> : null}
              · {run?.agentCount ?? 0} occupants simulated
            </div>
            {run && stepIndex === 0 && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 rounded-lg bg-white/95 border border-venflo-border px-3 py-2 text-center text-xs text-venflo-text-soft">
                {timesteps?.preview_kind === 'arrival-staging'
                  ? 'People staged at the entrance. Press Play to start arrivals.'
                  : 'People are placed. Press Play to start the recording.'}
              </div>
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
          <div className="bg-white border border-venflo-border rounded-xl px-4 py-3.5">
            <button type="button" onClick={handleRun}
              disabled={isFree || !currentScenario || !configValid || isRunning || layoutBlocked || checkingLayout}
              aria-describedby={[configMessage && 'simulation-config-message', readiness && 'simulation-readiness'].filter(Boolean).join(' ') || undefined}
              className="mb-3 w-full rounded-xl bg-venflo-blue border border-venflo-blue py-3.5 text-sm font-bold text-white flex items-center justify-center gap-2 hover:bg-venflo-blue-light cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">
              {isRunning && <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" aria-hidden="true" />}
              {isFree ? 'Run Simulation (Premium)' : isRunning ? 'Preparing simulation…' : 'Run Simulation'}
            </button>
            {configMessage && <p id="simulation-config-message" className="mb-3 text-xs text-venflo-text-soft">{configMessage}</p>}
            {runError && (
              <div role="alert" className="mb-3 rounded-lg border border-[#F3D3D3] bg-venflo-red-tint p-3 text-xs text-venflo-red leading-relaxed">
                <p>{runError}</p>
                <Link to={`/planner/projects/${id}/editor`} className="inline-block mt-2 font-semibold underline">Review floor plan</Link>
              </div>
            )}
            <div className="flex items-center justify-between mb-1">
              <div className="text-[11px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase">Playback</div>
              <div className="text-[13px] font-bold text-venflo-blue">{formatSimTime(simSeconds)} <span className="text-venflo-text-soft font-semibold">/ {formatSimTime(runSeconds)}</span></div>
            </div>
            {run?.stale && <p role="status" className="mb-2 text-sm text-amber-700">Layout changed. Run a new simulation to update playback.</p>}
            {arrivalPeriodChanged && <p role="status" className="mb-2 text-xs font-semibold text-amber-700">Arrival period changed. Run Simulation again to update this playback.</p>}
            <p className="text-[10.5px] text-venflo-text-soft mb-2">
              {run
                ? <>Recorded run of the <b className="text-venflo-text">{run.phase}</b> phase — {formatSimTime(runSeconds)} of simulated time.{run.phase === 'Arrival & Settling' && recordedArrivalWindow != null && <> Arrivals were scheduled across {formatSimTime(Number(recordedArrivalWindow))}.</>} Each phase is simulated on its own; this bar is not an event-day agenda.</>
                : 'Run a phase to record a playback.'}
            </p>
            {stationaryRun && (
              <div role="status" className="mb-3 rounded-lg border border-venflo-accent/30 bg-venflo-accent-light px-3 py-2.5 text-xs leading-relaxed text-venflo-text">
                <p className="font-bold">No visitors were assigned in this run</p>
                <p className="mt-1">All {run.integrity.seatedStaticCount} people stayed at their seats or standing positions, so playback has no movement. {activityKeys.length
                  ? 'Enter a visitor count for a placed asset group and run again.'
                  : 'Add a destination asset with a service, browsing or gathering behavior, or choose another scenario to simulate movement.'}</p>
              </div>
            )}
            <div className="relative h-[18px]">
              <div className="absolute top-[8px] left-0 right-0 h-1 bg-venflo-border rounded" />
              <div className="absolute top-[8px] left-0 h-1 bg-venflo-blue rounded" style={{ width: `${runSeconds ? (simSeconds / runSeconds) * 100 : 0}%` }} />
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
            {run && <ArrivalOutcome counts={run.arrival} />}
            {run && <RunReliability analytics={run} />}
            {caveats.length > 0 && (
              <ul className="mt-2.5 pt-2.5 border-t border-venflo-border text-[10.5px] text-venflo-text-soft leading-relaxed list-disc pl-4">
                {caveats.map((c) => <li key={c}>{c}</li>)}
              </ul>
            )}
          {/* Playback bar */}
          <div className="mt-4 flex flex-col items-center justify-center gap-4 border-t border-venflo-border pt-4">
            <div className="flex items-center justify-center gap-3">
              <button disabled={!run || isRunning} onClick={() => { simulationDebug('playback.reset', { runId: preparedRunId, from: stepIndex }); setPlaying(false); setStepIndex(0); setPlayheadSeconds(null); }} className="w-11 h-11 rounded-xl border border-venflo-border bg-white flex items-center justify-center cursor-pointer text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-40 disabled:cursor-not-allowed" title="Reset">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 12a8 8 0 118 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/><path d="M4 6v6h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <button
                onClick={() => { simulationDebug(playing ? 'playback.pause' : 'playback.play', { runId: preparedRunId,
                  stepIndex, totalFrames, playbackRate, simulationSeconds: simSeconds, stationaryRun });
                  if (stepIndex >= totalFrames) { setStepIndex(0); setPlayheadSeconds(null); } setPlaying(!playing); }}
                disabled={!timesteps?.frames?.length || isRunning}
                className="w-14 h-14 rounded-full bg-venflo-blue border-none text-white flex items-center justify-center cursor-pointer hover:bg-venflo-blue-light disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue"
                title={playing ? 'Pause' : 'Play'}
              >
                {playing ? (
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="white"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
                ) : (
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="white"><path d="M5 4l14 8-14 8V4z" /></svg>
                )}
              </button>
              <button disabled={!run || isRunning} onClick={() => { simulationDebug('playback.skip-to-end', { runId: preparedRunId, from: stepIndex, to: totalFrames }); setPlaying(false); setStepIndex(totalFrames); setPlayheadSeconds(null); }} className="w-11 h-11 rounded-xl border border-venflo-border bg-white flex items-center justify-center cursor-pointer text-venflo-text hover:bg-[#F7F8FC] disabled:opacity-40 disabled:cursor-not-allowed" title="Skip to end">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M5 5l10 7-10 7V5z" fill="currentColor"/><rect x="17" y="5" width="2.4" height="14" fill="currentColor"/></svg>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[10.5px] font-bold text-venflo-text-soft tracking-[0.05em] uppercase" title="How fast the recording is replayed. Does not change the simulation.">Playback Rate</label>
              <div className="flex border border-venflo-border rounded-lg overflow-hidden">
                {['0.5x', '1x', '2x', '4x'].map((s) => (
                  <button key={s} onClick={() => { simulationDebug('playback.rate-changed', { from: playbackRate, to: s, stepIndex }); setPlaybackRate(s); }}
                    className={`px-3 py-[7px] text-[11.5px] font-bold cursor-pointer border-r border-venflo-border last:border-r-0 ${playbackRate === s ? 'bg-venflo-blue text-white' : 'text-venflo-text-soft'}`}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
          </div>
        </div>

        {/* RIGHT: EVENT CONFIG PANEL (312px) */}
        <div className="w-full xl:w-[312px] xl:min-w-[312px] bg-white border border-venflo-border rounded-xl flex flex-col overflow-hidden">
          <div className="px-4 py-3.5 border-b border-venflo-border flex items-center justify-between">
            <div className="text-[13px] font-bold text-venflo-text">Event Config{currentScenario ? ` — ${currentScenario.name}` : ''}</div>
          </div>
          <fieldset disabled={isRunning} className="p-4 overflow-y-auto flex-1 min-w-0">
            <SimulationReadiness readiness={readiness} projectId={id} checking={checkingLayout} onRecheck={recheckLayout} />
            <SimulationAssetEffects effects={cap?.asset_effects} scenario={currentScenario?.name} overriddenZones={new Set()} />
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
                <p className="text-[11px] text-venflo-text-soft leading-relaxed mb-3">{currentScenario.note}</p>
                <label htmlFor="sim-population" className="block text-[11px] font-bold text-venflo-text mb-1">People in this run</label>
                <input id="sim-population" type="number" min="1" max={cap?.max_simulated_people || 600} step="1"
                  value={peopleCount} onChange={(e) => changePopulation(e.target.value)}
                  onFocus={() => { populationDraft.current = { peopleCount, activityCounts, departingCount }; }}
                  onBlur={() => { populationDraft.current = null; }} disabled={isFree}
                  className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-xs mb-2" />
                <p className="text-[10.5px] text-venflo-text-soft mb-3">Project estimate: {cap?.occupancy ?? '—'} · Try any count from 1 to {cap?.max_simulated_people || 600}. Reducing this count also reduces activity totals that exceed it and the number leaving.</p>
                {scenarioName === 'Arrival & Settling' && (
                  <>
                    <label htmlFor="sim-arrival" className="block text-[11px] font-bold text-venflo-text mb-1">Arrival period (minutes)</label>
                    <input id="sim-arrival" type="number" min="1" max="25" step="1" value={arrivalMinutes}
                      onChange={(e) => setArrivalMinutes(e.target.value)} disabled={isFree}
                      className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-xs mb-2" />
                    <p className="text-[10.5px] text-venflo-text-soft mb-3">People enter throughout this period, then move toward check-in or seats. {validMinutes(arrivalMinutes) && population > 1 && `The last arrival is scheduled near ${formatSimTime(Number(arrivalMinutes) * 60)}. `}Run the simulation again after changing it; playback continues until the last recorded movement.</p>
                    {infoKeys.map((k) => <p key={k.key} className="text-[10.5px] text-venflo-text-soft mb-2">Check-in: {k.count} placed desk(s).</p>)}
                  </>
                )}
                {scenarioName === 'Circulation & Activity' && (
                  <>
                    <div className="text-[11px] font-bold text-venflo-text mb-2">Visitors to placed assets</div>
                    <p className="text-[10.5px] text-venflo-text-soft mb-2">Enter a visitor count for each group. Each person is assigned to one group.</p>
                    {activityKeys.map((k) => (
                      <div key={k.key} className="mb-3">
                        <label className="flex items-center justify-between gap-2 text-[11px] text-venflo-text">
                          <span className="font-semibold">{k.label}</span>
                          <input type="number" min="0" max={population} step="1" value={activityCounts[k.key]}
                            onChange={(e) => setActivityCounts((prev) => ({ ...prev, [k.key]: e.target.value }))}
                            disabled={isFree} className="w-20 border border-venflo-border rounded-lg px-2 py-1.5 text-xs" />
                        </label>
                        <p className="text-[10.5px] text-venflo-text-soft mt-1">{k.assets.map((asset) => asset.name).join(', ')}. {k.routing}</p>
                      </div>
                    ))}
                    {activityKeys.length === 0 && <p className="text-[10.5px] text-venflo-text-soft mb-2">No placed assets are configured as destinations for this scenario.</p>}
                    <p className="text-[10.5px] text-venflo-text-soft mb-3">{Math.max(0, population - activityTotal)} remain at their seats or standing positions.</p>
                  </>
                )}
                {scenarioName === 'Disperse' && (
                  <>
                    <label htmlFor="sim-departing" className="block text-[11px] font-bold text-venflo-text mb-1">People leaving</label>
                    <input id="sim-departing" type="number" min="0" max={population} step="1" value={departingCount}
                      onChange={(e) => setDepartingCount(e.target.value)} disabled={isFree}
                      className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-xs mb-2" />
                    <label htmlFor="sim-departure" className="block text-[11px] font-bold text-venflo-text mb-1">Departure period (minutes)</label>
                    <input id="sim-departure" type="number" min="0" max="25" step="1" value={departureMinutes}
                      onChange={(e) => setDepartureMinutes(e.target.value)} disabled={isFree}
                      className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-xs mb-2" />
                    <p className="text-[10.5px] text-venflo-text-soft mb-3">People begin leaving evenly over this period; zero means together.</p>
                  </>
                )}
                {scenarioName === 'Evacuation' && (
                  <>
                    <p className="text-[11px] text-venflo-text mb-2">All {population || 0} people are instructed to leave.</p>
                    <label htmlFor="sim-delay" className="block text-[11px] font-bold text-venflo-text mb-1">Assumed pre-movement delay (seconds)</label>
                    <input id="sim-delay" type="number" min="0" max="900" step="1" value={preMovementSeconds}
                      onChange={(e) => setPreMovementSeconds(e.target.value)} disabled={isFree}
                      className="w-full border border-venflo-border rounded-lg px-2.5 py-2 text-xs mb-2" />
                    <p className="text-[10.5px] text-venflo-text-soft mb-3">Zero starts movement immediately. This does not model detection, alarm, or smoke.</p>
                  </>
                )}
                <div className="rounded-lg bg-venflo-navy-tint p-3 text-[10.5px] text-venflo-text-soft leading-relaxed">
                  <b className="text-venflo-text">Preflight</b><br />
                  {validPopulation ? `${population} people` : `Enter 1–${cap?.max_simulated_people || 600} people`} · {readiness?.ready === false ? 'Layout needs attention' : 'Layout ready'}<br />
                  {scenarioName === 'Evacuation' ? 'All people leave; delay is assumed.' : scenarioName === 'Circulation & Activity' ? `${activityTotal} active; ${Math.max(0, population - activityTotal)} seated.` : 'Movement timing is an assumption.'}
                  <br />Walking speed: {walkingSpeedMps} m/s · Run limit: up to 30 minutes.
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-venflo-navy-tint text-[11.5px] text-venflo-text-soft leading-relaxed">
                {isFree ? 'Scenario setup is part of Premium.' : 'Loading scenario options…'}
              </div>
            )}

            <SimulationCalibration value={calibration} onChange={setCalibration} walkingSpeed={walkingSpeedMps}
              onSpeedChange={(e) => setWalkingSpeedMps(e.target.value)} disabled={isFree} />
          </fieldset>
          <div className="px-4 py-3.5 border-t border-venflo-border flex flex-col gap-2">
            <button disabled={isRunning || !run} onClick={clearCrowd} className="w-full bg-venflo-red-tint border border-[#F3D3D3] rounded-lg py-2.5 text-[12.5px] font-bold text-venflo-red cursor-pointer flex items-center justify-center gap-[7px] hover:bg-[#FADEDE] disabled:opacity-40 disabled:cursor-not-allowed">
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
