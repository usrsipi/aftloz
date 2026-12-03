import {
  Disc3,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {isSafeHttpUrl} from '../../lib/validation';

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
    currentTime,
    duration,
    defaultVolume,
    autoPlayNext,
    setDefaultVolume,
    setAutoPlayNext,
    seekTo,
    togglePlayPause,
    playNext,
    playPrevious,
    pauseAll,
  } = useAudioPlayer();

  if (!activeTrackId || !activeTrackMeta) return null;

  const themeOpt = getCoverThemeOption(activeTrackMeta.coverTheme);
  const safeCover = isSafeHttpUrl(activeTrackMeta.coverUrl)
    ? activeTrackMeta.coverUrl
    : null;
  const maxDuration = duration > 0 ? duration : activeTrackMeta.durationSeconds ?? 60;
  const pct = maxDuration > 0 ? Math.min(100, (currentTime / maxDuration) * 100) : 0;

  return (
    <aside
      aria-label="Persistent mini player"
      className="fixed inset-x-0 bottom-16 z-30 border-t border-zinc-200/80 bg-white/95 px-3 py-2 shadow-[0_-10px_30px_-10px_rgba(0,0,0,0.28)] backdrop-blur-xl sm:px-5 md:bottom-0 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]/95"
    >
      {/* Top interactive scrub hairline */}
      <div className="relative mx-auto mb-1.5 h-1.5 w-full max-w-6xl overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
        <div
          className="h-full rounded-full bg-[var(--aftloz-accent)] transition-[width] duration-150"
          style={{width: `${pct}%`}}
        />
        <input
          type="range"
          min={0}
          max={Math.max(1, maxDuration)}
          step={0.1}
          value={Math.min(currentTime, maxDuration)}
          onChange={(e) => seekTo(Number(e.target.value))}
          aria-label="Seek active track"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        {/* Track artwork & info */}
        <button
          type="button"
          onClick={() => onJumpToTrack?.(activeTrackId)}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 shadow-sm"
            style={
              safeCover
                ? undefined
                : {background: themeOpt.gradient, boxShadow: `0 0 14px -4px ${themeOpt.glow}`}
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
                className={`h-4 w-4 text-white/90 ${isPlaying ? 'animate-spin' : ''}`}
                style={{animationDuration: '4s'}}
                aria-hidden="true"
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
              {activeTrackMeta.title}
            </p>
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
            className="hidden min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 sm:flex dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <SkipBack className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="aftloz-accent-bg flex h-9 w-9 items-center justify-center rounded-full shadow-md transition-transform hover:scale-105 active:scale-95"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="ml-0.5 h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={playNext}
            aria-label="Next demo"
            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Radio Auto-Play & Volume */}
        <div className="hidden items-center gap-2 sm:flex">
          <button
            type="button"
            onClick={() => setAutoPlayNext(!autoPlayNext)}
            aria-pressed={autoPlayNext}
            title="Auto-Play Radio Mode"
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
              autoPlayNext
                ? 'aftloz-accent-soft'
                : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:bg-white/[0.05]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Radio</span>
          </button>

          <div className="group flex items-center gap-1.5 rounded-lg border border-zinc-200/80 px-2 py-1 dark:border-white/[0.08]">
            <Volume2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={defaultVolume}
              onChange={(e) => setDefaultVolume(Number(e.target.value))}
              aria-label="Master player volume"
              className="aftloz-scrub w-0 opacity-0 transition-all duration-200 group-hover:w-16 group-hover:opacity-100 focus:w-16 focus:opacity-100"
            />
          </div>

          <button
            type="button"
            onClick={pauseAll}
            aria-label="Close mini player"
            className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Mobile close button */}
        <button
          type="button"
          onClick={pauseAll}
          aria-label="Stop playback"
          className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-900 sm:hidden dark:hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
