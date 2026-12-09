import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

/**
 * Native react-native-svg port of venflo-web's `layoutAIbot.svg`.
 * Uses layered translucent circles instead of SVG `<filter>` primitives so it
 * renders safely on Android, with a smooth UI-thread float animation.
 */
export default function FireCodeBotArtwork({ size = 104 }: { size?: number }) {
  const bob = useSharedValue(0);

  useEffect(() => {
    bob.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
        withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [bob]);

  const botStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bob.value }],
  }));

  return (
    <View style={{ width: size, height: size }}>
      {/* Ground shadow + aura */}
      <Svg width={size} height={size} viewBox="0 0 320 320" style={{ position: 'absolute', top: 0, left: 0 }}>
        <Defs>
          <RadialGradient id="botAuraGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#4f46e5" stopOpacity={0.28} />
            <Stop offset="50%" stopColor="#0284c7" stopOpacity={0.12} />
            <Stop offset="100%" stopColor="#0284c7" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={160} cy={160} r={145} fill="url(#botAuraGlow)" />
        <G stroke="#38bdf8" strokeOpacity={0.14} strokeWidth={1}>
          <Line x1={40} y1={160} x2={280} y2={160} />
          <Line x1={160} y1={40} x2={160} y2={280} />
          <Circle cx={160} cy={160} r={120} strokeDasharray="4 6" fill="none" />
        </G>
        <Ellipse cx={160} cy={282} rx={68} ry={13} fill="#000000" opacity={0.35} />
      </Svg>

      {/* Floating Bot Body */}
      <Animated.View style={[{ width: size, height: size }, botStyle]}>
        <Svg width={size} height={size} viewBox="0 0 320 320">
          <Defs>
            <LinearGradient id="botHeadSkin" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#ffffff" />
              <Stop offset="30%" stopColor="#f8fafc" />
              <Stop offset="75%" stopColor="#e2e8f0" />
              <Stop offset="100%" stopColor="#cbd5e1" />
            </LinearGradient>
            <LinearGradient id="botTorsoSkin" x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#1e1b4b" />
              <Stop offset="70%" stopColor="#0f172a" />
              <Stop offset="100%" stopColor="#020617" />
            </LinearGradient>
            <LinearGradient id="botPenGlow" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#f43f5e" />
              <Stop offset="100%" stopColor="#fb7185" />
            </LinearGradient>
            <LinearGradient id="botGoldStar" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#fde047" />
              <Stop offset="100%" stopColor="#eab308" />
            </LinearGradient>
          </Defs>

          {/* Stanchion Tripod Legs */}
          <G stroke="#38bdf8" strokeWidth={3} strokeLinecap="round">
            <Line x1={134} y1={230} x2={124} y2={265} />
            <Path d="M 116 265 L 132 265" stroke="#0284c7" strokeWidth={3.5} />
            <Line x1={160} y1={236} x2={160} y2={268} />
            <Path d="M 152 268 L 168 268" stroke="#0284c7" strokeWidth={3.5} />
            <Line x1={186} y1={230} x2={196} y2={265} />
            <Path d="M 188 265 L 204 265" stroke="#0284c7" strokeWidth={3.5} />
          </G>

          {/* Blueprint Torso */}
          <G>
            <Rect x={100} y={148} width={120} height={88} rx={14} fill="url(#botTorsoSkin)" stroke="#6366f1" strokeWidth={2.5} />
            <Rect x={106} y={154} width={108} height={76} rx={9} fill="#090d16" stroke="#38bdf8" strokeOpacity={0.5} strokeWidth={1.2} />

            {/* Blueprint Grid */}
            <G stroke="#38bdf8" strokeOpacity={0.14} strokeWidth={0.8}>
              <Line x1={106} y1={168} x2={214} y2={168} />
              <Line x1={106} y1={182} x2={214} y2={182} />
              <Line x1={106} y1={196} x2={214} y2={196} />
              <Line x1={106} y1={210} x2={214} y2={210} />
              <Line x1={124} y1={154} x2={124} y2={230} />
              <Line x1={142} y1={154} x2={142} y2={230} />
              <Line x1={160} y1={154} x2={160} y2={230} />
              <Line x1={178} y1={154} x2={178} y2={230} />
              <Line x1={196} y1={154} x2={196} y2={230} />
            </G>

            {/* Dimension Strings */}
            <G stroke="#38bdf8" strokeOpacity={0.75} strokeWidth={0.9}>
              <Line x1={112} y1={159} x2={208} y2={159} />
              <Line x1={112} y1={157} x2={112} y2={161} />
              <Line x1={208} y1={157} x2={208} y2={161} />
              <SvgText x={160} y={158} fill="#38bdf8" fontSize={5} textAnchor="middle" opacity={0.9}>
                32.5m
              </SvgText>

              <Line x1={110} y1={164} x2={110} y2={224} />
              <Line x1={108} y1={164} x2={112} y2={164} />
              <Line x1={108} y1={224} x2={112} y2={224} />
              <G transform="rotate(-90 109 196)">
                <SvgText x={109} y={196} fill="#38bdf8" fontSize={4.5} textAnchor="middle" opacity={0.9}>
                  18.0m
                </SvgText>
              </G>
            </G>

            {/* Stage & Spotlights */}
            <G>
              <Path d="M 136 172 Q 160 167 184 172 L 182 179 Q 160 176 138 179 Z" fill="#6366f1" fillOpacity={0.35} stroke="#818cf8" strokeWidth={1.2} />
              <Rect x={157} y={171} width={6} height={4} rx={1} fill="#ec4899" />
              <Circle cx={140} cy={174} r={3.5} fill="#facc15" opacity={0.35} />
              <Circle cx={140} cy={174} r={1.6} fill="#facc15" />
              <Circle cx={180} cy={174} r={3.5} fill="#facc15" opacity={0.35} />
              <Circle cx={180} cy={174} r={1.6} fill="#facc15" />
              <SvgText x={160} y={178} fill="#c7d2fe" fontSize={4} fontWeight="bold" textAnchor="middle">
                STAGE
              </SvgText>
            </G>

            {/* Doors & Swings */}
            <G stroke="#38bdf8" strokeWidth={0.8}>
              <Line x1={112} y1={222} x2={118} y2={222} strokeWidth={1.4} stroke="#f43f5e" />
              <Path d="M 118 222 A 6 6 0 0 0 124 228" strokeDasharray="1.5 1.5" fill="none" />
              <Line x1={118} y1={222} x2={124} y2={228} strokeLinecap="round" />
            </G>
            <G stroke="#38bdf8" strokeWidth={0.8}>
              <Line x1={208} y1={222} x2={202} y2={222} strokeWidth={1.4} stroke="#10b981" />
              <Path d="M 202 222 A 6 6 0 0 1 196 228" strokeDasharray="1.5 1.5" fill="none" />
              <Line x1={202} y1={222} x2={196} y2={228} strokeLinecap="round" />
            </G>

            {/* Tables */}
            <G transform="translate(132, 196)">
              <Circle cx={0} cy={0} r={7.5} fill="#1e293b" stroke="#38bdf8" strokeWidth={1.2} />
              <SvgText x={0} y={1.5} fill="#38bdf8" fontSize={4} fontWeight="bold" textAnchor="middle">T1</SvgText>
              <Circle cx={-10} cy={0} r={1.4} fill="#94a3b8" />
              <Circle cx={10} cy={0} r={1.4} fill="#94a3b8" />
              <Circle cx={-5} cy={-8.5} r={1.4} fill="#94a3b8" />
              <Circle cx={5} cy={-8.5} r={1.4} fill="#94a3b8" />
              <Circle cx={-5} cy={8.5} r={1.4} fill="#94a3b8" />
              <Circle cx={5} cy={8.5} r={1.4} fill="#94a3b8" />
            </G>

            <G transform="translate(188, 196)">
              <Circle cx={0} cy={0} r={7.5} fill="#1e293b" stroke="#38bdf8" strokeWidth={1.2} />
              <SvgText x={0} y={1.5} fill="#38bdf8" fontSize={4} fontWeight="bold" textAnchor="middle">T2</SvgText>
              <Circle cx={-10} cy={0} r={1.4} fill="#94a3b8" />
              <Circle cx={10} cy={0} r={1.4} fill="#94a3b8" />
              <Circle cx={-5} cy={-8.5} r={1.4} fill="#94a3b8" />
              <Circle cx={5} cy={-8.5} r={1.4} fill="#94a3b8" />
              <Circle cx={-5} cy={8.5} r={1.4} fill="#94a3b8" />
              <Circle cx={5} cy={8.5} r={1.4} fill="#94a3b8" />
            </G>

            {/* VIP Table & Node */}
            <G transform="translate(160, 214)">
              <Circle cx={0} cy={0} r={8} fill="#1e1b4b" stroke="#34d399" strokeWidth={1.5} />
              <SvgText x={0} y={1.5} fill="#34d399" fontSize={4.2} fontWeight="bold" textAnchor="middle">VIP</SvgText>
              <Circle cx={-11} cy={0} r={1.6} fill="#6ee7b7" />
              <Circle cx={11} cy={0} r={1.6} fill="#6ee7b7" />
              <Circle cx={-5.5} cy={-9.5} r={1.6} fill="#6ee7b7" />
              <Circle cx={5.5} cy={-9.5} r={1.6} fill="#6ee7b7" />
              <Circle cx={-5.5} cy={9.5} r={1.6} fill="#6ee7b7" />
              <Circle cx={5.5} cy={9.5} r={1.6} fill="#6ee7b7" />
              <Circle cx={0} cy={0} r={5} fill="#34d399" opacity={0.35} />
            </G>

            {/* Dashed Aisle */}
            <Path
              d="M 120 222 L 146 208 L 146 186 L 160 186 L 174 186 L 174 208 L 200 222"
              stroke="#06b6d4"
              strokeWidth={1.4}
              strokeDasharray="4 4"
              strokeLinecap="round"
              fill="none"
              opacity={0.9}
            />

            {/* North Arrow */}
            <G transform="translate(204, 168)">
              <Polygon points="0,-4 2.5,2 0,0 -2.5,2" fill="#38bdf8" />
              <SvgText x={0} y={-5.5} fill="#38bdf8" fontSize={3.5} fontWeight="bold" textAnchor="middle">N</SvgText>
            </G>
          </G>

          {/* Left Arm & T-Square Ruler */}
          <G>
            <Path d="M 100 168 C 80 168 70 152 72 138" stroke="#818cf8" strokeWidth={5.5} strokeLinecap="round" fill="none" />
            <Circle cx={72} cy={136} r={6} fill="#38bdf8" stroke="#ffffff" strokeWidth={1.8} />
            <G transform="translate(56, 126) rotate(-28)">
              <Rect x={0} y={0} width={30} height={7} rx={2} fill="#facc15" stroke="#ca8a04" strokeWidth={0.8} />
              <Rect x={-3} y={-3} width={6} height={13} rx={1.5} fill="#ca8a04" />
              <Line x1={6} y1={0} x2={6} y2={3.5} stroke="#713f12" strokeWidth={0.8} />
              <Line x1={10} y1={0} x2={10} y2={2} stroke="#713f12" strokeWidth={0.8} />
              <Line x1={14} y1={0} x2={14} y2={3.5} stroke="#713f12" strokeWidth={0.8} />
              <Line x1={18} y1={0} x2={18} y2={2} stroke="#713f12" strokeWidth={0.8} />
              <Line x1={22} y1={0} x2={22} y2={3.5} stroke="#713f12" strokeWidth={0.8} />
            </G>
          </G>

          {/* Right Arm & Laser Stylus */}
          <G>
            <Path d="M 220 172 C 238 174 246 162 242 148" stroke="#818cf8" strokeWidth={5.5} strokeLinecap="round" fill="none" />
            <Circle cx={242} cy={146} r={6} fill="#38bdf8" stroke="#ffffff" strokeWidth={1.8} />
            <G transform="translate(238, 128) rotate(32)">
              <Rect x={0} y={0} width={7} height={30} rx={2.5} fill="url(#botPenGlow)" />
              <Rect x={1} y={4} width={5} height={4} rx={1} fill="#ffffff" opacity={0.6} />
              <Polygon points="0,30 7,30 3.5,38" fill="#fda4af" />
              <Circle cx={3.5} cy={38} r={5} fill="#f43f5e" opacity={0.35} />
              <Circle cx={3.5} cy={38} r={3} fill="#f43f5e" />
            </G>
          </G>

          {/* Head & Face */}
          <G>
            <Rect x={98} y={66} width={124} height={84} rx={42} fill="url(#botHeadSkin)" stroke="#38bdf8" strokeWidth={3} />
            <Rect x={104} y={72} width={112} height={72} rx={36} fill="none" stroke="#bae6fd" strokeOpacity={0.6} strokeWidth={1} />
            <Ellipse cx={116} cy={116} rx={8} ry={4.5} fill="#fb7185" opacity={0.55} />
            <Ellipse cx={204} cy={116} rx={8} ry={4.5} fill="#fb7185" opacity={0.55} />

            {/* Eyes */}
            <Ellipse cx={134} cy={104} rx={7} ry={10} fill="#0f172a" />
            <Circle cx={131} cy={100} r={3.2} fill="#ffffff" />
            <Circle cx={137} cy={108} r={1.5} fill="#38bdf8" />

            <Ellipse cx={186} cy={104} rx={7} ry={10} fill="#0f172a" />
            <Circle cx={183} cy={100} r={3.2} fill="#ffffff" />
            <Circle cx={189} cy={108} r={1.5} fill="#38bdf8" />

            <Path d="M 152 115 Q 160 123 168 115" stroke="#0f172a" strokeWidth={3} strokeLinecap="round" fill="none" />
          </G>

          {/* Floating Chair Ears */}
          <G>
            <Circle cx={86} cy={108} r={10} fill="#e0e7ff" stroke="#6366f1" strokeWidth={2.5} />
            <Circle cx={86} cy={108} r={5} fill="#818cf8" />
            <Circle cx={86} cy={108} r={2} fill="#ffffff" />
          </G>
          <G>
            <Circle cx={234} cy={108} r={10} fill="#e0e7ff" stroke="#6366f1" strokeWidth={2.5} />
            <Circle cx={234} cy={108} r={5} fill="#818cf8" />
            <Circle cx={234} cy={108} r={2} fill="#ffffff" />
          </G>

          {/* Headset */}
          <G>
            <Path d="M 104 78 C 114 52 206 52 216 78" stroke="#475569" strokeWidth={3.5} fill="none" strokeLinecap="round" />
            <Rect x={100} y={74} width={7} height={16} rx={3.5} fill="#38bdf8" />
            <Rect x={213} y={74} width={9} height={18} rx={4} fill="#0284c7" stroke="#38bdf8" strokeWidth={1.5} />
            <Path d="M 218 90 Q 222 120 192 122" stroke="#475569" strokeWidth={2.8} fill="none" strokeLinecap="round" />
            <Circle cx={190} cy={122} r={6.5} fill="#f43f5e" opacity={0.35} />
            <Circle cx={190} cy={122} r={4} fill="#f43f5e" />
          </G>

          {/* Twinkle Star */}
          <Path
            d="M 242 52 Q 246 52 246 48 Q 246 52 250 52 Q 246 52 246 56 Q 246 52 242 52 Z"
            fill="url(#botGoldStar)"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}
