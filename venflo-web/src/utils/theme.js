/**
 * Accent themes. A theme moves the navy family (buttons, links, focus rings,
 * tinted surfaces) by re-declaring the CSS custom properties the Tailwind
 * tokens compile to; the semantic colours (red/green/amber) and the colours
 * baked into floor-plan drawing code are deliberately out of scope.
 */
export const THEMES = [
  { value: 'navy', label: 'Navy', swatch: '#1A2B6D' },
  { value: 'teal', label: 'Teal', swatch: '#0E6E6E' },
  { value: 'violet', label: 'Violet', swatch: '#5B3FA8' },
  { value: 'emerald', label: 'Emerald', swatch: '#1F7A4D' },
];

const KNOWN = new Set(THEMES.map((t) => t.value));

export function applyTheme(value) {
  const root = document.documentElement;
  // Navy is the stylesheet default, so it means "no override attribute".
  // Anything unrecognised falls back to it rather than leaving stale paint.
  if (KNOWN.has(value) && value !== 'navy') root.dataset.theme = value;
  else delete root.dataset.theme;
}
