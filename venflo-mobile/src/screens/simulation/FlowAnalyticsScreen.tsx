import { useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import Svg from 'react-native-svg';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAssets, fetchPlacements, fetchProject, fetchVenueTypes } from '../../store/projectSlice';
import { deleteRun, fetchAnalytics, fetchRuns } from '../../store/simulationSlice';
import { IconX } from '../../components/icons/Icons';
import FloorPlanCanvas, { type CanvasPlacement } from '../floorplan/FloorPlanCanvas';
import { useBlueprint } from '../floorplan/useBlueprint';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import CrowdChart from '../../components/CrowdChart';
import ZoneCrowdChart from '../../components/ZoneCrowdChart';
import {
  displayZonePercentages,
  formatDurationSeconds,
  legacyZoneShareRows,
  serverZoneShareRows,
  zoneLabel,
} from '../../components/zoneSeries';
import MetricCard from '../../components/MetricCard';
import PremiumLock from '../../components/PremiumLock';
import PrimaryButton from '../../components/PrimaryButton';
import ProjectShell from '../../components/ProjectShell';
import SectionHeader from '../../components/SectionHeader';
import SegmentedControl from '../../components/SegmentedControl';
import type { ChipOption } from '../../components/FilterChips';
import type { PerMinutePoint } from '../../api/types';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { generateAndShareReport } from '../../utils/reportExport';
import { colors } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import SimulationGatePreview from './SimulationGatePreview';

type Props = NativeStackScreenProps<ProjectStackParamList, 'FlowAnalytics'>;

type Tab = 'heatmap' | 'status' | 'chart';

/* Mirrors venflo-web's flow zone labels — legacy keys (and any key an older
 * run stored) simply render verbatim via the fallback. */
const ZONE_LABELS: Record<string, string> = {
  food: 'Food Area',
  comfort: 'Comfort Room',
  exit: 'Exit',
  booth: 'Exhibition Booths',
  stage: 'Stage',
  registration: 'Registration',
};

const ZONE_COLOR_FALLBACK = '#6B7280';

const TABS: ChipOption<Tab>[] = [
  { value: 'heatmap', label: 'Heatmap' },
  { value: 'status', label: 'Status' },
  { value: 'chart', label: 'Chart' },
];

function num(value: number | null | undefined, digits = 1, suffix = ''): string {
  if (value == null) return '—';
  return `${Number(value).toFixed(digits)}${suffix}`;
}

export default function FlowAnalyticsScreen({ route, navigation }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId)
    || (state.projects.currentProject?.Proj_ID === projectId ? state.projects.currentProject : null));
  const cachedPlacements = useAppSelector((state) => state.projects.placements[projectId]);
  const placements = cachedPlacements || [];
  const assets = useAppSelector((state) => state.projects.assets);
  const cachedRuns = useAppSelector((state) => state.simulation.runsByProject[projectId]);
  const runs = cachedRuns || [];
  const runStatus = useAppSelector((state) => state.simulation.runStatusByProject[projectId]);
  const runError = useAppSelector((state) => state.simulation.runErrorsByProject[projectId]);
  const analyticsErrors = useAppSelector((state) => state.simulation.analyticsErrorsByRun);
  const analyticsByRun = useAppSelector((state) => state.simulation.analyticsByRun);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const isPremium = currentUser?.User_Tier === 'premium';

  const [selectedRunId, setSelectedRunId] = useState<number | null>(() => cachedRuns?.[0]?.Sim_ID ?? null);
  const [tab, setTab] = useState<Tab>('heatmap');
  const [selectedZone, setSelectedZone] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null);
  const [confirmDeleteRunId, setConfirmDeleteRunId] = useState<number | null>(null);
  const [deletingRunId, setDeletingRunId] = useState<number | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    dispatch(fetchProject(projectId));
    if (cachedPlacements === undefined) dispatch(fetchPlacements(projectId));
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
    if (isPremium) dispatch(fetchRuns(projectId));
  }, [dispatch, projectId, isPremium, cachedPlacements !== undefined]);

  useEffect(() => {
    if (selectedRunId != null && runs.some((run) => run.Sim_ID === selectedRunId)) return;
    setSelectedRunId(runs[0]?.Sim_ID ?? null);
  }, [runs, selectedRunId]);

  const analytics = selectedRunId != null ? analyticsByRun[selectedRunId] : undefined;

  // Only fetch when the run isn't cached — a playback payload (with timesteps)
  // must not be replaced by a lighter response.
  useEffect(() => {
    if (selectedRunId != null && !analyticsByRun[selectedRunId]) {
      dispatch(fetchAnalytics({ runId: selectedRunId }));
    }
  }, [selectedRunId, analyticsByRun, dispatch]);

  useEffect(() => {
    setSelectedZone(null);
  }, [selectedRunId]);

  const openZone = (zone: string | null | undefined) => {
    if (!zone) return;
    setSelectedZone(zone);
    setTab('chart');
  };

  const selectedRun = runs.find((r) => r.Sim_ID === selectedRunId) ?? null;

  const serverShares = useMemo(
    () => serverZoneShareRows(analytics?.zone_shares),
    [analytics?.zone_shares]
  );
  const legacyShares = useMemo(
    () => (serverShares.length > 0
      ? null
      : legacyZoneShareRows(
        analytics?.per_minute,
        analytics?.zone_sources,
        analytics?.phase ?? selectedRun?.Sim_EventPhase,
      )),
    [serverShares.length, analytics?.per_minute, analytics?.zone_sources,
      analytics?.phase, selectedRun?.Sim_EventPhase]
  );
  const zoneShareRows = serverShares.length > 0 ? serverShares : legacyShares?.rows ?? [];
  const zoneCirculation = serverShares.length > 0
    ? Number(analytics?.circulation_share_pct) || 0
    : legacyShares?.circulation ?? 0;
  const zoneApproximate = serverShares.length === 0 && Boolean(legacyShares?.approximate);
  const zoneDisplay = displayZonePercentages(zoneShareRows, zoneCirculation);
  const zoneTotalMass = zoneShareRows.reduce((total, row) => total + row.share, 0)
    + Math.max(0, zoneCirculation);

  const timelinePoints = useMemo<PerMinutePoint[]>(
    () => analytics?.per_minute ?? [],
    [analytics?.per_minute]
  );

  const runStatusText = analytics?.quality?.status ?? 'Unavailable';
  const engineText = analytics?.engine ?? 'Unavailable';
  const bottleneck = analytics?.bottleneck || analytics?.Far_Bottleneck || null;
  const travelTime = analytics?.evacuation_travel_time
    ?? (selectedRun?.Sim_EventPhase?.toLowerCase().includes('evacuation') ? (analytics?.Far_AvgTimeToZone ?? null) : null);

  const zoneColors: Record<string, string> = {
    food: colors.accent,
    comfort: palette.blue,
    booth: '#8B5CF6',
    stage: '#F59E0B',
    registration: colors.green,
    exit: colors.red,
  };

  const blueprint = useBlueprint(project);
  const snapshot = analytics?.layout;
  const { width: rawWidth, height: rawHeight, doors: blueprintDoors, windows: blueprintWindows } = snapshot?.geometry || blueprint;
  const venueWidth = (rawWidth && rawWidth > 0) ? rawWidth : (blueprint.width > 0 ? blueprint.width : 20);
  const venueHeight = (rawHeight && rawHeight > 0) ? rawHeight : (blueprint.height > 0 ? blueprint.height : 15);

  const canvasPlacements: CanvasPlacement[] = useMemo(
    () => snapshot ? [
      ...snapshot.placements.map((p, index) => ({
        AsstP_ID: index, x: p.x, y: p.y, w: p.w, h: p.h,
        label: p.label || p.name || '', name: p.name,
        color: p.color || '#6B7280', rotation: p.rotation || 0,
        artworkKey: p.artwork_key || undefined, artworkImage: p.artwork_image,
        config: p.config ?? (p.seats ? { chairs: p.seats } : null),
      })),
      ...(snapshot.geometry.columns || []).map((p, index) => ({
        AsstP_ID: -index - 1, x: p.x, y: p.y, w: p.width, h: p.height,
        label: 'Column', color: '#4A5568',
      })),
    ] : [
      ...placements.map((p) => {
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
      ...(blueprint.columns || []).map((p, index) => ({
        AsstP_ID: -index - 1, x: p.x, y: p.y, w: p.width, h: p.height,
        label: 'Column', color: '#4A5568',
      })),
    ],
    [placements, assets, snapshot, blueprint.columns]
  );

  const bounds = useMemo(() => {
    let minX = 0;
    let minY = 0;
    let maxX = venueWidth;
    let maxY = venueHeight;
    const pts = (snapshot?.geometry?.boundary || blueprint.boundary)?.points;
    if (Array.isArray(pts)) {
      for (const pt of pts) {
        if (Array.isArray(pt) && pt.length >= 2) {
          minX = Math.min(minX, Number(pt[0]) || 0);
          minY = Math.min(minY, Number(pt[1]) || 0);
          maxX = Math.max(maxX, Number(pt[0]) || 0);
          maxY = Math.max(maxY, Number(pt[1]) || 0);
        }
      }
    }
    for (const p of canvasPlacements) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + p.w);
      maxY = Math.max(maxY, p.y + p.h);
    }
    return { minX, minY, maxX, maxY };
  }, [venueWidth, venueHeight, snapshot?.geometry?.boundary, blueprint.boundary, canvasPlacements]);

  const spanW = Math.max(1, bounds.maxX - bounds.minX);
  const spanH = Math.max(1, bounds.maxY - bounds.minY);
  const scale = containerWidth > 0 ? Math.min((containerWidth - 32) / spanW, 280 / spanH) : 14;

  const heatmap = showHeatmap && !analytics?.stale ? analytics?.heatmap ?? null : null;

  const worstCell = useMemo(() => {
    const grid = analytics?.heatmap?.grid;
    if (!grid || grid.length === 0) return null;
    let bestIndex = 0;
    for (let i = 1; i < grid.length; i += 1) if (grid[i] > grid[bestIndex]) bestIndex = i;
    if (grid[bestIndex] <= 0) return null;
    const heat = analytics?.heatmap;
    if (!heat) return null;
    const col = bestIndex % heat.gx;
    const row = Math.floor(bestIndex / heat.gx);
    return { x: (col + 0.5) * heat.cell, y: (row + 0.5) * heat.cell, value: grid[bestIndex] };
  }, [analytics]);

  const handleExport = async () => {
    if (selectedRunId == null) return;
    setExportBusy(true);
    setBanner(null);
    try {
      // Frozen Flow Analytics snapshot; also lands in Generated Reports.
      const result = await generateAndShareReport(projectId, {
        Rprt_Type: 'Flow Analytics',
        Rprt_Format: 'PDF',
        Sim_ID: selectedRunId,
      });
      setBanner({
        tone: 'success',
        message: result === 'cached' ? 'Report saved to the app cache.' : 'Report generated and shared.',
      });
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setExportBusy(false);
    }
  };

  if (!isPremium) {
    return (
      <ProjectShell projectId={projectId} active="flow">
        <View className="p-4">
          <PremiumLock message="Heat map is a Premium feature — heatmaps, crowd status, and simulation reports unlock with the full engine." />
        </View>
      </ProjectShell>
    );
  }

  return (
    <ProjectShell projectId={projectId} active="flow">
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}
        {analytics?.stale ? <Banner tone="info" message="Layout changed. These results describe an older layout. Run a new simulation to update the Heat Map." /> : null}

        <View className="mb-3 flex-row items-center justify-between">
          <AppText variant="body-bold" className="text-[16px]">Heat Map</AppText>
          <View className="flex-row items-center gap-2">
            <PrimaryButton
              label="Statistics"
              variant="secondary"
              onPress={() => navigation.navigate('Reports', { projectId })}
            />
            <PrimaryButton label={runStatus === 'loading' && cachedRuns !== undefined ? 'Refreshing…' : 'Refresh runs'} variant="secondary" disabled={runStatus === 'loading'} onPress={() => dispatch(fetchRuns({ projId: projectId, force: true }))} />
          </View>
        </View>
        {cachedRuns !== undefined && !!runError && <Banner tone="error" message="Could not refresh runs. Showing the saved results; use Refresh runs to try again." />}
        {runs.length === 0 ? (
          <SimulationGatePreview blueprint={blueprint} placements={canvasPlacements} width={containerWidth} onLayout={setContainerWidth}
            loading={cachedRuns === undefined && runStatus !== 'failed'} error={cachedRuns === undefined ? runError : null}
            onRetry={() => dispatch(fetchRuns({ projId: projectId, force: true }))} onSimulation={() => navigation.navigate('Simulation', { projectId })} />
        ) : (
          <>
            {selectedRun ? (
              <AppText tone="soft" className="mb-3 text-[11.5px]">
                Frozen snapshot — {analytics?.phase || selectedRun.Sim_EventPhase} run
                {analytics?.Far_GeneratedAt ? ` · ${formatDateTime(analytics.Far_GeneratedAt, prefs)}` : ''}
              </AppText>
            ) : null}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {runs.map((run) => {
                const active = run.Sim_ID === selectedRunId;
                return (
                  <View
                    key={run.Sim_ID}
                    style={active ? { borderColor: palette.blue, backgroundColor: palette.blueTint } : undefined}
                    className={`flex-row items-center gap-2 rounded-xl border px-3.5 py-2 ${active ? '' : 'border-venflo-border bg-white'}`}
                  >
                    <Pressable onPress={() => setSelectedRunId(run.Sim_ID)}>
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

            <View className="mt-3">
              <SegmentedControl options={TABS} value={tab} onChange={setTab} />
            </View>

            {!analytics ? (
              <View className="mt-4">
                <Card className="p-4">
                  <View className="flex-row items-center gap-2">
                    {selectedRunId != null && !analyticsErrors[selectedRunId] && (
                      <ActivityIndicator size="small" color={palette.blue} />
                    )}
                    <AppText tone="soft" className="text-[12px] flex-1">
                      {selectedRunId != null && analyticsErrors[selectedRunId]
                        ? 'Could not load detailed payload for this run. Showing saved run metrics.'
                        : 'Loading analytics…'}
                    </AppText>
                  </View>
                  {selectedRunId != null && !!analyticsErrors[selectedRunId] && (
                    <PrimaryButton
                      label="Retry analytics"
                      className="mt-3"
                      variant="secondary"
                      onPress={() => dispatch(fetchAnalytics({ runId: selectedRunId }))}
                    />
                  )}
                </Card>
              </View>
            ) : null}

            {analytics && tab === 'heatmap' ? (
              <>
                <View className="mt-3 rounded-xl border border-venflo-border bg-white px-3.5 py-2.5">
                  <View className="flex-row items-center justify-between">
                    <AppText variant="body-semibold" className="text-[12.5px]">
                      Heatmap overlay
                    </AppText>
                    <Switch
                      value={showHeatmap && !analytics.stale}
                      onValueChange={setShowHeatmap}
                      disabled={!analytics.heatmap || Boolean(analytics.stale)}
                      trackColor={{ true: palette.blue, false: '#CDD1DC' }}
                    />
                  </View>
                  {analytics.stale ? (
                    <AppText tone="soft" className="mt-1 text-[11px]">
                      Heatmap hidden while layout is modified — run a new simulation to update.
                    </AppText>
                  ) : null}
                </View>
                <Card className="mt-3 overflow-hidden p-2">
                  <View className="mb-1.5 flex-row items-center justify-between px-1">
                    <AppText variant="mono" tone="soft" className="text-[9.5px] uppercase tracking-[0.08em]">
                      {snapshot ? 'Saved Run Layout' : 'Current Layout · Run Plan Not Saved'}
                    </AppText>
                    {analytics.stale && (
                      <View className="rounded-full bg-venflo-accent-light px-2 py-0.5">
                        <AppText variant="mono" className="text-[9px]" style={{ color: '#9A6B00' }}>
                          Layout Modified
                        </AppText>
                      </View>
                    )}
                  </View>
                  <View
                    style={{ height: 280 }}
                    className="items-center justify-center"
                    onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
                  >
                    {containerWidth > 0 && venueWidth > 0 && venueHeight > 0 ? (
                      <Svg
                        width={spanW * scale + 20}
                        height={spanH * scale + 20}
                        viewBox={`${bounds.minX * scale - 10} ${bounds.minY * scale - 10} ${spanW * scale + 20} ${spanH * scale + 20}`}
                      >
                        <FloorPlanCanvas
                          boundary={snapshot?.geometry?.boundary || blueprint.boundary}
                          width={venueWidth}
                          height={venueHeight}
                          doors={blueprintDoors}
                          windows={blueprintWindows}
                          scale={scale}
                          placements={canvasPlacements}
                          heatmap={heatmap}
                          bottleneck={bottleneck}
                          bottleneckSelected={Boolean(selectedZone && bottleneck?.zone === selectedZone)}
                          onSelectBottleneck={openZone}
                          showLabels={false}
                        />
                      </Svg>
                    ) : (
                      <ActivityIndicator size="small" color={palette.blue} />
                    )}
                  </View>
                </Card>

                <View className="mt-3 flex-row items-center gap-3 rounded-xl border border-venflo-border bg-white px-3 py-2.5">
                  <AppText variant="mono" tone="soft" className="text-[9.5px] uppercase tracking-[0.1em]">
                    Density
                  </AppText>
                  <View className="flex-row items-center gap-1">
                    <View className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: '#2255C7' }} />
                    <View className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: '#4FA8E8' }} />
                    <View className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: '#E0A82E' }} />
                    <View className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: '#E8722C' }} />
                    <View className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: '#D33B3B' }} />
                  </View>
                  <AppText tone="soft" className="flex-1 text-right text-[10px]">
                    avg walkers per {analytics.heatmap?.cell ?? 1} m² cell
                  </AppText>
                </View>

                <Card className="mt-3 p-4">
                  <View className="flex-row items-center justify-between gap-2">
                    <AppText variant="body-semibold" className="text-[12.5px]">
                      Congestion
                    </AppText>
                    {bottleneck?.zone ? (
                      <TouchableOpacity
                        onPress={() => openZone(bottleneck.zone)}
                        accessibilityRole="button"
                        hitSlop={8}
                      >
                        <AppText variant="body-semibold" tone="blue" className="text-[11.5px]">
                          View {zoneLabel(bottleneck.zone)} chart →
                        </AppText>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <AppText tone="soft" className="mt-1 text-[11.5px] leading-relaxed">
                    {bottleneck
                      ? `Peak of ${bottleneck.count} agents around (${num(bottleneck.cell?.[0])}, ${num(
                          bottleneck.cell?.[1]
                        )}) m${bottleneck.zone ? ` — zone: ${zoneLabel(bottleneck.zone)} (tap marker or link for timeline)` : ''}.`
                      : 'No bottleneck recorded for this run.'}
                    {worstCell
                      ? ` Worst 1 m² cell averages ${worstCell.value.toFixed(1)} walkers at (${worstCell.x.toFixed(1)}, ${worstCell.y.toFixed(
                          1
                        )}) m.`
                      : ''}
                  </AppText>
                </Card>
              </>
            ) : null}

            {(analytics || selectedRun) && tab === 'status' ? (
              <>
                <SectionHeader title="Evacuation" />
                <View className="flex-row gap-3">
                  <MetricCard
                    label="Evacuation travel"
                    value={num(travelTime, 1, ' s')}
                    hint={selectedRun?.Sim_EventPhase?.toLowerCase().includes('evacuation') ? 'complete evacuation' : 'applicable to evacuation runs'}
                  />
                  <MetricCard
                    label="ASET"
                    value="Not measured"
                    hint="no fire or smoke model"
                    tone="amber"
                  />
                </View>
                <View className="mt-3 flex-row gap-3">
                  <MetricCard label="Avg time to zone" value={num(analytics?.Far_AvgTimeToZone, 1, ' s')} />
                  <MetricCard
                    label="Crowd reach"
                    value={num(analytics?.Far_CrowdReachPercent, 0, '%')}
                    hint={
                      analytics?.reached_count != null
                        ? `${analytics.reached_count} of ${analytics.reach_denominator ?? analytics.participant_count ?? analytics.agent_count ?? '—'}`
                        : undefined
                    }
                    tone={(analytics?.Far_CrowdReachPercent ?? 0) >= 90 ? 'green' : 'amber'}
                  />
                </View>
                <View className="mt-3 flex-row gap-3">
                  <MetricCard label="Max crowd" value={num(analytics?.Far_MaxCrowdCount, 0)} hint="agents at once" />
                  <MetricCard label="Nearest exit" value={num(analytics?.Far_NearestExitDist, 1, ' m')} />
                </View>

                {analytics?.arrival ? (() => {
                  const counts = (analytics.arrival as Record<string, any>).counts ?? analytics.arrival;
                  const settled = Number(counts.seated ?? 0) + Number(counts.standing ?? 0);
                  const notAdmitted = Number(counts.waiting_to_enter ?? 0) + Number(counts.lost ?? 0);
                  return (
                    <>
                      <SectionHeader title="Arrival outcome" />
                      <Card className="p-4">
                        <InfoRow label="Admitted" value={num(Number(counts.admitted ?? 0), 0)} />
                        <InfoRow label="Seated" value={num(Number(counts.seated ?? 0), 0)} />
                        <InfoRow label="Standing" value={num(Number(counts.standing ?? 0), 0)} />
                        <InfoRow label="Settled total" value={num(settled, 0)} />
                        <InfoRow label="Waiting / not admitted" value={num(notAdmitted, 0)} last />
                      </Card>
                    </>
                  );
                })() : null}

                <SectionHeader title="Run integrity" />
                <Card className="p-4">
                  <InfoRow label="Status" value={runStatusText} />
                  <InfoRow label="Engine" value={engineText} />
                  <InfoRow label="Agents simulated" value={num(analytics?.agent_count, 0)} />
                  <InfoRow label="Requested occupancy" value={num(analytics?.requested_occupancy, 0)} />
                  <InfoRow label="Participants" value={num(analytics?.participant_count, 0)} />
                  <InfoRow label="Occupant load" value={num(analytics?.occupant_load, 0)} />
                  {analytics?.seat_capacity != null && (
                    <InfoRow label="Seat capacity" value={num(analytics.seat_capacity, 0)} />
                  )}
                  {analytics?.unseated_count != null && (
                    <InfoRow label="Standing (unseated)" value={num(analytics.unseated_count, 0)} />
                  )}
                  {analytics?.not_evacuated_count != null && (
                    <InfoRow label="Not confirmed outside" value={num(analytics.not_evacuated_count, 0)} />
                  )}
                  {analytics?.ejected_count != null && (
                    <InfoRow label="Ejected through geometry" value={num(analytics.ejected_count, 0)} />
                  )}
                  {analytics?.spawn_failed_count != null && (
                    <InfoRow
                      label={analytics?.arrival ? 'Still waiting to enter' : 'Spawn failures'}
                      value={num(analytics.spawn_failed_count, 0)}
                      last
                    />
                  )}
                </Card>

                <AppText tone="soft" className="mt-3 text-[11.5px] leading-relaxed">
                  Travel time measures movement only. Full RSET and ASET are not measured. Run completion does not establish venue accuracy.
                </AppText>
                {analytics?.quality?.warnings?.map((warning) => (
                  <View className="mt-3" key={warning}>
                    <Banner tone="info" message={warning} />
                  </View>
                ))}

                {(analytics?.ejected_count ?? 0) > 0 ? (
                  <View className="mt-3">
                    <Banner
                      tone="info"
                      message="Ejected agents mean the crowd model broke down at this density — it is not a venue capacity finding. Lower the attendee count for a reliable result."
                    />
                  </View>
                ) : null}

                <SectionHeader title="Export" />
                <PrimaryButton
                  label={exportBusy ? 'Generating…' : 'Export report (PDF)'}
                  busy={exportBusy}
                  onPress={handleExport}
                />
              </>
            ) : null}

            {(analytics || selectedRun) && tab === 'chart' ? (
              <>
                {selectedZone ? (
                  <>
                    <SectionHeader title="Zone timeline" />
                    <ZoneCrowdChart
                      points={timelinePoints}
                      zone={selectedZone}
                      onClose={() => setSelectedZone(null)}
                    />
                  </>
                ) : null}

                <SectionHeader title="Crowd over time" />
                <CrowdChart points={timelinePoints} />
                <Card className="mt-3 p-4">
                  <AppText tone="soft" className="text-[11px] leading-relaxed">
                    Moving and seated counts sampled every 5 seconds of simulated time. Values come from the frozen run — re-run
                    the simulation after any layout change to refresh them.
                  </AppText>
                </Card>

                <SectionHeader title="Crowd-time per zone" />
                <Card className="p-4">
                  {zoneTotalMass > 0 ? (
                    <>
                      {zoneShareRows.map((row, index) => {
                        const color = zoneColors[row.zone] ?? ZONE_COLOR_FALLBACK;
                        const percent = zoneDisplay.values[index] ?? 0;
                        return (
                          <TouchableOpacity
                            key={row.zone}
                            onPress={() => setSelectedZone(row.zone)}
                            accessibilityRole="button"
                            className={index === zoneShareRows.length - 1 ? '' : 'mb-3'}
                          >
                            <View className="flex-row items-center justify-between">
                              <View className="flex-row items-center gap-1.5 flex-1 mr-2">
                                <View className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
                                <AppText variant="body-semibold" className="text-[11.5px]" numberOfLines={1}>
                                  {ZONE_LABELS[row.zone] ?? row.zone}
                                </AppText>
                                {row.defaultPosition ? (
                                  <AppText tone="soft" className="text-[9px]">
                                    default position
                                  </AppText>
                                ) : null}
                              </View>
                              <AppText variant="body-semibold" className="text-[11.5px]">
                                {percent}%
                              </AppText>
                            </View>
                            <View className="mt-1.5 h-1.5 overflow-hidden rounded bg-venflo-gray-100">
                              <View className="h-full rounded" style={{ width: `${percent}%`, backgroundColor: color }} />
                            </View>
                            {row.peak > 0 ? (
                              <AppText tone="soft" className="mt-1 text-[10px]">
                                Peak {row.peak} at {formatDurationSeconds(row.peakT)}
                              </AppText>
                            ) : null}
                          </TouchableOpacity>
                        );
                      })}
                      {zoneDisplay.circulation > 0 ? (
                        <View>
                          <View className="flex-row items-center justify-between">
                            <View className="flex-row items-center gap-1.5">
                              <View className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: '#9CA3AF' }} />
                              <AppText variant="body-semibold" className="text-[11.5px]">
                                Circulation / in transit
                              </AppText>
                            </View>
                            <AppText variant="body-semibold" className="text-[11.5px]">
                              {zoneDisplay.circulation}%
                            </AppText>
                          </View>
                          <View className="mt-1.5 h-1.5 overflow-hidden rounded bg-venflo-gray-100">
                            <View className="h-full rounded" style={{ width: `${zoneDisplay.circulation}%`, backgroundColor: '#9CA3AF' }} />
                          </View>
                        </View>
                      ) : null}
                      <AppText tone="soft" className="mt-2 text-[10px] leading-relaxed">
                        {zoneApproximate
                          ? 'Approximate — this legacy run has no zone-share payload; shares are time-weighted from its recorded snapshots.'
                          : 'Share of walking crowd-time across the run — the same basis as the heat map. Tap a zone to inspect its timeline.'}
                      </AppText>
                    </>
                  ) : (
                    <AppText tone="soft" className="text-[11.5px] leading-relaxed">
                      No walking crowd was recorded for this run.
                    </AppText>
                  )}
                </Card>
                <View className="mt-3">
                  <PrimaryButton
                    label={exportBusy ? 'Generating…' : 'Export report (PDF)'}
                    busy={exportBusy}
                    onPress={handleExport}
                  />
                </View>
              </>
            ) : null}
          </>
        )}
      </ScrollView>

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
              This will permanently remove this simulation run, its heat map, and its playback recording from your account.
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
    </ProjectShell>
  );
}

function InfoRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View className={`flex-row items-center justify-between py-2 ${last ? '' : 'border-b border-venflo-border'}`}>
      <AppText tone="soft" className="text-[11.5px]">
        {label}
      </AppText>
      <AppText variant="body-semibold" className="text-[12px]">
        {value}
      </AppText>
    </View>
  );
}
