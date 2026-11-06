import { useEffect, type ComponentType, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import type { AppTabParamList } from './types';
import HomeScreen from '../screens/dashboard/HomeScreen';
import ProjectStack from './ProjectStack';
import RegulationsStack from './RegulationsStack';
import NotificationsScreen from '../screens/notifications/NotificationsScreen';
import CaptureTabScreen from '../screens/capture/CaptureTabScreen';
import { useAppSelector } from '../store/hooks';
import { LANDSCAPE_ROUTES } from '../utils/orientation';
import AppText from '../components/AppText';
import { IconBell, IconBook, IconCamera, IconHome, IconProjects } from '../components/icons/Icons';
import type { IconProps } from '../components/icons/Icons';
import { useTheme } from '../theme/ThemeProvider';

const Tab = createBottomTabNavigator<AppTabParamList>();

const TAB_ICONS = {
  HomeTab: IconHome,
  ProjectsTab: IconProjects,
  CaptureTab: IconCamera,
  RegulationsTab: IconBook,
  NotificationsTab: IconBell,
} as const;

const TAB_INDEX: Record<keyof AppTabParamList, number> = {
  HomeTab: 0,
  ProjectsTab: 1,
  CaptureTab: 2,
  RegulationsTab: 3,
  NotificationsTab: 4,
};

const TAB_COUNT = 5;

/* ------------------------------------------------------------------ */
/* Visual constants                                                    */
/* ------------------------------------------------------------------ */

// Colors
const ACTIVE_CIRCLE_COLOR = '#FFFFFF';
const ACTIVE_ICON_COLOR = '#2F9BFF';
const INACTIVE_TINT = '#AEB8E6';
const BADGE_COLOR = '#D33B3B';
const BADGE_TEXT_COLOR = '#FFFFFF';

// Active circle
const CIRCLE_SIZE = 56;
const CIRCLE_RADIUS = CIRCLE_SIZE / 2;
const RING_THICKNESS = 5;
const RING_RADIUS = CIRCLE_SIZE / 2 + RING_THICKNESS;
const CIRCLE_OUTER_SIZE = RING_RADIUS * 2;

// Vertical layout, measured from the navy bar's flat top edge
const CIRCLE_LIFT = 12;
const CIRCLE_CENTER_Y = CIRCLE_RADIUS - CIRCLE_LIFT;
const INACTIVE_ICON_CENTER_Y = 28;
const LABEL_TOP = 50;

// Icons
const ACTIVE_ICON_SIZE = 24;
const INACTIVE_ICON_SIZE = 22;
const ICON_SLOT_HEIGHT = INACTIVE_ICON_SIZE;
const ICON_TOP = INACTIVE_ICON_CENTER_Y - INACTIVE_ICON_SIZE / 2;
const LABEL_MARGIN_TOP = LABEL_TOP - (ICON_TOP + ICON_SLOT_HEIGHT);

// Bar
const BAR_HEIGHT = 80;
const BAR_CORNER_RADIUS = 0;
const ICON_TOP_PADDING = ICON_TOP;
const HORIZONTAL_PADDING = 2;

// The wrapper includes the space the lifted ring occupies above the bar top.
// It is circleLift + ringThickness so the navy ring is never clipped.
const OVERHANG = CIRCLE_LIFT + RING_THICKNESS;
const BAR_TOP = OVERHANG;
const TAB_CONTENT_HEIGHT = BAR_HEIGHT + OVERHANG;

// Shoulders (concave fillets that rise from the flat top edge into the ring)
const SHOULDER_WIDTH = 16;
const SHOULDER_MERGE_ANGLE = Math.PI / 4;
const SHOULDER_CONTROL = 0.55;

// Notification badge
const BADGE_WIDTH = 18;
const BADGE_HEIGHT = 16;
const BADGE_RADIUS = BADGE_HEIGHT / 2;
const BADGE_OFFSET_X = 4;
const BADGE_OFFSET_Y = 4;
const BADGE_FONT_SIZE = 11;
const BADGE_LINE_HEIGHT = 13;

// Shadows + motion
const BAR_EDGE_SHADOW = 'rgba(10, 22, 55, 0.14)';
const CIRCLE_SHADOW_OPACITY = 0.35;
const CIRCLE_SHADOW_RADIUS = 12;
const CIRCLE_SHADOW_OFFSET_Y = 4;
const SLIDE_MS = 300;
const ICON_POP_MS = 220;

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

function clampCenter(center: number, width: number): number {
  const min = RING_RADIUS + HORIZONTAL_PADDING;
  const max = width - RING_RADIUS - HORIZONTAL_PADDING;
  return Math.max(min, Math.min(center, max));
}

function buildShoulderGeometry(barTop: number, cx: number) {
  'worklet';
  const centerY = barTop + CIRCLE_CENTER_Y;
  const radius = RING_RADIUS;
  const sinA = Math.sin(SHOULDER_MERGE_ANGLE);
  const cosA = Math.cos(SHOULDER_MERGE_ANGLE);

  const pLeftX = cx - radius * sinA;
  const pRightX = cx + radius * sinA;
  const mergeY = centerY - radius * cosA;

  const flatLeft = cx - radius - SHOULDER_WIDTH;
  const flatRight = cx + radius + SHOULDER_WIDTH;

  const control = SHOULDER_WIDTH * SHOULDER_CONTROL;

  return {
    radius,
    pLeftX,
    pRightX,
    mergeY,
    flatLeft,
    flatRight,
    c1LeftX: flatLeft + control,
    c2LeftX: pLeftX - control * cosA,
    c2LeftY: mergeY + control * sinA,
    c1RightX: pRightX + control * cosA,
    c1RightY: mergeY + control * sinA,
    c2RightX: flatRight - control,
  };
}

/**
 * One continuous closed silhouette:
 *   flat edge -> left shoulder rising into the ring -> arc over the ring
 *   -> right shoulder falling to the flat edge -> flat edge -> sides -> close.
 * Navy fills everything under this top boundary, including the shoulder ramps
 * and the ring bump. No circle is subtracted from the bar.
 */
function buildBarPath(width: number, height: number, barTop: number, cx: number): string {
  'worklet';
  const g = buildShoulderGeometry(barTop, cx);

  return [
    `M 0 ${barTop}`,
    `L ${g.flatLeft} ${barTop}`,
    `C ${g.c1LeftX} ${barTop} ${g.c2LeftX} ${g.c2LeftY} ${g.pLeftX} ${g.mergeY}`,
    `A ${g.radius} ${g.radius} 0 0 1 ${g.pRightX} ${g.mergeY}`,
    `C ${g.c1RightX} ${g.c1RightY} ${g.c2RightX} ${barTop} ${g.flatRight} ${barTop}`,
    `L ${width} ${barTop}`,
    `L ${width} ${height}`,
    `L 0 ${height}`,
    'Z',
  ].join(' ');
}

function buildTopEdgePath(width: number, barTop: number, cx: number): string {
  'worklet';
  const g = buildShoulderGeometry(barTop, cx);

  return [
    `M 0 ${barTop}`,
    `L ${g.flatLeft} ${barTop}`,
    `C ${g.c1LeftX} ${barTop} ${g.c2LeftX} ${g.c2LeftY} ${g.pLeftX} ${g.mergeY}`,
    `A ${g.radius} ${g.radius} 0 0 1 ${g.pRightX} ${g.mergeY}`,
    `C ${g.c1RightX} ${g.c1RightY} ${g.c2RightX} ${barTop} ${g.flatRight} ${barTop}`,
    `L ${width} ${barTop}`,
  ].join(' ');
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

function PopIcon({ index, children }: { index: number; children: ReactNode }) {
  const scale = useSharedValue(0.6);
  const opacity = useSharedValue(0);

  useEffect(() => {
    scale.value = 0.6;
    opacity.value = 0;
    scale.value = withTiming(1, { duration: ICON_POP_MS, easing: Easing.out(Easing.ease) });
    opacity.value = withTiming(1, { duration: ICON_POP_MS });
  }, [index, scale, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return <Animated.View style={[styles.iconFill, style]}>{children}</Animated.View>;
}

function TabBadge({ count, iconSize }: { count: number; iconSize: number }) {
  return (
    <View
      style={[
        styles.badge,
        {
          left: iconSize - BADGE_WIDTH / 2 + BADGE_OFFSET_X,
          top: -BADGE_HEIGHT / 2 - BADGE_OFFSET_Y,
        },
      ]}
    >
      <AppText
        variant="body-bold"
        style={{ color: BADGE_TEXT_COLOR, fontSize: BADGE_FONT_SIZE, lineHeight: BADGE_LINE_HEIGHT }}
        numberOfLines={1}
      >
        {count > 99 ? '99+' : count}
      </AppText>
    </View>
  );
}

function TabBarBackdrop({
  index,
  icon: ActiveIcon,
  badgeCount,
}: {
  index: number;
  icon: ComponentType<IconProps>;
  badgeCount: number;
}) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const tabWidth = width / TAB_COUNT;
  const tabCenter = index * tabWidth + tabWidth / 2;
  const activeX = clampCenter(tabCenter, width);
  const totalHeight = TAB_CONTENT_HEIGHT + insets.bottom;

  const x = useSharedValue(activeX);

  useEffect(() => {
    x.value = withTiming(activeX, { duration: SLIDE_MS, easing: Easing.inOut(Easing.ease) });
  }, [activeX, x]);

  const barProps = useAnimatedProps(
    () => ({ d: buildBarPath(width, totalHeight, BAR_TOP, x.value) }),
    [width, totalHeight]
  );

  const topEdgeProps = useAnimatedProps(
    () => ({ d: buildTopEdgePath(width, BAR_TOP, x.value) }),
    [width]
  );

  const circleStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value - RING_RADIUS }],
  }));

  return (
    <View style={[StyleSheet.absoluteFill, styles.transparent]} pointerEvents="none">
      <Svg width={width} height={totalHeight} style={styles.svg}>
        {/* Subtle shadow along the bar's top edge (drawn under the fill). */}
        <AnimatedPath fill="none" stroke={BAR_EDGE_SHADOW} strokeWidth={2} animatedProps={topEdgeProps} />

        <AnimatedPath fill={palette.blue} animatedProps={barProps} />
      </Svg>

      {/* Floating active circle: white fill, navy ring, centered accent icon. */}
      <Animated.View style={[styles.circleWrap, circleStyle]}>
        <View
          style={[
            styles.circle,
            {
              backgroundColor: ACTIVE_CIRCLE_COLOR,
              borderColor: palette.blue,
              shadowColor: palette.blue,
            },
          ]}
        >
          <PopIcon index={index}>
            <View style={styles.activeIconWrap}>
              <ActiveIcon size={ACTIVE_ICON_SIZE} color={ACTIVE_ICON_COLOR} />
              {badgeCount > 0 ? (
                <TabBadge count={badgeCount} iconSize={ACTIVE_ICON_SIZE} />
              ) : null}
            </View>
          </PopIcon>
        </View>
      </Animated.View>
    </View>
  );
}

export default function AppTabs() {
  const unreadCount = useAppSelector(
    (state) => state.notifications.notifications.filter((n) => !n.Notif_ReadFlag).length
  );
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();

  const baseTabBarStyle = {
    position: 'absolute' as const,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
    height: TAB_CONTENT_HEIGHT + insets.bottom,
    overflow: 'visible' as const,
  };

  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const index = TAB_INDEX[route.name as keyof AppTabParamList];
        const Icon = TAB_ICONS[route.name as keyof AppTabParamList];
        const badgeCount = route.name === 'NotificationsTab' ? unreadCount : 0;

        return {
          headerShown: false,
          sceneStyle: { backgroundColor: 'transparent' },
          tabBarActiveTintColor: palette.blue,
          tabBarInactiveTintColor: INACTIVE_TINT,
          tabBarStyle: baseTabBarStyle,
          tabBarItemStyle: { paddingTop: OVERHANG + ICON_TOP_PADDING },
          tabBarIconStyle: { width: ACTIVE_ICON_SIZE, height: ICON_SLOT_HEIGHT },
          tabBarAccessibilityLabel: `${route.name.replace('Tab', '')} tab`,
          tabBarBackground: () => (
            <TabBarBackdrop index={index} icon={Icon} badgeCount={badgeCount} />
          ),
          tabBarIcon: ({ focused }) => (
            <View style={styles.iconSlot} pointerEvents="none" accessible={false}>
              {focused ? null : (
                <View style={styles.inactiveIconWrap}>
                  <Icon size={INACTIVE_ICON_SIZE} color={INACTIVE_TINT} />
                  {badgeCount > 0 ? (
                    <TabBadge count={badgeCount} iconSize={INACTIVE_ICON_SIZE} />
                  ) : null}
                </View>
              )}
            </View>
          ),
          tabBarLabel: ({ focused, children }) => (
            <AppText
              variant={focused ? 'body-medium' : 'body'}
              className="text-[10.5px]"
              style={{ color: focused ? '#FFFFFF' : INACTIVE_TINT, marginTop: LABEL_MARGIN_TOP }}
              numberOfLines={1}
            >
              {children}
            </AppText>
          ),
        };
      }}
    >
      <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: 'Home' }} />
      <Tab.Screen
        name="ProjectsTab"
        component={ProjectStack}
        options={({ route }) => {
          const inner = getFocusedRouteNameFromRoute(route);
          const inWorkspace = inner != null && LANDSCAPE_ROUTES.has(inner);
          return {
            title: 'Projects',
            // The landscape workspace hides the tab bar so the plan canvas owns
            // the full screen; everything is reachable from the top panel.
            tabBarStyle: inWorkspace ? { display: 'none' } : baseTabBarStyle,
          };
        }}
      />
      <Tab.Screen
        name="CaptureTab"
        component={CaptureTabScreen}
        options={{ title: 'Capture', tabBarStyle: { display: 'none' } }}
      />
      <Tab.Screen name="RegulationsTab" component={RegulationsStack} options={{ title: 'Codes' }} />
      <Tab.Screen
        name="NotificationsTab"
        component={NotificationsScreen}
        options={{ title: 'Alerts' }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  transparent: {
    backgroundColor: 'transparent',
  },
  svg: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    backgroundColor: 'transparent',
  },
  circleWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: CIRCLE_OUTER_SIZE,
    height: CIRCLE_OUTER_SIZE,
    backgroundColor: 'transparent',
  },
  circle: {
    width: CIRCLE_OUTER_SIZE,
    height: CIRCLE_OUTER_SIZE,
    borderRadius: RING_RADIUS,
    borderWidth: RING_THICKNESS,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: CIRCLE_SHADOW_OPACITY,
    shadowRadius: CIRCLE_SHADOW_RADIUS,
    shadowOffset: { width: 0, height: CIRCLE_SHADOW_OFFSET_Y },
    elevation: 8,
  },
  iconSlot: {
    width: ACTIVE_ICON_SIZE,
    height: ICON_SLOT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeIconWrap: {
    width: ACTIVE_ICON_SIZE,
    height: ACTIVE_ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inactiveIconWrap: {
    width: INACTIVE_ICON_SIZE,
    height: INACTIVE_ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconFill: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    width: BADGE_WIDTH,
    height: BADGE_HEIGHT,
    borderRadius: BADGE_RADIUS,
    backgroundColor: BADGE_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
});
