import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ComponentType } from 'react';
import {
  BackHandler,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutRectangle,
} from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProjectStackParamList } from '../navigation/types';
import { useAppSelector } from '../store/hooks';
import AppText from './AppText';
import {
  IconAnalytics,
  IconChevronDown,
  IconChevronRight,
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

interface TabRect {
  x: number;
  width: number;
}

const ITEMS: RailItem[] = [
  { key: 'layout', label: 'Layout', icon: IconLayout, route: 'FloorPlanViewer' },
  { key: 'compliance', label: 'Violations', icon: IconCompliance, route: 'ComplianceReport' },
  { key: 'simulation', label: 'Simulation', icon: IconSim, route: 'Simulation' },
  { key: 'flow', label: 'Heat Map', icon: IconAnalytics, route: 'FlowAnalytics' },
  { key: 'share', label: 'Share', icon: IconShare, route: 'ShareProject' },
];

const PAGE_META: Record<WorkflowKey, { label: string; icon: ComponentType<IconProps> }> = {
  layout: { label: 'Layout', icon: IconLayout },
  compliance: { label: 'Violations', icon: IconCompliance },
  simulation: { label: 'Simulation', icon: IconSim },
  flow: { label: 'Heat Map', icon: IconAnalytics },
  share: { label: 'Share', icon: IconShare },
  reports: { label: 'Reports', icon: IconDocument },
};

const COLLAPSED_HEIGHT = 52;
const EXPANDED_HEIGHT = 72;
const TRANSITION_MS = 200;
const PILL_TRANSITION_MS = 220;
export const PANEL_TAB_HEIGHT = COLLAPSED_HEIGHT;

interface ProjectOptionsPanelProps {
  projectId: number;
  active: WorkflowKey;
  open: boolean;
  onToggle: () => void;
  topInset: number;
  navigation?: NativeStackNavigationProp<ProjectStackParamList>;
}

function FocusRing({ radius }: { radius: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -4,
        left: -4,
        right: -4,
        bottom: -4,
        borderRadius: radius,
        borderWidth: 2,
        borderColor: '#FFFFFF',
      }}
    />
  );
}

function GhostButton({
  onPress,
  label,
  children,
}: {
  onPress: () => void;
  label: string;
  children: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  const size = 44;

  return (
    <Pressable
      onPress={onPress}
      focusable
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: pressed ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.10)',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      })}
    >
      {focused ? <FocusRing radius={(size + 8) / 2} /> : null}
      {children}
    </Pressable>
  );
}

function TabButton({
  item,
  active,
  showIcon,
  labelSize,
  horizontalPadding,
  onPress,
  onMeasure,
}: {
  item: RailItem;
  active: boolean;
  showIcon: boolean;
  labelSize: number;
  horizontalPadding: number;
  onPress: () => void;
  onMeasure: (layout: TabRect) => void;
}) {
  const progress = useSharedValue(active ? 1 : 0);
  const [focused, setFocused] = useState(false);
  const slotRect = useRef<LayoutRectangle | null>(null);
  const Icon = item.icon;

  useEffect(() => {
    progress.value = withTiming(active ? 1 : 0, { duration: 150 });
  }, [active, progress]);

  const activeIconStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const inactiveIconStyle = useAnimatedStyle(() => ({ opacity: 0.7 * (1 - progress.value) }));
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], ['rgba(255,255,255,0.7)', '#0E1740']),
  }));

  const reportSlot = () => {
    if (!slotRect.current) return;
    onMeasure({ x: slotRect.current.x, width: slotRect.current.width });
  };

  return (
    <View
      style={styles.tabSlot}
      onLayout={(event) => {
        slotRect.current = event.nativeEvent.layout;
        reportSlot();
      }}
    >
      <Pressable
        onPress={onPress}
        focusable
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: active }}
        style={({ pressed }) => [
          styles.tabPressable,
          pressed ? { opacity: 0.9 } : null,
        ]}
      >
        {focused ? <FocusRing radius={999} /> : null}
        <View style={[styles.tab, { paddingHorizontal: horizontalPadding }]}>
          {showIcon ? (
            <View style={{ width: 16, height: 16 }}>
              <Animated.View style={[StyleSheet.absoluteFill, inactiveIconStyle]}>
                <Icon size={16} color="#FFFFFF" />
              </Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, activeIconStyle]}>
                <Icon size={16} color="#0E1740" />
              </Animated.View>
            </View>
          ) : null}
          <Animated.Text
            numberOfLines={1}
            style={[
              styles.tabLabel,
              {
                fontSize: labelSize,
                fontFamily: active ? 'Inter_600SemiBold' : 'Inter_500Medium',
              },
              labelStyle,
            ]}
          >
            {item.label}
          </Animated.Text>
        </View>
      </Pressable>
    </View>
  );
}

/**
 * Persistent landscape workspace navbar. It is mounted once by the project
 * stack so switching tabs only changes the page beneath it. The expanded bar
 * carries the segmented workflow tabs; the collapsed bar keeps the project and
 * current page visible while leaving more room for the canvas.
 */
export default function ProjectOptionsPanel({
  projectId,
  active,
  open,
  onToggle,
  topInset,
  navigation: navigationProp,
}: ProjectOptionsPanelProps) {
  const fallbackNavigation = useNavigation<NativeStackNavigationProp<ProjectStackParamList>>();
  const navigation = navigationProp ?? fallbackNavigation;
  const insets = useSafeAreaInsets();
  const { width: viewportWidth } = useWindowDimensions();
  const [currentRouteName, setCurrentRouteName] = useState<string | undefined>(
    () => navigation.getState().routes[navigation.getState().index]?.name
  );

  useEffect(() => {
    const updateRoute = () => {
      const state = navigation.getState();
      setCurrentRouteName(state.routes[state.index]?.name);
    };
    updateRoute();
    return navigation.addListener('state', updateRoute);
  }, [navigation]);

  const routeActive = ITEMS.find((item) => item.route === currentRouteName)?.key;
  const effectiveActive = routeActive ?? active;
  const project = useAppSelector(
    (state) => state.projects.projects.find((p) => p.Proj_ID === projectId) || state.projects.currentProject
  );

  const progress = useSharedValue(0);
  const chevronProgress = useSharedValue(0);
  const pillX = useSharedValue(0);
  const pillWidth = useSharedValue(0);

  const [tabRects, setTabRects] = useState<Record<string, TabRect>>({});

  const labelSize = Math.max(11, Math.min(13, 11 + ((viewportWidth - 640) / 290) * 2));
  const showInactiveIcons = viewportWidth >= 760;
  const tabHorizontalPadding = viewportWidth < 760 ? 6 : 8;

  const activeItem = ITEMS.find((item) => item.key === effectiveActive);
  const activePage = PAGE_META[effectiveActive];
  const ActivePageIcon = activePage.icon;

  useEffect(() => {
    const duration = TRANSITION_MS;
    progress.value = withTiming(open ? 1 : 0, {
      duration,
      easing: Easing.out(Easing.cubic),
    });
    chevronProgress.value = withTiming(open ? 1 : 0, { duration });
  }, [open, progress, chevronProgress]);

  // Android back closes the panel before it leaves the screen.
  useEffect(() => {
    if (!open) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onToggle();
      return true;
    });
    return () => sub.remove();
  }, [open, onToggle]);

  useEffect(() => {
    if (!activeItem) return;
    const rect = tabRects[activeItem.key];
    if (!rect) return;
    const config = { duration: PILL_TRANSITION_MS, easing: Easing.inOut(Easing.quad) };
    const hasPosition = pillWidth.value > 0;
    pillX.value = hasPosition ? withTiming(rect.x, config) : rect.x;
    pillWidth.value = hasPosition ? withTiming(rect.width, config) : rect.width;
  }, [activeItem, tabRects, pillX, pillWidth]);

  const barHeightStyle = useAnimatedStyle(() => ({
    height: topInset + COLLAPSED_HEIGHT + progress.value * (EXPANDED_HEIGHT - COLLAPSED_HEIGHT),
  }));

  const expandedStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const collapsedStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronProgress.value * 180}deg` }],
  }));
  const pillStyle = useAnimatedStyle(() => ({
    width: pillWidth.value,
    transform: [{ translateX: pillX.value }],
  }));

  const select = (item: RailItem) => {
    if (item.key !== effectiveActive) {
      navigation.navigate(item.route, { projectId } as never);
    }
  };

  const goToProjects = () => {
    if (open) onToggle();
    if (navigation.getState().routes.length > 1) navigation.popToTop();
    else navigation.replace('ProjectList');
  };

  const reportTabLayout = (key: string, layout: TabRect) => {
    setTabRects((prev) => {
      const current = prev[key];
      if (current && current.x === layout.x && current.width === layout.width) return prev;
      return { ...prev, [key]: layout };
    });
  };

  const padLeft = Math.max(48, insets.left);
  const padRight = Math.max(16, insets.right);
  const projectMaxWidth = Math.max(120, Math.min(240, viewportWidth * 0.24));

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        barHeightStyle,
        {
          width: '100%',
          flexShrink: 0,
          backgroundColor: '#1f2f8f',
        },
      ]}
    >
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingTop: topInset,
            paddingLeft: padLeft,
            paddingRight: padRight,
          }}
        >
          <Animated.View
            pointerEvents={open ? 'auto' : 'none'}
            style={[
              { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
              expandedStyle,
            ]}
          >
            <GhostButton onPress={goToProjects} label="Back">
              <View style={{ transform: [{ rotate: '180deg' }] }}>
                <IconChevronRight size={20} color="#FFFFFF" />
              </View>
            </GhostButton>

            <View
              style={{
                flexGrow: 0,
                flexShrink: 1,
                flexBasis: 'auto',
                maxWidth: projectMaxWidth,
                minWidth: 0,
                overflow: 'hidden',
              }}
            >
              <AppText
                variant="body-medium"
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{ fontSize: 16, color: '#FFFFFF' }}
              >
                {project?.Proj_Name ?? 'Project'}
              </AppText>
            </View>

            <View key={`tabs-${Math.round(viewportWidth)}`} style={styles.track}>
              <Animated.View
                pointerEvents="none"
                style={[styles.activePill, pillStyle, activeItem ? null : { opacity: 0 }]}
              />
              {ITEMS.map((item) => (
                <TabButton
                  key={item.key}
                  item={item}
                  active={item.key === effectiveActive}
                  showIcon={item.key === effectiveActive || showInactiveIcons}
                  labelSize={labelSize}
                  horizontalPadding={tabHorizontalPadding}
                  onPress={() => select(item)}
                  onMeasure={(layout) => reportTabLayout(item.key, layout)}
                />
              ))}
            </View>
          </Animated.View>

          <Animated.View
            pointerEvents={open ? 'none' : 'auto'}
            style={[
              {
                position: 'absolute',
                top: topInset,
                bottom: 0,
                left: padLeft,
                right: padRight + 40 + 12,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
              },
              collapsedStyle,
            ]}
          >
            <GhostButton onPress={goToProjects} label="Back">
              <View style={{ transform: [{ rotate: '180deg' }] }}>
                <IconChevronRight size={18} color="#FFFFFF" />
              </View>
            </GhostButton>

            <AppText
              variant="body-medium"
              numberOfLines={1}
              style={{ flexShrink: 1, minWidth: 0, fontSize: 14, color: '#FFFFFF' }}
            >
              {project?.Proj_Name ?? 'Project'}
            </AppText>

            <View style={styles.contextDot} />

            <ActivePageIcon size={16} color="rgba(255,255,255,0.85)" />
            <AppText
              variant="body-medium"
              numberOfLines={1}
              style={{ flexShrink: 0, fontSize: 14, color: '#FFFFFF' }}
            >
              {activePage.label}
            </AppText>
          </Animated.View>

          <GhostButton
            onPress={onToggle}
            label={open ? 'Collapse navbar' : 'Expand navbar'}
          >
            <Animated.View style={chevronStyle}>
              <IconChevronDown size={20} color="#FFFFFF" />
            </Animated.View>
          </GhostButton>
        </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  track: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    padding: 4,
    gap: 0,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  activePill: {
    position: 'absolute',
    top: 4,
    left: 0,
    height: 44,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    zIndex: 0,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  tabSlot: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  tabPressable: {
    width: '100%',
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tab: {
    height: 44,
    paddingHorizontal: 8,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    flexShrink: 0,
  },
  tabLabel: {
    fontSize: 14,
  },
  contextDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.55)',
    flexShrink: 0,
  },
});
