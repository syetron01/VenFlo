import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import AppText from './AppText';
import { useTheme } from '../theme/ThemeProvider';

interface WorkflowLoadingOverlayProps {
  visible: boolean;
  label?: string;
  sublabel?: string;
}

const SIZE = 48;
const RADIUS = 19;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Web-style workflow loader driven on the UI thread with Reanimated so it stays
 * smooth at 60fps while the JS thread mounts heavy floor-plan SVGs or charts.
 */
export default function WorkflowLoadingOverlay({
  visible,
  label = 'Loading workflow…',
  sublabel = 'Preparing workspace',
}: WorkflowLoadingOverlayProps) {
  const { palette } = useTheme();
  const [rendered, setRendered] = useState(visible);

  const opacity = useSharedValue(visible ? 1 : 0);
  const spin = useSharedValue(0);
  const pulse = useSharedValue(0.45);
  const sweep = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      opacity.value = withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) });
      spin.value = 0;
      spin.value = withRepeat(
        withTiming(360, { duration: 850, easing: Easing.linear }),
        -1,
        false
      );
      pulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 550, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.45, { duration: 550, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        false
      );
      sweep.value = 0;
      sweep.value = withRepeat(
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) }),
        -1,
        false
      );
    } else {
      opacity.value = withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) });
      const timer = setTimeout(() => setRendered(false), 170);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [visible, opacity, spin, pulse, sweep]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const spinnerStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ scale: 0.85 + pulse.value * 0.25 }],
  }));

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -120 + sweep.value * 440 }],
  }));

  if (!rendered) return null;

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.backdrop, containerStyle]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
    >
      {/* Slim indeterminate sweep bar under the workflow navbar */}
      <View style={styles.barTrack}>
        <Animated.View style={[styles.barFill, { backgroundColor: palette.blue }, sweepStyle]} />
      </View>

      {/* Web-style spinning arc ring + status pill */}
      <View style={styles.card}>
        <View style={styles.ringWrap}>
          <Animated.View style={[styles.ringSpin, spinnerStyle]}>
            <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
              <Circle
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                stroke="#E2E5EE"
                strokeWidth={4.5}
                fill="none"
              />
              <Circle
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                stroke={palette.blue}
                strokeWidth={4.5}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${CIRCUMFERENCE * 0.34} ${CIRCUMFERENCE}`}
              />
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.centerDot, { backgroundColor: palette.blue }, pulseStyle]} />
        </View>

        <View style={{ alignItems: 'center' }}>
          <AppText variant="body-semibold" className="text-[14px] text-venflo-text">
            {label}
          </AppText>
          <View className="mt-1 flex-row items-center gap-1.5">
            <Animated.View
              style={[
                { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.blue },
                pulseStyle,
              ]}
            />
            <AppText tone="soft" className="text-[11.5px]">
              {sublabel}
            </AppText>
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(245, 246, 250, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
  },
  barTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(31, 47, 143, 0.12)',
    overflow: 'hidden',
  },
  barFill: {
    width: 160,
    height: '100%',
    borderRadius: 2,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E5EE',
    paddingHorizontal: 24,
    paddingVertical: 18,
    alignItems: 'center',
    gap: 10,
    shadowColor: '#0F285F',
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  ringWrap: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringSpin: {
    width: SIZE,
    height: SIZE,
  },
  centerDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
