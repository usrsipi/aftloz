import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {useState} from 'react';
import type {ReactionCount, ReactionEmoji} from '../types/database';

interface ReactionBarProps {
  reactions: ReactionCount[];
  onToggleReaction: (emoji: ReactionEmoji) => Promise<void>;
}

interface BurstState {
  emoji: ReactionEmoji;
  key: number;
}

const BURST_OFFSETS = [
  {x: -10, y: -24, rotate: -16},
  {x: 0, y: -32, rotate: 4},
  {x: 11, y: -22, rotate: 18},
];

export function ReactionBar({reactions, onToggleReaction}: ReactionBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const [togglingEmoji, setTogglingEmoji] = useState<ReactionEmoji | null>(null);
  const [burst, setBurst] = useState<BurstState | null>(null);

  const handleClick = async (item: ReactionCount) => {
    if (togglingEmoji) return;

    if (!item.reactedByMe && !prefersReducedMotion) {
      setBurst({emoji: item.emoji, key: Date.now()});
    }

    setTogglingEmoji(item.emoji);
    try {
      await onToggleReaction(item.emoji);
    } finally {
      setTogglingEmoji(null);
    }
  };

  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label="Reactions"
    >
      {reactions.map((item) => {
        const isBursting = burst?.emoji === item.emoji;

        return (
          <motion.button
            key={item.emoji}
            type="button"
            onClick={() => handleClick(item)}
            disabled={togglingEmoji === item.emoji}
            aria-pressed={item.reactedByMe}
            aria-label={`${item.emoji} (${item.count})`}
            whileTap={prefersReducedMotion ? undefined : {scale: 0.92}}
            animate={
              !prefersReducedMotion && isBursting
                ? {scale: [1, 1.14, 0.96, 1]}
                : {scale: 1}
            }
            transition={{duration: 0.26, ease: [0.16, 1, 0.3, 1]}}
            className={`relative inline-flex min-h-[44px] min-w-[58px] items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 ${
              item.reactedByMe
                ? 'border-teal-500/65 bg-teal-500/15 text-teal-700 shadow-sm shadow-teal-500/15 dark:text-teal-300'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0D1015] dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/70'
            }`}
          >
            {/* Floating emoji burst particles */}
            <AnimatePresence>
              {isBursting && !prefersReducedMotion ? (
                <span
                  key={burst?.key}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-2 z-20 -translate-x-1/2"
                >
                  {BURST_OFFSETS.map((offset, idx) => (
                    <motion.span
                      key={idx}
                      initial={{opacity: 1, x: 0, y: 0, scale: 0.65, rotate: 0}}
                      animate={{
                        opacity: 0,
                        x: offset.x,
                        y: offset.y,
                        scale: 1.05,
                        rotate: offset.rotate,
                      }}
                      exit={{opacity: 0}}
                      transition={{duration: 0.5, ease: 'easeOut'}}
                      onAnimationComplete={() => {
                        if (idx === BURST_OFFSETS.length - 1) {
                          setBurst((curr) =>
                            curr?.key === burst?.key ? null : curr,
                          );
                        }
                      }}
                      className="absolute text-sm leading-none"
                    >
                      {item.emoji}
                    </motion.span>
                  ))}
                </span>
              ) : null}
            </AnimatePresence>

            <motion.span
              aria-hidden="true"
              animate={
                !prefersReducedMotion && isBursting
                  ? {scale: [1, 1.38, 1], rotate: [0, -12, 8, 0]}
                  : {scale: 1, rotate: 0}
              }
              transition={{duration: 0.3}}
              className="text-base leading-none"
            >
              {item.emoji}
            </motion.span>

            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={item.count}
                initial={prefersReducedMotion ? false : {y: -5, opacity: 0}}
                animate={{y: 0, opacity: 1}}
                exit={prefersReducedMotion ? undefined : {y: 5, opacity: 0}}
                transition={{duration: 0.15}}
                className="font-mono text-xs font-bold tabular-nums opacity-90"
              >
                {item.count}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        );
      })}
    </div>
  );
}
