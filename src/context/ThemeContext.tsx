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
    subtitle: 'Neutral obsidian + restrained studio gold',
    isDark: true,
    bgHex: '#09090B',
    surfaceHex: '#111114',
    railHex: '#070709',
    accentHex: '#E5A93C',
    accentContrastHex: '#09090B',
    secondaryHex: '#A1A1AA',
  },
  {
    id: 'obsidian-cyan',
    label: 'Studio Ice',
    subtitle: 'Carbon obsidian + cool steel cyan',
    isDark: true,
    bgHex: '#07090D',
    surfaceHex: '#0E1117',
    railHex: '#050609',
    accentHex: '#38BDF8',
    accentContrastHex: '#05080D',
    secondaryHex: '#94A3B8',
  },
  {
    id: 'midnight-bass',
    label: 'Midnight Slate',
    subtitle: 'Deep graphite + muted iris violet',
    isDark: true,
    bgHex: '#08080E',
    surfaceHex: '#101019',
    railHex: '#06060B',
    accentHex: '#A78BFA',
    accentContrastHex: '#09090F',
    secondaryHex: '#94A3B8',
  },
  {
    id: 'studio-emerald',
    label: 'Studio Sage',
    subtitle: 'Dark slate + crisp studio emerald',
    isDark: true,
    bgHex: '#070A09',
    surfaceHex: '#0E1412',
    railHex: '#050807',
    accentHex: '#34D399',
    accentContrastHex: '#050A08',
    secondaryHex: '#94A3B8',
  },
  {
    id: 'daylight-minimal',
    label: 'Daylight Minimal',
    subtitle: 'Crisp studio paper + amber accent',
    isDark: false,
    bgHex: '#F6F7F9',
    surfaceHex: '#FFFFFF',
    railHex: '#EEEFF2',
    accentHex: '#D97706',
    accentContrastHex: '#FFFFFF',
    secondaryHex: '#71717A',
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
