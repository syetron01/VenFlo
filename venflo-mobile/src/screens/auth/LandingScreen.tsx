import { useCallback, useRef, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  FlatList,
  Image,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { AuthStackParamList } from '../../navigation/types';
import AppText from '../../components/AppText';
import { BrandLogo, IconArrowRight } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';

type Props = NativeStackScreenProps<AuthStackParamList, 'Landing'>;

const eventHallImage = require('../../../assets/event-hall-editorial.jpg');

interface SlideItem {
  key: 'capture' | 'safety' | 'flow';
  eyebrow: string;
  title: string;
  body: string;
}

const SLIDES: SlideItem[] = [
  {
    key: 'capture',
    eyebrow: '01 · AI VENUE CAPTURE',
    title: 'Turn any venue into a 2D plan.',
    body: 'Snap 4 walls or a printed blueprint on site to generate a scaled floor plan in seconds.',
  },
  {
    key: 'safety',
    eyebrow: '02 · LIVE RA 9514 CHECKS',
    title: 'Check safety as you plan.',
    body: 'Exits, aisle widths, and travel distances are verified against RA 9514 before setup begins.',
  },
  {
    key: 'flow',
    eyebrow: '03 · CROWD & REPORTS',
    title: 'Simulate flow. Share with your team.',
    body: 'Spot bottlenecks early with evacuation heatmaps and export ready-to-review PDF reports.',
  },
];

function SlideVisual({
  slideKey,
  cardWidth,
  cardHeight,
  accent,
}: {
  slideKey: SlideItem['key'];
  cardWidth: number;
  cardHeight: number;
  accent: string;
}) {
  if (slideKey === 'capture') {
    return (
      <View
        style={[styles.visualCard, { width: cardWidth, height: cardHeight }]}
        className="overflow-hidden rounded-[24px] border border-white/15 bg-[#0A132C]"
      >
        <Image source={eventHallImage} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6, 12, 30, 0.34)' }]} />

        {/* Viewfinder corner brackets */}
        <View style={[styles.bracket, styles.bracketTL, { borderColor: accent }]} />
        <View style={[styles.bracket, styles.bracketTR, { borderColor: accent }]} />
        <View style={[styles.bracket, styles.bracketBL, { borderColor: accent }]} />
        <View style={[styles.bracket, styles.bracketBR, { borderColor: accent }]} />

        <View className="flex-1 justify-between p-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-1.5 rounded-full bg-black/55 px-3 py-1">
              <View className="h-2 w-2 rounded-full bg-[#4ADE80]" />
              <AppText variant="body-semibold" className="text-[10.5px] text-white">
                4-Wall Capture
              </AppText>
            </View>
            <View className="rounded-full bg-black/55 px-3 py-1">
              <AppText variant="mono" className="text-[10.5px]" style={{ color: accent }}>
                18.4 m × 12.6 m
              </AppText>
            </View>
          </View>

          <View className="self-start rounded-xl border border-white/15 bg-[#070E24]/85 px-3 py-2">
            <AppText className="text-[10px] uppercase tracking-[0.1em] text-white/60">
              Auto-calibrated
            </AppText>
            <AppText variant="body-semibold" className="mt-0.5 text-[12px] text-white">
              231.8 m² · 2 Exits detected
            </AppText>
          </View>
        </View>
      </View>
    );
  }

  if (slideKey === 'safety') {
    return (
      <View
        style={[styles.visualCard, { width: cardWidth, height: cardHeight }]}
        className="overflow-hidden rounded-[24px] border border-white/15 bg-[#0A132C] p-4"
      >
        <View className="flex-row items-center justify-between">
          <View className="rounded-full bg-white/10 px-3 py-1">
            <AppText variant="body-semibold" className="text-[10.5px] text-white">
              RA 9514 · RIRR 2019
            </AppText>
          </View>
          <View className="rounded-full bg-[#16A34A]/25 px-3 py-1">
            <AppText variant="body-semibold" className="text-[10.5px] text-[#86EFAC]">
              96% Compliant
            </AppText>
          </View>
        </View>

        <View className="flex-1 items-center justify-center">
          <Svg width="100%" height="100%" viewBox="0 0 280 155">
            {/* Outer venue shell */}
            <Rect
              x={22}
              y={14}
              width={236}
              height={126}
              rx={6}
              fill="rgba(56,189,248,0.06)"
              stroke="#60A5FA"
              strokeWidth={2}
            />
            {/* Stage */}
            <Rect
              x={96}
              y={22}
              width={88}
              height={22}
              rx={3}
              fill="rgba(147,197,253,0.22)"
              stroke="#93C5FD"
              strokeWidth={1.2}
            />
            <SvgText x={140} y={36} fill="#E0F2FE" fontSize={9} fontWeight="600" textAnchor="middle">
              STAGE
            </SvgText>

            {/* Tables */}
            {[52, 104, 176, 228].map((cx) =>
              [70, 108].map((cy) => (
                <Circle
                  key={`t-${cx}-${cy}`}
                  cx={cx}
                  cy={cy}
                  r={11}
                  fill="rgba(255,255,255,0.12)"
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth={1}
                />
              ))
            )}

            {/* Clear center egress aisle */}
            <Line
              x1={140}
              y1={50}
              x2={140}
              y2={136}
              stroke="#4ADE80"
              strokeWidth={2}
              strokeDasharray="4 4"
            />
            <Rect x={115} y={82} width={50} height={16} rx={8} fill="#064E3B" />
            <SvgText x={140} y={93} fill="#86EFAC" fontSize={8.5} fontWeight="700" textAnchor="middle">
              1.80 m OK
            </SvgText>

            {/* Exit markers */}
            <Rect x={122} y={134} width={36} height={12} rx={3} fill="#16A34A" />
            <SvgText x={140} y={143} fill="#FFFFFF" fontSize={7.5} fontWeight="700" textAnchor="middle">
              EXIT A
            </SvgText>
            <Rect x={244} y={62} width={22} height={24} rx={3} fill="#16A34A" />
            <SvgText x={255} y={77} fill="#FFFFFF" fontSize={7} fontWeight="700" textAnchor="middle">
              EXIT
            </SvgText>
          </Svg>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[styles.visualCard, { width: cardWidth, height: cardHeight }]}
      className="overflow-hidden rounded-[24px] border border-white/15 bg-[#0A132C] p-4"
    >
      <View className="flex-row items-center justify-between">
        <View className="rounded-full bg-white/10 px-3 py-1">
          <AppText variant="body-semibold" className="text-[10.5px] text-white">
            Evacuation Simulation
          </AppText>
        </View>
        <View className="rounded-full bg-[#38BDF8]/20 px-3 py-1">
          <AppText variant="mono" className="text-[10.5px]" style={{ color: accent }}>
            42s clear
          </AppText>
        </View>
      </View>

      <View className="flex-1 items-center justify-center">
        <Svg width="100%" height="100%" viewBox="0 0 280 155">
          <Rect
            x={22}
            y={14}
            width={236}
            height={126}
            rx={6}
            fill="rgba(15,23,42,0.7)"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1.5}
          />
          {/* Heatmap density zones */}
          <Circle cx={140} cy={112} r={28} fill="rgba(245,158,11,0.28)" />
          <Circle cx={140} cy={116} r={16} fill="rgba(239,68,68,0.34)" />
          <Circle cx={84} cy={70} r={22} fill="rgba(56,189,248,0.22)" />
          <Circle cx={196} cy={70} r={22} fill="rgba(56,189,248,0.22)" />

          {/* Flow paths toward exits */}
          <Path
            d="M 80 56 Q 112 86 138 134"
            fill="none"
            stroke="#38BDF8"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          <Path
            d="M 200 56 Q 168 86 142 134"
            fill="none"
            stroke="#38BDF8"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          <Path
            d="M 200 72 L 252 72"
            fill="none"
            stroke="#4ADE80"
            strokeWidth={2.2}
            strokeLinecap="round"
          />

          {/* Crowd agent dots */}
          {[
            [74, 52],
            [92, 64],
            [116, 86],
            [132, 104],
            [148, 104],
            [166, 84],
            [188, 62],
            [208, 56],
            [218, 72],
            [236, 72],
          ].map(([cx, cy], idx) => (
            <Circle key={`ag-${idx}`} cx={cx} cy={cy} r={3.5} fill="#E0F2FE" />
          ))}
        </Svg>
      </View>

      <View className="flex-row items-center justify-between rounded-xl bg-white/5 px-3 py-2">
        <AppText className="text-[11px] text-white/75">240 guests · 2 exits active</AppText>
        <AppText variant="body-semibold" className="text-[11px]" style={{ color: accent }}>
          PDF Ready
        </AppText>
      </View>
    </View>
  );
}

export default function LandingScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { palette } = useTheme();
  const listRef = useRef<FlatList<SlideItem>>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const horizontalPadding = 24;
  const cardWidth = Math.max(260, width - horizontalPadding * 2);
  const cardHeight = Math.max(190, Math.min(280, Math.round(height * 0.34)));

  const handleMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const idx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
      if (idx >= 0 && idx < SLIDES.length) {
        setActiveIndex(idx);
      }
    },
    [width]
  );

  const jumpToSlide = (idx: number) => {
    setActiveIndex(idx);
    listRef.current?.scrollToIndex({ index: idx, animated: true });
  };

  return (
    <View className="flex-1" style={{ backgroundColor: palette.blueDark }}>
      <StatusBar style="light" />

      {/* Subtle architectural glow */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: -90,
          top: -70,
          width: 240,
          height: 240,
          borderRadius: 120,
          backgroundColor: palette.blue,
          opacity: 0.45,
        }}
      />

      {/* ---------- Minimal Native Header ---------- */}
      <View
        className="flex-row items-center justify-between px-6"
        style={{ paddingTop: insets.top + 12, paddingBottom: 8 }}
      >
        <View className="flex-row items-center gap-2.5">
          <View className="h-9 w-9 items-center justify-center rounded-[10px] bg-white/10">
            <BrandLogo size={19} color="#FFFFFF" />
          </View>
          <AppText variant="display" className="text-[20px] tracking-[0.02em] text-white">
            VenFlo
          </AppText>
        </View>

        <TouchableOpacity
          onPress={() => navigation.navigate('Login')}
          accessibilityRole="button"
          accessibilityLabel="Sign in"
          className="rounded-full border border-white/20 bg-white/5 px-4 py-1.5"
        >
          <AppText variant="body-semibold" className="text-[12.5px] text-white">
            Sign in
          </AppText>
        </TouchableOpacity>
      </View>

      {/* ---------- Swipeable Onboarding Carousel ---------- */}
      <View className="flex-1 justify-center">
        <FlatList
          ref={listRef}
          data={SLIDES}
          keyExtractor={(item) => item.key}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleMomentumEnd}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          renderItem={({ item }) => (
            <View style={{ width, paddingHorizontal: horizontalPadding }} className="justify-center">
              <SlideVisual
                slideKey={item.key}
                cardWidth={cardWidth}
                cardHeight={cardHeight}
                accent={palette.blueTint}
              />

              <AppText
                className="mt-6 text-[10px] font-semibold uppercase tracking-[0.14em]"
                style={{ color: palette.blueTint }}
              >
                {item.eyebrow}
              </AppText>
              <AppText variant="display" className="mt-2 text-[28px] leading-[33px] text-white">
                {item.title}
              </AppText>
              <AppText className="mt-2.5 text-[14px] leading-[21px] text-white/70">
                {item.body}
              </AppText>
            </View>
          )}
        />

        {/* Pagination Dots */}
        <View className="mt-5 flex-row items-center justify-center gap-2">
          {SLIDES.map((s, idx) => {
            const active = idx === activeIndex;
            return (
              <TouchableOpacity
                key={s.key}
                onPress={() => jumpToSlide(idx)}
                accessibilityRole="button"
                accessibilityLabel={`Go to slide ${idx + 1}`}
                hitSlop={8}
                style={{
                  width: active ? 24 : 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: active ? palette.blueTint : 'rgba(255,255,255,0.25)',
                }}
              />
            );
          })}
        </View>
      </View>

      {/* ---------- Fixed Bottom Thumb-Zone Action Dock ---------- */}
      <View
        className="px-6 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 12 }}
      >
        <TouchableOpacity
          onPress={() => navigation.navigate('Register')}
          accessibilityRole="button"
          accessibilityLabel="Create Account"
          className="h-[52px] flex-row items-center justify-center gap-2 rounded-2xl"
          style={{ backgroundColor: palette.blueTint }}
        >
          <AppText variant="body-bold" className="text-[15px]" style={{ color: palette.blueDark }}>
            Create Account
          </AppText>
          <IconArrowRight size={16} color={palette.blueDark} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => navigation.navigate('Login')}
          accessibilityRole="button"
          accessibilityLabel="I already have an account"
          className="mt-2.5 h-[48px] items-center justify-center rounded-2xl border border-white/20 bg-white/5"
        >
          <AppText variant="body-semibold" className="text-[14px] text-white">
            Sign in to existing account
          </AppText>
        </TouchableOpacity>

        <AppText className="mt-3 text-center text-[11px] text-white/45">
          RA 9514 · RIRR 2019 · Syncs with VenFlo Web
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  visualCard: {
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  bracket: {
    position: 'absolute',
    width: 18,
    height: 18,
  },
  bracketTL: {
    top: 12,
    left: 12,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 5,
  },
  bracketTR: {
    top: 12,
    right: 12,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 5,
  },
  bracketBL: {
    bottom: 12,
    left: 12,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 5,
  },
  bracketBR: {
    bottom: 12,
    right: 12,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 5,
  },
});
