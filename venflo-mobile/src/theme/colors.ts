/**
 * Plain-JS mirror of the venflo-* palette in tailwind.config.js, for contexts
 * NativeWind classes can't reach (SVG fill/stroke props, chart colors).
 */
export const colors = {
  blue: '#1A2B6D',
  blueLight: '#132057',
  blueDark: '#0E1740',
  accent: '#E0A82E',
  accentLight: '#FBF2E1',
  red: '#D33B3B',
  redTint: '#FCEBEB',
  green: '#1E8E5A',
  greenTint: '#E7F5EE',
  navyTint: '#EEF0F9',
  blueTint: '#EAF0FF',
  bg: '#F5F6FA',
  border: '#E2E5EE',
  text: '#1B1D29',
  textSoft: '#6B7280',
  gray50: '#F5F6FA',
  gray100: '#EEF0F4',
  gray200: '#E2E5EE',
  gray300: '#CDD1DC',
  gray500: '#6B7280',
  gray700: '#4B5160',
  gray900: '#1B1D29',
} as const;

/** Low→high congestion ramp — matches venflo-web's FlowAnalytics legend. */
export const HEAT_RAMP: { t: number; c: string }[] = [
  { t: 0.2, c: '#2255C7' },
  { t: 0.4, c: '#4FA8E8' },
  { t: 0.6, c: '#E0A82E' },
  { t: 0.8, c: '#E8722C' },
  { t: 1.0, c: '#D33B3B' },
];

export function heatColor(v: number): string | null {
  if (v <= 0) return null;
  for (const s of HEAT_RAMP) if (v <= s.t) return s.c;
  return '#D33B3B';
}

/** Compliance score banding — matches venflo-web/src/features/planner/ProjectList.jsx */
export const CLEAR_THRESHOLD = 80;
export const WATCH_THRESHOLD = 60;

export type ScoreBand = 'clear' | 'watch' | 'fail' | 'unchecked';

export function band(score: number | null | undefined): ScoreBand {
  if (score == null) return 'unchecked';
  if (score >= CLEAR_THRESHOLD) return 'clear';
  if (score >= WATCH_THRESHOLD) return 'watch';
  return 'fail';
}

export const BAND_COLOR: Record<ScoreBand, string> = {
  clear: colors.green,
  watch: colors.accent,
  fail: colors.red,
  unchecked: colors.textSoft,
};

export const BAND_WORD: Record<ScoreBand, string> = {
  clear: 'Clear',
  watch: 'Watch',
  fail: 'Violations',
  unchecked: 'Not measured',
};
