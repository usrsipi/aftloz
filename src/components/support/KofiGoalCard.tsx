import {ExternalLink, Heart} from 'lucide-react';
import {useEffect, useState} from 'react';
import {DEFAULT_KOFI_GOAL, kofiGoalService, type KofiGoal} from '../../services/kofiGoalService';

interface KofiGoalCardProps {
  variant?: 'banner' | 'compact';
  goalOverride?: KofiGoal | null;
  className?: string;
}

function formatMoney(currency: string, amount: number): string {
  const formatted = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return `${currency}${formatted}`;
}

export function KofiGoalCard({
  variant = 'banner',
  goalOverride = null,
  className = '',
}: KofiGoalCardProps) {
  const [goal, setGoal] = useState<KofiGoal>(goalOverride ?? DEFAULT_KOFI_GOAL);

  useEffect(() => {
    if (goalOverride) {
      setGoal(goalOverride);
      return;
    }
    let active = true;
    void kofiGoalService.fetchGoal().then((loaded) => {
      if (active) setGoal(loaded);
    });
    return () => {
      active = false;
    };
  }, [goalOverride]);

  const pct = Math.max(0, Math.min(100, Math.round((goal.current / Math.max(1, goal.target)) * 100)));
  const goalReached = goal.current >= goal.target;

  if (variant === 'compact') {
    return (
      <div
        className={`flex flex-col gap-3 rounded-2xl border border-zinc-200/75 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)] ${className}`}
      >
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
              <Heart className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>{goal.label}</span>
            </span>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-zinc-600 dark:text-zinc-300">
              {formatMoney(goal.currency, goal.current)} / {formatMoney(goal.currency, goal.target)}
            </span>
            <span className="font-mono text-[11px] tabular-nums text-zinc-400">
              ({pct}%)
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-amber-500 transition-[width] duration-300"
              style={{width: `${goalReached ? 100 : Math.max(pct, goal.current > 0 ? 4 : 0)}%`}}
            />
          </div>
        </div>

        <a
          href={goal.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-zinc-200 bg-zinc-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:border-white/[0.12] dark:bg-zinc-100 dark:text-[#09090B] dark:hover:bg-white"
        >
          <span>{goalReached ? 'Goal reached · Ko-fi' : 'Support on Ko-fi'}</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-zinc-200/80 bg-zinc-50 p-4 dark:border-white/[0.08] dark:bg-[#0B0B0F] ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Heart className="h-4 w-4 text-amber-500" aria-hidden="true" />
          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Community Goal · {goal.label}
          </p>
        </div>
        <span className="font-mono text-xs font-bold tabular-nums text-amber-600 dark:text-amber-400">
          {pct}%
        </span>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-200/90 dark:bg-white/[0.08]">
        <div
          className="h-full rounded-full bg-amber-500 transition-[width] duration-300"
          style={{width: `${goalReached ? 100 : Math.max(pct, goal.current > 0 ? 4 : 0)}%`}}
        />
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
          {formatMoney(goal.currency, goal.current)} raised of {formatMoney(goal.currency, goal.target)}
        </span>
        <a
          href={goal.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-amber-600 transition-colors hover:underline dark:text-amber-400"
        >
          <span>ko-fi.com/aftloz</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
