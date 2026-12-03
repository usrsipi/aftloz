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
    ringClass: 'ring-1 ring-zinc-400/40 dark:ring-white/15',
    badgeClass: 'border-zinc-300/60 bg-zinc-500/10 text-zinc-600 dark:border-white/15 dark:text-zinc-300',
    glowColor: 'rgba(161, 161, 170, 0.25)',
  },
  {
    level: 2,
    title: 'Selector',
    minPoints: 40,
    ringClass: 'ring-2 ring-emerald-400/70',
    badgeClass: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    glowColor: 'rgba(16, 185, 129, 0.35)',
  },
  {
    level: 3,
    title: 'Crate Digger',
    minPoints: 120,
    ringClass: 'ring-2 ring-cyan-400/80 shadow-[0_0_14px_rgba(34,211,238,0.4)]',
    badgeClass: 'border-cyan-500/45 bg-cyan-500/12 text-cyan-700 dark:text-cyan-300',
    glowColor: 'rgba(34, 211, 238, 0.4)',
  },
  {
    level: 4,
    title: 'Bass Architect',
    minPoints: 260,
    ringClass: 'ring-2 ring-purple-400/85 shadow-[0_0_16px_rgba(168,85,247,0.45)]',
    badgeClass: 'border-purple-500/45 bg-purple-500/14 text-purple-700 dark:text-purple-300',
    glowColor: 'rgba(168, 85, 247, 0.45)',
  },
  {
    level: 5,
    title: 'Sound King',
    minPoints: 500,
    ringClass: 'ring-2 ring-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.55)]',
    badgeClass: 'border-amber-500/55 bg-amber-500/15 text-amber-700 dark:text-amber-300',
    glowColor: 'rgba(245, 158, 11, 0.55)',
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
