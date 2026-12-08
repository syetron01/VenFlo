import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AccessibilityInfo, ActivityIndicator, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setStatusBarHidden } from 'expo-status-bar';
import Svg from 'react-native-svg';
import type { RootStackParamList } from '../../navigation/types';
import { shareApi } from '../../api/endpoints';
import type { ShareBrief, ShareBriefExit } from '../../api/types';
import FloorPlanCanvas, { type CanvasExitMarker, type CanvasPlacement } from '../floorplan/FloorPlanCanvas';
import PinchZoomView, { type PinchZoomHandle } from '../floorplan/PinchZoomView';
import { fitPlanScale, planPadding } from '../floorplan/blueprint';
import RotateIntroOverlay from '../../components/RotateIntroOverlay';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import FormField from '../../components/FormField';
import IconButton from '../../components/IconButton';
import MetricCard from '../../components/MetricCard';
import PrimaryButton from '../../components/PrimaryButton';
import {
  IconAlertCircle,
  IconFit,
  IconInfo,
  IconLock,
  IconZoomIn,
  IconZoomOut,
} from '../../components/icons/Icons';
import { colors } from '../../theme/colors';
import { isLandscape, lockLandscape } from '../../utils/orientation';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

type Props = NativeStackScreenProps<RootStackParamList, 'ShareViewer'>;

type Phase = 'loading' | 'passcode' | 'ready' | 'error';

/**
 * Share Layout — the public viewer, native.
 *
 * Reached by `venflo://r/<token>` (or the owner's preview entry), logged in or
 * not. Mirrors the web viewer's final shape: event header, Occupants /
 * Compliance / Event date cards, and a read-only plan — no violations, no
 * layers, nothing editable. The landscape workspace and rotate intro are the
 * app's own; the web copied the animation from here.
 */
export default function ShareViewerScreen({ route }: Props) {
  const { token } = route.params;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const prefs = useDateTimePrefs();

  const [phase, setPhase] = useState<Phase>('loading');
  const [passcode, setPasscode] = useState('');
  const [brief, setBrief] = useState<ShareBrief | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [intro, setIntro] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  const zoomRef = useRef<PinchZoomHandle>(null);

  /* Landscape-only like every workspace screen; the intro covers the turn. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const landscape = await isLandscape();
      if (cancelled) return;
      if (landscape) lockLandscape();
      else setIntro(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setStatusBarHidden(isFocused, 'fade');
  }, [isFocused]);

  const load = useCallback(async () => {
    try {
      const meta = await shareApi.meta(token);
      if (meta.requires_passcode) {
        setPhase('passcode');
        return;
      }
      const data = await shareApi.brief(token, null);
      setBrief(data);
      setPhase('ready');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'This link is not valid.');
      setPhase('error');
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const unlock = async () => {
    setSubmitting(true);
    setError('');
    try {
      const data = await shareApi.brief(token, passcode);
      setBrief(data);
      setPhase('ready');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlanTap = () => {
    if (legendOpen) {
      setLegendOpen(false);
      return;
    }
    setChromeHidden((hidden) => !hidden);
  };

  return (
    <View
      className="flex-1 bg-venflo-bg"
      style={{
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left + 12,
        paddingRight: insets.right + 12,
      }}
    >
      {phase === 'loading' ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      ) : null}

      {phase === 'error' ? (
        <View className="flex-1 items-center justify-center">
          <Card className="p-5" style={{ width: 380, maxWidth: '100%' }}>
            <IconAlertCircle size={26} color={colors.red} />
            <AppText variant="display-semibold" className="mt-3 text-[18px] text-venflo-gray-900">
              This link is not live
            </AppText>
            <AppText tone="soft" className="mt-1 text-[12.5px] leading-relaxed">
              {error}
            </AppText>
            <AppText tone="soft" className="mt-2 text-[11.5px] leading-relaxed">
              The venue may have replaced the code with a newer one. Ask the event organiser or
              venue staff for the current poster.
            </AppText>
          </Card>
        </View>
      ) : null}

      {phase === 'passcode' ? (
        <View className="flex-1 items-center justify-center">
          <Card className="p-5" style={{ width: 380, maxWidth: '100%' }}>
            <IconLock size={26} color={colors.blue} />
            <AppText variant="display-semibold" className="mt-3 text-[18px] text-venflo-gray-900">
              Enter the venue passcode
            </AppText>
            <AppText tone="soft" className="mt-1 text-[12.5px] leading-relaxed">
              This shared layout is protected. The event organiser or venue staff can give you the
              code.
            </AppText>
            <View className="mt-4">
              <FormField
                label="Passcode"
                value={passcode}
                onChangeText={(text) => setPasscode(String(text ?? '').replace(/\D/g, '').slice(0, 10))}
                keyboardType="number-pad"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={10}
                placeholder="4–10 digits"
              />
            </View>
            {error ? <Banner tone="error" message={error} onDismiss={() => setError('')} /> : null}
            <View className="mt-4">
              <PrimaryButton
                label={submitting ? 'Checking…' : 'Open the layout'}
                busy={submitting}
                disabled={!/^\d{4,10}$/.test(passcode.trim())}
                onPress={unlock}
              />
            </View>
          </Card>
        </View>
      ) : null}

      {phase === 'ready' && brief ? (
        <ViewerBody
          brief={brief}
          prefs={prefs}
          zoomRef={zoomRef}
          canvasSize={canvasSize}
          setCanvasSize={setCanvasSize}
          chromeHidden={chromeHidden}
          legendOpen={legendOpen}
          onPlanTap={handlePlanTap}
          onToggleLegend={() => setLegendOpen((open) => !open)}
        />
      ) : null}

      {intro ? <RotateIntroOverlay onFinished={() => setIntro(false)} /> : null}
    </View>
  );
}

/* ------------------------------------------------------------------ body */

interface ViewerBodyProps {
  brief: ShareBrief;
  prefs: ReturnType<typeof useDateTimePrefs>;
  zoomRef: React.RefObject<PinchZoomHandle | null>;
  canvasSize: { w: number; h: number };
  setCanvasSize: (size: { w: number; h: number }) => void;
  chromeHidden: boolean;
  legendOpen: boolean;
  onPlanTap: () => void;
  onToggleLegend: () => void;
}

function ViewerBody({
  brief,
  prefs,
  zoomRef,
  canvasSize,
  setCanvasSize,
  chromeHidden,
  legendOpen,
  onPlanTap,
  onToggleLegend,
}: ViewerBodyProps) {
  const venue = brief.venue;
  const name = venue.venue_name || venue.project_name || 'Shared layout';
  const metaLine = [
    venue.project_name && venue.project_name !== name ? venue.project_name : null,
    `${venue.width_m} × ${venue.height_m} m`,
    `${venue.floor_area_sqm} m²`,
  ]
    .filter(Boolean)
    .join(' · ');

  const neverChecked = !brief.compliance.last_checked_at;
  const compliancePct =
    brief.compliance.safety_score != null ? Math.round(brief.compliance.safety_score) : null;

  const keyedExits = useMemo(() => keyExits(brief.exits), [brief.exits]);
  const exitMarkers: CanvasExitMarker[] = useMemo(
    () =>
      keyedExits.map((exit) => ({
        id: exit.id,
        wall: exit.wall,
        position: exit.wall === 'top' || exit.wall === 'bottom' ? exit.x : exit.y,
        width: exit.width_m,
        meetsMin: exit.meets_min_width,
        key: exit.key,
      })),
    [keyedExits]
  );

  const placements: CanvasPlacement[] = useMemo(
    () =>
      (brief.layout.placements || []).map((p) => ({
        AsstP_ID: p.id,
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        label: p.label || p.name || '',
        name: p.name || '', artworkKey: p.artwork_key,
        config: p.config ?? null,
        artworkImage: p.asset_id != null ? brief.layout.artwork?.[String(p.asset_id)] : null,
        rotation: p.rotation || 0,
        color: placementColor(p.category),
      })),
    [brief.layout.placements, brief.layout.artwork]
  );

  const plan = useMemo(() => {
    if (canvasSize.w <= 0 || canvasSize.h <= 0) return null;
    const W = venue.width_m;
    const H = venue.height_m;
    const fitted = fitPlanScale(canvasSize.w, canvasSize.h, W, H);
    const widthOnly = fitPlanScale(canvasSize.w, 100000, W, H);
    // Never open so zoomed-out that the dimension pills dwarf the plan.
    const scale = Math.max(fitted.scale, Math.min(widthOnly.scale, 20));
    const pad = planPadding(scale);
    return { scale, pad, svgW: W * scale + 2 * pad, svgH: H * scale + 2 * pad };
  }, [canvasSize, venue.width_m, venue.height_m]);

  return (
    <View className="flex-1">
      <View className="px-1 pt-2">
        <AppText variant="display-semibold" className="text-[17px] text-venflo-gray-900">
          {name}
        </AppText>
        <AppText variant="mono" tone="soft" className="mt-0.5 text-[10px]">
          {metaLine}
        </AppText>
      </View>

      <View className="mt-2 flex-row gap-2 px-1">
        <MetricCard
          label="Occupants"
          value={`${brief.occupancy.expected ?? '—'}`}
          hint={
            brief.occupancy.code_maximum ? `code max ${brief.occupancy.code_maximum}` : 'no maximum'
          }
          tone={brief.occupancy.over_capacity ? 'red' : 'default'}
        />
        <MetricCard
          label="Compliance"
          value={compliancePct != null ? `${compliancePct}%` : '—'}
          hint={neverChecked ? 'not yet checked' : 'RA 9514 checks'}
          tone={neverChecked ? 'amber' : 'default'}
        />
        <EventDateCard date={venue.event_date} />
      </View>

      <View
        className="mt-2 flex-1 overflow-hidden rounded-xl border border-venflo-border bg-white"
        onLayout={(e) => setCanvasSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        {plan ? (
          <PinchZoomView ref={zoomRef} onSingleTap={onPlanTap}>
            <Svg width={plan.svgW} height={plan.svgH} viewBox={`${-plan.pad} ${-plan.pad} ${plan.svgW} ${plan.svgH}`}>
              <FloorPlanCanvas
                boundary={brief.layout.boundary}
                width={venue.width_m}
                height={venue.height_m}
                doors={brief.layout.doors}
                windows={brief.layout.windows}
                scale={plan.scale}
                placements={placements}
                exitMarkers={exitMarkers}
                showDimensions
              />
            </Svg>
          </PinchZoomView>
        ) : null}

        {!chromeHidden ? (
          <>
            <View className="absolute bottom-3 left-0 right-0 flex-row justify-center gap-2">
              <IconButton
                icon={<IconZoomOut size={16} color="#4B5160" />}
                label="Zoom out"
                onPress={() => zoomRef.current?.zoomOut()}
              />
              <IconButton
                icon={<IconFit size={16} color="#4B5160" />}
                label="Fit to screen"
                onPress={() => zoomRef.current?.reset()}
              />
              <IconButton
                icon={<IconZoomIn size={16} color="#4B5160" />}
                label="Zoom in"
                onPress={() => zoomRef.current?.zoomIn()}
              />
            </View>
            <View className="absolute right-3 top-3">
              <IconButton
                icon={<IconInfo size={16} color={colors.blue} />}
                label="Plan legend"
                onPress={onToggleLegend}
              />
            </View>
          </>
        ) : null}

        {legendOpen && !chromeHidden ? <LegendPanel /> : null}
      </View>

      <AppText variant="mono" tone="soft" className="mt-1 text-center text-[9px]">
        View-only · Generated {formatDateTime(brief.generated_at, prefs)}
      </AppText>
    </View>
  );
}

/* ----------------------------------------------------------------- cards */

function EventDateCard({ date }: { date?: string | null }) {
  const days = date ? daysUntil(date) : null;
  const past = days != null && days < 0;
  const statusColor = past ? colors.accent : colors.green;

  return (
    <View className="flex-1 rounded-xl border border-venflo-border bg-white p-3.5">
      <AppText variant="mono" tone="soft" className="text-[9.5px] uppercase tracking-[0.1em]">
        Event date
      </AppText>
      <AppText variant="display" className="mt-1 text-[22px] text-venflo-gray-900">
        {date ? shortDate(date) : '—'}
      </AppText>
      <View className="mt-0.5">
        <LiveClock />
      </View>
      {days != null ? (
        <>
          <View className="mt-2.5 h-1.5 rounded-full" style={{ backgroundColor: statusColor }} />
          <AppText
            variant="mono"
            className="mt-1 text-[9px] uppercase tracking-[0.06em]"
            style={{ color: statusColor }}
          >
            {statusLabel(days)}
          </AppText>
        </>
      ) : null}
    </View>
  );
}

/** Local time, ticking each second; the colons blink unless motion is reduced. */
function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  const [colonOn, setColonOn] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotion)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (reduceMotion) return undefined;
    const id = setInterval(() => setColonOn((on) => !on), 500);
    return () => clearInterval(id);
  }, [reduceMotion]);

  const hours = now.getHours() % 12 || 12;
  const pad = (n: number) => String(n).padStart(2, '0');
  const suffix = now.getHours() >= 12 ? 'PM' : 'AM';
  const colonStyle = { opacity: reduceMotion || colonOn ? 1 : 0.2 };

  return (
    <AppText variant="mono" tone="soft" className="text-[11px]">
      {pad(hours)}
      <Text style={colonStyle}>:</Text>
      {pad(now.getMinutes())}
      <Text style={colonStyle}>:</Text>
      {pad(now.getSeconds())} {suffix}
    </AppText>
  );
}

function LegendPanel() {
  return (
    <View
      className="absolute right-3 top-16 rounded-xl border border-venflo-border bg-white p-3"
      style={{ maxWidth: 220 }}
    >
      <LegendRow label="Exit door" color={colors.green} />
      <LegendRow label="Below code width" color={colors.red} />
      <LegendRow label="Code minimum" tick />
      <LegendRow label="Window" color="#5C6E8C" />
    </View>
  );
}

function LegendRow({ label, color, tick }: { label: string; color?: string; tick?: boolean }) {
  return (
    <View className="mb-1.5 flex-row items-center gap-2">
      <View
        style={
          tick
            ? { width: 2, height: 12, borderRadius: 1, backgroundColor: colors.text }
            : { width: 14, height: 4, borderRadius: 2, backgroundColor: color }
        }
      />
      <AppText tone="soft" className="text-[11px]">
        {label}
      </AppText>
    </View>
  );
}

/* ---------------------------------------------------------------- helpers */

const WALL_ORDER: Record<string, number> = { top: 0, right: 1, bottom: 2, left: 3 };
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Letter every opening clockwise from the top-left corner, as the web does. */
function keyExits(exits: ShareBriefExit[]) {
  const sorted = [...exits].sort((a, b) => {
    const wa = WALL_ORDER[a.wall] ?? 9;
    const wb = WALL_ORDER[b.wall] ?? 9;
    if (wa !== wb) return wa - wb;
    if (a.wall === 'bottom') return b.x - a.x;
    if (a.wall === 'left') return b.y - a.y;
    if (a.wall === 'right') return a.y - b.y;
    return a.x - b.x;
  });
  return sorted.map((exit, i) => ({ ...exit, key: LETTERS[i] || String(i + 1) }));
}

function placementColor(category?: string | null): string {
  const c = (category || '').toLowerCase();
  if (c.includes('seating') || c.includes('furniture')) return '#4FA8E8';
  if (c.includes('structure')) return '#E0A82E';
  if (c.includes('signage') || c.includes('safety')) return '#D33B3B';
  return '#6B7280';
}

/** Date-only strings are read from their parts so a timezone can't slide the day. */
function shortDate(s: string): string {
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return '—';
  return `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}/${String(y % 100).padStart(2, '0')}`;
}

function daysUntil(dateStr: string): number | null {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const target = new Date(y, m - 1, d);
  return Math.round((target.getTime() - start.getTime()) / 86400000);
}

function statusLabel(days: number): string {
  if (days === 0) return 'Today';
  if (days > 0) return `In ${days} day${days === 1 ? '' : 's'}`;
  return `Passed ${-days} day${days === -1 ? '' : 's'} ago`;
}
