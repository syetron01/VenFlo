import type { PerMinutePoint, ZoneShareInfo } from '../api/types';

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

export interface ZoneShareRow {
  zone: string;
  share: number;
  peak: number;
  peakT: number | null;
  source: string | null;
  defaultPosition: boolean;
}

/** Server-authoritative walking crowd-time shares (matches the heat map). */
export function serverZoneShareRows(
  shares: Record<string, ZoneShareInfo> | null | undefined
): ZoneShareRow[] {
  return Object.entries(shares ?? {})
    .filter(([, value]) => value?.source !== 'none')
    .map(([zone, value]) => ({
      zone,
      share: Math.max(0, Number(value?.share_pct) || 0),
      peak: Number(value?.peak_count) || 0,
      peakT: value?.peak_t ?? null,
      source: value?.source ?? null,
      defaultPosition: Boolean(value?.default_position),
    }))
    .sort((a, b) => b.share - a.share);
}

/**
 * Time-weighted fallback for runs stored before `zone_shares` existed.
 * Mirrors the web implementation: walking crowd-time, never per-zone peaks.
 */
export function legacyZoneShareRows(
  perMinute: PerMinutePoint[] | null | undefined,
  zoneSources: Record<string, string> | null | undefined,
  phase: string | null | undefined
): { rows: ZoneShareRow[]; circulation: number; approximate: boolean } {
  const rows = (perMinute || [])
    .filter((row) => row?.zones && typeof row.zones === 'object')
    .map((row) => ({ ...row, t: Number(row.t) || 0 }))
    .sort((a, b) => a.t - b.t);
  if (rows.length === 0) return { rows: [], circulation: 0, approximate: true };

  const hasProvenance = Boolean(zoneSources && Object.keys(zoneSources).length);
  const includes = (zone: string): boolean => {
    if (zone === 'exit') {
      if (phase === 'Evacuation') return true;
      if (phase) return false;
      return rows.some((row) => (Number(row.zones?.exit) || 0) > 0);
    }
    return !hasProvenance || zoneSources?.[zone] !== 'none';
  };

  const mass: Record<string, number> = {};
  const peaks: Record<string, { count: number; t: number | null }> = {};
  let totalMass = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const next = rows[i + 1]?.t;
    const previous = rows[i - 1]?.t;
    const dt = i === 0
      ? Math.max(1, (next ?? rows[i].t + 5) - rows[i].t)
      : Math.max(1, rows[i].t - (previous ?? rows[i].t - 5));
    const zones = rows[i].zones ?? {};
    let zoneSum = 0;
    for (const [zone, raw] of Object.entries(zones)) {
      if (!includes(zone)) continue;
      const value = Math.max(0, Number(raw) || 0);
      zoneSum += value;
      if (!(zone in mass)) {
        mass[zone] = 0;
        peaks[zone] = { count: 0, t: null };
      }
      mass[zone] += value * dt;
      if (value > peaks[zone].count) peaks[zone] = { count: value, t: rows[i].t };
    }
    totalMass += Math.max(zoneSum, Number(rows[i].active) || 0) * dt;
  }
  if (totalMass <= 0) return { rows: [], circulation: 0, approximate: true };

  const mapped = Object.entries(mass)
    .filter(([, value]) => value > 0)
    .map(([zone, value]) => ({
      zone,
      share: (100 * value) / totalMass,
      peak: peaks[zone].count,
      peakT: peaks[zone].t,
      source: hasProvenance ? zoneSources?.[zone] ?? null : null,
      defaultPosition: hasProvenance && zoneSources?.[zone] === 'fallback',
    }))
    .sort((a, b) => b.share - a.share);
  const sum = mapped.reduce((total, row) => total + row.share, 0);
  return { rows: mapped, circulation: Math.max(0, 100 - sum), approximate: true };
}

/** Largest-remainder rounding so the visible rows plus circulation total 100. */
export function displayZonePercentages(
  rows: ZoneShareRow[],
  circulation: number
): { values: number[]; circulation: number } {
  const raw = [...rows.map((row) => Math.max(0, row.share)), Math.max(0, circulation)];
  const sum = raw.reduce((total, value) => total + value, 0);
  if (sum <= 0) return { values: raw.map(() => 0), circulation: 0 };
  const scaled = raw.map((value) => (value * 100) / sum);
  const values = scaled.map((value) => Math.floor(value));
  let remainder = 100 - values.reduce((total, value) => total + value, 0);
  const fractions = scaled
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  let cursor = 0;
  while (remainder > 0 && fractions.length > 0) {
    values[fractions[cursor % fractions.length].index] += 1;
    remainder -= 1;
    cursor += 1;
  }
  return { values: values.slice(0, rows.length), circulation: values[rows.length] };
}
