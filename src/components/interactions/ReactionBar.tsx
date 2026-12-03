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
      aria-label="Reactions"
    >
      {reactions.map((item) => {
        const isPopping = poppingEmoji === item.emoji;
        const itemBursts = bursts.filter((b) => b.emoji === item.emoji);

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
            aria-label={item.count > 0 ? `${item.emoji} (${item.count})` : item.emoji}
            className={`aftloz-touch relative inline-flex min-h-[42px] min-w-[46px] items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors duration-100 active:scale-95 whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:opacity-50 ${
              isPopping ? 'aftloz-reaction-pop' : ''
            } ${
              item.reactedByMe
                ? 'aftloz-accent-soft shadow-[0_0_16px_-4px_var(--aftloz-glow)]'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:border-white/[0.18] dark:hover:bg-white/[0.05]'
            }`}
          >
            {itemBursts.map((burst) => (
              <span
                key={burst.id}
                aria-hidden="true"
                className="aftloz-float-emoji pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 text-base"
              >
                {burst.emoji}
              </span>
            ))}
            <span aria-hidden="true" className="text-base leading-none">
              {item.emoji}
            </span>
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
