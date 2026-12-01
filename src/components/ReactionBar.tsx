import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {useState} from 'react';
import {REACTION_CONFIG, type ReactionCount, type ReactionEmoji} from '../types/database';

interface ReactionBarProps {
  reactions: ReactionCount[];
  onToggleReaction: (emoji: ReactionEmoji) => Promise<void>;
}

interface BurstState {
  emoji: ReactionEmoji;
  key: number;
}

const BURST_OFFSETS = [
  {x: -12, y: -26, rotate: -18},
  {x: 0, y: -34, rotate: 4},
  {x: 13, y: -24, rotate: 20},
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
      className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center"
      role="group"
      aria-label="Demo reactions"
    >
      {reactions.map((item) => {
        const meta = REACTION_CONFIG.find((c) => c.emoji === item.emoji);
        const tooltip = meta?.tooltip ?? item.label;
        const isBursting = burst?.emoji === item.emoji;

        return (
          <motion.button
            key={item.emoji}
            type="button"
            onClick={() => handleClick(item)}
            disabled={togglingEmoji === item.emoji}
            title={tooltip}
            aria-pressed={item.reactedByMe}
            aria-label={`${tooltip}: ${item.count} reactions`}
            whileTap={prefersReducedMotion ? undefined : {scale: 0.93}}
            animate={
              !prefersReducedMotion && isBursting
                ? {scale: [1, 1.12, 0.97, 1]}
                : {scale: 1}
            }
            transition={{duration: 0.28, ease: [0.16, 1, 0.3, 1]}}
            className={`relative flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 sm:justify-start ${
              item.reactedByMe
                ? 'border-teal-500/60 bg-teal-500/15 text-teal-700 shadow-sm shadow-teal-500/15 dark:text-teal-300'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0E1116] dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/70'
            }`}
          >
            {/* Floating emoji burst particles on positive press */}
            <AnimatePresence>
              {isBursting && !prefersReducedMotion ? (
                <span
                  key={burst?.key}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-2 z-20"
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
                      transition={{duration: 0.52, ease: 'easeOut'}}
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

            <span className="flex items-center gap-1.5">
              <motion.span
                aria-hidden="true"
                animate={
                  !prefersReducedMotion && isBursting
                    ? {scale: [1, 1.35, 1], rotate: [0, -12, 8, 0]}
                    : {scale: 1, rotate: 0}
                }
                transition={{duration: 0.32}}
                className="text-sm leading-none"
              >
                {item.emoji}
              </motion.span>
              <span>{item.label}</span>
            </span>

            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={item.count}
                initial={prefersReducedMotion ? false : {y: -6, opacity: 0}}
                animate={{y: 0, opacity: 1}}
                exit={prefersReducedMotion ? undefined : {y: 6, opacity: 0}}
                transition={{duration: 0.16}}
                className="font-mono text-[11px] tabular-nums opacity-85"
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
