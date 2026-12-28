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
    label: 'Studio Gold',
    subtitle: 'Deep obsidian + warm studio gold',
    isDark: true,
    bgHex: '#0B0C0E',
    surfaceHex: '#14161B',
    railHex: '#090A0C',
    accentHex: '#E5B44C',
    accentContrastHex: '#0B0C0E',
    secondaryHex: '#989AA2',
  },
  {
    id: 'obsidian-cyan',
    label: 'Studio Blue',
    subtitle: 'Deep carbon + crisp slate blue',
    isDark: true,
    bgHex: '#0B0E12',
    surfaceHex: '#131820',
    railHex: '#090B0F',
    accentHex: '#5CA9E6',
    accentContrastHex: '#071019',
    secondaryHex: '#8EA1B3',
  },
  {
    id: 'midnight-bass',
    label: 'Warm Clay',
    subtitle: 'Espresso charcoal + studio clay',
    isDark: true,
    bgHex: '#0D0B0A',
    surfaceHex: '#161312',
    railHex: '#0A0808',
    accentHex: '#D68A6E',
    accentContrastHex: '#140B08',
    secondaryHex: '#A1948D',
  },
  {
    id: 'studio-emerald',
    label: 'Studio Emerald',
    subtitle: 'Deep slate + balanced console green',
    isDark: true,
    bgHex: '#0A0D0C',
    surfaceHex: '#121816',
    railHex: '#080B0A',
    accentHex: '#2EC28A',
    accentContrastHex: '#06130E',
    secondaryHex: '#8D9F97',
  },
  {
    id: 'daylight-minimal',
    label: 'Daylight Paper',
    subtitle: 'Warm archival paper + charcoal ink',
    isDark: false,
    bgHex: '#F5F4F0',
    surfaceHex: '#FFFFFF',
    railHex: '#ECEBE6',
    accentHex: '#18181B',
    accentContrastHex: '#F7F6F2',
    secondaryHex: '#68686F',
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
