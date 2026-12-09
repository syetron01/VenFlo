import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Slider from '@react-native-community/slider';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAssets, fetchPlacements, fetchProject, fetchVenueTypes } from '../../store/projectSlice';
import { fetchViolations } from '../../store/complianceSlice';
import { cancelRun, createRun, deleteRun, fetchAnalytics, fetchCapabilities, fetchRuns, resumeLatestRun } from '../../store/simulationSlice';
import { simulationApi } from '../../api/endpoints';
import { playbackFrameCount, playbackFrameTimes, playbackStepAtTime } from './playbackTimeline';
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
import { IconChevronRight, IconInfo, IconLayers, IconPause, IconPlay, IconRefresh, IconShieldCheck, IconSliders, IconX } from '../../components/icons/Icons';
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
  { value: '4', label: '4×' },
];

const PLAYBACK_FACTORS: Record<string, number> = { '0.5': 0.5, '1': 1, '2': 2, '4': 4 };

const SCENARIO_SHORT_LABELS: Record<string, string> = {
  'Arrival & Settling': 'Arrival',
  Evacuation: 'Evacuation',
};

type InfoKind = 'scenario' | 'people' | 'details' | 'advanced' | 'assets' | 'layout';

function formatSimClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function InfoBadge({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="h-6 w-6 items-center justify-center rounded-full"
    >
      <IconInfo size={16} color={colors.textSoft} />
    </Pressable>
  );
}

function InfoModal({
  visible,
  title,
  onClose,
  children,
  dimBackdrop = true,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  dimBackdrop?: boolean;
}) {
  const { width } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        className="flex-1 items-center justify-center px-4"
        style={{ backgroundColor: dimBackdrop ? 'rgba(0,0,0,0.4)' : 'transparent' }}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close dialog"
        />
        <View
          className="rounded-2xl border border-venflo-border bg-white p-4"
          style={{
            width: Math.min(width - 40, 540),
            maxHeight: '84%',
            elevation: 8,
            shadowColor: '#0E1740',
            shadowOpacity: 0.18,
            shadowRadius: 18,
            shadowOffset: { width: 0, height: 8 },
          }}
        >
          <View className="mb-2 flex-row items-start justify-between gap-3">
            <AppText variant="display-semibold" className="flex-1 text-[15px]">
              {title}
            </AppText>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close"
              className="h-7 w-7 items-center justify-center rounded-full bg-venflo-gray-100"
            >
              <IconX size={15} color={colors.textSoft} />
            </Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          <PrimaryButton label="Got it" className="mt-4" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function NumberField({
  value,
  onChangeText,
  accessibilityLabel,
  width = 88,
  maxLength,
  suffix,
  flex = false,
  decimal = false,
  onFocus,
  onBlur,
}: {
  value: string;
  onChangeText: (value: string) => void;
  accessibilityLabel: string;
  width?: number;
  maxLength?: number;
  suffix?: string;
  flex?: boolean;
  decimal?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  return (
    <View className={`flex-row items-center gap-1 ${flex ? 'flex-1' : ''}`}>
      <TextInput
        accessibilityLabel={accessibilityLabel}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        maxLength={maxLength}
        selectTextOnFocus
        numberOfLines={1}
        style={{
          width: flex ? undefined : width,
          height: 38,
          paddingHorizontal: 6,
          paddingVertical: 0,
          textAlignVertical: 'center',
          fontVariant: ['tabular-nums'],
        }}
        className={`rounded-lg border border-venflo-border bg-white text-center font-body text-[13px] text-venflo-text ${flex ? 'flex-1' : ''}`}
      />
      {suffix ? <AppText tone="soft" className="text-[10.5px]">{suffix}</AppText> : null}
    </View>
  );
}

function ActionTile({
  icon,
  title,
  subtitle,
  iconBackground = colors.blueTint,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  iconBackground?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
      className="w-full flex-row items-center gap-3 rounded-xl border border-venflo-border bg-white px-3 py-2.5"
    >
      <View style={{ backgroundColor: iconBackground }} className="h-9 w-9 items-center justify-center rounded-lg">
        {icon}
      </View>
      <View className="min-w-0 flex-1">
        <AppText variant="body-semibold" className="text-[12px]">{title}</AppText>
        <AppText tone="soft" className="mt-0.5 text-[10.5px] leading-snug">{subtitle}</AppText>
      </View>
      <IconChevronRight size={15} color={colors.textSoft} />
    </Pressable>
  );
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
  const capabilitiesStatus = useAppSelector((state) => state.simulation.capabilitiesStatusByProject[projectId]);
  const capabilitiesError = useAppSelector((state) => state.simulation.capabilitiesErrorsByProject[projectId]);
  const simStatus = useAppSelector((state) => state.simulation.createStatusByProject[projectId]);
  const simError = useAppSelector((state) => state.simulation.createErrorsByProject[projectId]);
  const job = useAppSelector((state) => state.simulation.jobsByProject[projectId]);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isPremium = currentUser?.User_Tier === 'premium';

  const [scenarioName, setScenarioName] = useState<string | null>(null);
  const [peopleCount, setPeopleCount] = useState('');
  const populationEdited = useRef(false);
  const [arrivalMinutes, setArrivalMinutes] = useState('10');
  const [arrivalPeriodEdited, setArrivalPeriodEdited] = useState(false);
  const [preMovementSeconds, setPreMovementSeconds] = useState('0');
  const [walkingSpeedMps, setWalkingSpeedMps] = useState('1.3');
  // "Notify me when done": does not change the run, only whether the bell
  // gets an entry when it finishes.
  const [notifyOnComplete, setNotifyOnComplete] = useState(false);
  const [info, setInfo] = useState<InfoKind | null>(null);
  const [confirmRerunVisible, setConfirmRerunVisible] = useState(false);
  const [confirmDeleteRunId, setConfirmDeleteRunId] = useState<number | null>(null);
  const [deletingRunId, setDeletingRunId] = useState<number | null>(null);
  const [arrivalPositions, setArrivalPositions] = useState<number[][] | null>(null);
  const [checkingLayout, setCheckingLayout] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playheadSeconds, setPlayheadSeconds] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState('1');
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const previousSimStatus = useRef(simStatus);

  const scenarios = useMemo(() => capabilities?.scenarios ?? [], [capabilities]);
  const scenarioOptions = useMemo(
    () => scenarios.map((s) => ({ value: s.name, label: SCENARIO_SHORT_LABELS[s.name] ?? s.name })),
    [scenarios]
  );
  const violations = useAppSelector((state) => state.compliance.violationsByProject[projectId] || []);
  const unresolvedCritical = useMemo(
    () => violations.filter((v) => !v.Vltn_ResolvedFlag && v.Vltn_Severity === 'critical'),
    [violations],
  );
  const currentScenario = scenarios.find((s) => s.name === scenarioName) ?? null;
  const rawReadiness = currentScenario?.readiness;
  const hasCriticalViolationBlocker = rawReadiness?.blockers.some(
    (b) => b.code === 'critical_compliance_violations',
  );
  const readiness = useMemo(() => {
    if (unresolvedCritical.length === 0 || hasCriticalViolationBlocker) {
      return rawReadiness;
    }
    const count = unresolvedCritical.length;
    const firstDesc = (unresolvedCritical[0]?.Vltn_Description || '').trim();
    const criticalBlocker = {
      code: 'critical_compliance_violations',
      title: 'Critical compliance violations',
      message: `${count} unresolved critical compliance violation${count === 1 ? '' : 's'} must be resolved before running.${firstDesc ? ` (${firstDesc})` : ''}`,
      action: 'Open Violation Check and resolve all critical violations before starting a simulation.',
      asset_ids: [],
    };
    if (!rawReadiness) {
      return {
        ready: false,
        blockers: [criticalBlocker],
        warnings: [],
        usable_exit_count: 0,
      };
    }
    return {
      ...rawReadiness,
      ready: false,
      blockers: [...rawReadiness.blockers, criticalBlocker],
    };
  }, [rawReadiness, unresolvedCritical, hasCriticalViolationBlocker]);
  const layoutBlocked = readiness?.ready === false || unresolvedCritical.length > 0;
  const maxSimulatedPeople = capabilities?.max_simulated_people || 600;
  const maxPeopleDigits = Math.max(3, String(maxSimulatedPeople).length);
  const layoutSubtitle = layoutBlocked
    ? `${readiness?.blockers.length ?? 0} blocking issue${(readiness?.blockers.length ?? 0) === 1 ? '' : 's'} to resolve`
    : readiness
      ? `Ready · ${readiness.usable_exit_count} usable exit${readiness.usable_exit_count === 1 ? '' : 's'}`
      : 'Checking exits and clearances…';
  const affectedAssets = new Set([...(readiness?.blockers ?? []), ...(readiness?.warnings ?? [])]
    .flatMap((issue) => issue.asset_ids).map(String));

  const capKeys = currentScenario?.keys ?? [];
  const infoKeys = capKeys.filter((k) => k.key === 'checkin');
  const checkinCount = infoKeys.reduce((sum, key) => sum + (key.count ?? 0), 0);
  const checkinService = Number(infoKeys[0]?.service_s) || 10;
  const population = Number(peopleCount);
  const validPopulation = Number.isInteger(population) && population > 0 && population <= (capabilities?.max_simulated_people || 600);
  const validSpeed = walkingSpeedMps !== '' && Number(walkingSpeedMps) >= 0.3 && Number(walkingSpeedMps) <= 2.2;
  const validMinutes = (value: string, allowZero = false) => value !== '' && Number.isInteger(Number(value))
    && Number(value) >= (allowZero ? 0 : 1) && Number(value) <= 25;
  const arrivalMinutesNumber = validMinutes(arrivalMinutes) ? Number(arrivalMinutes) : null;
  const registrationCapacity = checkinCount && arrivalMinutesNumber != null
    ? Math.floor(checkinCount * (arrivalMinutesNumber * 60) / checkinService) : null;
  const configValid = validPopulation && validSpeed && (
      scenarioName === 'Arrival & Settling' ? validMinutes(arrivalMinutes)
        : scenarioName === 'Evacuation' ? preMovementSeconds !== '' && Number.isInteger(Number(preMovementSeconds))
          && Number(preMovementSeconds) >= 0 && Number(preMovementSeconds) <= 900 : false
    );

  useEffect(() => {
    if (capabilities?.occupancy != null && peopleCount === '' && !populationEdited.current) {
      setPeopleCount(String(capabilities.occupancy));
    }
  }, [capabilities?.occupancy, peopleCount]);

  const changePopulation = (value: string) => {
    populationEdited.current = true;
    setPeopleCount(value);
  };

  const stepPopulation = (delta: number) => {
    const max = capabilities?.max_simulated_people || 600;
    const current = Number.isFinite(population) && population > 0 ? population : Number(capabilities?.occupancy) || 1;
    changePopulation(String(Math.min(max, Math.max(1, Math.round(current + delta)))));
  };

  /* Marker colours per activity, matching web's zone palette. */
  const keyColor = (key: string): string => {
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
    dispatch(fetchViolations(projectId));
    if (isPremium) {
      dispatch(fetchCapabilities(projectId));
      dispatch(resumeLatestRun(projectId));
    }
  }, [dispatch, projectId, isPremium]));

  /* Default the scenario once the capability model arrives; the planner's later choice is kept. */
  useEffect(() => {
    if (!scenarios.length) return;
    if (scenarioName && scenarios.some((s) => s.name === scenarioName)) return;
    const preferred = scenarios.find((s) => s.name === 'Arrival & Settling') || scenarios[0];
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
    if (
      selectedAnalytics?.phase === 'Arrival & Settling'
      && !selectedAnalytics?.stale
      && selectedAnalytics?.timesteps?.frames?.length
    ) {
      const last = selectedAnalytics.timesteps.frames[selectedAnalytics.timesteps.frames.length - 1];
      const settled: number[][] = [];
      for (let i = 0; i + 1 < last.length; i += 2) {
        settled.push([last[i], last[i + 1]]);
      }
      if (settled.length) setArrivalPositions(settled);
    }
  }, [selectedRunId, selectedAnalytics?.phase, selectedAnalytics?.stale, selectedAnalytics?.timesteps, recordedArrivalWindow]);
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
  const exteriorMarginM = blueprintDoors.length ? 2.2 : 1.6;
  const totalViewWidth = venueWidth + exteriorMarginM * 2;
  const totalViewHeight = venueHeight + exteriorMarginM * 2;
  const scale = containerWidth > 0 ? Math.min((containerWidth - 40) / totalViewWidth, 240 / totalViewHeight) : 14;
  const viewPadPx = Math.max(exteriorMarginM * scale + 10, 34);
  const svgWidth = venueWidth * scale + viewPadPx * 2;
  const svgHeight = venueHeight * scale + viewPadPx * 2;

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
          config: p.AsstP_Config ?? null,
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
    (k.anchors ?? []).forEach((point, idx) => {
      capabilityAnchors.push({ id: `${k.key}-${idx}`, key: k.key,
        label: k.label, point, first: idx === 0 });
    });
  }
  const crowdRadius = Math.max(2.4, Math.min(4.2, 0.16 * scale));
  const crowd = useMemo(
    () => (currentFrame && !(stepIndex === 0 && timesteps?.preview_kind === 'arrival-staging')
      ? buildCrowdPaths(currentFrame, scale, anchorCentres, crowdRadius)
      : null),
    [currentFrame, scale, anchorCentres, crowdRadius, stepIndex, timesteps?.preview_kind]
  );

  const applyScenario = (name: string) => {
    const next = scenarios.find((s) => s.name === name);
    if (!next) return;
    setScenarioName(name);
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

  const requestRun = () => {
    if (!currentScenario || !configValid || simStatus === 'loading' || layoutBlocked || checkingLayout) return;
    if (selectedRunId != null || selectedAnalytics != null) {
      setConfirmRerunVisible(true);
      return;
    }
    handleRun();
  };

  const handleRun = async () => {
    if (!currentScenario || !configValid || simStatus === 'loading' || layoutBlocked || checkingLayout) return;
    setBanner(null);
    const config: SimulationConfig = {
      Sim_EventPhase: currentScenario.name,
      Sim_ZoneDistribution: {},
      Sim_SpeedMultiplier: 1,
      Sim_SpawnPoints: [],
      Sim_InitialPositions: scenarioName === 'Evacuation' && arrivalPositions?.length ? arrivalPositions : undefined,
      Sim_Occupancy: population,
      Sim_ArrivalWindowS: scenarioName === 'Arrival & Settling' ? Number(arrivalMinutes) * 60 : undefined,
      Sim_PreMovementDelayS: scenarioName === 'Evacuation' ? Number(preMovementSeconds) : undefined,
      Sim_DesiredSpeedMps: Number(walkingSpeedMps),
      Sim_NotifyOnComplete: notifyOnComplete,
    };
    try {
      const res = await dispatch(createRun({ projId: projectId, config })).unwrap();
      if (res.result.phase === 'Arrival & Settling' && res.result.timesteps?.frames?.length) {
        const last = res.result.timesteps.frames[res.result.timesteps.frames.length - 1];
        const settled: number[][] = [];
        for (let i = 0; i + 1 < last.length; i += 2) {
          settled.push([last[i], last[i + 1]]);
        }
        if (settled.length) setArrivalPositions(settled);
      }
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
      const message = typeof err === 'string' ? err : 'Simulation failed.';
      setBanner({ tone: message === 'Simulation cancelled.' ? 'info' : 'error', message });
      dispatch(fetchCapabilities(projectId));
    } finally {
      setCancelling(false);
    }
  };

  const cancelSimulation = async () => {
    if (!job?.id || cancelling) return;
    setCancelling(true);
    try {
      await dispatch(cancelRun({ projId: projectId, jobId: job.id })).unwrap();
    } catch (err) {
      setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Could not cancel. Please try again.' });
      setCancelling(false);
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
            {containerWidth > 0 ? (
              <View>
                <Svg width={svgWidth} height={svgHeight} viewBox={`${-viewPadPx} ${-viewPadPx} ${svgWidth} ${svgHeight}`}>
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
                    showDimensions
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
                <View
                  key={run.Sim_ID}
                  style={active ? { borderColor: palette.blue, backgroundColor: palette.blueTint } : undefined}
                  className={`flex-row items-center gap-2 rounded-xl border px-3.5 py-2.5 ${active ? '' : 'border-venflo-border bg-white'}`}
                >
                  <Pressable onPress={() => selectRun(run.Sim_ID)}>
                    <AppText variant="body-semibold" className="text-[12px]">
                      {run.Sim_EventPhase}
                    </AppText>
                    <AppText tone="soft" className="text-[10px]">
                      {formatDateTime(run.Sim_RunAt, prefs)}
                    </AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => setConfirmDeleteRunId(run.Sim_ID)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${run.Sim_EventPhase} run`}
                    className="h-6 w-6 items-center justify-center rounded-full bg-venflo-gray-100"
                  >
                    <IconX size={12} color={colors.textSoft} />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        )}

        {/* Configuration */}
        <SectionHeader title="Simulation setup" />
        <Card className="p-3">
          {currentScenario ? (
            <>
              <View className="flex-row gap-3">
                <View className="flex-1 rounded-lg border border-venflo-border bg-venflo-gray-50 p-3">
                  <View className="mb-2 flex-row items-center justify-between">
                    <AppText variant="body-semibold" className="text-[12.5px]">Scenario</AppText>
                    <InfoBadge label="About scenarios" onPress={() => setInfo('scenario')} />
                  </View>
                  <FilterChips options={scenarioOptions} value={currentScenario.name} onChange={applyScenario} />

                  <View className="mt-3">
                    <View className="mb-1 flex-row items-center justify-between">
                      <AppText variant="body-semibold" className="text-[11px]">People in this run</AppText>
                      <InfoBadge label="About the run population" onPress={() => setInfo('people')} />
                    </View>
                    <View className="flex-row items-center">
                      <Pressable
                        onPress={() => stepPopulation(-1)}
                        accessibilityRole="button"
                        accessibilityLabel="Decrease people"
                        className="h-9 w-9 items-center justify-center rounded-l-lg border border-venflo-border bg-white"
                      >
                        <AppText variant="body-bold" tone="blue" className="text-[16px]">−</AppText>
                      </Pressable>
                      <NumberField
                        flex
                        accessibilityLabel="People in this run"
                        value={peopleCount}
                        onChangeText={changePopulation}
                        maxLength={maxPeopleDigits}
                      />
                      <Pressable
                        onPress={() => stepPopulation(1)}
                        accessibilityRole="button"
                        accessibilityLabel="Increase people"
                        className="h-9 w-9 items-center justify-center rounded-r-lg border border-venflo-border bg-white"
                      >
                        <AppText variant="body-bold" tone="blue" className="text-[16px]">+</AppText>
                      </Pressable>
                    </View>
                  </View>
                </View>

                <View className="flex-1 rounded-lg border border-venflo-border bg-white p-3">
                  <View className="mb-2 flex-row items-center justify-between">
                    <AppText variant="body-semibold" className="text-[12.5px]">Timing</AppText>
                    <InfoBadge label="About these settings" onPress={() => setInfo('details')} />
                  </View>

                  {scenarioName === 'Arrival & Settling' ? (
                    <>
                      <View className="flex-row items-center justify-between gap-2">
                        <AppText className="text-[11.5px]">Arrival window</AppText>
                        <NumberField
                          accessibilityLabel="Arrival window in minutes"
                          value={arrivalMinutes}
                          onChangeText={(value) => { setArrivalMinutes(value); setArrivalPeriodEdited(true); }}
                          width={76}
                          maxLength={2}
                          suffix="min"
                        />
                      </View>
                      <AppText tone="soft" className="mt-2 text-[10.5px]">Check-in desks: {infoKeys[0]?.count ?? 0}</AppText>
                      {registrationCapacity != null && validPopulation && population > registrationCapacity ? (
                        <AppText tone="soft" className="mt-2 text-[10.5px]">
                          Registration capacity: about {registrationCapacity} guests in {arrivalMinutesNumber} min;
                          {population - registrationCapacity} may still queue or wait to enter. Add desks or lengthen the window.
                        </AppText>
                      ) : null}
                    </>
                  ) : null}

                  {scenarioName === 'Evacuation' ? (
                    <>
                      <AppText className="text-[11.5px]">All {population || 0} people leave.</AppText>
                      <View className="mt-2 flex-row items-center justify-between gap-2">
                        <AppText className="text-[11.5px]">Pre-movement delay</AppText>
                        <NumberField
                          accessibilityLabel="Pre-movement delay in seconds"
                          value={preMovementSeconds}
                          onChangeText={setPreMovementSeconds}
                          width={88}
                          maxLength={3}
                          suffix="s"
                        />
                      </View>
                    </>
                  ) : null}
                </View>
              </View>

              <View className="mt-3 flex-row flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-venflo-navy-tint px-3 py-2">
                <View className="flex-row items-center gap-1.5">
                  <View
                    style={{ backgroundColor: layoutBlocked ? colors.red : readiness ? colors.green : colors.textSoft }}
                    className="h-2 w-2 rounded-full"
                  />
                  <AppText variant="body-semibold" tone={layoutBlocked ? 'red' : readiness ? 'green' : 'soft'} className="text-[10.5px]">
                    {layoutBlocked ? 'Layout needs attention' : readiness ? 'Layout ready' : 'Checking layout'}
                  </AppText>
                </View>
                <AppText tone="soft" className="text-[10px]">·</AppText>
                <AppText className="text-[10.5px] text-venflo-text">{validPopulation ? `${population} people` : 'Set people'}</AppText>
                <AppText tone="soft" className="text-[10px]">·</AppText>
                <AppText className="text-[10.5px] text-venflo-text">{walkingSpeedMps || '—'} m/s</AppText>
              </View>

              <View className="mt-2 gap-2">
                <ActionTile
                  icon={<IconShieldCheck size={18} color={layoutBlocked ? colors.red : readiness ? colors.green : colors.textSoft} />}
                  title="Layout checks"
                  subtitle={layoutSubtitle}
                  iconBackground={layoutBlocked ? colors.redTint : readiness ? colors.greenTint : colors.gray100}
                  onPress={() => setInfo('layout')}
                />
                <ActionTile
                  icon={<IconLayers size={18} color={colors.blue} />}
                  title="Asset effects"
                  subtitle="How furniture and structures affect crowd movement"
                  onPress={() => setInfo('assets')}
                />
                <ActionTile
                  icon={<IconSliders size={18} color={colors.blue} />}
                  title="Advanced settings"
                  subtitle={`Walking speed and simulation assumptions · ${walkingSpeedMps || '1.3'} m/s`}
                  onPress={() => setInfo('advanced')}
                />
              </View>

              <View className="mt-3">
                <PrimaryButton
                  label={simStatus === 'loading' ? 'Running the crowd model…' : 'Run simulation'}
                  busy={simStatus === 'loading'}
                  disabled={!configValid || layoutBlocked || checkingLayout}
                  onPress={requestRun}
                />
                {layoutBlocked || !configValid ? (
                  <AppText tone="red" className="mt-2 text-[10.5px] leading-snug">
                    {layoutBlocked
                      ? unresolvedCritical.length > 0 && !rawReadiness?.blockers.some((b) => b.code !== 'critical_compliance_violations')
                        ? 'Resolve all critical compliance violations before running this scenario.'
                        : 'Resolve the blocking layout or compliance issue before running this scenario.'
                      : !validPopulation ? `Enter a whole number from 1 to ${capabilities?.max_simulated_people || 600} people.`
                        : !validSpeed ? 'Set a walking speed between 0.3 and 2.2 m/s.'
                          : scenarioName === 'Arrival & Settling' ? 'Enter an arrival period from 1 to 25 minutes.'
                            : 'Enter a whole delay from 0 to 900 seconds.'}
                  </AppText>
                ) : null}
                {simStatus === 'loading' && job ? (
              <View className="mt-3">
                <AppText tone="soft" className="text-center text-[12px]">
                  {cancelling || job.status === 'cancelling'
                    ? 'Stopping simulation…'
                    : job.connection_error || (job.status === 'saving' ? 'Saving the recording…'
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
                {job.id ? (
                  <PrimaryButton
                    variant="secondary"
                    className="mt-3"
                    label={cancelling || job.status === 'cancelling' ? 'Cancelling…' : 'Cancel simulation'}
                    disabled={cancelling || job.status === 'cancelling' || job.status === 'saving' || job.status === 'completed'}
                    onPress={cancelSimulation}
                  />
                ) : null}
                {/* The run continues on the server either way; this only
                    decides whether the bell gets an entry when it finishes. */}
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: notifyOnComplete }}
                  onPress={() => {
                    const next = !notifyOnComplete;
                    setNotifyOnComplete(next);
                    if (job?.id) {
                      simulationApi.setJobNotify(projectId, job.id, next).catch(() => {});
                    }
                  }}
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
            </>
          ) : capabilitiesStatus === 'failed' ? (
            <View className="gap-2.5 p-1">
              <AppText tone="red" className="text-[12px] leading-snug">
                {capabilitiesError || 'Could not load scenario options.'}
              </AppText>
              <PrimaryButton
                label="Retry"
                onPress={() => {
                  dispatch(fetchCapabilities(projectId));
                  dispatch(fetchViolations(projectId));
                }}
              />
            </View>
          ) : (
            <AppText tone="soft" className="p-1 text-[12px]">Loading scenario options…</AppText>
          )}
        </Card>
      </ScrollView>

      <InfoModal visible={info === 'scenario'} title="Scenario" onClose={() => setInfo(null)}>
        <AppText className="text-[12.5px] leading-relaxed">{currentScenario?.note ?? 'Choose a scenario to prepare a simulation.'}</AppText>
        <AppText tone="soft" className="mt-2 text-[11.5px] leading-relaxed">
          Each phase is simulated on its own. Playback shows that phase only, not an event-day agenda.
        </AppText>
      </InfoModal>

      <InfoModal visible={info === 'people'} title="People in this run" onClose={() => setInfo(null)}>
        <AppText className="text-[12.5px] leading-relaxed">
          Project estimate: {capabilities?.occupancy ?? '—'}. Try any count from 1 to {capabilities?.max_simulated_people || 600}.
          This does not change your project estimate.
        </AppText>
      </InfoModal>

      <InfoModal
        visible={info === 'details'}
        title="Timing assumptions"
        onClose={() => setInfo(null)}
      >
        {scenarioName === 'Arrival & Settling' ? (
          <>
            <AppText className="text-[12.5px] leading-relaxed">
              People enter throughout this period, then head to check-in or seats.
            </AppText>
            <AppText tone="soft" className="mt-2 text-[11.5px] leading-relaxed">
              {validMinutes(arrivalMinutes) && population > 1
                ? `The last arrival is scheduled near ${formatSimClock(Number(arrivalMinutes) * 60)}. `
                : ''}
              Run the simulation again after changing it. Check-in: {infoKeys[0]?.count ?? 0} placed desk(s).
            </AppText>
          </>
        ) : (
          <AppText className="text-[12.5px] leading-relaxed">
            All {population || 0} people are instructed to leave. Zero delay starts movement immediately.
            Detection, alarm, and smoke are not modelled.
          </AppText>
        )}
      </InfoModal>

      <InfoModal visible={info === 'advanced'} title="Walking speed and assumptions" onClose={() => setInfo(null)} dimBackdrop={false}>
        <AppText tone="soft" className="mb-3 text-[11.5px] leading-relaxed">
          This controls how quickly simulated people move through the layout.
        </AppText>
        <AppText variant="body-semibold" className="mb-1 text-[11.5px]">Assumed desired walking speed</AppText>
        <NumberField
          accessibilityLabel="Desired walking speed in metres per second"
          value={walkingSpeedMps}
          onChangeText={setWalkingSpeedMps}
          width={112}
          maxLength={4}
          suffix="m/s"
          decimal
        />
        <AppText tone="soft" className="mt-2 text-[11.5px] leading-relaxed">
          Default 1.3 m/s; calibrate with observed movement data. The run limit is up to 30 minutes.
        </AppText>
      </InfoModal>

      <InfoModal visible={info === 'assets'} title="How placed assets affect movement" onClose={() => setInfo(null)} dimBackdrop={false}>
        <AppText tone="soft" className="mb-1 text-[11.5px] leading-relaxed">
          Every placed item takes up floor space. Some items also become destinations that guide where people walk in this scenario.
        </AppText>
        {capabilities?.asset_effects?.length ? (
          <SimulationAssetEffects
            effects={capabilities.asset_effects}
            scenario={currentScenario?.name}
            overriddenZones={new Set()}
            defaultExpanded
          />
        ) : (
          <AppText tone="soft" className="text-[12px]">No placed assets reported for this layout.</AppText>
        )}
      </InfoModal>

      <InfoModal visible={info === 'layout'} title="Layout checks" onClose={() => setInfo(null)} dimBackdrop={false}>
        <AppText tone="soft" className="mb-2 text-[11.5px] leading-relaxed">
          Before a run, VenFlo checks that exits and walking clearances can be used by the crowd.
        </AppText>
        {readiness ? (
          <SimulationReadinessNotice
            readiness={readiness}
            checking={checkingLayout}
            onReview={() => {
              setInfo(null);
              navigation.navigate('FloorPlanViewer', { projectId });
            }}
            onRecheck={recheckLayout}
          />
        ) : (
          <AppText tone="soft" className="text-[12px]">Layout checks are not available yet.</AppText>
        )}
      </InfoModal>

      <Modal visible={confirmDeleteRunId != null} transparent animationType="fade" onRequestClose={() => setConfirmDeleteRunId(null)}>
        <View className="flex-1 items-center justify-center px-4" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setConfirmDeleteRunId(null)}
            accessibilityRole="button"
            accessibilityLabel="Close dialog"
          />
          <View
            className="w-full max-w-[380px] rounded-2xl border border-venflo-border bg-white p-4"
            style={{
              elevation: 8,
              shadowColor: '#0E1740',
              shadowOpacity: 0.18,
              shadowRadius: 18,
              shadowOffset: { width: 0, height: 8 },
            }}
          >
            <AppText variant="display-semibold" className="text-[15px]">
              Delete saved run?
            </AppText>
            <AppText tone="soft" className="mt-2 text-[12px] leading-relaxed">
              This will permanently remove the simulation run and its playback recording from your account.
            </AppText>
            <View className="mt-4 flex-row justify-end gap-2">
              <Pressable
                disabled={deletingRunId != null}
                onPress={() => setConfirmDeleteRunId(null)}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                className="rounded-lg border border-venflo-border bg-white px-4 py-2.5"
              >
                <AppText variant="body-semibold" className="text-[12px]">Cancel</AppText>
              </Pressable>
              <Pressable
                disabled={deletingRunId != null}
                onPress={async () => {
                  if (confirmDeleteRunId == null) return;
                  const targetId = confirmDeleteRunId;
                  setDeletingRunId(targetId);
                  try {
                    await dispatch(deleteRun({ projId: projectId, runId: targetId })).unwrap();
                    if (selectedRunId === targetId) {
                      setSelectedRunId(null);
                      setStepIndex(0);
                      setPlayheadSeconds(null);
                      setPlaying(false);
                    }
                    setConfirmDeleteRunId(null);
                  } catch (err) {
                    setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Could not delete simulation run.' });
                  } finally {
                    setDeletingRunId(null);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Delete run"
                style={{ backgroundColor: colors.red }}
                className="rounded-lg px-4 py-2.5"
              >
                <AppText variant="body-semibold" className="text-[12px] text-white">
                  {deletingRunId != null ? 'Deleting…' : 'Delete'}
                </AppText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={confirmRerunVisible} transparent animationType="fade" onRequestClose={() => setConfirmRerunVisible(false)}>
        <View className="flex-1 items-center justify-center px-4" style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setConfirmRerunVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close dialog"
          />
          <View
            className="w-full max-w-[380px] rounded-2xl border border-venflo-border bg-white p-4"
            style={{
              elevation: 8,
              shadowColor: '#0E1740',
              shadowOpacity: 0.18,
              shadowRadius: 18,
              shadowOffset: { width: 0, height: 8 },
            }}
          >
            <AppText variant="display-semibold" className="text-[15px]">
              Run simulation again?
            </AppText>
            <AppText tone="soft" className="mt-2 text-[12px] leading-relaxed">
              A simulation has already been run. Running it again will replace the current playback and start a new simulation run.
            </AppText>
            <View className="mt-4 flex-row justify-end gap-2">
              <Pressable
                onPress={() => setConfirmRerunVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                className="rounded-lg border border-venflo-border bg-white px-4 py-2.5"
              >
                <AppText variant="body-semibold" className="text-[12px]">Cancel</AppText>
              </Pressable>
              <Pressable
                onPress={() => {
                  setConfirmRerunVisible(false);
                  handleRun();
                }}
                accessibilityRole="button"
                accessibilityLabel="Run again"
                style={{ backgroundColor: palette.blue }}
                className="rounded-lg px-4 py-2.5"
              >
                <AppText variant="body-semibold" className="text-[12px] text-white">Run again</AppText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ProjectShell>
  );
}
