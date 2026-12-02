import {ArrowLeftRight, Award, Sparkles} from 'lucide-react';
import {
  getEarnedTradeAchievements,
  TRADE_ACHIEVEMENTS,
} from '../../lib/achievements';

interface TradeAchievementsProps {
  completedCount: number | null | undefined;
  compact?: boolean;
}

export function TradeAchievements({
  completedCount,
  compact = false,
}: TradeAchievementsProps) {
  const {totalCompleted, earned, nextMilestone} =
    getEarnedTradeAchievements(completedCount);

  if (compact) {
    return (
      <div className="mt-3 rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-2.5 dark:border-zinc-800/90 dark:bg-[#090a0f]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
            <ArrowLeftRight className="h-3.5 w-3.5 text-[#00F0FF]" aria-hidden="true" />
            <span>Trades Completed</span>
          </div>
          <span className="rounded-md bg-[#00F0FF]/15 px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-cyan-700 dark:text-[#00F0FF]">
            {totalCompleted}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {TRADE_ACHIEVEMENTS.map((ach) => {
            const isEarned = totalCompleted >= ach.threshold;
            return (
              <span
                key={ach.id}
                title={`${ach.title}: ${ach.description}`}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                  isEarned
                    ? 'border-[#00F0FF]/45 bg-[#00F0FF]/12 text-zinc-900 dark:text-white'
                    : 'border-zinc-200/80 bg-zinc-100/80 text-zinc-400 opacity-60 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-500'
                }`}
              >
                <span aria-hidden="true">{ach.emoji}</span>
                <span>{ach.title}</span>
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  const nextTarget = nextMilestone?.threshold ?? TRADE_ACHIEVEMENTS[TRADE_ACHIEVEMENTS.length - 1].threshold;
  const progressPct = nextMilestone
    ? Math.min(100, Math.round((totalCompleted / nextTarget) * 100))
    : 100;

  return (
    <div className="mt-4 rounded-2xl border border-zinc-200/90 bg-zinc-50/80 p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-bg)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#00F0FF]/40 bg-[#00F0FF]/12 text-cyan-700 dark:text-[#00F0FF]">
            <Award className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                Trade Achievements
              </h2>
              <span className="rounded-md border border-[#00F0FF]/40 bg-[#00F0FF]/12 px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums text-cyan-700 dark:text-[#00F0FF]">
                {totalCompleted} {totalCompleted === 1 ? 'Trade' : 'Trades'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {nextMilestone
                ? `${nextMilestone.threshold - totalCompleted} more ${
                    nextMilestone.threshold - totalCompleted === 1 ? 'trade' : 'trades'
                  } to unlock ${nextMilestone.emoji} ${nextMilestone.title}`
                : 'All Trade Duel milestones unlocked!'}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-zinc-500 dark:text-zinc-400">
          <Sparkles className="h-3.5 w-3.5 text-[#FFB800]" aria-hidden="true" />
          {earned.length}/{TRADE_ACHIEVEMENTS.length} Unlocked
        </span>
      </div>

      {nextMilestone ? (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#00F0FF] to-[#FFB800] transition-[width] duration-300"
            style={{width: `${progressPct}%`}}
          />
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {TRADE_ACHIEVEMENTS.map((ach) => {
          const isEarned = totalCompleted >= ach.threshold;
          return (
            <div
              key={ach.id}
              className={`rounded-xl border p-3 transition-all ${
                isEarned
                  ? 'border-[#00F0FF]/45 bg-white shadow-[0_0_20px_-8px_rgba(0,240,255,0.45)] dark:bg-[#11141c]'
                  : 'border-zinc-200/80 bg-zinc-100/60 opacity-65 dark:border-zinc-800/80 dark:bg-[#0d1018]'
              }`}
              style={
                isEarned
                  ? {
                      borderColor: `${ach.accentHex}70`,
                    }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-lg leading-none" aria-hidden="true">
                  {ach.emoji}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                    isEarned
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-zinc-200/80 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                  }`}
                >
                  {isEarned
                    ? 'EARNED'
                    : `${Math.min(totalCompleted, ach.threshold)}/${ach.threshold}`}
                </span>
              </div>
              <p className="mt-2 truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                {ach.title}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                {ach.description}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
