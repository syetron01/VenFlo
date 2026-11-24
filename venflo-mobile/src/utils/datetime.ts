/**
 * Preference-aware date and time formatting — port of venflo-web's
 * src/utils/datetime.js. Every API timestamp is UTC; the planner's
 * Preferences decide the timezone and the date order it is rendered in.
 * Date-only values ("YYYY-MM-DD") format from their calendar components in
 * UTC so they can never slide a day across a timezone.
 */
import type { UserPreferences } from '../api/types';

export const DEFAULT_DATE_TIME_PREFS = {
  timezone: 'Asia/Manila',
  dateFormat: 'Mon D, YYYY',
} as const;

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Manila', label: 'GMT+8 Manila / Cebu' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (UTC+8)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (UTC+9)' },
];

export const DATE_FORMAT_OPTIONS = ['Mon D, YYYY', 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];

type DateInput = string | number | Date | null | undefined;

function toDate(value: DateInput): Date | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isDateOnly(value: DateInput): boolean {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function safeZone(zone: string): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date(0));
    return zone;
  } catch {
    return DEFAULT_DATE_TIME_PREFS.timezone;
  }
}

function zoneFor(value: DateInput, prefs?: Partial<UserPreferences> | null): string {
  if (isDateOnly(value)) return 'UTC';
  return safeZone(prefs?.timezone || DEFAULT_DATE_TIME_PREFS.timezone);
}

function safeFormat(
  date: Date,
  options: Intl.DateTimeFormatOptions,
  preferredZone: string
): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: preferredZone });
  } catch {
    try {
      return new Intl.DateTimeFormat('en-US', {
        ...options,
        timeZone: DEFAULT_DATE_TIME_PREFS.timezone,
      });
    } catch {
      return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });
    }
  }
}

function dateParts(date: Date, zone: string): Record<string, string> {
  const parts = safeFormat(
    date,
    { year: 'numeric', month: '2-digit', day: '2-digit' },
    zone
  ).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/** Date in the chosen order: "Mon D, YYYY", MM/DD/YYYY, DD/MM/YYYY or YYYY-MM-DD. */
export function formatDate(value: DateInput, prefs?: Partial<UserPreferences> | null): string {
  const d = toDate(value);
  if (!d) return '—';
  const order = prefs?.dateFormat || DEFAULT_DATE_TIME_PREFS.dateFormat;
  if (order === 'Mon D, YYYY') return formatDateLong(value, prefs);
  const p = dateParts(d, zoneFor(value, prefs));
  if (order === 'DD/MM/YYYY') return `${p.day}/${p.month}/${p.year}`;
  if (order === 'YYYY-MM-DD') return `${p.year}-${p.month}-${p.day}`;
  return `${p.month}/${p.day}/${p.year}`;
}

/** Written date for headings and cards: "Jul 2, 2026". */
export function formatDateLong(value: DateInput, prefs?: Partial<UserPreferences> | null): string {
  const d = toDate(value);
  if (!d) return '—';
  return safeFormat(
    d,
    { month: 'short', day: 'numeric', year: 'numeric' },
    zoneFor(value, prefs)
  ).format(d);
}

/** Time in the chosen timezone: "3:20 PM". */
export function formatTime(value: DateInput, prefs?: Partial<UserPreferences> | null): string {
  const d = toDate(value);
  if (!d) return '';
  return safeFormat(
    d,
    { hour: 'numeric', minute: '2-digit', hour12: true },
    safeZone(prefs?.timezone || DEFAULT_DATE_TIME_PREFS.timezone)
  ).format(d);
}

/** Timestamp: "07/02/2026, 3:20 PM". */
export function formatDateTime(value: DateInput, prefs?: Partial<UserPreferences> | null): string {
  const d = toDate(value);
  if (!d) return '—';
  return `${formatDate(value, prefs)}, ${formatTime(value, prefs)}`;
}

/** Day bucket used by notification grouping. */
export type DayGroup = 'Today' | 'Yesterday' | 'Earlier';

export function dayGroup(value: DateInput, prefs?: Partial<UserPreferences> | null): DayGroup {
  const d = toDate(value);
  if (!d) return 'Earlier';
  const zone = zoneFor(value, prefs);
  const dayKey = (date: Date) => dateParts(date, zone);
  const today = dayKey(new Date());
  const target = dayKey(d);
  if (target.year === today.year && target.month === today.month && target.day === today.day) return 'Today';

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const prev = dayKey(yesterday);
  if (target.year === prev.year && target.month === prev.month && target.day === prev.day) return 'Yesterday';
  return 'Earlier';
}
