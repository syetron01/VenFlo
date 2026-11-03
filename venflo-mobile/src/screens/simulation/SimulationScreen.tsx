import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import Slider from '@react-native-community/slider';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAssets, fetchPlacements, fetchProject, fetchVenueTypes } from '../../store/projectSlice';
import { createRun, fetchAnalytics, fetchCapabilities, fetchRuns, resumeLatestRun } from '../../store/simulationSlice';
import { playbackFrameCount, playbackFrameTimes, playbackStepAtTime } from './playbackTimeline';
import { resizePopulation } from './populationCounts';
import FloorPlanCanvas, { type CanvasPlacement } from '../floorplan/FloorPlanCanvas';
import { useBlueprint } from '../floorplan/useBlueprint';
import { anchorCentresOf, buildCrowdPaths } from '../floorplan/crowd';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import FilterChips, { type ChipOption } from '../../components/FilterChips';
import IconButton from '../../components/IconButton';
import PremiumLock from '../../components/PremiumLock';
import PrimaryButton from '../../components/PrimaryButton';
import ProgressBar from '../../components/ProgressBar';
import ProjectShell from '../../components/ProjectShell';
import SectionHeader from '../../components/SectionHeader';
import SimulationReadinessNotice from '../../components/SimulationReadinessNotice';
import SimulationAssetEffects from '../../components/SimulationAssetEffects';
import { IconPause, IconPlay, IconRefresh } from '../../components/icons/Icons';
import { colors } from '../../theme/colors';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import type { SimulationConfig } from '../../api/types';

type Props = NativeStackScreenProps<ProjectStackParamList, 'Simulation'>;

interface AnchorMarker {
  id: string;
  key: string;
  label: string;
  point: [number, number];
  first: boolean;
}

/* Mirrors venflo-web/src/features/planner/Simulation.jsx — one scenario model
 * per project, served by the capabilities endpoint. */

const SPEED_OPTIONS: ChipOption<string>[] = [
  { value: '0.5', label: '0.5×' },
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
];

const PLAYBACK_FACTORS: Record<string, number> = { '0.5': 0.5, '1': 1, '2': 2 };

function formatSimClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function SimulationScreen({ route, navigation }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const { palette } = useTheme();
  const prefs = useDateTimePrefs();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject);
  const placements = useAppSelector((state) => state.projects.placements[projectId] || []);
  const assets = useAppSelector((state) => state.projects.assets);
  const runs = useAppSelector((state) => state.simulation.runsByProject[projectId] || []);
  const analyticsByRun = useAppSelector((state) => state.simulation.analyticsByRun);
  const capabilities = useAppSelector((state) => state.simulation.capabilitiesByProject[projectId]);
  const simStatus = useAppSelector((state) => state.simulation.createStatusByProject[projectId]);
  const simError = useAppSelector((state) => state.simulation.createErrorsByProject[projectId]);
  const job = useAppSelector((state) => state.simulation.jobsByProject[projectId]);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isPremium = currentUser?.User_Tier === 'premium';

  const [scenarioName, setScenarioName] = useState<string | null>(null);
  const [peopleCount, setPeopleCount] = useState('');
  const populationEdited = useRef(false);
  const populationDraft = useRef<{ peopleCount: string; activityCounts: Record<string, string>; departingCount: string } | null>(null);
  const [activityCounts, setActivityCounts] = useState<Record<string, string>>({ food: '0', booth: '0', stage: '0' });
  const [departingCount, setDepartingCount] = useState('');
  const [arrivalMinutes, setArrivalMinutes] = useState('');
  const [arrivalPeriodEdited, setArrivalPeriodEdited] = useState(false);
  const [departureMinutes, setDepartureMinutes] = useState('');
  const [preMovementSeconds, setPreMovementSeconds] = useState('0');
  const [walkingSpeedMps, setWalkingSpeedMps] = useState('1.3');
  // "Notify me when done": does not change the run, only whether the bell
  // gets an entry when it finishes.
  const [notifyOnComplete, setNotifyOnComplete] = useState(false);
  const [showCalibration, setShowCalibration] = useState(false);
  const [checkingLayout, setCheckingLayout] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playheadSeconds, setPlayheadSeconds] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState('1');
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const previousSimStatus = useRef(simStatus);

  const scenarios = useMemo(() => capabilities?.scenarios ?? [], [capabilities]);
  const currentScenario = scenarios.find((s) => s.name === scenarioName) ?? null;
  const readiness = currentScenario?.readiness;
  const layoutBlocked = readiness?.ready === false;
  const affectedAssets = new Set([...(readiness?.blockers ?? []), ...(readiness?.warnings ?? [])]
    .flatMap((issue) => issue.asset_ids).map(String));

  const capKeys = currentScenario?.keys ?? [];
  const infoKeys = capKeys.filter((k) => k.key === 'checkin');
  const activityKeys = (capabilities?.activity_groups ?? []).filter((group) =>
    capKeys.some((k) => k.key === group.key && k.available));
  const configuredActivityCounts = Object.fromEntries(activityKeys.map((k) => [k.key, Number(activityCounts[k.key] || 0)]));
  const population = Number(peopleCount);
  const activityTotal = Object.values(configuredActivityCounts).reduce((sum, value) => sum + value, 0);
  const validPopulation = Number.isInteger(population) && population > 0 && population <= (capabilities?.max_simulated_people || 600);
  const validSpeed = walkingSpeedMps !== '' && Number(walkingSpeedMps) >= 0.3 && Number(walkingSpeedMps) <= 2.2;
  const validMinutes = (value: string, allowZero = false) => value !== '' && Number.isInteger(Number(value))
    && Number(value) >= (allowZero ? 0 : 1) && Number(value) <= 25;
  const configValid = validPopulation && validSpeed && (
      scenarioName === 'Arrival & Settling' ? validMinutes(arrivalMinutes) :
        scenarioName === 'Circulation & Activity' ? activityTotal <= population
          && activityKeys.every((k) => activityCounts[k.key] !== '' && Number.isInteger(Number(activityCounts[k.key])) && Number(activityCounts[k.key]) >= 0) :
          scenarioName === 'Disperse' ? departingCount !== '' && Number.isInteger(Number(departingCount))
            && Number(departingCount) >= 0 && Number(departingCount) <= population && validMinutes(departureMinutes, true) :
            scenarioName === 'Evacuation' ? preMovementSeconds !== '' && Number.isInteger(Number(preMovementSeconds))
              && Number(preMovementSeconds) >= 0 && Number(preMovementSeconds) <= 900 : false
    );

  useEffect(() => {
    if (capabilities?.occupancy != null && peopleCount === '' && !populationEdited.current) {
      setPeopleCount(String(capabilities.occupancy));
      setDepartingCount(String(capabilities.occupancy));
    }
  }, [capabilities?.occupancy, peopleCount]);

  const changePopulation = (value: string) => {
    populationEdited.current = true;
    const base = populationDraft.current ?? { peopleCount, activityCounts, departingCount };
    populationDraft.current = base;
    const resized = resizePopulation(base.peopleCount, value, base.activityCounts, base.departingCount);
    setActivityCounts(resized.counts);
    setDepartingCount(resized.departing);
    setPeopleCount(value);
  };

  /* Slider/marker colours per activity, matching web's zone palette. */
  const keyColor = (key: string): string => {
    if (key === 'food') return colors.accent;
    if (key === 'booth') return colors.green;
    if (key === 'exit') return colors.red;
    return palette.blue;
  };

  useEffect(() => {
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
    if (isPremium) {
      dispatch(fetchRuns(projectId));
      // The capability model is premium-gated server-side and every control it
      // feeds is locked for free users, so don't ask for it on the free tier.
    }
  }, [dispatch, projectId, isPremium]);

  useFocusEffect(useCallback(() => {
    dispatch(fetchProject(projectId));
    dispatch(fetchPlacements(projectId));
    if (isPremium) {
      dispatch(fetchCapabilities(projectId));
      dispatch(resumeLatestRun(projectId));
    }
  }, [dispatch, projectId, isPremium]));

  /* Default the scenario (and its per-key slider defaults) once the capability
   * model arrives; the planner's later choice is kept. */
  useEffect(() => {
    if (!scenarios.length) return;
    if (scenarioName && scenarios.some((s) => s.name === scenarioName)) return;
    const preferred = scenarios.find((s) => s.name === 'Circulation & Activity') || scenarios[0];
    setScenarioName(preferred.name);
  }, [scenarios, scenarioName]);

  // Auto-select the newest run so playback is available on entry.
  useEffect(() => {
    if (selectedRunId != null || runs.length === 0) return;
    const latest = runs[0];
    setSelectedRunId(latest.Sim_ID);
    dispatch(fetchAnalytics({ runId: latest.Sim_ID, includeTimesteps: true }));
  }, [runs, selectedRunId, dispatch]);

  useEffect(() => {
    if (previousSimStatus.current === 'loading' && simStatus === 'succeeded' && runs[0]) {
      setSelectedRunId(runs[0].Sim_ID);
      dispatch(fetchAnalytics({ runId: runs[0].Sim_ID, includeTimesteps: true }));
    }
    previousSimStatus.current = simStatus;
  }, [simStatus, runs, dispatch]);

  const selectedAnalytics = selectedRunId != null ? analyticsByRun[selectedRunId] : undefined;
  const recordedArrivalWindow = selectedAnalytics?.reproducibility?.config?.arrival_window_s;
  useEffect(() => {
    if (selectedAnalytics?.phase === 'Arrival & Settling' && recordedArrivalWindow != null) {
      setArrivalMinutes(String(Number(recordedArrivalWindow) / 60));
      setArrivalPeriodEdited(false);
    }
  }, [selectedRunId, selectedAnalytics?.phase, recordedArrivalWindow]);
  const timesteps = selectedAnalytics?.stale ? null : selectedAnalytics?.timesteps ?? null;
  const frameCount = useMemo(() => playbackFrameCount(timesteps?.frames ?? []), [timesteps]);
  const frameTimes = useMemo(() => playbackFrameTimes(timesteps, frameCount), [timesteps, frameCount]);
  const runSeconds = frameTimes.at(-1) ?? 0;
  const simClock = playheadSeconds ?? (stepIndex > 0 ? frameTimes[stepIndex - 1] ?? 0 : 0);
  const arrivalPeriodChanged = arrivalPeriodEdited && scenarioName === 'Arrival & Settling' &&
    selectedAnalytics?.phase === 'Arrival & Settling' && recordedArrivalWindow != null &&
    Number(arrivalMinutes) * 60 !== Number(recordedArrivalWindow);
  const currentFrame = timesteps && frameCount > 0
    ? stepIndex === 0 ? timesteps.prepared_frame ?? timesteps.frames[0]
      : timesteps.frames[Math.min(frameCount - 1, stepIndex - 1)]
    : null;

  // Keep the playhead moving between recorded samples. The canvas displays the
  // latest frame at or before that elapsed time.
  useEffect(() => {
    if (!playing || frameCount === 0) return undefined;
    const startSeconds = playheadSeconds ?? (stepIndex > 0 ? frameTimes[stepIndex - 1] ?? 0 : 0);
    if (startSeconds >= runSeconds) {
      setPlaying(false);
      return undefined;
    }
    const startedAt = Date.now();
    const speed = PLAYBACK_FACTORS[playbackRate] ?? 1;
    let lastStep = stepIndex;
    const timer = setInterval(() => {
      const seconds = Math.min(runSeconds, startSeconds + (Date.now() - startedAt) * speed / 1000);
      const nextStep = playbackStepAtTime(frameTimes, seconds);
      if (nextStep !== lastStep) {
        lastStep = nextStep;
        setStepIndex(nextStep);
      }
      setPlayheadSeconds(seconds);
      if (seconds >= runSeconds) {
        clearInterval(timer);
        setPlaying(false);
      }
    }, 100);
    return () => clearInterval(timer);
    // Restart the clock only when playback, rate, run or recording changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, playbackRate, frameCount, frameTimes, selectedRunId]);

  const blueprint = useBlueprint(project);
  const { width: venueWidth, height: venueHeight, doors: blueprintDoors, windows: blueprintWindows } = blueprint;
  const scale = containerWidth > 0 ? Math.min((containerWidth - 20) / venueWidth, 260 / venueHeight) : 14;
  const svgWidth = venueWidth * scale + 20;
  const svgHeight = venueHeight * scale + 20;

  const canvasPlacements: CanvasPlacement[] = useMemo(
    () =>
      placements.map((p) => {
        const asset = assets.find((a) => a.Asset_ID === p.Asset_ID);
        return {
          AsstP_ID: p.AsstP_ID,
          x: p.AsstP_X,
          y: p.AsstP_Y,
          w: p.AsstP_Width || asset?.Asset_Width || 1,
          h: p.AsstP_Height || asset?.Asset_Length || 1,
          label: p.AsstP_Label || asset?.Asset_Name || '',
          name: asset?.Asset_Name, artworkKey: asset?.Asset_ArtworkKey, artworkImage: asset?.Asset_ArtworkImage,
          color: asset?.Asset_Color || '#6B7280',
          rotation: p.AsstP_Rotation || 0,
        };
      }),
    [placements, assets]
  );

  // Engine-reported anchors drive the markers during playback.
  const engineAnchors = selectedAnalytics?.zone_anchors ?? null;
  const anchorCentres = useMemo(() => anchorCentresOf(engineAnchors), [engineAnchors]);

  /* Draw the actual placed destinations for the selected scenario. */
  const capabilityAnchors: AnchorMarker[] = [];
  for (const k of capKeys) {
    const group = scenarioName === 'Circulation & Activity' ? activityKeys.find((g) => g.key === k.key) : null;
    if (scenarioName === 'Circulation & Activity' && !group) continue;
    (k.anchors ?? []).forEach((point, idx) => {
      capabilityAnchors.push({ id: `${k.key}-${idx}`, key: k.key,
        label: group?.assets[idx]?.name ?? k.label, point, first: group ? true : idx === 0 });
    });
  }
  const crowd = useMemo(
    () => (currentFrame ? buildCrowdPaths(currentFrame, scale, anchorCentres) : null),
    [currentFrame, scale, anchorCentres]
  );

  const applyScenario = (name: string) => {
    const next = scenarios.find((s) => s.name === name);
    if (!next) return;
    setScenarioName(name);
    setActivityCounts({ food: '0', booth: '0', stage: '0' });
    setDepartingCount(peopleCount);
  };


  const recheckLayout = async () => {
    setCheckingLayout(true);
    setBanner(null);
    try {
      await Promise.all([
        dispatch(fetchProject(projectId)).unwrap(),
        dispatch(fetchPlacements(projectId)).unwrap(),
        dispatch(fetchCapabilities(projectId)).unwrap(),
      ]);
    } catch (err) {
      setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Could not check the layout. Please try again.' });
    } finally {
      setCheckingLayout(false);
    }
  };

  const handleRun = async () => {
    if (!currentScenario || !configValid || simStatus === 'loading' || layoutBlocked || checkingLayout) return;
    setBanner(null);
    const config: SimulationConfig = {
      Sim_EventPhase: currentScenario.name,
      Sim_ZoneDistribution: {},
      Sim_SpeedMultiplier: 1,
      Sim_SpawnPoints: [],
      Sim_Occupancy: population,
      Sim_ActivityCounts: scenarioName === 'Circulation & Activity' ? configuredActivityCounts : undefined,
      Sim_DepartingCount: scenarioName === 'Disperse' ? Number(departingCount) : undefined,
      Sim_ArrivalWindowS: scenarioName === 'Arrival & Settling' ? Number(arrivalMinutes) * 60 : undefined,
      Sim_DepartureWindowS: scenarioName === 'Disperse' ? Number(departureMinutes) * 60 : undefined,
      Sim_PreMovementDelayS: scenarioName === 'Evacuation' ? Number(preMovementSeconds) : undefined,
      Sim_DesiredSpeedMps: Number(walkingSpeedMps),
      Sim_NotifyOnComplete: notifyOnComplete,
    };
    try {
      const res = await dispatch(createRun({ projId: projectId, config })).unwrap();
      setSelectedRunId(res.result.run.Sim_ID);
      setStepIndex(0);
      setPlayheadSeconds(null);
      setArrivalPeriodEdited(false);
      setPlaying(true);
      const m = res.result.metrics;
      const quality = res.result.quality;
      const unreliable = (quality?.warnings?.length ?? 0) > 0;
      if (unreliable) {
        setBanner({
          tone: 'error',
          message: `Run ${quality?.status}: ${quality?.warnings.join(' ')}`,
        });
      } else {
        const rsetNote = m.evacuation_travel_time != null ? ` · Travel time ${m.evacuation_travel_time}s` : '';
        setBanner({
          tone: 'success',
          message: `Run complete — ${m.agent_count} agents · ${m.crowd_reach_percent ?? '—'}% reached zone${rsetNote}`,
        });
      }
      dispatch(fetchRuns({ projId: projectId, force: true }));
    } catch (err) {
      setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Simulation failed.' });
      dispatch(fetchCapabilities(projectId));
    }
  };

  const selectRun = (runId: number) => {
    setSelectedRunId(runId);
    setStepIndex(0);
    setPlayheadSeconds(null);
    setArrivalPeriodEdited(false);
    setPlaying(false);
    dispatch(fetchAnalytics({ runId, includeTimesteps: true }));
  };

  if (!isPremium) {
    return (
      <ProjectShell projectId={projectId} active="simulation">
        <View className="p-4">
          <PremiumLock message="Crowd simulation is a Premium feature — configure, run, and replay crowd flow by upgrading in Settings. Free tier keeps floor-plan viewing and compliance checks." />
        </View>
      </ProjectShell>
    );
  }

  return (
    <ProjectShell projectId={projectId} active="simulation">
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}
        {simStatus === 'failed' && simError && !banner ? <Banner tone="error" message={simError} /> : null}

        {/* Playback */}
        {selectedAnalytics?.stale ? <Banner tone="info" message="Layout changed. Run a new simulation to update playback and the Heat Map." /> : null}
        <SectionHeader title="Crowd playback" />
        <Card className="overflow-hidden p-2">
          <View
            style={{ height: 260 }}
            className="items-center justify-center"
            onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
          >
            {containerWidth > 0 && canvasPlacements.length > 0 ? (
              <View>
                <Svg width={svgWidth} height={svgHeight} viewBox={`-10 -10 ${svgWidth} ${svgHeight}`}>
                  <FloorPlanCanvas
                    boundary={blueprint.boundary}
                    width={venueWidth}
                    height={venueHeight}
                    doors={blueprintDoors}
                    windows={blueprintWindows}
                    scale={scale}
                    placements={canvasPlacements}
                    zoneAnchors={null}
                    crowdPath={crowd?.normal ?? null}
                    crowdPathNear={crowd?.near ?? null}
                    showLabels={false}
                  />
                  {canvasPlacements.filter((p) => affectedAssets.has(String(p.AsstP_ID))).map((p) => (
                    <G key={`issue-${p.AsstP_ID}`} transform={`translate(${p.x * scale} ${p.y * scale}) rotate(${p.rotation || 0} ${p.w * scale / 2} ${p.h * scale / 2})`}>
                      <Rect width={p.w * scale} height={p.h * scale} fill="none" stroke={layoutBlocked ? colors.red : '#805000'} strokeWidth={2} strokeDasharray="5,3" />
                    </G>
                  ))}
                  {/* Resolved activity anchors used by the engine. */}
                  {capabilityAnchors.map((anchor) => (
                    <G key={anchor.id} transform={`translate(${anchor.point[0] * scale} ${anchor.point[1] * scale})`}>
                      <Circle r={4} fill={keyColor(anchor.key)} stroke="#FFFFFF" strokeWidth={1} />
                      {anchor.first ? (
                        <SvgText x={9} y={3} fontSize={8} fontWeight="bold" fill={colors.textSoft}>
                          {anchor.label}
                        </SvgText>
                      ) : null}
                    </G>
                  ))}
                </Svg>
              </View>
            ) : (
              <AppText tone="soft" className="text-[12px]">
                No layout to simulate yet — place assets in the web editor first.
              </AppText>
            )}
          </View>

          <View className="flex-row items-center gap-2 px-2 pb-1 pt-1">
            <IconButton
              icon={playing ? <IconPause size={15} color="#4B5160" /> : <IconPlay size={15} color="#4B5160" />}
              label={playing ? 'Pause playback' : 'Play playback'}
              disabled={frameCount === 0}
              onPress={() => {
                if (frameCount === 0) return;
                if (!playing && stepIndex >= frameCount) {
                  setStepIndex(0);
                  setPlayheadSeconds(null);
                }
                setPlaying((prev) => !prev);
              }}
            />
            <IconButton
              icon={<IconRefresh size={15} color="#4B5160" />}
              label="Restart playback"
              disabled={frameCount === 0}
              onPress={() => {
                setStepIndex(0);
                setPlayheadSeconds(null);
                setPlaying(true);
              }}
            />
            <View className="flex-1">
              <FilterChips options={SPEED_OPTIONS} value={playbackRate} onChange={setPlaybackRate} />
            </View>
            <AppText variant="mono" tone="soft" className="text-[11px]">
              {formatSimClock(simClock)} / {formatSimClock(runSeconds)}
            </AppText>
          </View>
          <View className="px-2 pb-2">
            <Slider
              accessibilityLabel="Playback position"
              accessibilityHint="Seek to a time in the recorded simulation"
              disabled={!timesteps || frameCount === 0 || runSeconds <= 0}
              minimumValue={0}
              maximumValue={runSeconds || 1}
              value={Math.min(simClock, runSeconds || 1)}
              minimumTrackTintColor={palette.blue}
              maximumTrackTintColor={colors.border}
              thumbTintColor={palette.blue}
              style={{ width: '100%', height: 36 }}
              onValueChange={(value) => {
                const seconds = Math.min(runSeconds, Math.max(0, value));
                setPlaying(false);
                setPlayheadSeconds(seconds);
                setStepIndex(playbackStepAtTime(frameTimes, seconds));
              }}
            />
            {selectedAnalytics?.phase === 'Arrival & Settling' && recordedArrivalWindow != null ? (
              <AppText tone="soft" className="text-[11px]">Arrivals were scheduled across {formatSimClock(Number(recordedArrivalWindow))}. Playback ends after the last recorded movement.</AppText>
            ) : null}
            {arrivalPeriodChanged ? (
              <AppText tone="blue" className="mt-1 text-[11px]">Arrival period changed. Run the simulation again to update this playback.</AppText>
            ) : null}
          </View>
        </Card>

        {selectedAnalytics?.unseated_count ? (
          <View className="mt-3">
            <Banner
              tone="info"
              message={`${selectedAnalytics.unseated_count} guest(s) stand — the seating plan has no seat left for them.`}
            />
          </View>
        ) : null}

        {/* Run history */}
        <SectionHeader
          title="Run history"
          actionLabel="Heat Map"
          onAction={() => navigation.navigate('FlowAnalytics', { projectId })}
        />
        {runs.length === 0 ? (
          <Card className="p-4">
            <AppText tone="soft" className="text-[12px]">
              No simulation runs yet — configure one below.
            </AppText>
          </Card>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {runs.map((run) => {
              const active = run.Sim_ID === selectedRunId;
              return (
                <Pressable
                  key={run.Sim_ID}
                  onPress={() => selectRun(run.Sim_ID)}
                  style={active ? { borderColor: palette.blue, backgroundColor: palette.blueTint } : undefined}
                  className={`rounded-xl border px-3.5 py-2.5 ${active ? '' : 'border-venflo-border bg-white'}`}
                >
                  <AppText variant="body-semibold" className="text-[12px]">
                    {run.Sim_EventPhase}
                  </AppText>
                  <AppText tone="soft" className="text-[10px]">
                    {formatDateTime(run.Sim_RunAt, prefs)}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {/* Configuration */}
        <SectionHeader title="Simulation setup" />
        <Card className="p-4">
          <AppText variant="body-semibold" className="mb-2 text-[12.5px]">
            Choose what happens
          </AppText>
          {scenarios.length > 0 ? (
            <FilterChips
              options={scenarios.map((s) => ({ value: s.name, label: s.name }))}
              value={currentScenario?.name ?? ''}
              onChange={applyScenario}
            />
          ) : (
            <AppText tone="soft" className="text-[11.5px]">
              Loading scenario options…
            </AppText>
          )}

          {currentScenario ? (
            <>
              <AppText tone="soft" className="mt-2 text-[11px] leading-relaxed">
                {currentScenario.note}
              </AppText>
              <SimulationReadinessNotice readiness={readiness} checking={checkingLayout}
                onReview={() => navigation.navigate('FloorPlanViewer', { projectId })} onRecheck={recheckLayout} />
              <SimulationAssetEffects effects={capabilities?.asset_effects} scenario={currentScenario.name}
                overriddenZones={new Set()} />

              <AppText variant="body-semibold" className="mt-4 mb-1 text-[12px]">People in this run</AppText>
              <TextInput accessibilityLabel="People in this run" keyboardType="number-pad" value={peopleCount} onChangeText={changePopulation}
                onFocus={() => { populationDraft.current = { peopleCount, activityCounts, departingCount }; }}
                onBlur={() => { populationDraft.current = null; }}
                className="rounded-lg border border-venflo-border px-3 py-2" />
              <AppText tone="soft" className="mt-1 text-[11px]">Project estimate: {capabilities?.occupancy ?? '—'}. Try any count from 1 to {capabilities?.max_simulated_people || 600}; this does not change your project estimate. Reducing this count also reduces activity totals that exceed it and the number leaving.</AppText>
              {scenarioName === 'Arrival & Settling' ? (
                <View className="mt-3">
                  <AppText variant="body-semibold" className="mb-1 text-[12px]">Arrival period (minutes)</AppText>
                  <TextInput keyboardType="number-pad" value={arrivalMinutes}
                    onChangeText={(value) => { setArrivalMinutes(value); setArrivalPeriodEdited(true); }}
                    className="rounded-lg border border-venflo-border px-3 py-2" />
                  <AppText tone="soft" className="mt-1 text-[11px]">People enter throughout this period, then head to check-in or seats. {validMinutes(arrivalMinutes) && population > 1 ? `The last arrival is scheduled near ${formatSimClock(Number(arrivalMinutes) * 60)}. ` : ''}Run the simulation again after changing it.</AppText>
                  {infoKeys.map((k) => <AppText key={k.key} tone="soft" className="mt-1 text-[11px]">Check-in: {k.count ?? 0} placed desk(s).</AppText>)}
                </View>
              ) : null}
              {scenarioName === 'Circulation & Activity' ? (
                <View className="mt-3">
                  <AppText variant="body-semibold" className="mb-1 text-[12px]">Visitors to placed assets</AppText>
                  <AppText tone="soft" className="text-[11px]">Split your people between these destinations. The total must be at most {validPopulation ? population : 'the number of people in this run'}. Anyone unassigned stays seated or standing.</AppText>
                  {activityKeys.length > 0 && <View className="mt-2">
                    <PrimaryButton label="Split all people between destinations" variant="secondary" disabled={!validPopulation}
                      onPress={() => setActivityCounts(Object.fromEntries(activityKeys.map((group, index) => [group.key,
                        String(Math.floor(population / activityKeys.length) + Number(index < population % activityKeys.length))])))} />
                  </View>}
                  {activityKeys.map((k) => (
                    <View key={k.key} className="mt-2">
                      <View className="flex-row items-center justify-between">
                        <AppText variant="body-semibold" className="text-[12px]">{k.label}</AppText>
                        <TextInput accessibilityLabel={`Visitors to ${k.label}`} keyboardType="number-pad" value={activityCounts[k.key]}
                          onChangeText={(value) => setActivityCounts((prev) => ({ ...prev, [k.key]: value }))}
                          className="w-20 rounded-lg border border-venflo-border px-2 py-1.5" />
                      </View>
                      <AppText tone="soft" className="mt-1 text-[11px]">{k.assets.map((asset) => asset.name).join(', ')}. {k.routing}</AppText>
                    </View>
                  ))}
                  {activityKeys.length === 0 ? <AppText tone="soft" className="mt-2 text-[11px]">No placed assets are configured as destinations for this scenario.</AppText> : null}
                  <AppText tone="soft" className="mt-2 text-[11px]">{Math.max(0, population - activityTotal)} remain at their seats or standing positions.</AppText>
                  {activityTotal === 0 && <AppText tone="soft" className="mt-2 text-[11px]">{activityKeys.length
                    ? 'No visitors assigned yet. Assign people to a destination to simulate movement.'
                    : 'This layout has no activity destinations. Choose Arrival, Disperse, or Evacuation to simulate movement, or configure destination assets on the web.'}</AppText>}
                </View>
              ) : null}
              {scenarioName === 'Disperse' ? (
                <View className="mt-3">
                  <AppText variant="body-semibold" className="mb-1 text-[12px]">People leaving</AppText>
                  <TextInput keyboardType="number-pad" value={departingCount} onChangeText={setDepartingCount}
                    className="rounded-lg border border-venflo-border px-3 py-2" />
                  <AppText variant="body-semibold" className="mt-3 mb-1 text-[12px]">Departure period (minutes)</AppText>
                  <TextInput keyboardType="number-pad" value={departureMinutes} onChangeText={setDepartureMinutes}
                    className="rounded-lg border border-venflo-border px-3 py-2" />
                  <AppText tone="soft" className="mt-1 text-[11px]">People begin leaving evenly; zero means together.</AppText>
                </View>
              ) : null}
              {scenarioName === 'Evacuation' ? (
                <View className="mt-3">
                  <AppText className="text-[12px]">All {population || 0} people are instructed to leave.</AppText>
                  <AppText variant="body-semibold" className="mt-2 mb-1 text-[12px]">Assumed pre-movement delay (seconds)</AppText>
                  <TextInput keyboardType="number-pad" value={preMovementSeconds} onChangeText={setPreMovementSeconds}
                    className="rounded-lg border border-venflo-border px-3 py-2" />
                  <AppText tone="soft" className="mt-1 text-[11px]">Zero starts movement immediately. Detection, alarm, and smoke are not modelled.</AppText>
                </View>
              ) : null}
              <View className="mt-4 rounded-lg bg-venflo-navy-tint p-3">
                <AppText variant="body-semibold" className="text-[11px]">Review this run</AppText>
                <AppText tone="soft" className="mt-1 text-[11px]">{validPopulation ? `${population} people` : `Enter 1–${capabilities?.max_simulated_people || 600} people`} · {layoutBlocked ? 'Layout needs attention' : 'Layout ready'}</AppText>
                {scenarioName === 'Circulation & Activity' && <AppText tone="soft" className="mt-1 text-[11px]">{activityTotal} assigned to activities · {Math.max(0, population - activityTotal)} staying in place</AppText>}
                <AppText tone="soft" className="mt-1 text-[11px]">Walking speed: {walkingSpeedMps} m/s · Run limit: up to 30 minutes.</AppText>
              </View>
            </>
          ) : null}

          <AppText tone="blue" className="mt-4 text-[12px]" onPress={() => setShowCalibration((value) => !value)}>Advanced calibration</AppText>
          {showCalibration ? (
            <View className="mt-2">
              <AppText className="mb-1 text-[11px]">Assumed desired walking speed (m/s)</AppText>
              <TextInput keyboardType="decimal-pad" value={walkingSpeedMps} onChangeText={setWalkingSpeedMps}
                className="rounded-lg border border-venflo-border px-3 py-2" />
              <AppText tone="soft" className="mt-1 text-[11px]">Default 1.3 m/s; calibrate with observed movement data.</AppText>
            </View>
          ) : null}

          <View className="mt-5">
            <AppText variant="body-semibold" tone={!currentScenario ? 'soft' : configValid && !layoutBlocked ? 'green' : 'red'} className="mb-2 text-[11.5px]">
              {!currentScenario
                ? 'Loading scenario options…'
                : layoutBlocked
                  ? 'Resolve the blocking layout issue before running this scenario.'
                : configValid
                  ? 'Event setup ready to run.'
                  : !validPopulation ? `Enter a whole number from 1 to ${capabilities?.max_simulated_people || 600} people.`
                  : !validSpeed ? 'Set a walking speed between 0.3 and 2.2 m/s.'
                  : scenarioName === 'Arrival & Settling' ? 'Enter an arrival period from 1 to 25 minutes.'
                  : scenarioName === 'Disperse' ? `Enter 0–${population} people leaving and a departure period from 0 to 25 minutes.`
                  : scenarioName === 'Evacuation' ? 'Enter a whole delay from 0 to 900 seconds.'
                  : `Enter whole visitor counts with a combined total of at most ${population}.`}
            </AppText>
            <PrimaryButton
              label={simStatus === 'loading' ? 'Running the crowd model…' : 'Run simulation'}
              busy={simStatus === 'loading'}
              disabled={!currentScenario || !configValid || layoutBlocked || checkingLayout}
              onPress={handleRun}
            />
            {simStatus === 'loading' && job ? (
              <View className="mt-3">
                <AppText tone="soft" className="text-center text-[12px]">
                  {job.connection_error || (job.status === 'saving' ? 'Saving the recording…'
                    : job.status === 'queued' ? 'Waiting for the simulation worker…'
                      : `Running: ${job.stage.replace(/_/g, ' ')}`)}
                </AppText>
                {job.progress?.simulated_seconds != null && job.progress.horizon_seconds ? (
                  <View className="mt-2">
                    <ProgressBar value={job.progress.simulated_seconds / job.progress.horizon_seconds * 100} />
                    <AppText tone="soft" className="mt-1 text-center text-[11px]">
                      {formatSimClock(job.progress.simulated_seconds)} of up to {formatSimClock(job.progress.horizon_seconds)} simulated
                    </AppText>
                  </View>
                ) : null}
                {/* The run continues on the server either way; this only
                    decides whether the bell gets an entry when it finishes. */}
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: notifyOnComplete }}
                  onPress={() => setNotifyOnComplete((on) => !on)}
                  className={`mt-3 flex-row items-start gap-2.5 rounded-lg border px-3 py-2.5 ${
                    notifyOnComplete ? 'border-venflo-blue bg-venflo-blue-light/10' : 'border-venflo-border'
                  }`}
                >
                  <AppText variant="body-semibold" className={`text-[12.5px] ${notifyOnComplete ? 'text-venflo-blue' : 'text-venflo-text'}`}>
                    {notifyOnComplete ? '☑' : '☐'}  Notify me when this finishes
                  </AppText>
                  <AppText tone="soft" className="flex-1 text-[11px] leading-snug">
                    {notifyOnComplete
                      ? 'You can leave this screen — the bell will tell you when it’s ready.'
                      : 'Without this, leaving the screen hides the result until you come back.'}
                  </AppText>
                </Pressable>
              </View>
            ) : null}
          </View>
        </Card>
      </ScrollView>
    </ProjectShell>
  );
}
