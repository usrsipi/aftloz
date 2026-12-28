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

  const safeCurrent = Math.max(0, Number(goal.current) || 0);
  const safeTarget = Math.max(1, Number(goal.target) || 1);
  const pct =
    safeCurrent <= 0
      ? 0
      : Math.max(0, Math.min(100, Math.round((safeCurrent / safeTarget) * 100)));
  const goalReached = safeCurrent >= safeTarget;

  if (variant === 'compact') {
    return (
      <div
        className={`flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-zinc-200/80 bg-white p-3.5 dark:border-white/[0.09] dark:bg-[var(--aftloz-surface)] ${className}`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EAB64A]/15 text-[#9E731A] dark:text-[#F5CC70]">
              <Heart className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-[13px] font-bold text-zinc-900 dark:text-white">
                {goal.label}
              </p>
              <p className="truncate font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                {safeCurrent === 0
                  ? `${formatMoney(goal.currency, 0)} / ${formatMoney(goal.currency, safeTarget)} · Be first to chip in`
                  : `${formatMoney(goal.currency, safeCurrent)} / ${formatMoney(goal.currency, safeTarget)} (${pct}%)`}
              </p>
            </div>
          </div>

          <a
            href={goal.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[30px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-zinc-900 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-[#0B0D11] dark:hover:bg-white"
          >
            <span>{goalReached ? 'Ko-fi' : 'Support'}</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>

        <div className="space-y-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.09]">
            <div
              className="h-full rounded-full bg-[#EAB64A] transition-[width] duration-300"
              style={{width: `${pct}%`}}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
            <span>{pct}% funded</span>
            <span>Ko-fi Goal</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-zinc-200/80 bg-zinc-50 p-4 dark:border-white/[0.09] dark:bg-[var(--aftloz-bg)] ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Heart className="h-4 w-4 shrink-0 text-[#EAB64A]" aria-hidden="true" />
          <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Community Goal · {goal.label}
          </p>
        </div>
        <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#9E731A] dark:text-[#F5CC70]">
          {pct}%
        </span>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-200/90 dark:bg-white/[0.09]">
        <div
          className="h-full rounded-full bg-[#EAB64A] transition-[width] duration-300"
          style={{width: `${pct}%`}}
        />
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span className="min-w-0 truncate font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
          {safeCurrent === 0
            ? `${formatMoney(goal.currency, 0)} raised of ${formatMoney(goal.currency, safeTarget)} (0%)`
            : `${formatMoney(goal.currency, safeCurrent)} raised of ${formatMoney(goal.currency, safeTarget)}`}
        </span>
        <a
          href={goal.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#9E731A] transition-colors hover:underline dark:text-[#F5CC70]"
        >
          <span>ko-fi.com/aftloz</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
