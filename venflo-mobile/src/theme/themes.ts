/**
 * Accent themes — exact mirror of venflo-web's CSS custom-property overrides
 * (venflo-web/src/index.css `[data-theme]` blocks + utils/theme.js).
 * A theme moves only the navy family and its two tints; semantic red/green/amber
 * and the floor-plan drawing colours never change.
 */

export type ThemeName = 'navy' | 'teal' | 'violet' | 'emerald';

export interface ThemePalette {
  blue: string;
  blueLight: string;
  blueDark: string;
  navyTint: string;
  blueTint: string;
}

export interface ThemeOption {
  value: ThemeName;
  label: string;
  swatch: string;
  palette: ThemePalette;
}

export const THEMES: ThemeOption[] = [
  {
    value: 'navy',
    label: 'Navy',
    swatch: '#1A2B6D',
    palette: {
      blue: '#1A2B6D',
      blueLight: '#132057',
      blueDark: '#0E1740',
      navyTint: '#EEF0F9',
      blueTint: '#EAF0FF',
    },
  },
  {
    value: 'teal',
    label: 'Teal',
    swatch: '#0E6E6E',
    palette: {
      blue: '#0E6E6E',
      blueLight: '#0A5555',
      blueDark: '#074040',
      navyTint: '#E7F2F2',
      blueTint: '#E5F2F2',
    },
  },
  {
    value: 'violet',
    label: 'Violet',
    swatch: '#5B3FA8',
    palette: {
      blue: '#5B3FA8',
      blueLight: '#4A3390',
      blueDark: '#372568',
      navyTint: '#EFEBF8',
      blueTint: '#EFEAF9',
    },
  },
  {
    value: 'emerald',
    label: 'Emerald',
    swatch: '#1F7A4D',
    palette: {
      blue: '#1F7A4D',
      blueLight: '#17603C',
      blueDark: '#0F442A',
      navyTint: '#E8F3EC',
      blueTint: '#E6F3EB',
    },
  },
];

export const DEFAULT_THEME: ThemeName = 'navy';

export function paletteFor(name?: string | null): ThemePalette {
  const theme = THEMES.find((t) => t.value === name);
  return (theme ?? THEMES[0]).palette;
}
