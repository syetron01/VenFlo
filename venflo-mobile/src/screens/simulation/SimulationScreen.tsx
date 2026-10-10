import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Circle, G, Text as SvgText } from 'react-native-svg';
import Slider from '@react-native-community/slider';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAssets, fetchPlacements, fetchProject, fetchVenueTypes } from '../../store/projectSlice';
import { createRun, fetchAnalytics, fetchCapabilities, fetchRuns } from '../../store/simulationSlice';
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
import { colors } from '../../theme/colors';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import type { SimulationConfig, SimulationScenarioCaps, ZoneAnchors } from '../../api/types';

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

/* Capability key -> the zone name the engine matches a click-to-place override
 * against. `checkin` anchors the registration zone; the residual keys carry no
 * anchor and `exit` is deliberately absent — exits are the venue doors. */
const OVERRIDE_ZONE_FOR_KEY: Record<string, string> = {
  checkin: 'registration',
  food: 'food',
  booth: 'booth',
  stage: 'stage',
  comfort: 'comfort',
};

/* Fallback labels for overrides set under an earlier scenario (stored runs). */
const ZONE_LABELS: Record<string, string> = {
  registration: 'Registration desk',
  food: 'Buffet / food area',
  booth: 'Exhibition booths',
  stage: 'Stage',
  comfort: 'Comfort room',
};

/* Zones FloorPlanCanvas renders from its `zoneAnchors` prop — a capability
 * point that coincides with one of these is already on the canvas. */
const ENGINE_DRAWN_ZONES = new Set(['food', 'comfort', 'registration', 'stage']);

/* Starter split for Circulation & Activity, applied only to the keys the
 * layout can actually serve. The residual share ("stay seated") absorbs the
 * rest, so the split always totals 100 without the planner balancing it. */
const CIRCULATION_DEFAULTS: Record<string, number> = { food: 60, booth: 15, stage: 10, comfort: 10, exit: 5 };

const SPEED_OPTIONS: ChipOption<string>[] = [
  { value: '0.5', label: '0.5×' },
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
];

const PLAYBACK_FACTORS: Record<string, number> = { '0.5': 0.5, '1': 1, '2': 2 };

/* Per-scenario slider defaults, identical to web: the exit scenarios lead with
 * the evacuees and derive the stay share, Arrival has no split, and every
 * other scenario starts each available starter activity at its
 * CIRCULATION_DEFAULTS share. */
function defaultDistribution(scenario: SimulationScenarioCaps): Record<string, number> {
  if (scenario.name === 'Disperse' || scenario.name === 'Evacuation') return { exit: 95 };
  const out: Record<string, number> = {};
  for (const key of scenario.keys) {
    if (key.residual || key.available === false || key.key === 'checkin') continue;
    if (CIRCULATION_DEFAULTS[key.key] != null) out[key.key] = CIRCULATION_DEFAULTS[key.key];
  }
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
  const capabilities = useAppSelector((state) => state.simulation.capabilitiesByProject[projectId]);
  const simStatus = useAppSelector((state) => state.simulation.status);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isPremium = currentUser?.User_Tier === 'premium';

  const [scenarioName, setScenarioName] = useState<string | null>(null);
  const [dist, setDist] = useState<Record<string, number>>({});
  const [speedMult, setSpeedMult] = useState('1');
  const [anchors, setAnchors] = useState<{ zone: string; x: number; y: number }[]>([]);
  const [anchorZone, setAnchorZone] = useState<string | null>(null);
  const [addingAnchor, setAddingAnchor] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState('1');
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  const scenarios = useMemo(() => capabilities?.scenarios ?? [], [capabilities]);
  const currentScenario = scenarios.find((s) => s.name === scenarioName) ?? null;

  /* Capability keys for the selected scenario. Gated activities
   * (available: false) get no slider — the layout cannot serve them — and the
   * informational `checkin` row is shown but never part of the split. */
  const capKeys = currentScenario?.keys ?? [];
  const infoKeys = capKeys.filter((k) => k.key === 'checkin');
  const sliderKeys = capKeys.filter((k) => !k.residual && k.available !== false && k.key !== 'checkin');
  const derivedKeys = capKeys.filter((k) => k.residual);
  const sliders = [...sliderKeys, ...derivedKeys];

  /* Derived shares ("stay seated" / "stay inside") are always the remainder,
   * so a scenario with a single participation slider can never sit at an
   * invalid total without the planner balancing it. */
  const editableTotal = sliderKeys.reduce((sum, k) => sum + (dist[k.key] ?? 0), 0);
  const effectiveDist: Record<string, number> = { ...dist };
  for (const k of derivedKeys) effectiveDist[k.key] = Math.max(0, 100 - editableTotal);
  const zoneTotal = sliders.length ? sliders.reduce((sum, k) => sum + (effectiveDist[k.key] ?? 0), 0) : 100;
  const totalValid = zoneTotal >= 99 && zoneTotal <= 101;

  /* Slider/marker colours per activity, matching web's zone palette. */
  const keyColor = (key: string): string => {
    if (key === 'food') return colors.accent;
    if (key === 'booth') return colors.green;
    if (key === 'exit') return colors.red;
    return palette.blue;
  };

  useEffect(() => {
    dispatch(fetchProject(projectId));
    dispatch(fetchPlacements(projectId));
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
    if (isPremium) {
      dispatch(fetchRuns(projectId));
      // The capability model is premium-gated server-side and every control it
      // feeds is locked for free users, so don't ask for it on the free tier.
      dispatch(fetchCapabilities(projectId));
    }
  }, [dispatch, projectId, isPremium]);

  /* Default the scenario (and its per-key slider defaults) once the capability
   * model arrives; the planner's later choice is kept. */
  useEffect(() => {
    if (!scenarios.length) return;
    if (scenarioName && scenarios.some((s) => s.name === scenarioName)) return;
    const preferred = scenarios.find((s) => s.name === 'Circulation & Activity') || scenarios[0];
    setScenarioName(preferred.name);
    setDist(defaultDistribution(preferred));
    setSpeedMult('1');
    setAddingAnchor(false);
  }, [scenarios, scenarioName]);

  /* Override-capable zones for the selected scenario: every activity key the
   * engine can anchor, gated or not, minus the residual shares. */
  const anchorOptions: { zone: string; label: string }[] = [];
  for (const k of capKeys) {
    const zone = OVERRIDE_ZONE_FOR_KEY[k.key];
    if (zone && !anchorOptions.some((o) => o.zone === zone)) anchorOptions.push({ zone, label: k.label });
  }
  useEffect(() => {
    if (anchorOptions.length && (anchorZone == null || !anchorOptions.some((o) => o.zone === anchorZone))) {
      setAnchorZone(anchorOptions[0].zone);
    }
    // anchorOptions derives from the selected scenario; currentScenario is its stable identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScenario, anchorZone]);

  const zoneLabel = (zone: string) => anchorOptions.find((o) => o.zone === zone)?.label || ZONE_LABELS[zone] || zone;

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
          name: asset?.Asset_Name, artworkKey: asset?.Asset_ArtworkKey, artworkImage: asset?.Asset_ArtworkImage,
          color: asset?.Asset_Color || '#6B7280',
          rotation: p.AsstP_Rotation || 0,
        };
      }),
    [placements, assets]
  );

  // Engine-reported anchors drive the markers during playback (legacy stored
  // runs included); the planner's override points stand in only when no engine
  // anchors are available and are drawn as their own dashed markers.
  const engineAnchors = selectedAnalytics?.zone_anchors ?? null;
  const overrideAnchors: ZoneAnchors = useMemo(() => {
    const out: ZoneAnchors = {};
    for (const a of anchors) (out as Record<string, unknown>)[a.zone] = [a.x, a.y];
    return out;
  }, [anchors]);
  const highlightAnchors = engineAnchors ?? overrideAnchors;
  const anchorCentres = useMemo(() => anchorCentresOf(highlightAnchors), [highlightAnchors]);

  const engineZonePoint = (zone: string): [number, number] | null => {
    if (!engineAnchors) return null;
    const value = (engineAnchors as Record<string, unknown>)[zone];
    return Array.isArray(value) && typeof value[0] === 'number' && typeof value[1] === 'number'
      ? [value[0], value[1]]
      : null;
  };

  /* Every anchor each capability key resolved, minus the points already drawn
   * as an engine marker and zones the planner has overridden — the override
   * marker replaces that zone's whole list. */
  const overriddenZones = new Set(anchors.map((a) => a.zone));
  const capabilityAnchors: AnchorMarker[] = [];
  for (const k of capKeys) {
    const zone = OVERRIDE_ZONE_FOR_KEY[k.key] ?? k.key;
    if (overriddenZones.has(zone)) continue;
    const enginePoint = ENGINE_DRAWN_ZONES.has(zone) ? engineZonePoint(zone) : null;
    const points = (k.anchors ?? []).filter(
      (p) => !enginePoint || Math.abs(enginePoint[0] - p[0]) > 0.05 || Math.abs(enginePoint[1] - p[1]) > 0.05
    );
    points.forEach((point, idx) => {
      capabilityAnchors.push({ id: `${k.key}-${idx}`, key: k.key, label: k.label, point, first: idx === 0 });
    });
  }
  const crowd = useMemo(
    () => (currentFrame ? buildCrowdPaths(currentFrame, scale, anchorCentres) : null),
    [currentFrame, scale, anchorCentres]
  );

  const simClock = timesteps && stepIndex > 0 ? stepIndex * timesteps.stride * timesteps.dt : 0;

  const applyScenario = (name: string) => {
    const next = scenarios.find((s) => s.name === name);
    if (!next) return;
    setScenarioName(name);
    setDist(defaultDistribution(next));
    setSpeedMult('1');
    setAddingAnchor(false);
  };

  const handleCanvasPress = useCallback(
    (locationX: number, locationY: number) => {
      if (!addingAnchor || anchorZone == null) return;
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
    if (!currentScenario || !totalValid || simStatus === 'loading') return;
    setBanner(null);
    const config: SimulationConfig = {
      Sim_EventPhase: currentScenario.name,
      // The scenario's own key set. Arrival has no split: post an empty object
      // rather than the informational `checkin` key.
      Sim_ZoneDistribution: sliders.length ? effectiveDist : {},
      Sim_SpeedMultiplier: Number(speedMult),
      // Sim_SpawnPoints carries the zone-anchor overrides; each entry must
      // include its `zone` or the engine has nothing to match it against.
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

  const selectAnchorZone = (key: string) => {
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
                    zoneAnchors={engineAnchors}
                    crowdPath={crowd?.normal ?? null}
                    crowdPathNear={crowd?.near ?? null}
                    showLabels={false}
                  />
                  {/* Resolved activity anchors — where a run would place each
                      zone today. An overridden zone shows only the override
                      marker below. */}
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
                  {/* Zone anchor overrides — one point per activity */}
                  {anchors.map((anchor) => (
                    <G key={anchor.zone} transform={`translate(${anchor.x * scale} ${anchor.y * scale})`}>
                      <Circle r={7} fill={palette.blue} />
                      <Circle r={12} fill="none" stroke={palette.blue} strokeWidth={1.2} strokeDasharray="2,2" />
                      <SvgText x={14} y={3.5} fontSize={8.5} fontWeight="bold" fill={palette.blue}>
                        {zoneLabel(anchor.zone)}
                      </SvgText>
                    </G>
                  ))}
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
            Scenario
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

              {/* Arrival's check-in desk is informational: everyone queues, so
                  there is no destination split to set. */}
              {infoKeys.map((k) => {
                const count = k.count ?? null;
                return (
                  <View key={k.key} className="mt-3">
                    <View className="flex-row items-center justify-between">
                      <AppText className="text-[12px]">{k.label}</AppText>
                      <AppText variant="body-semibold" tone="soft" className="text-[12px]">
                        {k.source === 'asset' ? `${count ?? '—'} placed` : k.source === 'override' ? 'Override set' : 'None placed'}
                      </AppText>
                    </View>
                    <AppText tone="soft" className="mt-0.5 text-[11px] leading-relaxed">
                      {k.source === 'asset'
                        ? `Attendees queue at ${count === 1 ? 'the placed desk' : `the ${count ?? '—'} placed desks`}, then take a seat — no split to set.`
                        : 'No desk is placed, so attendees head straight to their seats — no split to set.'}
                    </AppText>
                  </View>
                );
              })}

              {sliders.length > 0 ? (
                <View className="mt-4">
                  <View className="mb-1 flex-row items-center justify-between">
                    <AppText variant="body-semibold" className="text-[12.5px]">
                      Crowd distribution
                    </AppText>
                    <AppText variant="mono" className="text-[11px]" style={{ color: totalValid ? colors.green : colors.red }}>
                      total {zoneTotal}%
                    </AppText>
                  </View>
                  {sliderKeys.map((k) => (
                    <View key={k.key} className="mt-2">
                      <View className="flex-row items-center justify-between">
                        <AppText className="text-[12px]">{k.label}</AppText>
                        <AppText variant="body-semibold" className="text-[12px]">
                          {dist[k.key] ?? 0}%
                        </AppText>
                      </View>
                      <Slider
                        minimumValue={0}
                        maximumValue={100}
                        step={5}
                        value={dist[k.key] ?? 0}
                        onValueChange={(value) => setDist((prev) => ({ ...prev, [k.key]: value }))}
                        minimumTrackTintColor={keyColor(k.key)}
                        maximumTrackTintColor={colors.border}
                        thumbTintColor={keyColor(k.key)}
                      />
                    </View>
                  ))}
                  {derivedKeys.map((k) => (
                    <View key={k.key} className="mt-1 flex-row items-center justify-between">
                      <AppText tone="soft" className="text-[12px]">
                        {k.label} (remainder)
                      </AppText>
                      <AppText variant="body-semibold" tone="soft" className="text-[12px]">
                        {effectiveDist[k.key] ?? 0}%
                      </AppText>
                    </View>
                  ))}
                </View>
              ) : null}
            </>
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
            {!currentScenario ? (
              <AppText tone="soft" className="mt-2 text-[11px] leading-relaxed">
                Loading scenario options…
              </AppText>
            ) : anchorOptions.length > 0 ? (
              <View className="mt-2">
                <FilterChips
                  options={anchorOptions.map((z) => ({ value: z.zone, label: z.label }))}
                  value={anchorZone ?? ''}
                  onChange={selectAnchorZone}
                />
              </View>
            ) : (
              <AppText tone="soft" className="mt-2 text-[11px] leading-relaxed">
                This scenario follows the venue's doors and seats — there is no activity anchor to override.
              </AppText>
            )}
            {addingAnchor ? (
              <AppText variant="body-semibold" tone="blue" className="mt-2 text-[11.5px]">
                Tap the plan above to place the {anchorZone ? zoneLabel(anchorZone) : ''} anchor.
              </AppText>
            ) : null}
            {anchors.length > 0 ? (
              <View className="mt-2">
                {anchors.map((anchor) => (
                  <View key={anchor.zone} className="flex-row items-center justify-between border-b border-venflo-border py-1.5">
                    <AppText className="text-[11.5px]">
                      {zoneLabel(anchor.zone)} — ({anchor.x}m, {anchor.y}m)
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
            <AppText variant="body-semibold" tone={!currentScenario ? 'soft' : totalValid ? 'green' : 'red'} className="mb-2 text-[11.5px]">
              {!currentScenario
                ? 'Loading scenario options…'
                : totalValid
                  ? 'Distribution adds up — ready to run.'
                  : 'Distribution must add up to 100% before running.'}
            </AppText>
            <PrimaryButton
              label={simStatus === 'loading' ? 'Running the crowd model…' : 'Run simulation'}
              busy={simStatus === 'loading'}
              disabled={!currentScenario || !totalValid}
              onPress={handleRun}
            />
          </View>
        </Card>
      </ScrollView>
    </ProjectShell>
  );
}
