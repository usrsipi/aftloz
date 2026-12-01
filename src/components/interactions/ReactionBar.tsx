import {useState} from 'react';
import type {ReactionCount, ReactionEmoji} from '../../types/database';

interface ReactionBarProps {
  reactions: ReactionCount[];
  onToggleReaction: (emoji: ReactionEmoji) => Promise<void> | void;
}

export function ReactionBar({reactions, onToggleReaction}: ReactionBarProps) {
  const [poppingEmoji, setPoppingEmoji] = useState<ReactionEmoji | null>(null);

  const handleTap = (item: ReactionCount) => {
    setPoppingEmoji(item.emoji);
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

        return (
          <button
            key={item.emoji}
            type="button"
            onClick={() => handleTap(item)}
            onAnimationEnd={() => {
              if (isPopping) setPoppingEmoji(null);
            }}
            aria-pressed={item.reactedByMe}
            aria-label={`${item.emoji} (${item.count})`}
            className={`aftloz-touch relative inline-flex min-h-[44px] min-w-[58px] items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors duration-100 active:scale-95 whitespace-nowrap shrink-0 ${
              isPopping ? 'aftloz-reaction-pop' : ''
            } ${
              item.reactedByMe
                ? 'border-[#00F0FF]/70 bg-[#00F0FF]/14 text-cyan-700 shadow-[0_0_16px_-4px_rgba(0,240,255,0.45)] dark:text-[#00F0FF]'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/70'
            }`}
          >
            <span aria-hidden="true" className="text-base leading-none">
              {item.emoji}
            </span>
            <span className="font-mono text-xs font-bold tabular-nums opacity-90">
              {item.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
