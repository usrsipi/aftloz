import {motion, useReducedMotion} from 'motion/react';
import {AftlozLogo} from './AftlozLogo';

const BASS_BAR_HEIGHTS = [
  18, 34, 24, 46, 30, 54, 38, 22, 48, 32, 42, 20, 36, 26,
];

export function BassLoaderScreen() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#090a0f] px-4 text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(0,240,255,0.16),transparent_55%),radial-gradient(circle_at_50%_60%,rgba(255,184,0,0.08),transparent_60%)]"
      />

      <motion.div
        initial={prefersReducedMotion ? false : {opacity: 0, scale: 0.92, y: 8}}
        animate={{opacity: 1, scale: 1, y: 0}}
        transition={{duration: 0.45, ease: [0.16, 1, 0.3, 1]}}
        className="relative z-10 flex flex-col items-center"
      >
        <div className="flex h-24 w-24 items-center justify-center rounded-3xl border border-white/10 bg-[#11141c] text-white shadow-[0_0_48px_-8px_rgba(0,240,255,0.45)]">
          <AftlozLogo size="lg" />
        </div>

        <h1 className="mt-5 font-display text-3xl font-extrabold tracking-wider text-white">
          AFTLOZ
        </h1>
        <p className="mt-1 text-xs font-medium tracking-wide text-zinc-400">
          All For The Love Of Zounds
        </p>

        {/* Reactive bass-line visualizer bars */}
        <div
          aria-hidden="true"
          className="mt-7 flex h-14 items-end gap-1.5"
        >
          {BASS_BAR_HEIGHTS.map((height, idx) => (
            <span
              key={idx}
              className="aftloz-bass-bar w-1.5 rounded-full bg-gradient-to-t from-[#00F0FF] via-[#00F0FF] to-[#FFB800]"
              style={{
                height: `${height}px`,
                animationDelay: `${(idx % 7) * 0.11}s`,
                animationDuration: `${0.7 + (idx % 4) * 0.14}s`,
              }}
            />
          ))}
        </div>
      </motion.div>
    </div>
  );
}
