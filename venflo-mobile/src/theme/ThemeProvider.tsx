import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useAppSelector } from '../store/hooks';
import { DEFAULT_THEME, paletteFor, type ThemeName, type ThemePalette } from './themes';

interface ThemeContextValue {
  name: ThemeName;
  palette: ThemePalette;
  previewTheme: (name: ThemeName | null) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  name: DEFAULT_THEME,
  palette: paletteFor(DEFAULT_THEME),
  previewTheme: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = useAppSelector((state) => state.auth.currentUser?.User_Preferences?.theme);
  const [preview, previewTheme] = useState<ThemeName | null>(null);

  const value = useMemo<ThemeContextValue>(() => {
    const name = preview ?? preference ?? DEFAULT_THEME;
    return { name, palette: paletteFor(name), previewTheme };
  }, [preference, preview]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
