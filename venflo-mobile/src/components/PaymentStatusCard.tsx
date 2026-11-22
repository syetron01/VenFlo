import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import AppText from './AppText';

interface PaymentStatusCardProps {
  variant?: 'success' | 'failed';
  label?: string;
  onPress?: () => void;
  autoAnimate?: boolean;
}

const PALETTE = {
  success: {
    bg: '#e0f7fa',
    leftStart: '#26a69a',
    card: '#80deea',
    cardLine: '#b2ebf2',
    btnMain: '#00796b',
    btnTop: '#004d40',
    btnBot: '#26a69a',
    text: '#1a3c34',
    icon: '#d32f2f',
    arrow: '#00695c',
  },
  failed: {
    bg: '#fdecec',
    leftStart: '#c62828',
    card: '#ef9a9a',
    cardLine: '#ffcdd2',
    btnMain: '#b71c1c',
    btnTop: '#7f0000',
    btnBot: '#e53935',
    text: '#7f1d1d',
    icon: '#b42318',
    arrow: '#b42318',
  },
} as const;

/**
 * Animated payment status card adapted from Uiverse.io (chase2k25/nice-bobcat-53)
 * for React Native. Auto-plays on mount without requiring hover.
 */
export default function PaymentStatusCard({
  variant = 'success',
  label,
  onPress,
  autoAnimate = true,
}: PaymentStatusCardProps) {
  const isFailed = variant === 'failed';
  const colors = PALETTE[variant];
  const resolvedLabel = label ?? (isFailed ? 'Payment Failed' : 'Payment Paid!');

  const leftWidth = useRef(new Animated.Value(85)).current;
  const cardY = useRef(new Animated.Value(0)).current;
  const cardRotate = useRef(new Animated.Value(0)).current;
  const postY = useRef(new Animated.Value(0)).current;
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const shakeX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!autoAnimate) {
      iconOpacity.setValue(1);
      return;
    }

    leftWidth.setValue(85);
    cardY.setValue(0);
    cardRotate.setValue(0);
    postY.setValue(0);
    iconOpacity.setValue(0);
    shakeX.setValue(0);

    const sequence = Animated.sequence([
      Animated.delay(120),
      Animated.parallel([
        Animated.timing(leftWidth, {
          toValue: 260,
          duration: 380,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
        Animated.sequence([
          Animated.parallel([
            Animated.timing(cardY, {
              toValue: -42,
              duration: 420,
              easing: Easing.out(Easing.back(1.2)),
              useNativeDriver: true,
            }),
            Animated.timing(cardRotate, {
              toValue: 1,
              duration: 420,
              useNativeDriver: true,
            }),
          ]),
          Animated.timing(cardY, {
            toValue: -5,
            duration: 360,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(postY, {
          toValue: -45,
          duration: 650,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(580),
          Animated.timing(iconOpacity, {
            toValue: 1,
            duration: 240,
            useNativeDriver: true,
          }),
        ]),
      ]),
      ...(isFailed
        ? [
            Animated.sequence([
              Animated.timing(shakeX, { toValue: -6, duration: 70, useNativeDriver: true }),
              Animated.timing(shakeX, { toValue: 6, duration: 70, useNativeDriver: true }),
              Animated.timing(shakeX, { toValue: -5, duration: 70, useNativeDriver: true }),
              Animated.timing(shakeX, { toValue: 5, duration: 70, useNativeDriver: true }),
              Animated.timing(shakeX, { toValue: 0, duration: 70, useNativeDriver: true }),
            ]),
          ]
        : [Animated.delay(250)]),
      Animated.timing(leftWidth, {
        toValue: 85,
        duration: 420,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: false,
      }),
    ]);

    sequence.start();
  }, [autoAnimate, cardRotate, cardY, iconOpacity, isFailed, leftWidth, postY, shakeX]);

  const cardRotation = cardRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '90deg'],
  });

  return (
    <Animated.View style={{ transform: [{ translateX: shakeX }] }}>
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={resolvedLabel}
        style={[styles.container, { backgroundColor: colors.bg }]}
      >
        <Animated.View
          style={[
            styles.leftSide,
            {
              width: leftWidth,
              backgroundColor: colors.leftStart,
            },
          ]}
        >
          <Animated.View
            style={[
              styles.card,
              {
                backgroundColor: colors.card,
                transform: [{ translateY: cardY }, { rotate: cardRotation }],
              },
            ]}
          >
            <View style={[styles.cardLine, { backgroundColor: colors.cardLine }]} />
            <View style={styles.buttonsRow}>
              <View style={[styles.btnDot, { backgroundColor: colors.btnTop }]} />
              <View style={[styles.btnDot, { backgroundColor: colors.btnMain }]} />
              <View style={[styles.btnDot, { backgroundColor: colors.btnBot }]} />
            </View>
          </Animated.View>

          <Animated.View style={[styles.post, { transform: [{ translateY: postY }] }]}>
            <View style={styles.postTopLine} />
            <View style={styles.postLine} />
            <View style={styles.screen}>
              <Animated.View style={{ opacity: iconOpacity }}>
                <AppText variant="body-bold" style={{ fontSize: 11, color: colors.icon, textAlign: 'center' }}>
                  {isFailed ? '✕' : '!'}
                </AppText>
              </Animated.View>
            </View>
            <View style={styles.numbersRow}>
              <View style={styles.numDot} />
              <View style={styles.numDot} />
              <View style={styles.numDot} />
            </View>
            <View style={styles.numbersRow2}>
              <View style={styles.numDotLight} />
              <View style={styles.numDotLight} />
              <View style={styles.numDotLight} />
            </View>
          </Animated.View>
        </Animated.View>

        <View style={styles.rightSide}>
          <AppText variant="body-semibold" style={{ fontSize: 15, color: colors.text }}>
            {resolvedLabel}
          </AppText>
          <Svg width={14} height={14} viewBox="0 0 451.846 451.847">
            <Path
              d="M345.441 248.292L151.154 442.573c-12.359 12.365-32.397 12.365-44.75 0-12.354-12.354-12.354-32.391 0-44.744L278.318 225.92 106.409 54.017c-12.354-12.359-12.354-32.394 0-44.748 12.354-12.359 32.391-12.359 44.75 0l194.287 194.284c6.177 6.18 9.262 14.271 9.262 22.366 0 8.099-3.091 16.196-9.267 22.373z"
              fill={colors.arrow}
            />
          </Svg>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 260,
    height: 75,
    borderRadius: 6,
    flexDirection: 'row',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  leftSide: {
    height: 75,
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  rightSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  card: {
    width: 48,
    height: 30,
    borderRadius: 4,
    position: 'absolute',
    zIndex: 10,
    alignItems: 'center',
  },
  cardLine: {
    width: 42,
    height: 8,
    borderRadius: 1,
    marginTop: 4,
  },
  buttonsRow: {
    flexDirection: 'row',
    gap: 3,
    marginTop: 5,
    alignSelf: 'flex-start',
    marginLeft: 6,
  },
  btnDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  post: {
    width: 42,
    height: 50,
    backgroundColor: '#f5f5f5',
    position: 'absolute',
    zIndex: 11,
    top: 75,
    borderRadius: 4,
    overflow: 'hidden',
    alignItems: 'center',
  },
  postTopLine: {
    width: 32,
    height: 3,
    backgroundColor: '#777',
  },
  postLine: {
    width: 32,
    height: 5,
    backgroundColor: '#555',
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  screen: {
    width: 32,
    height: 15,
    backgroundColor: '#ffffff',
    marginTop: 5,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numbersRow: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 5,
  },
  numbersRow2: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 4,
  },
  numDot: {
    width: 6,
    height: 6,
    borderRadius: 1,
    backgroundColor: '#888',
  },
  numDotLight: {
    width: 6,
    height: 6,
    borderRadius: 1,
    backgroundColor: '#aaa',
  },
});
