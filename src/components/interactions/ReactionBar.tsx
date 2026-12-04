import {ThumbsDown, ThumbsUp} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {ReactionCount, ReactionEmoji} from '../../types/database';

interface ReactionBarProps {
  reactions: ReactionCount[];
  disabled?: boolean;
  onToggleReaction: (emoji: ReactionEmoji) => Promise<void> | void;
}

interface FloatingBurst {
  id: number;
  emoji: ReactionEmoji;
}

const DISPLAY_ORDER: ReadonlyArray<ReactionEmoji> = ['like', 'dislike'];

export function ReactionBar({
  reactions,
  disabled = false,
  onToggleReaction,
}: ReactionBarProps) {
  const [poppingEmoji, setPoppingEmoji] = useState<ReactionEmoji | null>(null);
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);
  const burstSeqRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const orderedItems: ReactionCount[] = DISPLAY_ORDER.map((type) => {
    const found = reactions.find((r) => r.emoji === type);
    return found ?? {emoji: type, count: 0, reactedByMe: false};
  });

  const handleTap = (item: ReactionCount) => {
    if (disabled) return;
    setPoppingEmoji(item.emoji);
    if (!item.reactedByMe) {
      const id = ++burstSeqRef.current;
      setBursts((prev) => [...prev.slice(-6), {id, emoji: item.emoji}]);
      const t = window.setTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== id));
      }, 720);
      timersRef.current.push(t);
    }
    void onToggleReaction(item.emoji);
  };

  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label="Track rating"
    >
      {orderedItems.map((item) => {
        const isLike = item.emoji === 'like';
        const isPopping = poppingEmoji === item.emoji;
        const itemBursts = bursts.filter((b) => b.emoji === item.emoji);
        const Icon = isLike ? ThumbsUp : ThumbsDown;
        const label = isLike ? 'Like' : 'Dislike';

        const activeStyle = isLike
          ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-700 shadow-[0_0_16px_-6px_rgba(16,185,129,0.45)] dark:text-emerald-300'
          : 'border-rose-500/50 bg-rose-500/12 text-rose-700 shadow-[0_0_16px_-6px_rgba(244,63,94,0.4)] dark:text-rose-300';

        const inactiveStyle =
          'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:bg-white/[0.05] dark:hover:text-white';

        return (
          <button
            key={item.emoji}
            type="button"
            disabled={disabled}
            onClick={() => handleTap(item)}
            onAnimationEnd={() => {
              if (isPopping) setPoppingEmoji(null);
            }}
            aria-pressed={item.reactedByMe}
            aria-label={item.count > 0 ? `${label} (${item.count})` : label}
            className={`aftloz-touch relative inline-flex min-h-[40px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all duration-150 active:scale-90 whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:opacity-50 ${
              isPopping ? 'aftloz-reaction-pop' : ''
            } ${item.reactedByMe ? activeStyle : inactiveStyle}`}
          >
            {itemBursts.map((burst) => (
              <span
                key={burst.id}
                aria-hidden="true"
                className={`aftloz-float-emoji pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 text-xs font-extrabold ${
                  isLike
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : 'text-rose-600 dark:text-rose-300'
                }`}
              >
                {isLike ? '+1' : '-1'}
              </span>
            ))}
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {item.count > 0 ? (
              <span className="font-mono text-xs font-bold tabular-nums opacity-95">
                {item.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
