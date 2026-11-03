/**
 * Preference-aware date and time formatting.
 *
 * Every API timestamp is UTC; the planner's Preferences decide the timezone
 * and the date order it is rendered in. Date-only values (Proj_EventDate is
 * "YYYY-MM-DD") are formatted from their calendar components in UTC, so they
 * can never slide a day across a timezone.
 *
 * Pure module — no React — so it can be exercised with plain node.
 */

export const DEFAULT_DATE_TIME_PREFS = {
  timezone: 'Asia/Manila',
  // The written form is the default the register has always rendered; the
  // numeric orders are deliberate choices.
  dateFormat: 'Mon D, YYYY',
};

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Manila', label: 'GMT+8 Manila / Cebu' },
  { value: 'Asia/Singapore', label: 'GMT+8 Singapore' },
  { value: 'Asia/Tokyo', label: 'GMT+9 Tokyo' },
  { value: 'Europe/London', label: 'GMT+0 London' },
  { value: 'America/New_York', label: 'GMT-5 New York' },
];

export const DATE_FORMAT_OPTIONS = ['Mon D, YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'];

function toDate(value) {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isDateOnly(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function zoneFor(value, prefs) {
  // A calendar date is the same day everywhere; only a real timestamp moves.
  return isDateOnly(value) ? 'UTC' : (prefs?.timezone || DEFAULT_DATE_TIME_PREFS.timezone);
}

function dateParts(date, zone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone,
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/** Date in the chosen order: "Mon D, YYYY", MM/DD/YYYY, DD/MM/YYYY or YYYY-MM-DD. */
export function formatDate(value, prefs) {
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
export function formatDateLong(value, prefs) {
  const d = toDate(value);
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    timeZone: zoneFor(value, prefs),
  }).format(d);
}

/** Time in the chosen timezone: "3:20 PM". */
export function formatTime(value, prefs) {
  const d = toDate(value);
  if (!d) return '';
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: true,
    timeZone: prefs?.timezone || DEFAULT_DATE_TIME_PREFS.timezone,
  }).format(d);
}

/** Timestamp: "07/02/2026, 3:20 PM". */
export function formatDateTime(value, prefs) {
  const d = toDate(value);
  if (!d) return '—';
  return `${formatDate(value, prefs)}, ${formatTime(value, prefs)}`;
}

/** Admin topbar clock: "Thu, Jul 2, 3:20 PM". */
export function formatClock(value, prefs) {
  const d = toDate(value);
  if (!d) return '';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    timeZone: prefs?.timezone || DEFAULT_DATE_TIME_PREFS.timezone,
  }).format(d);
}
