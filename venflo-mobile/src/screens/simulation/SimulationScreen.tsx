import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, View } from 'react-native';
import Svg from 'react-native-svg';
import Slider from '@react-native-community/slider';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAssets, fetchPlacements, fetchProject, fetchVenueTypes } from '../../store/projectSlice';
import { createRun, fetchAnalytics, fetchRuns } from '../../store/simulationSlice';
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
import { IconPause, IconPlay, IconRefresh } from '../../components/icons/Icons';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import type { SimulationConfig, ZoneAnchors } from '../../api/types';

type Props = NativeStackScreenProps<ProjectStackParamList, 'Simulation'>;

interface PhaseSlider {
  key: string;
  label: string;
  value: number;
  color: string;
  derived?: boolean;
}

interface PhaseDef {
  value: string;
  label: string;
  name: string;
  speed: number;
  note: string;
  distribution: PhaseSlider[] | null;
}

/* Mirrors venflo-web/src/features/planner/Simulation.jsx — each phase has its
 * own destination/participation split and its own Sim_ZoneDistribution keys. */
const PHASES: PhaseDef[] = [
  {
    value: 'reg',
    label: 'Registration',
    name: 'Registration',
    speed: 0.5,
    note: 'Everyone queues at the registration desk, then takes a seat — there is no split to set for this phase.',
    distribution: null,
  },
  {
    value: 'lunch',
    label: 'Lunch Break',
    name: 'Lunch Break',
    speed: 1,
    note: 'Where each seated guest goes during the break. Guests who queue at the buffet return to their own seat afterwards.',
    distribution: [
      { key: 'food', label: 'Queue at the buffet', value: 60, color: '#E0A82E' },
      { key: 'comfort', label: 'Comfort room', value: 25, color: '#1A2B6D' },
      { key: 'exit', label: 'Leave the venue', value: 15, color: '#D33B3B' },
    ],
  },
  {
    value: 'rush',
    label: 'Keynote Rush',
    name: 'Keynote Rush',
    speed: 2,
    note: 'Share of seated occupants who stand up and move to the stage. Everyone else stays in their seat.',
    distribution: [
      { key: 'stage', label: 'Rush the stage', value: 90, color: '#1A2B6D' },
      { key: 'seated', label: 'Stay seated', value: 10, color: '#6B7280', derived: true },
    ],
  },
  {
    value: 'close',
    label: 'Event Close',
    name: 'Event Close',
    speed: 1,
    note: 'Share of seated occupants who evacuate. The rest stay seated and are reported as not evacuated.',
    distribution: [
      { key: 'exit', label: 'Evacuate to the nearest exit', value: 95, color: '#D33B3B' },
      { key: 'seated', label: 'Stay seated', value: 5, color: '#6B7280', derived: true },
    ],
  },
];

const ANCHOR_ZONES = [
  { key: 'food', label: 'Buffet / food' },
  { key: 'comfort', label: 'Comfort room' },
  { key: 'registration', label: 'Registration desk' },
  { key: 'stage', label: 'Stage' },
] as const;

const SPEED_OPTIONS: ChipOption<string>[] = [
  { value: '0.5', label: '0.5×' },
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
];

const PLAYBACK_FACTORS: Record<string, number> = { '0.5': 0.5, '1': 1, '2': 2 };

const PHASE_OPTIONS: ChipOption<string>[] = PHASES.map((p) => ({ value: p.value, label: p.label }));

function defaultDistribution(phase: PhaseDef): Record<string, number> {
  const out: Record<string, number> = {};
  for (const slider of phase.distribution || []) out[slider.key] = slider.value;
  return out;
}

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
  const simStatus = useAppSelector((state) => state.simulation.status);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isPremium = currentUser?.User_Tier === 'premium';

  const [phaseValue, setPhaseValue] = useState('lunch');
  const [dist, setDist] = useState<Record<string, number>>(() => defaultDistribution(PHASES[1]));
  const [speedMult, setSpeedMult] = useState('1');
  const [anchors, setAnchors] = useState<{ zone: string; x: number; y: number }[]>([]);
  const [anchorZone, setAnchorZone] = useState<string>('food');
  const [addingAnchor, setAddingAnchor] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState('1');
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  const phase = PHASES.find((p) => p.value === phaseValue) ?? PHASES[1];
  const sliders = phase.distribution ?? [];
  const editable = sliders.filter((s) => !s.derived);
  const editableTotal = editable.reduce((sum, s) => sum + (dist[s.key] ?? 0), 0);
  const effectiveDist = useMemo(() => {
    const out: Record<string, number> = { ...dist };
    for (const s of sliders.filter((x) => x.derived)) out[s.key] = Math.max(0, 100 - editableTotal);
    return out;
  }, [dist, sliders, editableTotal]);
  const zoneTotal = sliders.length ? sliders.reduce((sum, s) => sum + (effectiveDist[s.key] ?? 0), 0) : 100;
  const totalValid = zoneTotal >= 99 && zoneTotal <= 101;

  useEffect(() => {
    dispatch(fetchProject(projectId));
    dispatch(fetchPlacements(projectId));
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
    if (isPremium) dispatch(fetchRuns(projectId));
  }, [dispatch, projectId, isPremium]);

  // Auto-select the newest run so playback is available on entry.
  useEffect(() => {
    if (selectedRunId != null || runs.length === 0) return;
    const latest = runs[0];
    setSelectedRunId(latest.Sim_ID);
    dispatch(fetchAnalytics({ runId: latest.Sim_ID, includeTimesteps: true }));
  }, [runs, selectedRunId, dispatch]);

  const selectedAnalytics = selectedRunId != null ? analyticsByRun[selectedRunId] : undefined;
  const timesteps = selectedAnalytics?.timesteps ?? null;
  const frameCount = timesteps?.frames.length ?? 0;
  const currentFrame = timesteps && frameCount > 0 ? timesteps.frames[Math.min(frameCount - 1, Math.floor(stepIndex))] : null;

  // Playback ticker — 100 ms keeps the single-path redraw comfortable on mobile.
  useEffect(() => {
    if (!playing || frameCount === 0) return undefined;
    const interval = setInterval(() => {
      setStepIndex((prev) => {
        const next = prev + (PLAYBACK_FACTORS[playbackRate] ?? 1);
        if (next >= frameCount - 1) {
          setPlaying(false);
          return frameCount - 1;
        }
        return next;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [playing, playbackRate, frameCount]);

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
          color: asset?.Asset_Color || '#6B7280',
          rotation: p.AsstP_Rotation || 0,
        };
      }),
    [placements, assets]
  );

  // Engine-reported anchors drive the markers during playback; before a run the
  // planner's own anchor overrides are shown so they can place them.
  const displayAnchors: ZoneAnchors | null = useMemo(() => {
    if (selectedRunId != null && selectedAnalytics?.zone_anchors) return selectedAnalytics.zone_anchors;
    const out: ZoneAnchors = {};
    for (const a of anchors) (out as Record<string, unknown>)[a.zone] = [a.x, a.y];
    return out;
  }, [selectedRunId, selectedAnalytics, anchors]);

  const anchorCentres = useMemo(() => anchorCentresOf(displayAnchors), [displayAnchors]);
  const crowd = useMemo(
    () => (currentFrame ? buildCrowdPaths(currentFrame, scale, anchorCentres) : null),
    [currentFrame, scale, anchorCentres]
  );

  const simClock = timesteps && stepIndex > 0 ? stepIndex * timesteps.stride * timesteps.dt : 0;

  const applyPhase = (value: string) => {
    const next = PHASES.find((p) => p.value === value);
    if (!next) return;
    setPhaseValue(value);
    setDist(defaultDistribution(next));
    setSpeedMult(String(next.speed));
  };

  const handleCanvasPress = useCallback(
    (locationX: number, locationY: number) => {
      if (!addingAnchor) return;
      // The Pressable wraps the SVG exactly; the viewBox padding is 10.
      const mx = (locationX - 10) / scale;
      const my = (locationY - 10) / scale;
      if (mx < 0 || my < 0 || mx > venueWidth || my > venueHeight) return;
      const point = { zone: anchorZone, x: Math.round(mx * 10) / 10, y: Math.round(my * 10) / 10 };
      setAnchors((prev) => [...prev.filter((a) => a.zone !== anchorZone), point]);
      setAddingAnchor(false);
    },
    [addingAnchor, scale, venueWidth, venueHeight, anchorZone]
  );

  const handleRun = async () => {
    if (!totalValid || simStatus === 'loading') return;
    setBanner(null);
    const config: SimulationConfig = {
      Sim_EventPhase: phase.name,
      Sim_ZoneDistribution: sliders.length ? effectiveDist : {},
      Sim_SpeedMultiplier: Number(speedMult),
      Sim_SpawnPoints: anchors,
    };
    try {
      const res = await dispatch(createRun({ projId: projectId, config })).unwrap();
      setSelectedRunId(res.result.run.Sim_ID);
      setStepIndex(0);
      setPlaying(true);
      const m = res.result.metrics;
      const ejected = m.ejected_count ?? 0;
      const unreliable = ejected > m.agent_count * 0.1;
      if (unreliable) {
        setBanner({
          tone: 'error',
          message: `Result unreliable — ${ejected} of ${m.agent_count} agents were lost through the geometry at this density. Lower the attendee count.`,
        });
      } else {
        const rsetNote = m.rset != null ? ` · RSET ${m.rset}s` : '';
        setBanner({
          tone: 'success',
          message: `Run complete — ${m.agent_count} agents · ${m.crowd_reach_percent ?? '—'}% reached zone${rsetNote}`,
        });
      }
      dispatch(fetchRuns(projectId));
    } catch (err) {
      setBanner({ tone: 'error', message: typeof err === 'string' ? err : 'Simulation failed.' });
    }
  };

  const selectRun = (runId: number) => {
    setSelectedRunId(runId);
    setStepIndex(0);
    setPlaying(false);
    dispatch(fetchAnalytics({ runId, includeTimesteps: true }));
  };

  const selectPhaseAnchor = (key: string) => {
    setAnchorZone(key);
    setAddingAnchor(true);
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

        {/* Playback */}
        <SectionHeader title="Crowd playback" />
        <Card className="overflow-hidden p-2">
          <View
            style={{ height: 260 }}
            className="items-center justify-center"
            onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
          >
            {containerWidth > 0 && canvasPlacements.length > 0 ? (
              <Pressable onPress={(e) => handleCanvasPress(e.nativeEvent.locationX, e.nativeEvent.locationY)}>
                <Svg width={svgWidth} height={svgHeight} viewBox={`-10 -10 ${svgWidth} ${svgHeight}`}>
                  <FloorPlanCanvas
                    width={venueWidth}
                    height={venueHeight}
                    doors={blueprintDoors}
                    windows={blueprintWindows}
                    scale={scale}
                    placements={canvasPlacements}
                    zoneAnchors={displayAnchors}
                    crowdPath={crowd?.normal ?? null}
                    crowdPathNear={crowd?.near ?? null}
                    showLabels={false}
                  />
                </Svg>
              </Pressable>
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
                if (!playing && stepIndex >= frameCount - 1) setStepIndex(0);
                setPlaying((prev) => !prev);
              }}
            />
            <IconButton
              icon={<IconRefresh size={15} color="#4B5160" />}
              label="Restart playback"
              disabled={frameCount === 0}
              onPress={() => {
                setStepIndex(0);
                setPlaying(true);
              }}
            />
            <View className="flex-1">
              <FilterChips options={SPEED_OPTIONS} value={playbackRate} onChange={setPlaybackRate} />
            </View>
            <AppText variant="mono" tone="soft" className="text-[11px]">
              {formatSimClock(simClock)}
            </AppText>
          </View>
          <View className="px-2 pb-1">
            <ProgressBar value={frameCount > 1 ? (Math.min(stepIndex, frameCount - 1) / (frameCount - 1)) * 100 : 0} />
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
          actionLabel="Flow Analytics"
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
        <SectionHeader title="Configure" />
        <Card className="p-4">
          <AppText variant="body-semibold" className="mb-2 text-[12.5px]">
            Event phase
          </AppText>
          <FilterChips options={PHASE_OPTIONS} value={phaseValue} onChange={applyPhase} />
          <AppText tone="soft" className="mt-2 text-[11px] leading-relaxed">
            {phase.note}
          </AppText>

          {sliders.length > 0 ? (
            <View className="mt-4">
              <View className="mb-1 flex-row items-center justify-between">
                <AppText variant="body-semibold" className="text-[12.5px]">
                  Crowd distribution
                </AppText>
                <AppText variant="mono" className="text-[11px]" style={{ color: totalValid ? '#1E8E5A' : '#D33B3B' }}>
                  total {zoneTotal}%
                </AppText>
              </View>
              {editable.map((slider) => (
                <View key={slider.key} className="mt-2">
                  <View className="flex-row items-center justify-between">
                    <AppText className="text-[12px]">{slider.label}</AppText>
                    <AppText variant="body-semibold" className="text-[12px]">
                      {dist[slider.key] ?? 0}%
                    </AppText>
                  </View>
                  <Slider
                    minimumValue={0}
                    maximumValue={100}
                    step={5}
                    value={dist[slider.key] ?? 0}
                    onValueChange={(value) => setDist((prev) => ({ ...prev, [slider.key]: value }))}
                    minimumTrackTintColor={slider.color}
                    maximumTrackTintColor="#E2E5EE"
                    thumbTintColor={slider.color}
                  />
                </View>
              ))}
              {sliders
                .filter((s) => s.derived)
                .map((slider) => (
                  <View key={slider.key} className="mt-1 flex-row items-center justify-between">
                    <AppText tone="soft" className="text-[12px]">
                      {slider.label} (remainder)
                    </AppText>
                    <AppText variant="body-semibold" tone="soft" className="text-[12px]">
                      {effectiveDist[slider.key] ?? 0}%
                    </AppText>
                  </View>
                ))}
            </View>
          ) : null}

          <View className="mt-4">
            <AppText variant="body-semibold" className="mb-2 text-[12.5px]">
              Simulation speed
            </AppText>
            <FilterChips options={SPEED_OPTIONS} value={speedMult} onChange={setSpeedMult} />
          </View>

          <View className="mt-4">
            <AppText variant="body-semibold" className="text-[12.5px]">
              Zone anchors
            </AppText>
            <AppText tone="soft" className="mt-0.5 text-[11px] leading-relaxed">
              The engine finds each zone from the placed asset labels. Tap the plan to override where a zone actually is.
            </AppText>
            <View className="mt-2">
              <FilterChips
                options={ANCHOR_ZONES.map((z) => ({ value: z.key, label: z.label }))}
                value={anchorZone}
                onChange={selectPhaseAnchor}
              />
            </View>
            {addingAnchor ? (
              <AppText variant="body-semibold" tone="blue" className="mt-2 text-[11.5px]">
                Tap the plan above to place the {ANCHOR_ZONES.find((z) => z.key === anchorZone)?.label} anchor.
              </AppText>
            ) : null}
            {anchors.length > 0 ? (
              <View className="mt-2">
                {anchors.map((anchor) => (
                  <View key={anchor.zone} className="flex-row items-center justify-between border-b border-venflo-border py-1.5">
                    <AppText className="text-[11.5px]">
                      {ANCHOR_ZONES.find((z) => z.key === anchor.zone)?.label || anchor.zone} — ({anchor.x}m, {anchor.y}m)
                    </AppText>
                    <AppText
                      variant="body-semibold"
                      tone="blue"
                      className="text-[11px]"
                      onPress={() => setAnchors((prev) => prev.filter((a) => a.zone !== anchor.zone))}
                    >
                      Clear
                    </AppText>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <View className="mt-5">
            <AppText variant="body-semibold" tone={totalValid ? 'green' : 'red'} className="mb-2 text-[11.5px]">
              {totalValid ? 'Distribution adds up — ready to run.' : 'Distribution must add up to 100% before running.'}
            </AppText>
            <PrimaryButton
              label={simStatus === 'loading' ? 'Running the crowd model…' : 'Run simulation'}
              busy={simStatus === 'loading'}
              disabled={!totalValid}
              onPress={handleRun}
            />
          </View>
        </Card>
      </ScrollView>
    </ProjectShell>
  );
}
