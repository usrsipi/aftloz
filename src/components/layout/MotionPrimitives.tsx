import {motion, useReducedMotion} from 'motion/react';
import {usePerformance} from '../../context/PerformanceContext';

export function EqualizerBars({
  playing = false,
  className = '',
  barClassName = 'w-[2.5px] rounded-full bg-[var(--aftloz-accent)]',
}: {
  playing?: boolean;
  className?: string;
  barClassName?: string;
}) {
  const reduced = useReducedMotion();
  const {isLiteMode} = usePerformance();

  if (!playing) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-3.5 items-end gap-[2px] opacity-40 ${className}`}
      >
        <span className={`h-[35%] ${barClassName}`} />
        <span className={`h-[65%] ${barClassName}`} />
        <span className={`h-[45%] ${barClassName}`} />
      </span>
    );
  }

  if (isLiteMode || reduced) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-3.5 items-end gap-[2px] ${className}`}
      >
        <span className={`h-[70%] ${barClassName}`} />
        <span className={`h-[100%] ${barClassName}`} />
        <span className={`h-[60%] ${barClassName}`} />
        <span className={`h-[85%] ${barClassName}`} />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-3.5 items-end gap-[2px] ${className}`}
    >
      {[
        {h: '90%', delay: '0ms', dur: '680ms'},
        {h: '100%', delay: '160ms', dur: '540ms'},
        {h: '75%', delay: '90ms', dur: '760ms'},
        {h: '95%', delay: '240ms', dur: '610ms'},
      ].map((bar, idx) => (
        <span
          key={idx}
          className={`aftloz-eq-bar ${barClassName}`}
          style={{
            height: bar.h,
            animationDelay: bar.delay,
            animationDuration: bar.dur,
          }}
        />
      ))}
    </span>
  );
}

export function SlidingTabPill({
  layoutId,
  className = '',
}: {
  layoutId: string;
  className?: string;
}) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={{type: 'spring', stiffness: 440, damping: 34, mass: 0.8}}
      className={`pointer-events-none absolute inset-0 rounded-lg ${className}`}
    />
  );
}

export const MOTION_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 30,
  mass: 0.85,
};

export const MOTION_EASE = [0.22, 1, 0.36, 1] as const;
