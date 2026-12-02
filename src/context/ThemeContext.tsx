import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type ThemeMode =
  | 'obsidian-cyan'
  | 'volcanic-gold'
  | 'midnight-bass'
  | 'studio-emerald'
  | 'daylight-minimal';

export interface ThemeMeta {
  id: ThemeMode;
  label: string;
  subtitle: string;
  isDark: boolean;
  bgHex: string;
  surfaceHex: string;
  railHex: string;
  accentHex: string;
  accentContrastHex: string;
  secondaryHex: string;
}

export const AFTLOZ_THEMES: ThemeMeta[] = [
  {
    id: 'volcanic-gold',
    label: 'Volcanic Gold',
    subtitle: 'Deep obsidian + volcanic gold & crimson',
    isDark: true,
    bgHex: '#0A090B',
    surfaceHex: '#121014',
    railHex: '#070609',
    accentHex: '#F59E0B',
    accentContrastHex: '#0A090B',
    secondaryHex: '#EF4444',
  },
  {
    id: 'obsidian-cyan',
    label: 'Obsidian Cyan',
    subtitle: 'Deep obsidian black + electric cyan',
    isDark: true,
    bgHex: '#030407',
    surfaceHex: '#0a0c12',
    railHex: '#020305',
    accentHex: '#00F0FF',
    accentContrastHex: '#05080d',
    secondaryHex: '#FFB800',
  },
  {
    id: 'midnight-bass',
    label: 'Midnight Bass',
    subtitle: 'Deep indigo slate + neon violet & magenta',
    isDark: true,
    bgHex: '#060714',
    surfaceHex: '#101228',
    railHex: '#04050e',
    accentHex: '#C084FC',
    accentContrastHex: '#060714',
    secondaryHex: '#EC4899',
  },
  {
    id: 'studio-emerald',
    label: 'Studio Emerald',
    subtitle: 'Carbon slate + crisp mint emerald & teal',
    isDark: true,
    bgHex: '#040908',
    surfaceHex: '#0b1513',
    railHex: '#030605',
    accentHex: '#34D399',
    accentContrastHex: '#040908',
    secondaryHex: '#14B8A6',
  },
  {
    id: 'daylight-minimal',
    label: 'Daylight Minimal',
    subtitle: 'Clean studio light mode + sharp contrast',
    isDark: false,
    bgHex: '#F8FAFC',
    surfaceHex: '#FFFFFF',
    railHex: '#F1F5F9',
    accentHex: '#0891B2',
    accentContrastHex: '#FFFFFF',
    secondaryHex: '#D97706',
  },
];

interface ThemeContextValue {
  theme: ThemeMode;
  activeThemeMeta: ThemeMeta;
  isDarkSurface: boolean;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const THEME_STORAGE_KEY = 'aftloz_theme_v2';

function parseStoredTheme(raw: string | null): ThemeMode {
  if (!raw) return 'volcanic-gold';
  if (raw === 'obsidian' || raw === 'dark') return 'volcanic-gold';
  if (raw === 'light') return 'daylight-minimal';
  const match = AFTLOZ_THEMES.find((t) => t.id === raw);
  return match ? match.id : 'volcanic-gold';
}

export function ThemeProvider({children}: {children: ReactNode}) {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      return parseStoredTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return 'volcanic-gold';
    }
  });

  const activeThemeMeta = useMemo(
    () =>
      AFTLOZ_THEMES.find((t) => t.id === theme) ?? AFTLOZ_THEMES[0],
    [theme],
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'obsidian');
    root.setAttribute('data-theme', theme);
    if (activeThemeMeta.isDark) {
      root.classList.add('dark', 'obsidian');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access failures
    }
  }, [theme, activeThemeMeta.isDark]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) =>
      prev === 'daylight-minimal' ? 'volcanic-gold' : 'daylight-minimal',
    );
  }, []);

  const isDarkSurface = activeThemeMeta.isDark;

  const value = useMemo(
    () => ({theme, activeThemeMeta, isDarkSurface, toggleTheme, setTheme}),
    [theme, activeThemeMeta, isDarkSurface, toggleTheme, setTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
