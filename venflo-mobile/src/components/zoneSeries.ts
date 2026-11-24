import type { PerMinutePoint } from '../api/types';

export const ZONE_LABELS: Record<string, string> = {
  food: 'Food Area',
  comfort: 'Comfort Room',
  exit: 'Exit',
  booth: 'Exhibition Booths',
  stage: 'Stage',
  registration: 'Registration',
};

export function zoneLabel(zone: string | null | undefined): string {
  if (!zone) return '';
  return ZONE_LABELS[zone] || zone;
}

export function formatDurationSeconds(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return '—';
  if (sec < 60) return `${Math.round(sec * 10) / 10}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export const ZONE_CHART_LAYOUT = { w: 280, h: 150, l: 28, r: 270, t: 10, b: 120 };

export interface ZoneSeriesResult {
  points: { t: number; value: number; x: number; y: number }[];
  max: number;
  peak: { t: number; value: number; x: number; y: number };
  occupiedShare: number;
  polyline: string;
  areaPath: string;
  durationSeconds: number;
}

export function extractZoneSeries(
  perMinute: PerMinutePoint[] | null | undefined,
  zone: string | null | undefined
): ZoneSeriesResult | null {
  if (!zone) return null;
  const rows = (perMinute || []).filter((row) => row?.zones && zone in row.zones);
  if (rows.length < 2) return null;
  const { l: plotL, r: plotR, t: plotT, b: plotB } = ZONE_CHART_LAYOUT;
  const values = rows.map((row) => Number(row.zones?.[zone]) || 0);
  const max = Math.max(1, ...values);
  const points = rows.map((row, i) => ({
    t: row.t,
    value: values[i],
    x: plotL + (i / (rows.length - 1)) * (plotR - plotL),
    y: plotB - (values[i] / max) * (plotB - plotT),
  }));
  const peak = points.reduce((best, p) => (p.value > best.value ? p : best), points[0]);
  const durationSeconds = points[points.length - 1].t;
  return {
    points,
    max,
    peak,
    occupiedShare: Math.round((100 * values.filter((v) => v > 0).length) / values.length),
    polyline: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
    areaPath: `M ${plotL},${plotB} ${points.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} L ${plotR},${plotB} Z`,
    durationSeconds,
  };
}

export interface ObservedZonePeak {
  zone: string;
  peak: number;
  occupiedShare: number;
}

export function observedZonePeaks(
  perMinute: PerMinutePoint[] | null | undefined
): ObservedZonePeak[] {
  const rows = (perMinute || []).filter((r) => r?.zones && typeof r.zones === 'object');
  if (rows.length === 0) return [];
  const totals: Record<string, { peak: number; occupied: number; count: number }> = {};
  for (const row of rows) {
    for (const [zone, raw] of Object.entries(row.zones || {})) {
      const value = Number(raw) || 0;
      const entry = (totals[zone] ??= { peak: 0, occupied: 0, count: 0 });
      entry.count += 1;
      if (value > entry.peak) entry.peak = value;
      if (value > 0) entry.occupied += 1;
    }
  }
  return Object.entries(totals)
    .filter(([, stats]) => stats.peak > 0)
    .map(([zone, stats]) => ({
      zone,
      peak: stats.peak,
      occupiedShare: Math.round((100 * stats.occupied) / Math.max(1, stats.count)),
    }))
    .sort((a, b) => b.peak - a.peak);
}
