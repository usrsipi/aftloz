import {ArrowLeftRight, Award, ChevronRight, Lock, Sparkles, X} from 'lucide-react';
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
      <div className="mt-3 rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-2.5 dark:border-zinc-800/90 dark:bg-[var(--aftloz-bg)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
            <ArrowLeftRight
              className="h-3.5 w-3.5 text-[var(--aftloz-accent)]"
              aria-hidden="true"
            />
            <span>
              {resolvedStats.successful_trades_count} Completed{' '}
              {resolvedStats.successful_trades_count === 1 ? 'Trade' : 'Trades'}
            </span>
          </div>
          <span className="rounded-md border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] px-2 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-cyan-800 dark:text-[var(--aftloz-accent)]">
            {unlockedCount} / {totalCount} Badges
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
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold ${rarity.badgeClass}`}
                >
                  <span aria-hidden="true">{def.emoji}</span>
                  <span>{def.title}</span>
                </span>
              );
            })}
            {remainingUnlocked > 0 ? (
              <span className="rounded-lg border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-500 dark:border-zinc-800 dark:bg-[var(--aftloz-surface)] dark:text-zinc-400">
                +{remainingUnlocked} more
              </span>
            ) : null}
          </div>
        ) : (
          <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            Next up: <span className="font-semibold text-zinc-700 dark:text-zinc-200">{nextToUnlock?.def.emoji} {nextToUnlock?.def.title}</span>
          </p>
        )}
      </div>
    );
  }

  const overallPct = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;
  const topEarned = unlocked.slice(0, 4);

  return (
    <>
      <div className="mt-4 rounded-2xl border border-zinc-200/90 bg-zinc-50/80 p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-bg)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] text-cyan-800 dark:text-[var(--aftloz-accent)]">
              <Award className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                  Achievements
                </h2>
                <span className="rounded-md border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums text-cyan-800 dark:text-[var(--aftloz-accent)]">
                  {unlockedCount} / {totalCount} Unlocked
                </span>
                <span className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-zinc-600 dark:border-zinc-800 dark:bg-[var(--aftloz-surface)] dark:text-zinc-300">
                  {resolvedStats.successful_trades_count} Completed{' '}
                  {resolvedStats.successful_trades_count === 1 ? 'Trade' : 'Trades'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                {nextToUnlock
                  ? `Closest unlock: ${nextToUnlock.def.emoji} ${nextToUnlock.def.title} (${nextToUnlock.current}/${nextToUnlock.target})`
                  : 'All 12 AFTLOZ badges unlocked!'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowcaseOpen(true)}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-extrabold text-zinc-800 transition-colors hover:border-[var(--aftloz-accent-border)] hover:text-cyan-800 dark:border-zinc-800 dark:bg-[var(--aftloz-surface)] dark:text-zinc-100 dark:hover:text-[var(--aftloz-accent)] whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#FFB800]" aria-hidden="true" />
            <span>Open Showcase</span>
            <ChevronRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{
              width: `${overallPct}%`,
              background: 'linear-gradient(90deg, var(--aftloz-accent), var(--aftloz-secondary))',
            }}
          />
        </div>

        {topEarned.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {topEarned.map(({def}) => {
              const rarity = getRarityStyle(def.rarity);
              return (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => setShowcaseOpen(true)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition-transform hover:-translate-y-0.5 ${rarity.badgeClass}`}
                >
                  <span aria-hidden="true">{def.emoji}</span>
                  <span>{def.title}</span>
                  <span className="opacity-70">· {rarity.label}</span>
                </button>
              );
            })}
            {unlockedCount > topEarned.length ? (
              <button
                type="button"
                onClick={() => setShowcaseOpen(true)}
                className="inline-flex items-center rounded-xl border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-zinc-600 hover:border-[var(--aftloz-accent-border)] dark:border-zinc-800 dark:bg-[var(--aftloz-surface)] dark:text-zinc-300"
              >
                +{unlockedCount - topEarned.length} more
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {items.slice(0, 3).map(({def, current, target}) => (
              <button
                key={def.id}
                type="button"
                onClick={() => setShowcaseOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-zinc-500 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-surface)] dark:text-zinc-400"
              >
                <span aria-hidden="true">{def.emoji}</span>
                <span>{def.title}</span>
                <span className="font-mono text-[10px] tabular-nums opacity-80">
                  {current}/{target}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {showcaseOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label="Achievements Showcase"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setShowcaseOpen(false);
              }}
            >
              <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
                {/* Modal Header */}
                <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-5 py-4 dark:border-[#1f2432]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Award className="h-5 w-5 text-[var(--aftloz-accent)]" aria-hidden="true" />
                      <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                        {displayName ? `${displayName} · Showcase` : 'Achievements Showcase'}
                      </h3>
                      <span className="rounded-md border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-cyan-800 dark:text-[var(--aftloz-accent)]">
                        {unlockedCount} / {totalCount}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Earn badges across 1v1 trades, uploaded demos, and community hype.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowcaseOpen(false)}
                    aria-label="Close achievements showcase"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Progress + Category Filter Tabs */}
                <div className="border-b border-zinc-200 bg-zinc-50/70 px-5 py-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-bg)]">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${overallPct}%`,
                        background:
                          'linear-gradient(90deg, var(--aftloz-accent), var(--aftloz-secondary))',
                      }}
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
                          className={`min-h-[34px] rounded-xl border px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                            active
                              ? 'aftloz-accent-soft'
                              : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-surface)] dark:text-zinc-300'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Showcase Grid */}
                <div className="overflow-y-auto p-5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleItems.map(({def, current, target, unlocked: isUnlocked, pct}) => {
                      const rarity = getRarityStyle(def.rarity);
                      return (
                        <div
                          key={def.id}
                          className={`flex flex-col justify-between rounded-2xl border p-3.5 transition-all ${
                            isUnlocked
                              ? `bg-white dark:bg-[#11141c] ${rarity.cardBorderClass}`
                              : 'border-zinc-200/80 bg-zinc-50/70 opacity-75 dark:border-zinc-800/80 dark:bg-[var(--aftloz-bg)]'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className={`flex h-10 w-10 items-center justify-center rounded-xl border text-xl leading-none ${
                                  isUnlocked
                                    ? rarity.badgeClass
                                    : 'border-zinc-200 bg-zinc-100 grayscale dark:border-zinc-800 dark:bg-zinc-900'
                                }`}
                                aria-hidden="true"
                              >
                                {def.emoji}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wide ${
                                  isUnlocked
                                    ? rarity.badgeClass
                                    : 'border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
                                }`}
                              >
                                {!isUnlocked ? (
                                  <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                ) : null}
                                <span>{rarity.label}</span>
                              </span>
                            </div>

                            <p className="mt-3 font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                              {def.title}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                              {def.description}
                            </p>
                          </div>

                          <div className="mt-3.5">
                            <div className="flex items-center justify-between text-[10px] font-bold">
                              <span className="uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                                {def.category}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                                {isUnlocked ? 'UNLOCKED' : `${current} / ${target}`}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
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
