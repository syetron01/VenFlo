import { forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

interface PinchZoomViewProps {
  children: ReactNode;
  style?: object;
  /** Fired on a clean single tap (exclusive of the double-tap reset). */
  onSingleTap?: () => void;
}

export interface PinchZoomHandle {
  zoomIn(): void;
  zoomOut(): void;
  reset(): void;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 4;
const STEP = 1.35;

/**
 * Pinch-to-zoom + pan + double-tap-to-reset wrapper. Pan requires 10px of
 * movement before it activates so a plain tap on a child SVG shape (a
 * violation pin, a placement) still reaches that shape's own onPress instead
 * of being swallowed as a pan gesture.
 *
 * The imperative handle drives the viewer's +/- /fit toolbar buttons.
 */
const PinchZoomView = forwardRef<PinchZoomHandle, PinchZoomViewProps>(function PinchZoomView(
  { children, style, onSingleTap },
  ref
) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  useImperativeHandle(ref, () => ({
    zoomIn() {
      const next = Math.min(MAX_SCALE, scale.value * STEP);
      scale.value = withTiming(next);
      savedScale.value = next;
    },
    zoomOut() {
      const next = Math.max(MIN_SCALE, scale.value / STEP);
      scale.value = withTiming(next);
      savedScale.value = next;
    },
    reset() {
      scale.value = withTiming(1);
      translateX.value = withTiming(0);
      translateY.value = withTiming(0);
      savedScale.value = 1;
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
    },
  }));

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(MAX_SCALE, Math.max(MIN_SCALE, savedScale.value * e.scale));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
    });

  const pan = Gesture.Pan()
    .minDistance(10)
    .onUpdate((e) => {
      translateX.value = savedTranslateX.value + e.translationX;
      translateY.value = savedTranslateY.value + e.translationY;
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      scale.value = withTiming(1);
      translateX.value = withTiming(0);
      translateY.value = withTiming(0);
      savedScale.value = 1;
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
    });

  const singleTap = Gesture.Tap()
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (success && onSingleTap) onSingleTap();
    });

  /* The single tap only exists where a screen asks for it, so viewers that
     rely on child presses keep the old composition untouched. */
  const composed = onSingleTap
    ? Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap))
    : Gesture.Simultaneous(pinch, pan, doubleTap);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={composed}>
      {/* The gesture surface fills the whole canvas region, so panning and
          pinching work from the empty margins too — not just on the plan. */}
      <View style={[styles.surface, style]}>
        <Animated.View style={animatedStyle}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  surface: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
});

export default PinchZoomView;
