import {
  AlertCircle,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {motion} from 'motion/react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import WaveSurfer from 'wavesurfer.js';
import {useAudioPlayer, type ActiveTrackMeta} from '../../context/AudioPlayerContext';
import {usePerformance} from '../../context/PerformanceContext';
import {useTheme} from '../../context/ThemeContext';
import {optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {formatAudioTime} from '../../lib/formatters';
import {apiLogger} from '../../lib/logger';
import {isSafeHttpUrl} from '../../lib/validation';
import {EqualizerBars} from '../layout/MotionPrimitives';

interface WaveformPlayerProps {
  trackId: string;
  audioUrl: string;
  initialDurationSeconds: number | null;
  trackTitle: string;
  authorName?: string;
  coverUrl?: string | null;
  coverTheme?: string | null;
  variant?: 'default' | 'compact';
}

function buildTrackWaveBars(trackId: string): number[] {
  let seed = 2166136261;
  for (let i = 0; i < trackId.length; i += 1) {
    seed ^= trackId.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return Array.from({length: 48}, (_, idx) => {
    const a = Math.sin((idx + (seed & 31)) * 0.65) * 0.34;
    const b = Math.cos(idx * 1.35 + ((seed >> 5) & 15)) * 0.24;
    const envelope = 0.38 + 0.28 * Math.sin((idx / 47) * Math.PI);
    return Math.max(20, Math.min(96, Math.round((a + b + envelope) * 78)));
  });
}

export function WaveformPlayer({
  trackId,
  audioUrl,
  initialDurationSeconds,
  trackTitle,
  authorName = 'AFTLOZ Artist',
  coverUrl = null,
  coverTheme = null,
  variant = 'default',
}: WaveformPlayerProps) {
  const {
    activeTrackId,
    isPlaying: globalIsPlaying,
    isLooping,
    currentTime: globalCurrentTime,
    duration: globalDuration,
    defaultVolume,
    setDefaultVolume,
    toggleLoop,
    updateTrackMeta,
    requestPlay,
    togglePlayPause,
    seekTo,
    getLiveCurrentTime,
  } = useAudioPlayer();
  const {isLiteMode} = usePerformance();
  const {isDarkSurface, activeThemeMeta} = useTheme();

  const isCompact = variant === 'compact';
  const waveHeight = isCompact ? 28 : 46;
  const staticWaveBars = useMemo(() => buildTrackWaveBars(trackId), [trackId]);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLSpanElement | null>(null);
  const fallbackFillRef = useRef<HTMLDivElement | null>(null);
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const isScrubbingRef = useRef(false);
  const prevNonZeroVolRef = useRef<number>(defaultVolume > 0 ? defaultVolume : 0.85);

  const [isVisible, setIsVisible] = useState(false);
  const [hasRequestedLoad, setHasRequestedLoad] = useState(false);
  const [waveformReady, setWaveformReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [localDuration, setLocalDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [audioError, setAudioError] = useState<string | null>(null);

  const safeUrl = isSafeHttpUrl(audioUrl) ? optimizeAudioStreamUrl(audioUrl) : '';
  const isActive = activeTrackId === trackId;
  const isPlaying = isActive && globalIsPlaying;
  const currentTime = isActive ? globalCurrentTime : 0;
  const effectiveDuration =
    isActive && globalDuration > 0
      ? globalDuration
      : localDuration > 0
        ? localDuration
        : initialDurationSeconds && initialDurationSeconds > 0
          ? initialDurationSeconds
          : 0;

  useEffect(() => {
    if (isActive) {
      setHasRequestedLoad(true);
    }
  }, [isActive]);

  useEffect(() => {
    if (defaultVolume > 0) {
      prevNonZeroVolRef.current = defaultVolume;
    }
  }, [defaultVolume]);

  const trackMeta = useMemo<ActiveTrackMeta>(
    () => ({
      id: trackId,
      title: trackTitle,
      author: authorName,
      mediaType: 'audio',
      audioUrl: safeUrl,
      coverUrl,
      coverTheme,
      durationSeconds: effectiveDuration > 0 ? effectiveDuration : initialDurationSeconds,
    }),
    [
      trackId,
      trackTitle,
      authorName,
      safeUrl,
      coverUrl,
      coverTheme,
      effectiveDuration,
      initialDurationSeconds,
    ],
  );

  useEffect(() => {
    if (!safeUrl) return;
    updateTrackMeta(trackId, trackMeta);
  }, [trackId, safeUrl, trackMeta, updateTrackMeta]);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const effectiveDurationRef = useRef(effectiveDuration);
  effectiveDurationRef.current = effectiveDuration;

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      {rootMargin: '250px 0px'},
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Only decode full waveform with WaveSurfer AFTER playback is requested (never eagerly on scroll),
  // and skip duplicate WaveSurfer fetch completely in Lite Mode to save RAM & bandwidth.
  useEffect(() => {
    if (isLiteMode || !hasRequestedLoad || !isVisible || !safeUrl || fallbackMode) {
      return;
    }
    const container = waveformRef.current;
    if (!container) return;

    let destroyed = false;
    const ws = WaveSurfer.create({
      container,
      url: safeUrl,
      waveColor: isDarkSurface ? '#32323A' : '#D4D4D8',
      progressColor: activeThemeMeta.accentHex,
      cursorColor: 'transparent',
      cursorWidth: 0,
      barWidth: isCompact ? 2 : 2.5,
      barGap: isCompact ? 1.5 : 2,
      barRadius: 2,
      height: waveHeight,
      interact: false,
      dragToSeek: false,
      normalize: true,
      fillParent: true,
    });

    wavesurferRef.current = ws;

    ws.on('ready', (wsDuration) => {
      if (destroyed) return;
      try {
        ws.setMuted(true);
      } catch {
        // Ignore if muted setter is unavailable
      }
      setWaveformReady(true);
      if (Number.isFinite(wsDuration) && wsDuration > 0) {
        setLocalDuration(wsDuration);
      }
      if (isActiveRef.current) {
        const live = getLiveCurrentTime(trackId);
        if (live > 0) {
          try {
            ws.setTime(live);
          } catch {
            // Ignore sync failure
          }
        }
      }
    });

    ws.on('error', (err) => {
      if (destroyed) return;
      apiLogger.warn('WaveformPlayer', 'Fallback seek bar enabled', {
        trackId,
        reason: err instanceof Error ? err.message : String(err),
      });
      setFallbackMode(true);
      setWaveformReady(false);
    });

    return () => {
      destroyed = true;
      wavesurferRef.current = null;
      ws.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLiteMode, hasRequestedLoad, isVisible, safeUrl, trackId, fallbackMode, waveHeight]);

  useEffect(() => {
    wavesurferRef.current?.setOptions({
      waveColor: isDarkSurface ? '#32323A' : '#D4D4D8',
      progressColor: activeThemeMeta.accentHex,
      cursorColor: 'transparent',
    });
  }, [isDarkSurface, activeThemeMeta.accentHex]);

  // Helper to paint live progress directly into DOM + WaveSurfer without React re-renders
  const paintProgressAtTime = (targetTime: number) => {
    const dur = effectiveDurationRef.current;
    const ratio = dur > 0 ? Math.min(1, Math.max(0, targetTime / dur)) : 0;

    if (playheadRef.current) {
      playheadRef.current.style.left = `${ratio * 100}%`;
    }
    if (fallbackFillRef.current) {
      fallbackFillRef.current.style.transform = `scaleX(${ratio})`;
    }
    if (clockRef.current) {
      clockRef.current.textContent = formatAudioTime(targetTime);
    }
    const ws = wavesurferRef.current;
    if (ws && waveformReady) {
      try {
        ws.setTime(targetTime);
      } catch {
        // Safe fallback
      }
    }
  };

  // Smooth progress rAF loop while actively playing (disabled in Lite Mode; relies on timeupdate + CSS transitions)
  useEffect(() => {
    if (!isPlaying || isLiteMode) return;
    let rafId = 0;

    const tick = () => {
      if (!isScrubbingRef.current && document.visibilityState === 'visible') {
        const live = getLiveCurrentTime(trackId);
        paintProgressAtTime(live);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, isLiteMode, trackId, waveformReady]);

  // Sync paused / seeked / inactive state immediately
  useEffect(() => {
    const targetTime = isActive ? currentTime : 0;
    paintProgressAtTime(targetTime);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, currentTime, waveformReady, effectiveDuration]);

  const handleTogglePlay = () => {
    if (!safeUrl) {
      setAudioError('Invalid audio URL.');
      return;
    }
    setAudioError(null);
    setHasRequestedLoad(true);
    if (isActive) {
      togglePlayPause();
    } else {
      requestPlay(trackId, trackMeta);
    }
  };

  const handleSeekToStart = () => {
    if (!safeUrl) return;
    setHasRequestedLoad(true);
    if (isActive) {
      seekTo(0);
    } else {
      requestPlay(trackId, trackMeta, 0);
    }
    paintProgressAtTime(0);
  };

  const seekByClientX = (clientX: number, el: HTMLDivElement | null) => {
    if (!el || effectiveDuration <= 0) return;
    setHasRequestedLoad(true);
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const target = ratio * effectiveDuration;
    paintProgressAtTime(target);
    if (isActive) {
      seekTo(target);
    } else {
      requestPlay(trackId, trackMeta, target);
    }
  };

  const handleWaveformPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (effectiveDuration <= 0) return;
    isScrubbingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    seekByClientX(e.clientX, e.currentTarget);
  };

  const handleWaveformPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    seekByClientX(e.clientX, e.currentTarget);
  };

  const handleWaveformPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    isScrubbingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleWaveformKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (effectiveDuration <= 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setHasRequestedLoad(true);
      const delta = e.key === 'ArrowRight' ? 2 : -2;
      const base = isActive ? getLiveCurrentTime(trackId) : 0;
      const next = Math.min(effectiveDuration, Math.max(0, base + delta));
      paintProgressAtTime(next);
      if (isActive) seekTo(next);
      else requestPlay(trackId, trackMeta, next);
    }
  };

  const handleVolumeChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    if (!Number.isFinite(next)) return;
    setDefaultVolume(Math.min(1, Math.max(0, next)));
  };

  const handleToggleMute = () => {
    if (defaultVolume === 0) {
      setDefaultVolume(prevNonZeroVolRef.current > 0 ? prevNonZeroVolRef.current : 0.75);
    } else {
      setDefaultVolume(0);
    }
  };

  const progressRatio =
    effectiveDuration > 0 ? Math.min(1, Math.max(0, currentTime / effectiveDuration)) : 0;

  if (!safeUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Audio source unavailable.</span>
      </div>
    );
  }

  const waveformNode = !fallbackMode && !isLiteMode ? (
    <div
      role={effectiveDuration > 0 ? 'slider' : undefined}
      tabIndex={effectiveDuration > 0 ? 0 : undefined}
      aria-label={`Seek ${trackTitle}`}
      aria-valuemin={0}
      aria-valuemax={Math.round(effectiveDuration)}
      aria-valuenow={Math.round(currentTime)}
      onKeyDown={handleWaveformKeyDown}
      onPointerDown={handleWaveformPointerDown}
      onPointerMove={handleWaveformPointerMove}
      onPointerUp={handleWaveformPointerUp}
      onPointerCancel={() => {
        isScrubbingRef.current = false;
      }}
      className={`group/wf relative w-full select-none ${
        isCompact ? 'min-h-[28px]' : 'min-h-[46px]'
      } ${effectiveDuration > 0 ? 'cursor-pointer touch-none' : 'cursor-default'}`}
    >
      {/* Subtle dark restrained skeleton bars while WaveSurfer decodes */}
      {!waveformReady ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center gap-[2px] px-0.5"
        >
          {staticWaveBars.map((heightPct, idx) => (
            <span
              key={idx}
              className="flex-1 rounded-full bg-zinc-200 dark:bg-zinc-800/80"
              style={{
                height: `${Math.max(
                  isCompact ? 6 : 10,
                  Math.round(heightPct * (isCompact ? 0.24 : 0.42)),
                )}px`,
              }}
            />
          ))}
        </div>
      ) : null}

      <div ref={waveformRef} aria-hidden="true" className="pointer-events-none w-full" />

      {/* Crisp 60fps playhead indicator */}
      {isActive && effectiveDuration > 0 ? (
        <span
          ref={playheadRef}
          aria-hidden="true"
          style={{left: `${progressRatio * 100}%`, backgroundColor: activeThemeMeta.accentHex}}
          className="pointer-events-none absolute inset-y-0.5 z-20 w-[1.5px] -translate-x-1/2 rounded-full opacity-90"
        />
      ) : null}
    </div>
  ) : (
    <div
      ref={scrubTrackRef}
      role="slider"
      tabIndex={0}
      aria-label={`Seek ${trackTitle}`}
      aria-valuemin={0}
      aria-valuemax={Math.round(effectiveDuration)}
      aria-valuenow={Math.round(currentTime)}
      onKeyDown={handleWaveformKeyDown}
      onPointerDown={handleWaveformPointerDown}
      onPointerMove={handleWaveformPointerMove}
      onPointerUp={handleWaveformPointerUp}
      onPointerCancel={() => {
        isScrubbingRef.current = false;
      }}
      className={`relative flex cursor-pointer touch-none select-none items-center gap-[2px] px-0.5 ${
        isCompact ? 'h-7' : 'h-11'
      }`}
    >
      {staticWaveBars.map((heightPct, idx) => {
        const barProgress = (idx + 0.5) / staticWaveBars.length;
        const isPlayed = isActive && progressRatio > 0 && barProgress <= progressRatio;
        return (
          <span
            key={idx}
            className={`flex-1 rounded-full transition-colors duration-150 ${
              isPlayed ? '' : 'bg-zinc-200 dark:bg-zinc-800'
            }`}
            style={{
              height: `${Math.max(
                isCompact ? 6 : 12,
                Math.round(heightPct * (isCompact ? 0.24 : 0.42)),
              )}px`,
              backgroundColor: isPlayed ? activeThemeMeta.accentHex : undefined,
            }}
          />
        );
      })}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden rounded-full bg-zinc-200/70 dark:bg-white/[0.08]">
        <div
          ref={fallbackFillRef}
          aria-hidden="true"
          style={{
            transform: `scaleX(${progressRatio})`,
            backgroundColor: activeThemeMeta.accentHex,
          }}
          className={`h-full w-full origin-left ${
            isLiteMode ? 'transition-transform duration-150 ease-linear' : ''
          }`}
        />
      </div>
      {isActive && effectiveDuration > 0 ? (
        <span
          ref={playheadRef}
          aria-hidden="true"
          style={{left: `${progressRatio * 100}%`, backgroundColor: activeThemeMeta.accentHex}}
          className={`pointer-events-none absolute inset-y-0.5 z-20 w-[1.5px] -translate-x-1/2 rounded-full ${
            isLiteMode ? 'transition-[left] duration-150 ease-linear' : ''
          }`}
        />
      ) : null}
    </div>
  );

  if (isCompact) {
    return (
      <div
        ref={wrapperRef}
        className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-1.5 transition-colors duration-150 ${
          isPlaying
            ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
            : 'border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]'
        }`}
      >
        <motion.button
          type="button"
          whileTap={{scale: 0.92}}
          onClick={handleTogglePlay}
          aria-label={isPlaying ? `Pause ${trackTitle}` : `Play ${trackTitle}`}
          style={
            isPlaying
              ? {
                  backgroundColor: activeThemeMeta.accentHex,
                  color: activeThemeMeta.accentContrastHex,
                }
              : undefined
          }
          className={`aftloz-touch flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ${
            isPlaying
              ? 'hover:brightness-105'
              : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700'
          }`}
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
          )}
        </motion.button>

        <div className="min-w-0 flex-1">{waveformNode}</div>

        <div className="flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
          <span ref={clockRef} className="text-zinc-800 dark:text-zinc-200">
            {formatAudioTime(currentTime)}
          </span>
          <span>/</span>
          <span>{formatAudioTime(effectiveDuration)}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={`rounded-xl border px-3 py-2.5 transition-colors duration-150 ${
        isPlaying
          ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
          : 'border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]'
      }`}
    >
      <div className="flex items-center gap-2.5 sm:gap-3">
        <motion.button
          type="button"
          whileTap={{scale: 0.92}}
          onClick={handleTogglePlay}
          aria-label={isPlaying ? `Pause ${trackTitle}` : `Play ${trackTitle}`}
          style={
            isPlaying
              ? {
                  backgroundColor: activeThemeMeta.accentHex,
                  color: activeThemeMeta.accentContrastHex,
                }
              : undefined
          }
          className={`aftloz-touch flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
            isPlaying
              ? 'hover:brightness-105'
              : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700'
          }`}
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </motion.button>

        <div className="min-w-0 flex-1">
          {waveformNode}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
              {isPlaying ? <EqualizerBars playing className="shrink-0" /> : null}
              <span ref={clockRef} className="text-zinc-800 dark:text-zinc-200">
                {formatAudioTime(currentTime)}
              </span>
              <span>/</span>
              <span>{formatAudioTime(effectiveDuration)}</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSeekToStart}
                aria-label={`Restart ${trackTitle} from 0:00`}
                title="Restart from 0:00"
                className="aftloz-touch flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:border-[var(--aftloz-accent-border)] hover:text-[var(--aftloz-accent)] dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:text-[var(--aftloz-accent)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={toggleLoop}
                aria-pressed={isLooping}
                aria-label={isLooping ? `Disable loop for ${trackTitle}` : `Loop ${trackTitle}`}
                title={isLooping ? 'Loop ON' : 'Loop OFF'}
                className={`aftloz-touch flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  isLooping
                    ? 'aftloz-accent-soft'
                    : 'border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <div className="group/vol relative flex items-center rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={defaultVolume === 0 ? 'Unmute track' : 'Mute track'}
                  title={defaultVolume === 0 ? 'Unmute' : 'Volume'}
                  className="flex h-7 w-7 items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                >
                  {defaultVolume === 0 ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                  ) : (
                    <Volume2 className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
                <div className="pointer-events-none absolute bottom-full right-0 z-20 translate-y-1 pb-2 opacity-0 transition-all duration-150 group-hover/vol:pointer-events-auto group-hover/vol:translate-y-0 group-hover/vol:opacity-100 group-focus-within/vol:pointer-events-auto group-focus-within/vol:translate-y-0 group-focus-within/vol:opacity-100">
                  <div className="aftloz-glass flex items-center rounded-xl border border-zinc-200/90 px-2.5 py-2 dark:border-white/[0.1]">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={defaultVolume}
                      onChange={handleVolumeChange}
                      aria-label={`Volume for ${trackTitle}`}
                      style={{accentColor: activeThemeMeta.accentHex}}
                      className="aftloz-scrub h-2 w-24 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {audioError ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-rose-500">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{audioError}</span>
        </p>
      ) : null}
    </div>
  );
}
