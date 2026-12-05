import {motion, useReducedMotion} from 'motion/react';
import {AftlozLogo} from './AftlozLogo';

export function BassLoaderScreen() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[var(--aftloz-bg,#09090B)] px-4 text-zinc-900 dark:text-white">
      <motion.div
        initial={prefersReducedMotion ? false : {opacity: 0, scale: 0.96, y: 6}}
        animate={{opacity: 1, scale: 1, y: 0}}
        transition={{duration: 0.38, ease: [0.16, 1, 0.3, 1]}}
        className="relative z-10 flex flex-col items-center"
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-zinc-200/80 bg-[var(--aftloz-surface,#111114)] text-zinc-900 shadow-sm dark:border-white/[0.08] dark:text-white">
          <AftlozLogo size="md" />
        </div>

        <h1 className="mt-4 font-display text-xl font-bold tracking-[0.18em] text-zinc-900 dark:text-zinc-100">
          AFTLOZ
        </h1>

        <div
          aria-hidden="true"
          className="mt-5 h-[2px] w-32 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.08]"
        >
          <div className="aftloz-studio-sweep h-full w-1/2 rounded-full bg-[var(--aftloz-accent,#E5A93C)]" />
        </div>
      </motion.div>
    </div>
  );
}
