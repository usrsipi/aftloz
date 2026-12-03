export interface CoverThemeOption {
  id: string;
  label: string;
  gradient: string;
  glow: string;
  accentText: string;
}

export const COVER_THEMES: CoverThemeOption[] = [
  {
    id: 'volcanic-gold',
    label: 'Volcanic Gold',
    gradient: 'linear-gradient(135deg, #1b1106 0%, #f59e0b 48%, #991b1b 100%)',
    glow: 'rgba(245, 158, 11, 0.42)',
    accentText: '#fef3c7',
  },
  {
    id: 'sub-bass-crimson',
    label: 'Sub Bass Crimson',
    gradient: 'linear-gradient(135deg, #16050a 0%, #ef4444 52%, #7f1d1d 100%)',
    glow: 'rgba(239, 68, 68, 0.42)',
    accentText: '#fee2e2',
  },
  {
    id: 'siren-cyan',
    label: 'Siren Cyan',
    gradient: 'linear-gradient(135deg, #04131c 0%, #06b6d4 52%, #1d4ed8 100%)',
    glow: 'rgba(6, 182, 212, 0.42)',
    accentText: '#cffafe',
  },
  {
    id: 'acid-emerald',
    label: 'Acid Emerald',
    gradient: 'linear-gradient(135deg, #04160e 0%, #10b981 52%, #065f46 100%)',
    glow: 'rgba(16, 185, 129, 0.4)',
    accentText: '#d1fae5',
  },
  {
    id: 'midnight-violet',
    label: 'Midnight Violet',
    gradient: 'linear-gradient(135deg, #0d0719 0%, #a855f7 52%, #4c1d95 100%)',
    glow: 'rgba(168, 85, 247, 0.42)',
    accentText: '#f3e8ff',
  },
  {
    id: 'obsidian-chrome',
    label: 'Obsidian Chrome',
    gradient: 'linear-gradient(135deg, #09090b 0%, #3f3f46 50%, #18181b 100%)',
    glow: 'rgba(161, 161, 170, 0.35)',
    accentText: '#f4f4f5',
  },
];

export function getCoverThemeOption(id: string | null | undefined): CoverThemeOption {
  return COVER_THEMES.find((t) => t.id === id) ?? COVER_THEMES[0];
}
