import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import AppText from './AppText';
import { IconSmartphone } from './icons/Icons';
import { lockLandscape } from '../utils/orientation';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The "rotating to landscape" hand-off shown when a project opens while the
 * screen is still portrait. The phone icon animates a quarter turn first, then
 * the device orientation locks — matching the animation the planner sees.
 */
export default function RotateIntroOverlay({ onFinished }: { onFinished: () => void }) {
  const { palette } = useTheme();
  const rotation = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    rotation.value = withTiming(90, { duration: 700, easing: Easing.inOut(Easing.cubic) });

    const lockTimer = setTimeout(() => {
      lockLandscape();
    }, 700);

    const fadeTimer = setTimeout(() => {
      opacity.value = withTiming(0, { duration: 240 });
      setTimeout(onFinished, 260);
    }, 1080);

    return () => {
      clearTimeout(lockTimer);
      clearTimeout(fadeTimer);
    };
    // Intentionally mount-only: the overlay owns its own one-shot timeline.
  }, []);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const overlayStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, overlayStyle, { backgroundColor: palette.blue, zIndex: 90 }]}
      className="items-center justify-center"
    >
      <Animated.View style={iconStyle}>
        <IconSmartphone size={56} color="#FFFFFF" />
      </Animated.View>
      <AppText variant="display-semibold" className="mt-5 text-[15px] text-white">
        Rotating to landscape…
      </AppText>
      <AppText className="mt-1 text-[11.5px]" style={{ color: palette.blueTint }}>
        The workspace is wider this way
      </AppText>
    </Animated.View>
  );
}
