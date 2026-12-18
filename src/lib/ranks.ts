export interface RankInfo {
  level: number;
  title: string;
  points: number;
  nextPoints: number | null;
  progressPct: number;
  ringClass: string;
  badgeClass: string;
  glowColor: string;
}

const RANK_TIERS: Array<{
  level: number;
  title: string;
  minPoints: number;
  ringClass: string;
  badgeClass: string;
  glowColor: string;
}> = [
  {
    level: 1,
    title: 'Rookie',
    minPoints: 0,
    ringClass: 'ring-1 ring-zinc-400/35 dark:ring-white/15',
    badgeClass: 'border-zinc-300/60 bg-zinc-500/10 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-400',
    glowColor: 'rgba(161, 161, 170, 0.18)',
  },
  {
    level: 2,
    title: 'Selector',
    minPoints: 40,
    ringClass: 'ring-1 ring-zinc-400/55 dark:ring-white/25',
    badgeClass: 'border-zinc-300/70 bg-zinc-100 text-zinc-700 dark:border-white/12 dark:bg-white/[0.05] dark:text-zinc-300',
    glowColor: 'rgba(212, 212, 216, 0.2)',
  },
  {
    level: 3,
    title: 'Crate Digger',
    minPoints: 120,
    ringClass: 'ring-1 ring-zinc-500/60 dark:ring-white/35',
    badgeClass: 'border-zinc-300/80 bg-zinc-100 text-zinc-800 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200',
    glowColor: 'rgba(228, 228, 231, 0.24)',
  },
  {
    level: 4,
    title: 'Bass Architect',
    minPoints: 260,
    ringClass: 'ring-1 ring-amber-500/55 dark:ring-amber-400/55',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200',
    glowColor: 'rgba(245, 158, 11, 0.25)',
  },
  {
    level: 5,
    title: 'Sound King',
    minPoints: 500,
    ringClass: 'ring-2 ring-amber-500/80',
    badgeClass: 'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-300',
    glowColor: 'rgba(245, 158, 11, 0.35)',
  },
];

export function calculateMemberPoints(input: {
  dropsCount?: number;
  tradeWinsCount?: number;
  fireCount?: number;
  streakDays?: number;
}): number {
  const drops = Math.max(0, input.dropsCount ?? 0);
  const wins = Math.max(0, input.tradeWinsCount ?? 0);
  const fire = Math.max(0, input.fireCount ?? 0);
  const streak = Math.max(0, input.streakDays ?? 0);
  return drops * 10 + wins * 25 + fire * 2 + streak * 3;
}

export function getRankInfo(points: number): RankInfo {
  let current = RANK_TIERS[0];
  let next: (typeof RANK_TIERS)[number] | null = RANK_TIERS[1];

  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (points >= RANK_TIERS[i].minPoints) {
      current = RANK_TIERS[i];
      next = RANK_TIERS[i + 1] ?? null;
    }
  }

  const progressPct = next
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((points - current.minPoints) /
              Math.max(1, next.minPoints - current.minPoints)) *
              100,
          ),
        ),
      )
    : 100;

  return {
    level: current.level,
    title: current.title,
    points,
    nextPoints: next ? next.minPoints : null,
    progressPct,
    ringClass: current.ringClass,
    badgeClass: current.badgeClass,
    glowColor: current.glowColor,
  };
}
