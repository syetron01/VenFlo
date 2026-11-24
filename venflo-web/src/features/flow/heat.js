/* Shared heat ramp + chart math for flow analytics surfaces. */

export const HEAT_RAMP = [
  { t: 0.2, c: '#2255C7' },
  { t: 0.4, c: '#4FA8E8' },
  { t: 0.6, c: '#E0A82E' },
  { t: 0.8, c: '#E8722C' },
  { t: 1.0, c: '#D33B3B' },
];

const HEAT_RGB_STOPS = [
  { t: 0.0, r: 34, g: 85, b: 199 },
  { t: 0.2, r: 34, g: 85, b: 199 },
  { t: 0.4, r: 79, g: 168, b: 232 },
  { t: 0.6, r: 224, g: 168, b: 46 },
  { t: 0.8, r: 232, g: 114, b: 44 },
  { t: 1.0, r: 211, g: 59, b: 59 },
];

/** Continuous RGBA color [r, g, b, a] for smooth thermal heatmap rendering. */
export function heatColorRgba(v) {
  if (!(v > 0.004)) return [0, 0, 0, 0];
  const clamped = Math.min(1, Math.max(0, v));
  let lower = HEAT_RGB_STOPS[0];
  let upper = HEAT_RGB_STOPS[HEAT_RGB_STOPS.length - 1];
  for (let i = 0; i < HEAT_RGB_STOPS.length - 1; i += 1) {
    if (clamped <= HEAT_RGB_STOPS[i + 1].t) {
      lower = HEAT_RGB_STOPS[i];
      upper = HEAT_RGB_STOPS[i + 1];
      break;
    }
  }
  const span = upper.t - lower.t || 1;
  const f = (clamped - lower.t) / span;
  const r = Math.round(lower.r + (upper.r - lower.r) * f);
  const g = Math.round(lower.g + (upper.g - lower.g) * f);
  const b = Math.round(lower.b + (upper.b - lower.b) * f);
  const fade = Math.min(1, clamped / 0.12);
  const a = Math.round(fade * (70 + clamped * 105));
  return [r, g, b, a];
}

export function heatColor(v) {
  if (v <= 0) return null;
  for (const s of HEAT_RAMP) if (v <= s.t) return s.c;
  return '#D33B3B';
}

export function formatSeconds(sec) {
  if (sec == null) return '—';
  if (sec < 60) return `${Math.round(sec * 10) / 10}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function zoneLabel(z) {
  const labels = {
    food: 'Food Area',
    comfort: 'Comfort Room',
    exit: 'Exit',
    booth: 'Exhibition Booths',
    stage: 'Stage',
    registration: 'Registration',
  };
  return labels[z] || z;
}

export const CHART_LAYOUT = { w: 280, h: 150, l: 26, r: 270, t: 8, b: 120 };

/**
 * One zone's occupancy over the run, taken from the per-minute rows the engine
 * already records (`row.zones.<zone>`).
 *
 * Returns null when the run has no time-series or never records that zone, so
 * the caller can say "not measured" rather than draw an empty chart that looks
 * like zero crowd.
 */
export function zoneSeries(perMinute, zone) {
  if (!zone) return null;
  const rows = (perMinute || []).filter((row) => row?.zones && zone in row.zones);
  if (rows.length < 2) return null;
  const { l: plotL, r: plotR, t: plotT, b: plotB } = CHART_LAYOUT;
  const values = rows.map((row) => Number(row.zones[zone]) || 0);
  const max = Math.max(1, ...values);
  const points = rows.map((row, i) => ({
    t: row.t,
    value: values[i],
    x: plotL + (i / (rows.length - 1)) * (plotR - plotL),
    y: plotB - (values[i] / max) * (plotB - plotT),
  }));
  const peak = points.reduce((best, p) => (p.value > best.value ? p : best), points[0]);
  const last = points[points.length - 1].t;
  return {
    points,
    max,
    peak,
    // Share of the run during which the zone held at least one person.
    occupiedShare: Math.round((100 * values.filter((v) => v > 0).length) / values.length),
    polyline: points.map((p) => `${p.x},${p.y}`).join(' '),
    areaPath: `M ${plotL},${plotB} ${points.map((p) => `L ${p.x},${p.y}`).join(' ')} L ${plotR},${plotB} Z`,
    durationSeconds: last,
  };
}

export function crowdSeries(perMinute) {
  const rows = perMinute || [];
  const { l: plotL, r: plotR, t: plotT, b: plotB } = CHART_LAYOUT;
  const maxActive = Math.max(1, ...rows.map((p) => p.active));
  const chartPoints = rows.map((p, i) => {
    const x = plotL + (rows.length > 1 ? (i / (rows.length - 1)) * (plotR - plotL) : 0);
    const y = plotB - (p.active / maxActive) * (plotB - plotT);
    return { x, y, ...p };
  });
  const peakPoint = chartPoints.reduce(
    (best, p) => (p.active > (best?.active ?? 0) ? p : best), null);
  const polyline = chartPoints.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath = chartPoints.length > 0
    ? `M${chartPoints[0].x},${plotB} L${chartPoints.map((p) => `${p.x},${p.y}`).join(' L')} L${chartPoints[chartPoints.length - 1].x},${plotB} Z`
    : '';
  return { chartPoints, peakPoint, polyline, areaPath, maxActive };
}
