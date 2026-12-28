export function FeedSkeletonList({count = 8}: {count?: number}) {
  return (
    <div
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      aria-busy="true"
      aria-label="Loading demos"
    >
      {Array.from({length: count}).map((_, idx) => (
        <div
          key={idx}
          className="aftloz-shimmer min-w-0 rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
        >
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 shrink-0 rounded-full bg-zinc-200 dark:bg-white/[0.07]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="h-3 w-24 rounded-md bg-zinc-200 dark:bg-white/[0.08]" />
              <div className="h-2.5 w-16 rounded-md bg-zinc-200/70 dark:bg-white/[0.05]" />
            </div>
          </div>
          <div className="mt-3.5 h-4 w-3/4 rounded-md bg-zinc-200 dark:bg-white/[0.08]" />
          <div className="mt-3 h-24 rounded-xl bg-zinc-100 dark:bg-white/[0.04]" />
          <div className="mt-3 flex items-center gap-2">
            <div className="h-7 w-14 rounded-lg bg-zinc-200/70 dark:bg-white/[0.06]" />
            <div className="h-7 w-14 rounded-lg bg-zinc-200/70 dark:bg-white/[0.06]" />
            <div className="ml-auto h-7 w-16 rounded-lg bg-zinc-200/70 dark:bg-white/[0.06]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function HomeDashboardSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-3" aria-busy="true">
      <div className="aftloz-shimmer h-56 rounded-2xl border border-zinc-200/80 bg-white lg:col-span-2 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]" />
      <div className="aftloz-shimmer h-56 rounded-2xl border border-zinc-200/80 bg-white dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]" />
    </div>
  );
}

export function LeaderboardSkeleton() {
  return (
    <div className="space-y-2.5" aria-busy="true">
      {Array.from({length: 5}).map((_, i) => (
        <div
          key={i}
          className="aftloz-shimmer h-12 rounded-xl border border-zinc-200/70 bg-zinc-50 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]"
        />
      ))}
    </div>
  );
}
