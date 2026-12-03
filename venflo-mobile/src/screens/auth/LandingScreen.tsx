import { useRef, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Image, KeyboardAvoidingView, Platform, ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AuthStackParamList } from '../../navigation/types';
import AppText from '../../components/AppText';
import FormField from '../../components/FormField';
import {
  BrandLogo,
  IconArrowRight,
  IconBox,
  IconBuilding,
  IconChart,
  IconCheck,
  IconDocument,
  IconGrid,
  IconLayout,
  IconMenu,
  IconShieldCheck,
  IconUpload,
  IconX,
} from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';

type Props = NativeStackScreenProps<AuthStackParamList, 'Landing'>;

const eventHallImage = require('../../../assets/event-hall-editorial.jpg');

const PILLARS = [
  {
    icon: IconLayout,
    title: 'Design with the room in mind',
    body: 'Turn a venue into a working plan, then place equipment where the space — and the flow — make sense.',
  },
  {
    icon: IconShieldCheck,
    title: 'Check safety as you go',
    body: 'Exits, aisles, and clearances are measured against your plan while you are still deciding.',
  },
];

const CHALLENGES = [
  {
    icon: IconBuilding,
    title: 'Complex Venue Layouts',
    body: 'Making the best use of the space you have — every corner, wall, and opening.',
    chips: ['13.00 m', 'Door'],
  },
  {
    icon: IconBox,
    title: 'Equipment Organization',
    body: 'Arranging tables, chairs, stages, booths, and other resources without creating dead space.',
    chips: ['Table', 'Booth', 'Stage', 'Aisle'],
  },
  {
    icon: IconShieldCheck,
    title: 'Safety Considerations',
    body: 'Accounting for emergency exits, accessible pathways, and clear escape routes.',
    chips: ['Exit A', 'Exit B', '1.50 m clear'],
  },
  {
    icon: IconChart,
    title: 'Crowd Movement',
    body: 'Understanding where attendees may crowd, queue, and slow each other down.',
    chips: ['Bottleneck', 'Crowd heat'],
  },
];

const STEPS = [
  { icon: IconLayout, title: 'Create Your Project', body: 'Start a project and select your event venue.' },
  { icon: IconUpload, title: 'Capture Your Venue', body: 'Upload or capture venue images and provide the venue information.' },
  { icon: IconGrid, title: 'Design Your Layout', body: 'Arrange equipment and use AI-assisted placement recommendations.' },
  { icon: IconShieldCheck, title: 'Evaluate Safety', body: 'Review exits, pathways, and applicable safety requirements.' },
  { icon: IconChart, title: 'Simulate and Analyze', body: 'Explore crowd movement, heatmaps, and evacuation analysis.' },
  { icon: IconDocument, title: 'Generate Reports', body: 'Review your results and generate reports for the team.' },
];

const PLANS = [
  {
    name: 'Free',
    tag: 'For getting started',
    description: 'Draw and check a venue before committing to a layout.',
    price: '₱0',
    cadence: 'forever',
    action: 'Start for free',
    target: 'Login' as const,
    features: [
      'Up to 2 active projects',
      'Standard floor plan and asset tools',
      'Live fire-code checks and violation details',
      'Fire Code knowledge base',
    ],
    featured: false,
  },
  {
    name: 'Premium',
    tag: 'For full event planning',
    description: 'Capture, simulate, and prepare a report from the same plan.',
    price: '₱499',
    cadence: '/ month',
    sample: true,
    action: 'Create an account',
    target: 'Register' as const,
    features: [
      'Unlimited active projects and Pro assets',
      'AI venue capture and layout assistance',
      'Crowd simulation and flow analytics',
      'Preliminary RA 9514 report export',
    ],
    featured: true,
  },
];

const INCLUDED = ['RA 9514 checks', 'Standard asset library', 'Fire Code knowledge base'];
const CONTACT_POINTS = [
  'Share the venue and the type of event you are planning.',
  'Tell us where the layout or safety review feels stuck.',
  'We will follow up with the right next step.',
];
const EVENT_TYPES = ['Conference', 'Trade exhibition', 'Corporate event', 'Other indoor event'];
const NAV_LINKS = [
  { key: 'home', label: 'Home' },
  { key: 'challenges', label: 'Challenges' },
  { key: 'how-it-works', label: 'How It Works' },
  { key: 'pricing', label: 'Pricing' },
  { key: 'contact', label: 'Contact' },
] as const;

function Eyebrow({ children, color }: { children: string; color?: string }) {
  return (
    <AppText
      className="text-[9.5px] font-semibold uppercase tracking-[0.14em]"
      style={color ? { color } : undefined}
    >
      {children}
    </AppText>
  );
}

export default function LandingScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();
  const [eventType, setEventType] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const lightContentYRef = useRef(0);
  const sectionYRef = useRef<Record<string, number>>({});

  const scrollToSection = (key: string) => {
    setMenuOpen(false);
    if (key === 'home') {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    const localY = sectionYRef.current[key];
    if (localY != null) {
      scrollRef.current?.scrollTo({
        y: Math.max(0, lightContentYRef.current + localY - 12),
        animated: true,
      });
    }
  };

  return (
    <View className="flex-1 bg-venflo-bg">
      <StatusBar style="light" />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* ---------- Sticky Top Navbar ---------- */}
      <View
        style={{
          backgroundColor: palette.blueDark,
          paddingTop: insets.top + 8,
          borderBottomWidth: 1,
          borderBottomColor: 'rgba(255, 255, 255, 0.1)',
          zIndex: 20,
        }}
      >
        <View className="flex-row items-center justify-between px-5 pb-3">
          <TouchableOpacity
            onPress={() => scrollToSection('home')}
            accessibilityRole="button"
            accessibilityLabel="VenFlo home"
            className="flex-row items-center gap-2.5"
          >
            <View className="h-9 w-9 items-center justify-center rounded-[10px] bg-white/10">
              <BrandLogo size={19} color="#FFFFFF" />
            </View>
            <AppText variant="display" className="text-[19px] tracking-[0.02em] text-white">
              VenFlo
            </AppText>
          </TouchableOpacity>

          <View className="flex-row items-center gap-2">
            <TouchableOpacity
              onPress={() => {
                setMenuOpen(false);
                navigation.navigate('Login');
              }}
              accessibilityRole="button"
              accessibilityLabel="Get Started"
              className="flex-row items-center gap-1.5 rounded-full px-3.5 py-2"
              style={{ backgroundColor: palette.blueTint }}
            >
              <AppText variant="body-bold" className="text-[11.5px]" style={{ color: palette.blueDark }}>
                Get Started
              </AppText>
              <IconArrowRight size={13} color={palette.blueDark} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMenuOpen((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={menuOpen ? 'Close menu' : 'Open menu'}
              accessibilityState={{ expanded: menuOpen }}
              className="h-9 w-9 items-center justify-center rounded-[10px] border border-white/15 bg-white/5"
            >
              {menuOpen ? <IconX size={17} color="#FFFFFF" /> : <IconMenu size={17} color="#FFFFFF" />}
            </TouchableOpacity>
          </View>
        </View>

        {menuOpen ? (
          <View
            className="border-t border-white/10 px-5 pb-4 pt-2.5"
            style={{ backgroundColor: palette.blueDark }}
          >
            <View className="gap-1">
              {NAV_LINKS.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => scrollToSection(item.key)}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  className="rounded-lg px-2.5 py-2.5"
                >
                  <AppText variant="body-semibold" className="text-[13.5px] text-white/90">
                    {item.label}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>

            <View className="mt-3 flex-row gap-2.5 border-t border-white/10 pt-3">
              <TouchableOpacity
                onPress={() => {
                  setMenuOpen(false);
                  navigation.navigate('Login');
                }}
                accessibilityRole="button"
                accessibilityLabel="Sign in"
                className="flex-1 items-center rounded-full border border-white/25 py-2.5"
              >
                <AppText variant="body-semibold" className="text-[12.5px] text-white">
                  Sign in
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setMenuOpen(false);
                  navigation.navigate('Register');
                }}
                accessibilityRole="button"
                accessibilityLabel="Create an account"
                className="flex-1 items-center rounded-full py-2.5"
                style={{ backgroundColor: palette.blueTint }}
              >
                <AppText variant="body-bold" className="text-[12.5px]" style={{ color: palette.blueDark }}>
                  Create account
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>

      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 40, backgroundColor: '#F5F6FA' }}
        style={{ backgroundColor: palette.blueDark }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ---------- Hero ---------- */}
        <View
          className="overflow-hidden px-6 pb-12"
          style={{ backgroundColor: palette.blueDark, paddingTop: 18 }}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute', right: -80, top: -100, width: 260, height: 260,
              borderRadius: 130, backgroundColor: palette.blue, opacity: 0.5,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute', left: -90, top: 220, width: 210, height: 210,
              borderRadius: 105, backgroundColor: palette.blueLight, opacity: 0.35,
            }}
          />

          <View className="mt-2 flex-row items-center gap-2 self-start rounded-full border border-white/15 bg-white/5 px-3 py-1.5">
            <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: palette.blueTint }} />
            <AppText className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white/70">
              Built for event planners and venue teams
            </AppText>
          </View>

          <AppText variant="display" className="mt-5 text-[38px] leading-[41px] text-white">
            Plan Better Events.
          </AppText>
          <AppText variant="display" className="text-[38px] leading-[41px]" style={{ color: palette.blueTint }}>
            Design Safer Spaces.
          </AppText>

          <AppText className="mt-4 text-[13.5px] leading-relaxed text-white/65">
            From venue layouts to safety compliance, VenFlo helps event planners organize
            equipment, optimize event spaces, and evaluate crowd movement — all in one platform.
          </AppText>

          <View className="mt-7 gap-2.5">
            <TouchableOpacity
              onPress={() => navigation.navigate('Login')}
              accessibilityRole="button"
              accessibilityLabel="Start a Project"
              className="flex-row items-center justify-center gap-2 rounded-full px-5 py-3.5"
              style={{ backgroundColor: palette.blueTint }}
            >
              <AppText variant="body-bold" className="text-[13.5px]" style={{ color: palette.blueDark }}>
                Start a Project
              </AppText>
              <IconArrowRight size={15} color={palette.blueDark} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => navigation.navigate('Register')}
              accessibilityRole="button"
              accessibilityLabel="Create an account"
              className="items-center rounded-full border border-white/25 px-5 py-3.5"
            >
              <AppText variant="body-semibold" className="text-[13.5px] text-white">
                Create an account
              </AppText>
            </TouchableOpacity>
          </View>

          <AppText className="mt-4 text-[10.5px] text-white/45">
            One workspace for layout, equipment, safety, and flow.
          </AppText>
        </View>

        {/* ---------- Light content ---------- */}
        <View
          className="rounded-t-[32px] bg-venflo-bg px-5 pb-12 pt-7"
          onLayout={(event) => {
            lightContentYRef.current = event.nativeEvent.layout.y;
          }}
        >
          {/* Why VenFlo */}
          <View>
            <Eyebrow color={palette.blue}>Why VenFlo</Eyebrow>
            <AppText variant="display" className="mt-2 text-[23px] leading-[28px] text-venflo-blue-dark">
              Everything You Need to Plan with Confidence.
            </AppText>
            <AppText className="mt-2 text-[12px] leading-relaxed text-venflo-text-soft">
              Event planning involves more than arranging tables and chairs. VenFlo brings layout
              design, equipment organization, and safety analysis together to help you make better
              planning decisions.
            </AppText>

            <View className="mt-4 overflow-hidden rounded-[24px] border border-venflo-border bg-venflo-blue-dark">
              <View className="relative">
                <Image source={eventHallImage} style={{ width: '100%', height: 190 }} resizeMode="cover" />
                <View
                  className="absolute left-3 top-3 rounded-full px-3 py-1"
                  style={{ backgroundColor: 'rgba(6,10,20,0.55)' }}
                >
                  <AppText className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white">
                    One workspace
                  </AppText>
                </View>
                <View
                  className="absolute right-3 top-3 rounded-full px-3 py-1"
                  style={{ backgroundColor: 'rgba(6,10,20,0.55)' }}
                >
                  <AppText className="text-[9px] font-semibold text-white">Exits connected · 4</AppText>
                </View>
              </View>
              <View className="p-4">
                <AppText className="text-[9px] font-semibold uppercase tracking-[0.14em]" style={{ color: palette.blueTint }}>
                  The whole plan
                </AppText>
                <AppText variant="display" className="mt-1.5 text-[18px] leading-[23px] text-white">
                  Layout, equipment, and safety — finally in the same place.
                </AppText>
                <AppText className="mt-2 text-[11.5px] leading-relaxed text-white/65">
                  No more juggling a floor plan, a checklist, and a separate code review. VenFlo
                  keeps every decision connected to the space it affects.
                </AppText>
              </View>
            </View>

            <View className="mt-3 gap-3">
              {PILLARS.map((pillar) => {
                const PillarIcon = pillar.icon;
                return (
                  <View key={pillar.title} className="rounded-2xl border border-venflo-border bg-white p-4">
                    <View
                      className="mb-2.5 h-9 w-9 items-center justify-center rounded-[10px]"
                      style={{ backgroundColor: palette.blueTint }}
                    >
                      <PillarIcon size={18} color={palette.blue} />
                    </View>
                    <AppText variant="body-bold" className="text-[13px] text-venflo-text">
                      {pillar.title}
                    </AppText>
                    <AppText className="mt-1 text-[11.5px] leading-relaxed text-venflo-text-soft">
                      {pillar.body}
                    </AppText>
                  </View>
                );
              })}
            </View>

            <View
              className="mt-3 rounded-2xl p-4"
              style={{ backgroundColor: palette.blueDark }}
            >
              <AppText className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/45">
                Every change
              </AppText>
              <AppText variant="display" className="mt-0.5 text-[22px] leading-[26px] text-white">
                Re-checked
              </AppText>
              <AppText className="mt-1.5 text-[11px] leading-relaxed text-white/60">
                Aisle widths, exit clearances, and travel distances re-run automatically.
              </AppText>
            </View>
          </View>

          {/* Planning challenges */}
          <View
            className="mt-8"
            onLayout={(event) => {
              sectionYRef.current.challenges = event.nativeEvent.layout.y;
            }}
          >
            <Eyebrow color={palette.blue}>The planning reality</Eyebrow>
            <AppText variant="display" className="mt-2 text-[23px] leading-[28px] text-venflo-blue-dark">
              Every Event Comes with Planning Challenges.
            </AppText>
            <AppText className="mt-2 text-[12px] leading-relaxed text-venflo-text-soft">
              The room is only part of the job. The way you fill it changes how people move, how the
              event feels, and how prepared you are for the unexpected.
            </AppText>

            <View className="mt-4 gap-3">
              {CHALLENGES.map((item, index) => {
                const ChallengeIcon = item.icon;
                return (
                  <View key={item.title} className="rounded-2xl border border-venflo-border bg-white p-4">
                    <View className="flex-row items-center justify-between">
                      <View
                        className="h-9 w-9 items-center justify-center rounded-[10px]"
                        style={{ backgroundColor: palette.blueTint }}
                      >
                        <ChallengeIcon size={18} color={palette.blue} />
                      </View>
                      <AppText className="text-[9px] font-semibold tracking-[0.12em] text-venflo-text-soft">
                        {String(index + 1).padStart(2, '0')}
                      </AppText>
                    </View>
                    <AppText variant="body-bold" className="mt-2.5 text-[13px] text-venflo-text">
                      {item.title}
                    </AppText>
                    <AppText className="mt-1 text-[11.5px] leading-relaxed text-venflo-text-soft">
                      {item.body}
                    </AppText>
                    <View className="mt-3 flex-row flex-wrap gap-1.5">
                      {item.chips.map((chip) => (
                        <View
                          key={chip}
                          className="rounded-full border border-venflo-border px-2.5 py-1"
                          style={{ backgroundColor: palette.blueTint }}
                        >
                          <AppText className="text-[9px] font-semibold" style={{ color: palette.blue }}>
                            {chip}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Flow analytics preview */}
          <View className="mt-8 rounded-[24px] border border-venflo-border bg-white p-4">
            <View className="flex-row items-center justify-between">
              <Eyebrow color="#6B7280">Flow analytics preview</Eyebrow>
              <View className="rounded-full px-2.5 py-1" style={{ backgroundColor: palette.blueTint }}>
                <AppText className="text-[9px] font-semibold uppercase tracking-[0.1em]" style={{ color: palette.blue }}>
                  Peak hour
                </AppText>
              </View>
            </View>

            <View
              className="relative mt-3 overflow-hidden rounded-2xl border border-venflo-border"
              style={{ aspectRatio: 16 / 9, backgroundColor: palette.blueTint }}
            >
              <View
                style={{
                  position: 'absolute', left: 16, top: 14, right: 16, bottom: 14,
                  borderWidth: 1.5, borderColor: palette.blue, borderRadius: 8, opacity: 0.5,
                }}
              />
              <View style={{ position: 'absolute', left: '38%', top: '18%', width: 44, height: 44, borderRadius: 22, backgroundColor: '#E8920C', opacity: 0.32 }} />
              <View style={{ position: 'absolute', right: '17%', bottom: '15%', width: 60, height: 60, borderRadius: 30, backgroundColor: '#D33B3B', opacity: 0.28 }} />
              <View style={{ position: 'absolute', left: '18%', bottom: '24%', width: 34, height: 34, borderRadius: 17, backgroundColor: '#1E8E5A', opacity: 0.3 }} />
              <View style={{ position: 'absolute', left: '22%', top: '38%', width: 9, height: 9, borderRadius: 2, backgroundColor: palette.blue, opacity: 0.55 }} />
              <View style={{ position: 'absolute', left: '52%', top: '46%', width: 9, height: 9, borderRadius: 2, backgroundColor: palette.blue, opacity: 0.55 }} />
              <View style={{ position: 'absolute', right: '30%', top: '30%', width: 9, height: 9, borderRadius: 2, backgroundColor: palette.blue, opacity: 0.55 }} />
              <View style={{ position: 'absolute', left: '36%', bottom: '20%', width: 9, height: 9, borderRadius: 2, backgroundColor: palette.blue, opacity: 0.55 }} />
            </View>

            <View className="mt-3 flex-row items-center gap-4">
              {[
                { label: 'Clear', color: '#1E8E5A' },
                { label: 'Busy', color: '#E0A82E' },
                { label: 'Congested', color: '#D33B3B' },
              ].map((legend) => (
                <View key={legend.label} className="flex-row items-center gap-1.5">
                  <View className="h-2 w-2 rounded-full" style={{ backgroundColor: legend.color }} />
                  <AppText className="text-[9.5px] text-venflo-text-soft">{legend.label}</AppText>
                </View>
              ))}
            </View>
            <AppText className="mt-2 text-[10.5px] leading-relaxed text-venflo-text-soft">
              Crowd density by zone during the busiest phase — illustrative preview.
            </AppText>
          </View>

          {/* How it works */}
          <View
            className="mt-8"
            onLayout={(event) => {
              sectionYRef.current['how-it-works'] = event.nativeEvent.layout.y;
            }}
          >
            <Eyebrow color={palette.blue}>How it works</Eyebrow>
            <AppText variant="display" className="mt-2 text-[23px] leading-[28px] text-venflo-blue-dark">
              From Venue to Event-Ready in a Few Steps.
            </AppText>
            <AppText className="mt-2 text-[12px] leading-relaxed text-venflo-text-soft">
              A clear path from an empty room to a plan you can review, share, and act on — without
              losing the details along the way.
            </AppText>

            <View className="mt-4 flex-row flex-wrap justify-between">
              {STEPS.map((step, index) => {
                const StepIcon = step.icon;
                return (
                  <View
                    key={step.title}
                    className="mb-3 rounded-2xl border border-venflo-border bg-white p-3.5"
                    style={{ width: '48.5%' }}
                  >
                    <View className="flex-row items-center justify-between">
                      <AppText className="text-[9px] font-semibold tracking-[0.12em] text-venflo-text-soft">
                        {String(index + 1).padStart(2, '0')}
                      </AppText>
                      <View
                        className="h-8 w-8 items-center justify-center rounded-[9px]"
                        style={{ backgroundColor: palette.blueTint }}
                      >
                        <StepIcon size={16} color={palette.blue} />
                      </View>
                    </View>
                    <AppText variant="body-bold" className="mt-2.5 text-[12px] leading-tight text-venflo-text">
                      {step.title}
                    </AppText>
                    <AppText className="mt-1 text-[10.5px] leading-snug text-venflo-text-soft">
                      {step.body}
                    </AppText>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Compliance trust card */}
          <View className="mt-5 rounded-[24px] border border-venflo-border bg-white p-5">
            <View
              className="mb-3 h-10 w-10 items-center justify-center rounded-[12px]"
              style={{ backgroundColor: palette.blueTint }}
            >
              <IconShieldCheck size={20} color={palette.blue} />
            </View>
            <Eyebrow color="#6B7280">Compliance in the loop</Eyebrow>
            <AppText variant="display" className="mt-1.5 text-[19px] leading-[24px] text-venflo-blue-dark">
              Every layout measured against RA 9514.
            </AppText>
            <AppText className="mt-2 text-[11.5px] leading-relaxed text-venflo-text-soft">
              Aisle widths, exit clearance, occupant load, and travel distance are checked by a
              deterministic rule engine — explainable, reviewable, never a black-box verdict.
            </AppText>
            <View className="mt-3 flex-row flex-wrap gap-2">
              <View className="rounded-full border border-venflo-border px-3 py-1.5">
                <AppText className="text-[9.5px] font-semibold text-venflo-text-soft">RA 9514 · RIRR 2019</AppText>
              </View>
              <View className="rounded-full border border-venflo-border px-3 py-1.5">
                <AppText className="text-[9.5px] font-semibold text-venflo-text-soft">NFPA 101 reference</AppText>
              </View>
            </View>
          </View>

          {/* Pricing */}
          <View
            className="mt-8"
            onLayout={(event) => {
              sectionYRef.current.pricing = event.nativeEvent.layout.y;
            }}
          >
            <Eyebrow color={palette.blue}>Pricing</Eyebrow>
            <AppText variant="display" className="mt-2 text-[23px] leading-[28px] text-venflo-blue-dark">
              Plans That Grow with Your Events.
            </AppText>
            <AppText className="mt-2 text-[12px] leading-relaxed text-venflo-text-soft">
              Start with the layout. Add venue capture, simulation, auto-fix, and reporting when
              your events call for them.
            </AppText>
            <View className="mt-3 flex-row items-center gap-2 self-start rounded-full border border-venflo-border px-3 py-1.5">
              <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: palette.blue }} />
              <AppText className="text-[9px] font-semibold text-venflo-text-soft">
                Free to start · Upgrade only when you need more
              </AppText>
            </View>

            <View className="mt-4 gap-3">
              {PLANS.map((plan) => (
                <View
                  key={plan.name}
                  className="rounded-[24px] border bg-white p-5"
                  style={plan.featured ? { borderColor: palette.blue, borderWidth: 2 } : { borderColor: '#E2E5EE' }}
                >
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-3">
                      <Eyebrow color="#6B7280">{plan.tag}</Eyebrow>
                      <AppText variant="display" className="mt-1 text-[21px] text-venflo-blue-dark">
                        {plan.name}
                      </AppText>
                      <AppText className="mt-1 text-[11.5px] leading-relaxed text-venflo-text-soft">
                        {plan.description}
                      </AppText>
                    </View>
                    <View className="items-end">
                      <AppText variant="display" className="text-[26px] leading-[30px] text-venflo-blue-dark">
                        {plan.price}
                      </AppText>
                      <AppText className="text-[10px] text-venflo-text-soft">{plan.cadence}</AppText>
                      {plan.sample ? (
                        <AppText className="mt-0.5 text-[8.5px] text-venflo-text-soft">sample price</AppText>
                      ) : null}
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={() => navigation.navigate(plan.target)}
                    accessibilityRole="button"
                    accessibilityLabel={plan.action}
                    className="mt-4 flex-row items-center justify-center gap-1.5 rounded-full px-4 py-3"
                    style={
                      plan.featured
                        ? { backgroundColor: palette.blue }
                        : { borderWidth: 1, borderColor: palette.blue }
                    }
                  >
                    <AppText
                      variant="body-bold"
                      className="text-[12.5px]"
                      style={{ color: plan.featured ? '#FFFFFF' : palette.blue }}
                    >
                      {plan.action}
                    </AppText>
                    <IconArrowRight size={14} color={plan.featured ? '#FFFFFF' : palette.blue} />
                  </TouchableOpacity>

                  <AppText className="mt-4 text-[9px] font-semibold uppercase tracking-[0.12em] text-venflo-text-soft">
                    {plan.featured ? 'Everything in Free, plus' : 'What you get'}
                  </AppText>
                  <View className="mt-2 gap-2">
                    {plan.features.map((feature) => (
                      <View key={feature} className="flex-row items-start gap-2">
                        <IconCheck size={13} color={palette.blue} />
                        <AppText className="flex-1 text-[11.5px] leading-snug text-venflo-text">
                          {feature}
                        </AppText>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </View>

            <View className="mt-3 rounded-2xl border border-venflo-border bg-white p-4">
              <Eyebrow color="#6B7280">Both plans include</Eyebrow>
              <View className="mt-2 gap-2">
                {INCLUDED.map((item) => (
                  <View key={item} className="flex-row items-center gap-2">
                    <IconCheck size={13} color={palette.blue} />
                    <AppText className="text-[11.5px] text-venflo-text">{item}</AppText>
                  </View>
                ))}
              </View>
            </View>

            <AppText className="mt-3 text-[10px] leading-relaxed text-venflo-text-soft">
              Sample price for design preview only. Online billing and self-service Premium upgrades
              are not available yet; creating an account starts on Free.
            </AppText>
          </View>

          {/* Contact */}
          <View
            className="mt-8"
            onLayout={(event) => {
              sectionYRef.current.contact = event.nativeEvent.layout.y;
            }}
          >
            <Eyebrow color={palette.blue}>Contact</Eyebrow>
            <AppText variant="display" className="mt-2 text-[23px] leading-[28px] text-venflo-blue-dark">
              Let's Plan Something Better.
            </AppText>
            <AppText className="mt-2 text-[12px] leading-relaxed text-venflo-text-soft">
              Planning a conference, exhibition, or another indoor event? Tell us about the venue
              and the questions you need answered before the layout is final.
            </AppText>

            <View className="mt-3 gap-2">
              {CONTACT_POINTS.map((point, index) => (
                <View key={point} className="flex-row items-center gap-2.5">
                  <View
                    className="h-5 w-5 items-center justify-center rounded-full"
                    style={{ backgroundColor: palette.blueTint }}
                  >
                    <IconCheck size={11} color={palette.blue} />
                  </View>
                  <AppText className="flex-1 text-[11.5px] leading-relaxed text-venflo-text">
                    {point}
                  </AppText>
                  <AppText className="text-[9px] text-venflo-text-soft">0{index + 1}</AppText>
                </View>
              ))}
            </View>

            <View className="mt-4 rounded-[24px] border border-venflo-border bg-white p-4">
              <FormField label="Name" autoComplete="name" placeholder="Your name" />
              <FormField
                label="Email"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                placeholder="you@company.com"
              />

              <AppText className="mb-1.5 text-[12px] font-semibold text-venflo-text-soft">Event type</AppText>
              <View className="mb-4 flex-row flex-wrap gap-1.5">
                {EVENT_TYPES.map((type) => {
                  const selected = eventType === type;
                  return (
                    <TouchableOpacity
                      key={type}
                      onPress={() => setEventType(type)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      className="rounded-full border px-3 py-1.5"
                      style={
                        selected
                          ? { borderColor: palette.blue, backgroundColor: palette.blueTint }
                          : { borderColor: '#E2E5EE', backgroundColor: '#FFFFFF' }
                      }
                    >
                      <AppText
                        className="text-[10.5px] font-semibold"
                        style={{ color: selected ? palette.blue : '#6B7280' }}
                      >
                        {type}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <AppText className="mb-1.5 text-[12px] font-semibold text-venflo-text-soft">
                How can we help?
              </AppText>
              <TextInput
                multiline
                numberOfLines={4}
                placeholder="Tell us about the venue, the layout, or the safety question on your mind."
                placeholderTextColor="#9AA1B2"
                textAlignVertical="top"
                style={{ minHeight: 104, borderColor: '#E2E5EE' }}
                className="mb-4 rounded-xl border bg-white px-3.5 py-3 font-body text-[13px] text-venflo-text"
              />

              <TouchableOpacity
                onPress={() => setSubmitted(true)}
                accessibilityRole="button"
                accessibilityLabel="Send Message"
                className="flex-row items-center justify-center gap-2 rounded-full px-4 py-3"
                style={{ backgroundColor: palette.blue }}
              >
                <AppText variant="body-bold" className="text-[12.5px] text-white">
                  Send Message
                </AppText>
                <IconArrowRight size={14} color="#FFFFFF" />
              </TouchableOpacity>

              <AppText className="mt-3 text-[9.5px] leading-relaxed text-venflo-text-soft">
                {submitted
                  ? 'Thank you — the form is working. Live message delivery is not connected yet.'
                  : 'This contact form is a preview and is not connected to a mailbox yet.'}
              </AppText>
            </View>
          </View>

          {/* Footer */}
          <View className="mt-8 overflow-hidden rounded-[24px] p-5" style={{ backgroundColor: palette.blueDark }}>
            <View className="flex-row items-center gap-2.5">
              <View className="h-9 w-9 items-center justify-center rounded-[10px] bg-white/10">
                <BrandLogo size={19} color="#FFFFFF" />
              </View>
              <AppText variant="display" className="text-[18px] text-white">
                VenFlo
              </AppText>
            </View>
            <AppText className="mt-3 text-[11.5px] leading-relaxed text-white/60">
              Plan better events and design safer spaces with layout design, equipment
              organization, and safety analysis in one workspace.
            </AppText>
            <View className="mt-3 self-start rounded-full border border-white/15 px-3 py-1.5">
              <AppText className="text-[9px] font-semibold text-white/70">RA 9514 · RIRR 2019</AppText>
            </View>

            <View className="mt-5 flex-row flex-wrap gap-x-10 gap-y-5">
              <View>
                <AppText className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white/40">Product</AppText>
                {[
                  { key: 'challenges', label: 'Challenges' },
                  { key: 'how-it-works', label: 'How It Works' },
                  { key: 'pricing', label: 'Pricing' },
                  { key: 'contact', label: 'Contact' },
                ].map((item) => (
                  <TouchableOpacity key={item.key} onPress={() => scrollToSection(item.key)} accessibilityRole="button">
                    <AppText className="mt-1.5 text-[11px] text-white/70">{item.label}</AppText>
                  </TouchableOpacity>
                ))}
              </View>
              <View>
                <AppText className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white/40">Platform</AppText>
                {['Floor Planning', 'Safety Compliance', 'Crowd Simulation', 'Safety Reports'].map((label) => (
                  <AppText key={label} className="mt-1.5 text-[11px] text-white/70">{label}</AppText>
                ))}
              </View>
              <View>
                <AppText className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white/40">Account</AppText>
                <TouchableOpacity onPress={() => navigation.navigate('Login')} accessibilityRole="button">
                  <AppText className="mt-1.5 text-[11px] text-white/80">Get Started</AppText>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => navigation.navigate('Register')} accessibilityRole="button">
                  <AppText className="mt-1.5 text-[11px] text-white/80">Create Account</AppText>
                </TouchableOpacity>
                <AppText className="mt-1.5 text-[10px] text-white/45">University of Cebu · 2026</AppText>
              </View>
            </View>

            <View className="mt-5 border-t border-white/10 pt-3">
              <AppText className="text-[9px] text-white/45">© 2026 VenFlo · SlugCats. All rights reserved.</AppText>
              <AppText className="mt-1 text-[9px] leading-relaxed text-white/40">
                Preliminary checks only. Final approval rests with the authority having jurisdiction.
              </AppText>
            </View>
          </View>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
