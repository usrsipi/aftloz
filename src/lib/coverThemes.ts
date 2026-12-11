export interface CoverThemeOption {
  id: string;
  label: string;
  gradient: string;
  glow: string;
  accentText: string;
}

export const COVER_THEMES: CoverThemeOption[] = [
  {
    id: 'obsidian',
    label: 'Obsidian',
    gradient: 'linear-gradient(145deg, #09090b 0%, #1c1c22 55%, #111114 100%)',
    glow: 'rgba(161, 161, 170, 0.2)',
    accentText: '#e4e4e7',
  },
  {
    id: 'warm-gold',
    label: 'Warm Gold',
    gradient: 'linear-gradient(145deg, #100d08 0%, #5c3f14 55%, #18130c 100%)',
    glow: 'rgba(229, 169, 60, 0.24)',
    accentText: '#f5deb3',
  },
  {
    id: 'slate',
    label: 'Slate',
    gradient: 'linear-gradient(145deg, #0b0e14 0%, #262e3d 55%, #121620 100%)',
    glow: 'rgba(148, 163, 184, 0.22)',
    accentText: '#e2e8f0',
  },
  {
    id: 'crimson',
    label: 'Crimson',
    gradient: 'linear-gradient(145deg, #13090b 0%, #4a1820 55%, #190c0f 100%)',
    glow: 'rgba(225, 29, 72, 0.22)',
    accentText: '#fecdd3',
  },
  {
    id: 'midnight',
    label: 'Midnight',
    gradient: 'linear-gradient(145deg, #090b14 0%, #1d2442 55%, #101322 100%)',
    glow: 'rgba(99, 102, 241, 0.22)',
    accentText: '#e0e7ff',
  },
];

const LEGACY_THEME_MAP: Record<string, string> = {
  'volcanic-gold': 'warm-gold',
  'sub-bass-crimson': 'crimson',
  'siren-cyan': 'slate',
  'acid-emerald': 'slate',
  'midnight-violet': 'midnight',
  'obsidian-chrome': 'obsidian',
};

export function getCoverThemeOption(id: string | null | undefined): CoverThemeOption {
  const mappedId = id ? LEGACY_THEME_MAP[id] ?? id : null;
  return COVER_THEMES.find((t) => t.id === mappedId) ?? COVER_THEMES[0];
}
