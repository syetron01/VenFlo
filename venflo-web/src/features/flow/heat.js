/* Shared heat ramp + chart math for flow analytics surfaces. */

export const HEAT_RAMP = [
  { t: 0.2, c: '#2255C7' },
  { t: 0.4, c: '#4FA8E8' },
  { t: 0.6, c: '#E0A82E' },
  { t: 0.8, c: '#E8722C' },
  { t: 1.0, c: '#D33B3B' },
];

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
