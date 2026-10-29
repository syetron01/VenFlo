import { useEffect } from 'react';
import type { ComponentType } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProjectStackParamList } from '../navigation/types';
import { useAppSelector } from '../store/hooks';
import { BAND_COLOR, band } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import AppText from './AppText';
import StatusChip from './StatusChip';
import {
  IconAnalytics,
  IconArrowLeft,
  IconChevronDown,
  IconCompliance,
  IconDocument,
  IconLayout,
  IconShare,
  IconSim,
  type IconProps,
} from './icons/Icons';

export type WorkflowKey = 'layout' | 'compliance' | 'simulation' | 'flow' | 'share' | 'reports';

interface RailItem {
  key: WorkflowKey;
  label: string;
  icon: ComponentType<IconProps>;
  route: keyof ProjectStackParamList;
}

const ITEMS: RailItem[] = [
  { key: 'layout', label: 'Layout', icon: IconLayout, route: 'FloorPlanViewer' },
  { key: 'compliance', label: 'Violations', icon: IconCompliance, route: 'ComplianceReport' },
  { key: 'simulation', label: 'Simulation', icon: IconSim, route: 'Simulation' },
  { key: 'flow', label: 'Heat Map', icon: IconAnalytics, route: 'FlowAnalytics' },
  { key: 'share', label: 'Share', icon: IconShare, route: 'ShareProject' },
  { key: 'reports', label: 'Reports', icon: IconDocument, route: 'Reports' },
];

/** Panel body height — the tab stays visible when the body is translated away. */
const BODY_HEIGHT = 106;
export const PANEL_TAB_HEIGHT = 22;
const TAB_HEIGHT = PANEL_TAB_HEIGHT;

interface ProjectOptionsPanelProps {
  projectId: number;
  active: WorkflowKey;
  open: boolean;
  onToggle: () => void;
  topInset: number;
}

/**
 * Slidable landscape options panel. Closed by default; the full-width tab at
 * the top is the only chrome on screen. Tapping the tab slides the panel
 * down, tapping an option or the backdrop closes it again.
 */
export default function ProjectOptionsPanel({
  projectId,
  active,
  open,
  onToggle,
  topInset,
}: ProjectOptionsPanelProps) {
  const navigation = useNavigation<NativeStackNavigationProp<ProjectStackParamList>>();
  const { palette } = useTheme();
  const project = useAppSelector(
    (state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject
  );

  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [open, progress]);

  // Android back closes the panel before it leaves the screen.
  useEffect(() => {
    if (!open) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onToggle();
      return true;
    });
    return () => sub.remove();
  }, [open, onToggle]);

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -(1 - progress.value) * BODY_HEIGHT }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value * 0.35 }));

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.value * 180}deg` }],
  }));

  const select = (item: RailItem) => {
    onToggle();
    if (item.key !== active) {
      navigation.navigate(item.route, { projectId } as never);
    }
  };

  /**
   * Pop back to the project list. `popToTop` warns when the stack only holds
   * this screen (entered from Home/Alerts before `initial: false` was set), so
   * a single-route stack replaces itself instead.
   */
  const goToProjects = () => {
    onToggle();
    if (navigation.getState().routes.length > 1) navigation.popToTop();
    else navigation.replace('ProjectList');
  };

  return (
    <>
      <Animated.View
        style={[StyleSheet.absoluteFill, backdropStyle, { zIndex: 40 }]}
        pointerEvents={open ? 'auto' : 'none'}
      >
        <Pressable className="flex-1 bg-black" onPress={onToggle} accessibilityLabel="Close options" />
      </Animated.View>

      <Animated.View
        style={[panelStyle, { position: 'absolute', top: topInset, left: 0, right: 0, height: BODY_HEIGHT + TAB_HEIGHT, zIndex: 50 }]}
        pointerEvents="box-none"
      >
        {/* Body */}
        <View style={{ height: BODY_HEIGHT, paddingLeft: 14, paddingRight: 14, paddingTop: 8, backgroundColor: palette.blue }} className="overflow-hidden rounded-b-2xl">
          <View className="flex-row items-center gap-2">
            <TouchableOpacity
              onPress={goToProjects}
              hitSlop={8}
              accessibilityLabel="Back to project list"
              className="flex-row items-center gap-1"
            >
              <IconArrowLeft size={15} color="#FFFFFF" />
              <AppText variant="body-semibold" className="text-[11.5px] text-white">
                Projects
              </AppText>
            </TouchableOpacity>
            <View className="mx-1 h-4 w-px bg-white/30" />
            <AppText variant="display-semibold" className="flex-1 text-[13.5px] text-white" numberOfLines={1}>
              {project?.Proj_Name ?? 'Project'}
            </AppText>
            {project ? <StatusChip status={project.Proj_Status} /> : null}
            {project ? (
              <View className="flex-row items-center gap-1 rounded-full bg-white/15 px-2 py-0.5">
                <View
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: BAND_COLOR[band(project.Proj_ComplianceScore)] }}
                />
                <AppText variant="body-bold" className="text-[11px] text-white">
                  {project.Proj_ComplianceScore == null ? '—' : `${Math.round(project.Proj_ComplianceScore)}%`}
                </AppText>
              </View>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingTop: 10 }}
          >
            {ITEMS.map((item) => {
              const isActive = item.key === active;
              const Icon = item.icon;
              return (
                <TouchableOpacity
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  onPress={() => select(item)}
                  style={isActive ? { backgroundColor: '#FFFFFF' } : { borderColor: 'rgba(255,255,255,0.35)' }}
                  className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                    isActive ? 'border-white' : 'bg-white/10'
                  }`}
                >
                  <Icon size={13} color={isActive ? palette.blue : '#FFFFFF'} />
                  <AppText
                    variant="body-semibold"
                    className="text-[11.5px]"
                    style={{ color: isActive ? palette.blue : '#FFFFFF' }}
                  >
                    {item.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Notch tab */}
        <View
          style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: TAB_HEIGHT }}
          className="overflow-hidden rounded-b-xl"
        >
          <TouchableOpacity
            onPress={onToggle}
            accessibilityLabel={open ? 'Hide options' : 'Show options'}
            activeOpacity={0.85}
            style={{ flex: 1, backgroundColor: palette.blue }}
            className="items-center justify-center"
          >
            <Animated.View style={chevronStyle}>
              <IconChevronDown size={14} color="#FFFFFF" />
            </Animated.View>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </>
  );
}
