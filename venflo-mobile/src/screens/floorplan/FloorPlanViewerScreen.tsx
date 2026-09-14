import { useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Modal, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';
import type { ProjectStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchAssets, fetchPlacements, fetchProject } from '../../store/projectSlice';
import { fetchRules, fetchViolations } from '../../store/complianceSlice';
import { fetchAnalytics, fetchRuns } from '../../store/simulationSlice';
import FloorPlanCanvas, { type CanvasPlacement, type CanvasViolation } from './FloorPlanCanvas';
import PinchZoomView from './PinchZoomView';
import PremiumLock from '../../components/PremiumLock';
import EmptyState from '../../components/EmptyState';
import { colors } from '../../theme/colors';

type Props = NativeStackScreenProps<ProjectStackParamList, 'FloorPlanViewer'>;

const CATEGORY_COLOR: Record<string, string> = {
  table: '#4FA8E8',
  seating: '#4FA8E8',
  booth: '#E0A82E',
  stage: '#D33B3B',
  bar: '#1E8E5A',
  default: '#6B7280',
};

const DEFAULT_WIDTH = 20;
const DEFAULT_HEIGHT = 15;

export default function FloorPlanViewerScreen({ route }: Props) {
  const { projectId } = route.params;
  const dispatch = useAppDispatch();

  const project = useAppSelector((state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject);
  const placements = useAppSelector((state) => state.projects.placements[projectId] || []);
  const assets = useAppSelector((state) => state.projects.assets);
  const violations = useAppSelector((state) => state.compliance.violationsByProject[projectId] || []);
  const rules = useAppSelector((state) => state.compliance.rules);
  const currentUser = useAppSelector((state) => state.auth.currentUser);
  const runs = useAppSelector((state) => state.simulation.runsByProject[projectId] || []);
  const analyticsByRun = useAppSelector((state) => state.simulation.analyticsByRun);

  const isPremium = currentUser?.User_Tier === 'premium';
  const [heatmapOn, setHeatmapOn] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const [selected, setSelected] = useState<{ kind: 'violation' | 'placement'; id: number } | null>(null);

  useEffect(() => {
    dispatch(fetchProject(projectId));
    dispatch(fetchPlacements(projectId));
    dispatch(fetchAssets());
    dispatch(fetchViolations(projectId));
    dispatch(fetchRules());
  }, [dispatch, projectId]);

  useEffect(() => {
    if (isPremium) dispatch(fetchRuns(projectId));
  }, [dispatch, projectId, isPremium]);

  const latestRun = runs[0];
  useEffect(() => {
    if (isPremium && latestRun && !analyticsByRun[latestRun.Sim_ID]) {
      dispatch(fetchAnalytics(latestRun.Sim_ID));
    }
  }, [dispatch, isPremium, latestRun, analyticsByRun]);

  const dims = project?.Proj_CustomDimensions;
  const venueWidth = dims?.width || DEFAULT_WIDTH;
  const venueHeight = dims?.height || DEFAULT_HEIGHT;
  const doors = dims?.doors || [];
  const windows = dims?.windows || [];

  const scale = containerWidth > 0 ? Math.max((containerWidth - 40) / venueWidth, 4) : 20;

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
          color: asset?.Asset_Color || CATEGORY_COLOR[asset?.Asset_Category || 'default'] || CATEGORY_COLOR.default,
        };
      }),
    [placements, assets]
  );

  const canvasViolations: CanvasViolation[] = useMemo(
    () =>
      violations
        .filter((v) => v.Vltn_X != null && v.Vltn_Y != null)
        .map((v) => ({ Vltn_ID: v.Vltn_ID, x: v.Vltn_X as number, y: v.Vltn_Y as number, severity: v.Vltn_Severity })),
    [violations]
  );

  const analytics = latestRun ? analyticsByRun[latestRun.Sim_ID] : undefined;
  const heatmap = heatmapOn && isPremium ? analytics?.heatmap : null;

  const selectedViolation = selected?.kind === 'violation' ? violations.find((v) => v.Vltn_ID === selected.id) : null;
  const selectedPlacement = selected?.kind === 'placement' ? canvasPlacements.find((p) => p.AsstP_ID === selected.id) : null;
  const selectedRule = selectedViolation?.Frcode_ID ? rules.find((r) => r.Frcode_ID === selectedViolation.Frcode_ID) : null;

  return (
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['bottom']}>
      <View className="flex-row items-center justify-between border-b border-venflo-border bg-white px-4 py-3">
        <Text className="text-[13px] font-semibold text-venflo-text">Heatmap overlay</Text>
        {isPremium ? (
          <Switch value={heatmapOn} onValueChange={setHeatmapOn} disabled={!analytics?.heatmap} />
        ) : (
          <Text className="text-[11px] text-venflo-text-soft">Premium</Text>
        )}
      </View>

      {!isPremium ? (
        <View className="px-4 pt-3">
          <PremiumLock message="Heatmap overlay is a Premium feature — upgrade in Account Settings to see crowd density on this plan." />
        </View>
      ) : runs.length === 0 ? (
        <View className="px-4 pt-3">
          <PremiumLock message="No simulation has been run for this project yet — run one from venflo-web to see the heatmap." />
        </View>
      ) : null}

      {canvasPlacements.length === 0 ? (
        <View className="p-4">
          <EmptyState title="This layout is empty" body="Add assets to this project on the web editor." />
        </View>
      ) : null}

      <View className="flex-1 items-center justify-center overflow-hidden" onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}>
        {containerWidth > 0 ? (
          <PinchZoomView>
            <Svg width={venueWidth * scale + 20} height={venueHeight * scale + 20} viewBox={`-10 -10 ${venueWidth * scale + 20} ${venueHeight * scale + 20}`}>
              <FloorPlanCanvas
                width={venueWidth}
                height={venueHeight}
                doors={doors}
                windows={windows}
                scale={scale}
                placements={canvasPlacements}
                violations={canvasViolations}
                heatmap={heatmap}
                onSelectPlacement={(id) => setSelected({ kind: 'placement', id })}
                onSelectViolation={(id) => setSelected({ kind: 'violation', id })}
              />
            </Svg>
          </PinchZoomView>
        ) : null}
      </View>

      {violations.length === 0 ? (
        <View className="mx-4 mb-4 rounded-lg bg-venflo-green-tint px-3.5 py-2.5">
          <Text className="text-[12.5px] font-semibold text-venflo-green">✓ All checks passed on the last run.</Text>
        </View>
      ) : null}

      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
        <View className="flex-1 justify-end bg-black/40">
          <View className="rounded-t-2xl bg-white p-5">
            {selectedViolation ? (
              <>
                <Text
                  className={`text-[11px] font-bold uppercase tracking-wide ${
                    selectedViolation.Vltn_Severity === 'critical' ? 'text-venflo-red' : 'text-venflo-accent'
                  }`}
                >
                  {selectedViolation.Vltn_Severity}
                </Text>
                <Text className="mt-1.5 text-[14.5px] leading-relaxed text-venflo-text">{selectedViolation.Vltn_Description}</Text>
                {selectedRule ? (
                  <Text className="mt-2 text-[11.5px] text-venflo-text-soft">
                    {selectedRule.Frcode_Section ? `${selectedRule.Frcode_Section} · ` : ''}
                    {selectedRule.Frcode_Title}
                  </Text>
                ) : null}
              </>
            ) : selectedPlacement ? (
              <>
                <Text className="text-[14.5px] font-bold text-venflo-text">{selectedPlacement.label}</Text>
                <Text className="mt-1 text-[12px] text-venflo-text-soft">
                  {selectedPlacement.w.toFixed(2)}m × {selectedPlacement.h.toFixed(2)}m
                </Text>
              </>
            ) : null}
            <TouchableOpacity className="mt-5 items-center rounded-lg border border-venflo-border py-3" onPress={() => setSelected(null)}>
              <Text className="text-[13px] font-semibold text-venflo-text">Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
