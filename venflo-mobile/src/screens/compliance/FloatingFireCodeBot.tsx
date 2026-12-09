import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NlpQueryCitation } from '../../api/types';
import ComplianceChat from './ComplianceChat';
import FireCodeBotArtwork from './FireCodeBotArtwork';

export const BOT_SIZE = 104;
export const BOT_MARGIN = 10;
export const CHAT_PANEL_WIDTH = 360;

interface FloatingFireCodeBotProps {
  projectId: number;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onOpenCitation: (citation: NlpQueryCitation) => void;
  question: string;
  onQuestionHandled: () => void;
}

export default function FloatingFireCodeBot({
  projectId,
  open,
  onOpen,
  onClose,
  onOpenCitation,
  question,
  onQuestionHandled,
}: FloatingFireCodeBotProps) {
  const insets = useSafeAreaInsets();
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const boundsRef = useRef(bounds);
  const insetsRef = useRef(insets);
  boundsRef.current = bounds;
  insetsRef.current = insets;

  const slide = useRef(new Animated.Value(0)).current;
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  const panResponder = useRef(
    PanResponder.create({
      // Capture both taps and drags on the bot so moving anywhere on screen
      // works seamlessly without a separate close button.
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
      onPanResponderGrant: () => {
        pan.setOffset({
          x: (pan.x as unknown as { __getValue: () => number }).__getValue(),
          y: (pan.y as unknown as { __getValue: () => number }).__getValue(),
        });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
      onPanResponderRelease: (_, gesture) => {
        pan.flattenOffset();
        const moved = Math.hypot(gesture.dx, gesture.dy);
        if (moved < 6) {
          onOpenRef.current();
          return;
        }
        const x = (pan.x as unknown as { __getValue: () => number }).__getValue();
        const y = (pan.y as unknown as { __getValue: () => number }).__getValue();
        const { width, height } = boundsRef.current;
        const currentInsets = insetsRef.current;
        const minX = Math.max(8, currentInsets.left) - (width - currentInsets.right - BOT_MARGIN - BOT_SIZE);
        const minY = 8 - (height - currentInsets.bottom - BOT_MARGIN - BOT_SIZE);
        Animated.spring(pan, {
          toValue: {
            x: Math.min(0, Math.max(minX, x)),
            y: Math.min(0, Math.max(minY, y)),
          },
          useNativeDriver: false,
          friction: 7,
        }).start();
      },
      onPanResponderTerminate: () => {
        pan.flattenOffset();
      },
    })
  ).current;

  useEffect(() => {
    Animated.timing(slide, {
      toValue: open ? 1 : 0,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [open, slide]);

  const scrimStyle = {
    opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 0.3] }),
  };
  const panelStyle = {
    transform: [{
      translateX: slide.interpolate({
        inputRange: [0, 1],
        outputRange: [CHAT_PANEL_WIDTH, 0],
      }),
    }],
  };

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={(e) => setBounds(e.nativeEvent.layout)}
    >
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 40,
          backgroundColor: '#000000',
        }, scrimStyle]}
      >
        <Pressable
          style={{ flex: 1 }}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close Fire Code assistant"
        />
      </Animated.View>

      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          width: CHAT_PANEL_WIDTH,
          zIndex: 50,
          backgroundColor: '#FFFFFF',
          borderLeftWidth: 1,
          borderLeftColor: '#E2E5EE',
          elevation: 16,
          shadowColor: '#0A0F28',
          shadowOpacity: 0.18,
          shadowRadius: 16,
          shadowOffset: { width: -6, height: 0 },
        }, panelStyle]}
      >
        <KeyboardAvoidingView
          style={{ flex: 1, paddingTop: 12, paddingRight: insets.right, paddingBottom: Math.max(insets.bottom, 12) }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={{ flex: 1 }} className="px-3.5">
            <ComplianceChat
              projectId={projectId}
              variant="panel"
              panelOpen={open}
              queuedQuestion={open ? question : ''}
              onQueuedQuestionSent={onQuestionHandled}
              onOpenCitation={onOpenCitation}
              onClose={onClose}
            />
          </View>
        </KeyboardAvoidingView>
      </Animated.View>

      {!open ? (
        <Animated.View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Open Fire Code assistant. Drag to move."
          style={[
            styles.launcher,
            {
              right: insets.right + BOT_MARGIN,
              bottom: insets.bottom + BOT_MARGIN,
              transform: pan.getTranslateTransform(),
            },
          ]}
          {...panResponder.panHandlers}
        >
          <FireCodeBotArtwork size={BOT_SIZE} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  launcher: {
    position: 'absolute',
    width: BOT_SIZE,
    height: BOT_SIZE,
    zIndex: 30,
  },
});
