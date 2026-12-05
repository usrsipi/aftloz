import {ArrowLeftRight, Award, ChevronRight, Lock, X} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AFTLOZ_ACHIEVEMENTS,
  evaluateAchievements,
  getRarityStyle,
  type AchievementCategory,
  type AchievementStats,
} from '../../lib/achievements';

interface TradeAchievementsProps {
  stats?: Partial<AchievementStats> | null;
  completedCount?: number | null;
  compact?: boolean;
  displayName?: string | null;
}

type FilterCategory = 'all' | AchievementCategory;

export function TradeAchievements({
  stats,
  completedCount,
  compact = false,
  displayName,
}: TradeAchievementsProps) {
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<FilterCategory>('all');

  const mergedInput = useMemo<Partial<AchievementStats>>(
    () => ({
      ...stats,
      successful_trades_count: Math.max(
        stats?.successful_trades_count ?? 0,
        typeof completedCount === 'number' && Number.isFinite(completedCount)
          ? Math.max(0, Math.floor(completedCount))
          : 0,
      ),
    }),
    [stats, completedCount],
  );

  const evaluation = useMemo(() => evaluateAchievements(mergedInput), [mergedInput]);
  const {
    stats: resolvedStats,
    items,
    unlocked,
    unlockedCount,
    totalCount,
    nextToUnlock,
  } = evaluation;

  useEffect(() => {
    if (!showcaseOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowcaseOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showcaseOpen]);

  const categoryCounts = useMemo(
    () => ({
      all: AFTLOZ_ACHIEVEMENTS.length,
      trades: AFTLOZ_ACHIEVEMENTS.filter((a) => a.category === 'trades').length,
      demos: AFTLOZ_ACHIEVEMENTS.filter((a) => a.category === 'demos').length,
      community: AFTLOZ_ACHIEVEMENTS.filter((a) => a.category === 'community').length,
    }),
    [],
  );

  const visibleItems = useMemo(() => {
    if (activeCategory === 'all') return items;
    return items.filter((item) => item.def.category === activeCategory);
  }, [items, activeCategory]);

  if (compact) {
    const previewBadges = unlocked.slice(0, 4);
    const remainingUnlocked = Math.max(0, unlocked.length - previewBadges.length);

    return (
      <div className="mt-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
            <ArrowLeftRight
              className="aftloz-accent-text h-3.5 w-3.5"
              aria-hidden="true"
            />
            <span>
              {resolvedStats.successful_trades_count} Completed{' '}
              {resolvedStats.successful_trades_count === 1 ? 'Trade' : 'Trades'}
            </span>
          </div>
          <span className="aftloz-accent-text font-mono text-[11px] font-bold tabular-nums">
            {unlockedCount}/{totalCount}
          </span>
        </div>

        {previewBadges.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {previewBadges.map(({def}) => {
              const rarity = getRarityStyle(def.rarity);
              return (
                <span
                  key={def.id}
                  title={`${def.title} (${rarity.label}): ${def.description}`}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${rarity.badgeClass}`}
                >
                  <span aria-hidden="true">{def.emoji}</span>
                  <span>{def.title}</span>
                </span>
              );
            })}
            {remainingUnlocked > 0 ? (
              <span className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                +{remainingUnlocked} more
              </span>
            ) : null}
          </div>
        ) : (
          <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            Next:{' '}
            <span className="font-semibold text-zinc-700 dark:text-zinc-200">
              {nextToUnlock?.def.emoji} {nextToUnlock?.def.title}
            </span>
          </p>
        )}
      </div>
    );
  }

  const overallPct = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;
  const topEarned = unlocked.slice(0, 4);

  return (
    <>
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200/75 pt-3.5 dark:border-white/[0.07]">
        <button
          type="button"
          onClick={() => setShowcaseOpen(true)}
          className="group flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <Award className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                Achievements
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--aftloz-accent)]">
                {unlockedCount}/{totalCount}
              </span>
              {topEarned.length > 0 ? (
                <span className="hidden items-center gap-1 text-xs sm:inline-flex">
                  {topEarned.map(({def}) => (
                    <span
                      key={def.id}
                      title={`${def.title}: ${def.description}`}
                      aria-hidden="true"
                    >
                      {def.emoji}
                    </span>
                  ))}
                </span>
              ) : nextToUnlock ? (
                <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                  Next: {nextToUnlock.def.emoji} {nextToUnlock.def.title} ({nextToUnlock.current}/
                  {nextToUnlock.target})
                </span>
              ) : null}
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-zinc-500 transition-colors group-hover:text-zinc-900 dark:text-zinc-400 dark:group-hover:text-white">
            <span>Showcase</span>
            <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </button>
      </div>

      {showcaseOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Achievements Showcase"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setShowcaseOpen(false);
              }}
            >
              <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)]">
                <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-5 py-4 dark:border-white/[0.08]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Award className="aftloz-accent-text h-5 w-5" aria-hidden="true" />
                      <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                        {displayName ? `${displayName} · Showcase` : 'Achievements Showcase'}
                      </h3>
                      <span className="aftloz-accent-soft rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums">
                        {unlockedCount} / {totalCount}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Earn badges across trades, uploaded demos, and community engagement.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowcaseOpen(false)}
                    aria-label="Close achievements showcase"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="border-b border-zinc-200 bg-zinc-50/70 px-5 py-3 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[var(--aftloz-accent)] transition-[width] duration-300"
                      style={{width: `${overallPct}%`}}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        {id: 'all', label: `All (${categoryCounts.all})`},
                        {id: 'trades', label: `Trades (${categoryCounts.trades})`},
                        {id: 'demos', label: `Demos (${categoryCounts.demos})`},
                        {id: 'community', label: `Community (${categoryCounts.community})`},
                      ] as const
                    ).map((tab) => {
                      const active = activeCategory === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveCategory(tab.id)}
                          className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'aftloz-accent-soft'
                              : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="overflow-y-auto p-5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleItems.map(({def, current, target, unlocked: isUnlocked, pct}) => {
                      const rarity = getRarityStyle(def.rarity);
                      return (
                        <div
                          key={def.id}
                          className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                            isUnlocked
                              ? `bg-white dark:bg-[var(--aftloz-surface)] ${rarity.cardBorderClass}`
                              : 'border-zinc-200/80 bg-zinc-50/70 opacity-75 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className={`flex h-9 w-9 items-center justify-center rounded-lg border text-lg leading-none ${
                                  isUnlocked
                                    ? rarity.badgeClass
                                    : 'border-zinc-200 bg-zinc-100 grayscale dark:border-white/[0.08] dark:bg-zinc-900'
                                }`}
                                aria-hidden="true"
                              >
                                {def.emoji}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide ${
                                  isUnlocked
                                    ? rarity.badgeClass
                                    : 'border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-white/[0.08] dark:bg-zinc-900 dark:text-zinc-400'
                                }`}
                              >
                                {!isUnlocked ? (
                                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                ) : null}
                                <span>{rarity.label}</span>
                              </span>
                            </div>

                            <p className="mt-3 font-display text-sm font-bold text-zinc-900 dark:text-white">
                              {def.title}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                              {def.description}
                            </p>
                          </div>

                          <div className="mt-3.5">
                            <div className="flex items-center justify-between text-[10px] font-semibold">
                              <span className="uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                                {def.category}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                                {isUnlocked ? 'Unlocked' : `${current} / ${target}`}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
                              <div
                                className={`h-full rounded-full transition-[width] duration-300 ${
                                  isUnlocked ? rarity.barClass : 'bg-zinc-400 dark:bg-zinc-600'
                                }`}
                                style={{width: `${pct}%`}}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
