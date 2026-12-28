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
    label: 'Studio Bone',
    subtitle: 'Matte warm obsidian + soft bone white',
    isDark: true,
    bgHex: '#0B0B0C',
    surfaceHex: '#131316',
    railHex: '#09090A',
    accentHex: '#E7E3DC',
    accentContrastHex: '#0B0B0C',
    secondaryHex: '#8C8B87',
  },
  {
    id: 'obsidian-cyan',
    label: 'Studio Slate',
    subtitle: 'Deep carbon + muted steel slate',
    isDark: true,
    bgHex: '#0B0D10',
    surfaceHex: '#12151A',
    railHex: '#090A0D',
    accentHex: '#8FA8BC',
    accentContrastHex: '#0B0E12',
    secondaryHex: '#85929D',
  },
  {
    id: 'midnight-bass',
    label: 'Warm Clay',
    subtitle: 'Espresso charcoal + matte clay',
    isDark: true,
    bgHex: '#0D0B0A',
    surfaceHex: '#151211',
    railHex: '#0A0808',
    accentHex: '#C49B85',
    accentContrastHex: '#120D0A',
    secondaryHex: '#988E88',
  },
  {
    id: 'studio-emerald',
    label: 'Studio Sage',
    subtitle: 'Matte slate + muted moss sage',
    isDark: true,
    bgHex: '#0A0C0B',
    surfaceHex: '#121614',
    railHex: '#080A09',
    accentHex: '#8BA695',
    accentContrastHex: '#0A0F0C',
    secondaryHex: '#86918A',
  },
  {
    id: 'daylight-minimal',
    label: 'Daylight Paper',
    subtitle: 'Warm archival paper + charcoal ink',
    isDark: false,
    bgHex: '#F5F4F0',
    surfaceHex: '#FFFFFF',
    railHex: '#ECEBE6',
    accentHex: '#1A1A18',
    accentContrastHex: '#F7F6F2',
    secondaryHex: '#71716C',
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
