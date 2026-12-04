import {
  Disc3,
  Pause,
  Play,
  Radio,
  Repeat,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useRef, type PointerEvent as ReactPointerEvent} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {isSafeHttpUrl} from '../../lib/validation';
import {EqualizerBars} from './MotionPrimitives';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function MiniPlayerBar({onJumpToTrack}: {onJumpToTrack?: (trackId: string) => void}) {
  const {
    activeTrackId,
    activeTrackMeta,
    isPlaying,
    isLooping,
    currentTime,
    duration,
    defaultVolume,
    autoPlayNext,
    setDefaultVolume,
    setAutoPlayNext,
    toggleLoop,
    seekTo,
    togglePlayPause,
    playNext,
    playPrevious,
    pauseAll,
  } = useAudioPlayer();

  const scrubbingRef = useRef(false);

  const themeOpt = getCoverThemeOption(activeTrackMeta?.coverTheme);
  const safeCover = isSafeHttpUrl(activeTrackMeta?.coverUrl)
    ? activeTrackMeta?.coverUrl ?? null
    : null;
  const maxDuration = duration > 0 ? duration : activeTrackMeta?.durationSeconds ?? 60;
  const pct = maxDuration > 0 ? Math.min(100, (currentTime / maxDuration) * 100) : 0;

  const scrubFromPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || maxDuration <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    seekTo(ratio * maxDuration);
  };

  return (
    <AnimatePresence>
      {activeTrackId && activeTrackMeta ? (
        <motion.div
          key="mini-player-dock"
          initial={{opacity: 0, y: 28, scale: 0.97}}
          animate={{opacity: 1, y: 0, scale: 1}}
          exit={{opacity: 0, y: 24, scale: 0.97}}
          transition={{type: 'spring', stiffness: 360, damping: 30}}
          className="pointer-events-none fixed inset-x-0 bottom-[4.5rem] z-30 px-3 sm:px-6 md:bottom-4"
        >
          <aside
            aria-label="Persistent mini player"
            className="aftloz-glass pointer-events-auto mx-auto max-w-4xl rounded-2xl border border-zinc-200/80 bg-white/88 px-3.5 py-2.5 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)]/88"
          >
            {/* Interactive clickable & scrubbable horizontal timeline */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="Seek active track"
              aria-valuemin={0}
              aria-valuemax={Math.round(maxDuration)}
              aria-valuenow={Math.round(currentTime)}
              onKeyDown={(e) => {
                if (maxDuration <= 0) return;
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const delta = e.key === 'ArrowRight' ? 2 : -2;
                  seekTo(Math.min(maxDuration, Math.max(0, currentTime + delta)));
                }
              }}
              onPointerDown={(e) => {
                scrubbingRef.current = true;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                scrubFromPointer(e);
              }}
              onPointerMove={(e) => {
                if (!scrubbingRef.current) return;
                scrubFromPointer(e);
              }}
              onPointerUp={(e) => {
                scrubbingRef.current = false;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
              }}
              onPointerCancel={() => {
                scrubbingRef.current = false;
              }}
              className="group/scrub relative mb-2 flex h-4 w-full cursor-pointer touch-none select-none items-center"
            >
              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/90 transition-[height] duration-150 group-hover/scrub:h-2 dark:bg-white/[0.12]">
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: 'var(--aftloz-accent)',
                  }}
                />
              </div>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 scale-75 rounded-full border-2 border-white shadow-[0_0_10px_var(--aftloz-glow)] transition-transform duration-150 group-hover/scrub:scale-100 dark:border-[#0B0A0E]"
                style={{
                  left: `${pct}%`,
                  backgroundColor: 'var(--aftloz-accent)',
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              {/* Track artwork & info */}
              <button
                type="button"
                onClick={() => onJumpToTrack?.(activeTrackId)}
                className="group flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <div
                  className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 shadow-sm transition-transform duration-150 group-hover:scale-105"
                  style={
                    safeCover
                      ? undefined
                      : {background: themeOpt.gradient, boxShadow: `0 0 18px -4px ${themeOpt.glow}`}
                  }
                >
                  {safeCover ? (
                    <img
                      src={safeCover}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Disc3
                      className={`h-4 w-4 text-white/95 ${isPlaying ? 'animate-spin' : ''}`}
                      style={{animationDuration: '4s'}}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-xs font-extrabold text-zinc-900 transition-colors group-hover:text-[var(--aftloz-accent)] dark:text-white">
                      {activeTrackMeta.title}
                    </p>
                    <EqualizerBars playing={isPlaying} className="shrink-0" />
                  </div>
                  <p className="truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                    {activeTrackMeta.author} · {formatClock(currentTime)} / {formatClock(maxDuration)}
                  </p>
                </div>
              </button>

              {/* Playback Controls */}
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={playPrevious}
                  aria-label="Previous demo"
                  className="hidden min-h-[34px] min-w-[34px] items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 sm:flex dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <SkipBack className="h-4 w-4" aria-hidden="true" />
                </button>

                <motion.button
                  type="button"
                  whileTap={{scale: 0.92}}
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="aftloz-accent-bg flex h-9 w-9 items-center justify-center rounded-full shadow-[0_6px_18px_-4px_var(--aftloz-glow)] transition-transform hover:scale-105"
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
                  )}
                </motion.button>

                <button
                  type="button"
                  onClick={playNext}
                  aria-label="Next demo"
                  className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <SkipForward className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Repeat Loop, Radio Auto-Play & Volume */}
              <div className="hidden items-center gap-2 sm:flex">
                <button
                  type="button"
                  onClick={toggleLoop}
                  aria-pressed={isLooping}
                  aria-label={isLooping ? 'Disable loop' : 'Loop track'}
                  title={isLooping ? 'Loop ON' : 'Loop OFF'}
                  className={`flex min-h-[32px] min-w-[32px] items-center justify-center rounded-xl border transition-colors ${
                    isLooping
                      ? 'aftloz-accent-soft'
                      : 'border-zinc-200/80 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setAutoPlayNext(!autoPlayNext)}
                  aria-pressed={autoPlayNext}
                  title="Auto-Play Radio Mode"
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition-colors ${
                    autoPlayNext
                      ? 'aftloz-accent-soft'
                      : 'border-zinc-200/80 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Radio</span>
                </button>

                <div className="group/mini-vol relative flex items-center">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-200/80 text-zinc-400 transition-colors group-hover/mini-vol:border-[var(--aftloz-accent-border)] group-hover/mini-vol:text-[var(--aftloz-accent)] dark:border-white/[0.08]">
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  <div className="pointer-events-none absolute bottom-full right-0 pb-2 opacity-0 translate-y-1 transition-all duration-150 group-hover/mini-vol:pointer-events-auto group-hover/mini-vol:translate-y-0 group-hover/mini-vol:opacity-100 group-focus-within/mini-vol:pointer-events-auto group-focus-within/mini-vol:translate-y-0 group-focus-within/mini-vol:opacity-100">
                    <div className="flex items-center rounded-xl border border-zinc-200/90 bg-white/95 px-2.5 py-2 shadow-xl backdrop-blur-md dark:border-white/[0.12] dark:bg-[#100F14]/95">
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={defaultVolume}
                        onChange={(e) => setDefaultVolume(Number(e.target.value))}
                        aria-label="Master player volume"
                        className="aftloz-scrub h-2 w-24 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={pauseAll}
                  aria-label="Close mini player"
                  className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Mobile close button */}
              <button
                type="button"
                onClick={pauseAll}
                aria-label="Stop playback"
                className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-900 sm:hidden dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </aside>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
