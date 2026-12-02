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
