import {ThumbsDown, ThumbsUp} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {ReactionCount, ReactionEmoji} from '../../types/database';

interface ReactionBarProps {
  reactions: ReactionCount[];
  disabled?: boolean;
  compact?: boolean;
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
  compact = false,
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
      className="flex flex-wrap items-center gap-1"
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
          ? 'border-[#8BA695]/40 bg-[#8BA695]/14 text-[#4C6B57] dark:text-[#A9C2B2]'
          : 'border-[#B87A70]/40 bg-[#B87A70]/14 text-[#8C5249] dark:text-[#D19E95]';

        const inactiveStyle =
          'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:border-white/[0.15] dark:hover:bg-white/[0.05] dark:hover:text-zinc-100';

        const sizeClass = compact
          ? 'min-h-[30px] min-w-[32px] gap-1 rounded-lg px-2 text-[11px]'
          : 'min-h-[38px] min-w-[42px] gap-1.5 rounded-xl px-3 text-xs';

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
            className={`aftloz-touch relative inline-flex shrink-0 items-center justify-center whitespace-nowrap border font-semibold transition-all duration-150 active:scale-90 disabled:cursor-not-allowed disabled:opacity-50 ${sizeClass} ${
              isPopping ? 'aftloz-reaction-pop' : ''
            } ${item.reactedByMe ? activeStyle : inactiveStyle}`}
          >
            {itemBursts.map((burst) => (
              <span
                key={burst.id}
                aria-hidden="true"
                className={`aftloz-float-emoji pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 text-[11px] font-bold ${
                  isLike
                    ? 'text-[#5F7C6A] dark:text-[#A9C2B2]'
                    : 'text-[#9E5F55] dark:text-[#D19E95]'
                }`}
              >
                {isLike ? '+1' : '-1'}
              </span>
            ))}
            <Icon className={compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} aria-hidden="true" />
            {item.count > 0 ? (
              <span className="font-mono text-[11px] font-semibold tabular-nums opacity-95">
                {item.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
