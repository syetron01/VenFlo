import { useEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Modal, Pressable, Switch, Text, TouchableOpacity, View } from 'react-native';
import Svg from 'react-native-svg';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAssets, fetchPlacements, fetchProject, fetchVenueTypes } from '../../store/projectSlice';
import { fetchViolations } from '../../store/complianceSlice';
import { fetchAnalytics, fetchRuns } from '../../store/simulationSlice';
import FloorPlanCanvas, { type CanvasPlacement } from './FloorPlanCanvas';
import PinchZoomView, { type PinchZoomHandle } from './PinchZoomView';
import { fitPlanScale, planPadding } from './blueprint';
import { useBlueprint } from './useBlueprint';
import PremiumLock from '../../components/PremiumLock';
import EmptyState from '../../components/EmptyState';
import ProjectShell from '../../components/ProjectShell';
import AppText from '../../components/AppText';
import IconButton from '../../components/IconButton';
import SectionHeader from '../../components/SectionHeader';
import { IconCheck, IconFit, IconLayers, IconLock, IconWarning, IconZoomIn, IconZoomOut } from '../../components/icons/Icons';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import type { AssetOut } from '../../api/types';

type Props = NativeStackScreenProps<ProjectStackParamList, 'FloorPlanViewer'>;

const CATEGORY_COLOR: Record<string, string> = {
  table: '#4FA8E8',
  seating: '#4FA8E8',
  booth: '#E0A82E',
  stage: '#D33B3B',
  bar: '#1E8E5A',
  default: '#6B7280',
};

function parseSeats(asset: AssetOut | undefined): number | null {
  if (!asset?.Asset_BehaviorRules) return null;
  try {
    const rules = JSON.parse(asset.Asset_BehaviorRules) as Record<string, unknown>;
    const value = rules.seats ?? rules.seat_count ?? rules.capacity;
    return typeof value === 'number' ? value : null;
  } catch {
    return null;
  }
}

export default function FloorPlanViewerScreen({ route }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();
  const prefs = useDateTimePrefs();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject);
  const placements = useAppSelector((state) => state.projects.placements[projectId] || []);
  const assets = useAppSelector((state) => state.projects.assets);
  const violations = useAppSelector((state) => state.compliance.violationsByProject[projectId] || []);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const runs = useAppSelector((state) => state.simulation.runsByProject[projectId] || []);
  const analyticsByRun = useAppSelector((state) => state.simulation.analyticsByRun);
  const checkSummary = useAppSelector((state) => state.compliance.lastCheckByProject[projectId] || null);

  const isPremium = currentUser?.User_Tier === 'premium';
  const [heatmapOn, setHeatmapOn] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [layersOpen, setLayersOpen] = useState(false);
  const [hintVisible, setHintVisible] = useState(true);
  const [containerWidth, setContainerWidth] = useState(0);
  const [containerHeight, setContainerHeight] = useState(0);
  const [selectedPlacementId, setSelectedPlacementId] = useState<number | null>(null);
  const zoomRef = useRef<PinchZoomHandle>(null);

  const isFocused = useIsFocused();

  useEffect(() => {
    if (!isFocused) return;
    dispatch(fetchProject(projectId));
    dispatch(fetchPlacements(projectId));
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
    dispatch(fetchViolations(projectId));
  }, [dispatch, projectId, isFocused]);

  useEffect(() => {
    if (isPremium) dispatch(fetchRuns(projectId));
  }, [dispatch, projectId, isPremium]);

  useEffect(() => {
    const timer = setTimeout(() => setHintVisible(false), 4000);
    return () => clearTimeout(timer);
  }, []);

  const latestRun = runs[0];
  useEffect(() => {
    if (isPremium && latestRun && !analyticsByRun[latestRun.Sim_ID]) {
      dispatch(fetchAnalytics(latestRun.Sim_ID));
    }
  }, [dispatch, isPremium, latestRun, analyticsByRun]);

  const blueprint = useBlueprint(project);
  const { width: venueWidth, height: venueHeight, doors, windows } = blueprint;

  const { scale, pad } = useMemo(() => {
    if (!(containerWidth > 0 && containerHeight > 0)) return { scale: 14, pad: planPadding(14) };
    const fitted = fitPlanScale(containerWidth, containerHeight, venueWidth, venueHeight);
    const widthOnly = fitPlanScale(containerWidth, 100000, venueWidth, venueHeight);
    // Never open so zoomed-out that the dimension pills dwarf the plan; if the
    // room is taller than the canvas, the view pans/pinches instead.
    const scale = Math.max(fitted.scale, Math.min(widthOnly.scale, 20));
    return { scale, pad: planPadding(scale) };
  }, [containerWidth, containerHeight, venueWidth, venueHeight]);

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
          color: asset?.Asset_Color || CATEGORY_COLOR[asset?.Asset_Category || 'default'] || CATEGORY_COLOR.default,
          rotation: p.AsstP_Rotation || 0,
        };
      }),
    [placements, assets]
  );

  /** Resolved breaches are not counted — same rule as the web canvases. */
  const activeViolations = useMemo(() => violations.filter((v) => !v.Vltn_ResolvedFlag), [violations]);

  const analytics = latestRun ? analyticsByRun[latestRun.Sim_ID] : undefined;
  const heatmap = heatmapOn && isPremium && !analytics?.stale ? analytics?.heatmap : null;

  const selectedPlacement = selectedPlacementId != null ? canvasPlacements.find((p) => p.AsstP_ID === selectedPlacementId) : null;
  const selectedPlacementAsset = useMemo(() => {
    if (!selectedPlacement) return undefined;
    const row = placements.find((p) => p.AsstP_ID === selectedPlacement.AsstP_ID);
    return assets.find((a) => a.Asset_ID === row?.Asset_ID);
  }, [selectedPlacement, placements, assets]);

  return (
    <ProjectShell projectId={projectId} active="layout">
      {/* Interactive canvas controls */}
      <View className="flex-row items-center gap-2 border-b border-venflo-border bg-white px-4 py-2">
        <IconButton icon={<IconZoomOut size={16} color="#4B5160" />} label="Zoom out" onPress={() => zoomRef.current?.zoomOut()} />
        <IconButton icon={<IconZoomIn size={16} color="#4B5160" />} label="Zoom in" onPress={() => zoomRef.current?.zoomIn()} />
        <IconButton icon={<IconFit size={16} color="#4B5160" />} label="Fit to screen" onPress={() => zoomRef.current?.reset()} />
        <IconButton icon={<IconLayers size={16} color="#4B5160" />} label="Layers" onPress={() => setLayersOpen(true)} />
        <View className="flex-1" />
        <AppText variant="mono" tone="soft" className="text-[9.5px] uppercase tracking-[0.1em]">
          {placements.length} items
        </AppText>
      </View>

      {canvasPlacements.length === 0 ? (
        <View className="p-4">
          <EmptyState title="This layout is empty" body="Add assets to this project on the web editor." />
        </View>
      ) : null}

      <View
        className="flex-1 overflow-hidden"
        onLayout={(e) => {
          setContainerWidth(e.nativeEvent.layout.width);
          setContainerHeight(e.nativeEvent.layout.height);
        }}
      >
        {hintVisible && containerWidth > 0 ? (
          <View className="absolute top-3 z-10 rounded-full bg-black/60 px-3 py-1.5">
            <AppText className="text-[11px] text-white">Pinch to zoom · tap an item</AppText>
          </View>
        ) : null}
        {containerWidth > 0 ? (
          <PinchZoomView ref={zoomRef}>
            <Svg
              width={venueWidth * scale + 2 * pad}
              height={venueHeight * scale + 2 * pad}
              viewBox={`${-pad} ${-pad} ${venueWidth * scale + 2 * pad} ${venueHeight * scale + 2 * pad}`}
            >
              <FloorPlanCanvas
                boundary={blueprint.boundary}
                width={venueWidth}
                height={venueHeight}
                doors={doors}
                windows={windows}
                scale={scale}
                placements={canvasPlacements}
                heatmap={heatmap}
                selectedPlacementId={selectedPlacementId}
                showLabels={showLabels}
                showDimensions
                onSelectPlacement={setSelectedPlacementId}
                onPressBackground={() => setSelectedPlacementId(null)}
              />
            </Svg>
          </PinchZoomView>
        ) : null}
      </View>

      {heatmapOn && isPremium && !analytics?.stale && analytics?.heatmap ? (
        <View className="mx-4 mb-2 flex-row items-center gap-3 rounded-lg border border-venflo-border bg-white px-3 py-2">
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
            Peak {analytics.heatmap.max.toFixed(1)}/cell · {formatDateTime(analytics.Far_GeneratedAt, prefs)}
          </AppText>
        </View>
      ) : null}

      {activeViolations.length === 0 ? (
        <View className={`mx-4 mb-4 flex-row items-center gap-1.5 rounded-lg px-3.5 py-2.5 ${
          checkSummary && checkSummary.checks.every((c) => c.status === 'pass')
            ? 'bg-venflo-green-tint'
            : 'bg-venflo-accent-light'
        }`}>
          {checkSummary && checkSummary.checks.every((c) => c.status === 'pass') ? (
            <>
              <IconCheck size={14} color="#1E8E5A" />
              <Text className="text-[12.5px] font-semibold text-venflo-green">All checks passed on the last run.</Text>
            </>
          ) : (
            <>
              <IconWarning size={14} color="#E0A82E" />
              <Text className="text-[12.5px] font-semibold text-venflo-accent">
                No breaches detected — some checks still need review.
              </Text>
            </>
          )}
        </View>
      ) : null}

      {/* Layers sheet */}
      <Modal visible={layersOpen} transparent animationType="slide" onRequestClose={() => setLayersOpen(false)}>
        <Pressable className="flex-1 justify-end bg-black/40" onPress={() => setLayersOpen(false)}>
          <Pressable className="rounded-t-2xl bg-white p-5" onPress={(e) => e.stopPropagation()}>
            <AppText variant="display" className="text-[16px]">
              Layers
            </AppText>
            <AppText tone="soft" className="mb-4 mt-0.5 text-[11.5px]">
              Control what the plan draws.
            </AppText>

            <View className="flex-row items-center justify-between border-b border-venflo-border py-3">
              <View className="mr-3 flex-1">
                <AppText variant="body-semibold" className="text-[13px]">
                  Item labels
                </AppText>
                <AppText tone="soft" className="text-[11px]">
                  Names drawn on each placed asset
                </AppText>
              </View>
              <Switch value={showLabels} onValueChange={setShowLabels} />
            </View>

            <View className="flex-row items-center justify-between py-3">
              <View className="mr-3 flex-1">
                <AppText variant="body-semibold" className="text-[13px]">
                  Crowd density heatmap
                </AppText>
                <AppText tone="soft" className="text-[11px]">
                  {isPremium ? (analytics?.heatmap ? 'Latest simulation run' : 'No simulation run yet') : 'Premium feature'}
                </AppText>
              </View>
              {isPremium ? (
                <Switch value={heatmapOn} onValueChange={setHeatmapOn} disabled={!analytics?.heatmap} />
              ) : (
                <IconLock size={16} color="#6B7280" />
              )}
            </View>

            {!isPremium ? (
              <View className="mt-2">
                <PremiumLock message="Heatmap overlay is a Premium feature — upgrade in Settings to see crowd density on this plan." />
              </View>
            ) : null}

            <TouchableOpacity
              className="mt-4 items-center rounded-xl border border-venflo-border py-3"
              onPress={() => setLayersOpen(false)}
            >
              <AppText variant="body-semibold" className="text-[13px]">
                Done
              </AppText>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Asset properties sheet */}
      <Modal
        visible={!!selectedPlacement}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPlacementId(null)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <View className="rounded-t-2xl bg-white p-5">
            {selectedPlacement ? (
              <>
                <AppText variant="display" className="text-[16px]">
                  {selectedPlacement.label}
                </AppText>
                <View className="mt-2 flex-row items-center gap-2">
                  <AppText tone="soft" className="text-[12px] capitalize">
                    {selectedPlacementAsset?.Asset_Category || 'asset'}
                  </AppText>
                  {selectedPlacementAsset?.Asset_IsPro ? (
                    <View className="rounded-full bg-venflo-accent-light px-2 py-0.5">
                      <AppText variant="body-bold" className="text-[9.5px] text-venflo-accent">
                        PRO
                      </AppText>
                    </View>
                  ) : null}
                </View>
                <SectionHeader title="Placement" />
                <View className="rounded-lg bg-venflo-gray-50 p-3">
                  <PropertyRow label="Size" value={`${selectedPlacement.w.toFixed(2)} m × ${selectedPlacement.h.toFixed(2)} m`} />
                  <PropertyRow label="Footprint" value={`${(selectedPlacement.w * selectedPlacement.h).toFixed(2)} m²`} />
                  <PropertyRow
                    label="Position"
                    value={`(${selectedPlacement.x.toFixed(2)}, ${selectedPlacement.y.toFixed(2)}) m`}
                  />
                  {(() => {
                    const placement = placements.find((p) => p.AsstP_ID === selectedPlacement.AsstP_ID);
                    return placement?.AsstP_Rotation ? (
                      <PropertyRow label="Rotation" value={`${Math.round(placement.AsstP_Rotation)}°`} />
                    ) : null;
                  })()}
                  {(() => {
                    const seats = parseSeats(selectedPlacementAsset);
                    return seats != null ? <PropertyRow label="Seats" value={String(seats)} last /> : null;
                  })()}
                </View>
              </>
            ) : null}
            <TouchableOpacity className="mt-4 items-center rounded-xl border border-venflo-border py-3" onPress={() => setSelectedPlacementId(null)}>
              <Text className="text-[13px] font-semibold text-venflo-text">Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ProjectShell>
  );
}

function PropertyRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View className={`flex-row items-center justify-between py-1.5 ${last ? '' : 'border-b border-venflo-border/60'}`}>
      <AppText tone="soft" className="text-[11.5px]">
        {label}
      </AppText>
      <AppText variant="body-semibold" className="text-[12px]">
        {value}
      </AppText>
    </View>
  );
}
