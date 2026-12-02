export type AchievementCategory = 'trades' | 'demos' | 'community';

export type AchievementRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface AchievementStats {
  successful_trades_count: number;
  demos_count: number;
  reactions_received_count: number;
  reactions_given_count: number;
  has_crew: boolean;
  has_social_links: boolean;
  has_founder_cosign: boolean;
}

export interface AchievementDefinition {
  id: string;
  category: AchievementCategory;
  rarity: AchievementRarity;
  emoji: string;
  title: string;
  description: string;
  target: number;
  getProgress: (stats: AchievementStats) => number;
}

export interface EvaluatedAchievement {
  def: AchievementDefinition;
  current: number;
  target: number;
  unlocked: boolean;
  pct: number;
}

export const AFTLOZ_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  // Trades (4)
  {
    id: 'first_deal',
    category: 'trades',
    rarity: 'common',
    emoji: '🤝',
    title: 'First Deal',
    description: 'Complete 1 verified 1v1 trade',
    target: 1,
    getProgress: (s) => s.successful_trades_count,
  },
  {
    id: 'crate_digger',
    category: 'trades',
    rarity: 'rare',
    emoji: '🔥',
    title: 'Crate Digger',
    description: 'Complete 3 verified trades',
    target: 3,
    getProgress: (s) => s.successful_trades_count,
  },
  {
    id: 'trade_shark',
    category: 'trades',
    rarity: 'epic',
    emoji: '⚡',
    title: 'Trade Shark',
    description: 'Complete 5 verified trades',
    target: 5,
    getProgress: (s) => s.successful_trades_count,
  },
  {
    id: 'zounds_legend',
    category: 'trades',
    rarity: 'legendary',
    emoji: '👑',
    title: 'Zounds Legend',
    description: 'Complete 10 verified trades',
    target: 10,
    getProgress: (s) => s.successful_trades_count,
  },

  // Demos (3)
  {
    id: 'first_drop',
    category: 'demos',
    rarity: 'common',
    emoji: '🎵',
    title: 'First Drop',
    description: 'Upload your first audio or video demo',
    target: 1,
    getProgress: (s) => s.demos_count,
  },
  {
    id: 'lab_rat',
    category: 'demos',
    rarity: 'rare',
    emoji: '🎛️',
    title: 'Lab Rat',
    description: 'Share 5 demos to the community feed',
    target: 5,
    getProgress: (s) => s.demos_count,
  },
  {
    id: 'catalog_boss',
    category: 'demos',
    rarity: 'epic',
    emoji: '💿',
    title: 'Catalog Boss',
    description: 'Build a catalog of 10+ public demos',
    target: 10,
    getProgress: (s) => s.demos_count,
  },

  // Community (5)
  {
    id: 'crowd_puller',
    category: 'community',
    rarity: 'rare',
    emoji: '🌟',
    title: 'Crowd Puller',
    description: 'Receive 10 reactions across your demos',
    target: 10,
    getProgress: (s) => s.reactions_received_count,
  },
  {
    id: 'hype_beast',
    category: 'community',
    rarity: 'rare',
    emoji: '🔊',
    title: 'Hype Beast',
    description: 'Drop 25 reactions on community demos',
    target: 25,
    getProgress: (s) => s.reactions_given_count,
  },
  {
    id: 'crew_rep',
    category: 'community',
    rarity: 'common',
    emoji: '🛡️',
    title: 'Crew Rep',
    description: 'Join or represent an approved sound crew',
    target: 1,
    getProgress: (s) => (s.has_crew ? 1 : 0),
  },
  {
    id: 'plugged_in',
    category: 'community',
    rarity: 'common',
    emoji: '🔗',
    title: 'Plugged In',
    description: 'Add at least one social link to your profile',
    target: 1,
    getProgress: (s) => (s.has_social_links ? 1 : 0),
  },
  {
    id: 'founder_cosign',
    category: 'community',
    rarity: 'legendary',
    emoji: '👑',
    title: 'Founder Co-Sign',
    description: 'Earn a reaction or comment from the Founder',
    target: 1,
    getProgress: (s) => (s.has_founder_cosign ? 1 : 0),
  },
] as const;

function nonNegativeInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

export function normalizeAchievementStats(
  input?: Partial<AchievementStats> | null,
): AchievementStats {
  return {
    successful_trades_count: nonNegativeInt(input?.successful_trades_count),
    demos_count: nonNegativeInt(input?.demos_count),
    reactions_received_count: nonNegativeInt(input?.reactions_received_count),
    reactions_given_count: nonNegativeInt(input?.reactions_given_count),
    has_crew: Boolean(input?.has_crew),
    has_social_links: Boolean(input?.has_social_links),
    has_founder_cosign: Boolean(input?.has_founder_cosign),
  };
}

const RARITY_WEIGHT: Record<AchievementRarity, number> = {
  legendary: 4,
  epic: 3,
  rare: 2,
  common: 1,
};

export function evaluateAchievements(input?: Partial<AchievementStats> | null): {
  stats: AchievementStats;
  items: EvaluatedAchievement[];
  unlocked: EvaluatedAchievement[];
  locked: EvaluatedAchievement[];
  unlockedCount: number;
  totalCount: number;
  nextToUnlock: EvaluatedAchievement | null;
} {
  const stats = normalizeAchievementStats(input);
  const items: EvaluatedAchievement[] = AFTLOZ_ACHIEVEMENTS.map((def) => {
    const raw = Math.max(0, def.getProgress(stats));
    const current = Math.min(raw, def.target);
    const unlocked = raw >= def.target;
    const pct = def.target > 0 ? Math.min(100, Math.round((current / def.target) * 100)) : 100;
    return {
      def,
      current,
      target: def.target,
      unlocked,
      pct,
    };
  });

  const unlocked = items
    .filter((item) => item.unlocked)
    .sort((a, b) => RARITY_WEIGHT[b.def.rarity] - RARITY_WEIGHT[a.def.rarity]);

  const locked = items.filter((item) => !item.unlocked);

  const nextToUnlock =
    locked.length > 0
      ? [...locked].sort((a, b) => {
          if (b.pct !== a.pct) return b.pct - a.pct;
          return a.target - b.target;
        })[0]
      : null;

  return {
    stats,
    items,
    unlocked,
    locked,
    unlockedCount: unlocked.length,
    totalCount: items.length,
    nextToUnlock,
  };
}

export function getRarityStyle(rarity: AchievementRarity): {
  label: string;
  accentHex: string;
  badgeClass: string;
  cardBorderClass: string;
  barClass: string;
} {
  switch (rarity) {
    case 'legendary':
      return {
        label: 'Legendary',
        accentHex: '#FFB800',
        badgeClass:
          'border-[#FFB800]/55 bg-[#FFB800]/15 text-amber-700 dark:text-[#FFB800]',
        cardBorderClass:
          'border-[#FFB800]/65 shadow-[0_0_24px_-8px_rgba(255,184,0,0.48)]',
        barClass: 'bg-gradient-to-r from-[#FFB800] to-[#FF4D5A]',
      };
    case 'epic':
      return {
        label: 'Epic',
        accentHex: '#C084FC',
        badgeClass:
          'border-purple-500/45 bg-purple-500/15 text-purple-700 dark:text-purple-300',
        cardBorderClass:
          'border-purple-500/55 shadow-[0_0_22px_-8px_rgba(192,132,252,0.45)]',
        barClass: 'bg-gradient-to-r from-purple-400 to-fuchsia-500',
      };
    case 'rare':
      return {
        label: 'Rare',
        accentHex: '#00F0FF',
        badgeClass:
          'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] text-cyan-800 dark:text-[var(--aftloz-accent)]',
        cardBorderClass:
          'border-[var(--aftloz-accent-border)] shadow-[0_0_20px_-8px_var(--aftloz-glow)]',
        barClass: 'bg-[var(--aftloz-accent)]',
      };
    case 'common':
    default:
      return {
        label: 'Common',
        accentHex: '#10B981',
        badgeClass:
          'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
        cardBorderClass:
          'border-emerald-500/45 shadow-[0_0_16px_-8px_rgba(16,185,129,0.35)]',
        barClass: 'bg-emerald-500',
      };
  }
}

// Legacy exports kept for backward compatibility
export interface TradeAchievementDefinition {
  id: string;
  threshold: number;
  emoji: string;
  title: string;
  description: string;
  accentHex: string;
}

export const TRADE_ACHIEVEMENTS: readonly TradeAchievementDefinition[] = [
  {
    id: 'first_deal',
    threshold: 1,
    emoji: '🤝',
    title: 'First Deal',
    description: 'Complete 1 verified 1v1 trade',
    accentHex: '#00F0FF',
  },
  {
    id: 'crate_digger',
    threshold: 3,
    emoji: '🔥',
    title: 'Crate Digger',
    description: 'Complete 3 verified trades',
    accentHex: '#FFB800',
  },
  {
    id: 'trade_shark',
    threshold: 5,
    emoji: '⚡',
    title: 'Trade Shark',
    description: 'Complete 5 verified trades',
    accentHex: '#38BDF8',
  },
  {
    id: 'zounds_legend',
    threshold: 10,
    emoji: '👑',
    title: 'Zounds Legend',
    description: 'Complete 10+ verified trades',
    accentHex: '#F43F5E',
  },
] as const;

export function getEarnedTradeAchievements(count: number | null | undefined): {
  totalCompleted: number;
  earned: TradeAchievementDefinition[];
  locked: TradeAchievementDefinition[];
  nextMilestone: TradeAchievementDefinition | null;
} {
  const safeCount =
    typeof count === 'number' && Number.isFinite(count) && count > 0
      ? Math.floor(count)
      : 0;

  const earned = TRADE_ACHIEVEMENTS.filter((a) => safeCount >= a.threshold);
  const locked = TRADE_ACHIEVEMENTS.filter((a) => safeCount < a.threshold);
  const nextMilestone = locked[0] ?? null;

  return {
    totalCompleted: safeCount,
    earned,
    locked,
    nextMilestone,
  };
}
