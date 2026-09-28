import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useAppSelector } from '../store/hooks';
import { DEFAULT_THEME, paletteFor, type ThemeName, type ThemePalette } from './themes';

interface ThemeContextValue {
  name: ThemeName;
  palette: ThemePalette;
}

const ThemeContext = createContext<ThemeContextValue>({
  name: DEFAULT_THEME,
  palette: paletteFor(DEFAULT_THEME),
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = useAppSelector((state) => state.auth.currentUser?.User_Preferences?.theme);

  const value = useMemo<ThemeContextValue>(() => {
    const name = preference ?? DEFAULT_THEME;
    return { name, palette: paletteFor(name) };
  }, [preference]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
