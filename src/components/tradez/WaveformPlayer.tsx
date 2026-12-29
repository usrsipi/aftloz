import {AlertCircle, Pause, Play, ZoomIn, ZoomOut} from 'lucide-react';
import {motion} from 'motion/react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {useAudioPlayer, type ActiveTrackMeta} from '../../context/AudioPlayerContext';
import {useTheme} from '../../context/ThemeContext';
import {optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {formatAudioTime} from '../../lib/formatters';
import {isSafeHttpUrl} from '../../lib/validation';
import {
  buildPlaceholderBars,
  extractWaveformPeaksFromUrl,
  getCachedWaveformPeaks,
  sanitizeWaveformPeaks,
  setCachedWaveformPeaks,
} from '../../lib/waveformPeaks';
import {EqualizerBars} from '../layout/MotionPrimitives';

// Lightweight global queue so legacy tracks without DB waveform_peaks decode real
// peaks once when scrolled into view, cached in localStorage without starving scroll/CPU.
const MAX_CONCURRENT_DECODES = 2;
let activeDecodeCount = 0;
const pendingDecodeQueue: Array<() => void> = [];
const inFlightUrlDecodes = new Map<string, Promise<number[] | null>>();

function enqueuePeakDecode(url: string): Promise<number[] | null> {
  const existing = inFlightUrlDecodes.get(url);
  if (existing) return existing;

  const promise = new Promise<number[] | null>((resolve) => {
    const start = () => {
      activeDecodeCount += 1;
      void extractWaveformPeaksFromUrl(url)
        .catch(() => null)
        .then((peaks) => {
          resolve(peaks);
        })
        .finally(() => {
          activeDecodeCount = Math.max(0, activeDecodeCount - 1);
          inFlightUrlDecodes.delete(url);
          const next = pendingDecodeQueue.shift();
          if (next) next();
        });
    };

    if (activeDecodeCount < MAX_CONCURRENT_DECODES) {
      start();
    } else {
      pendingDecodeQueue.push(start);
    }
  });

  inFlightUrlDecodes.set(url, promise);
  return promise;
}

interface WaveformPlayerProps {
  trackId: string;
  audioUrl: string;
  initialDurationSeconds: number | null;
  trackTitle: string;
  authorName?: string;
  coverUrl?: string | null;
  coverTheme?: string | null;
  waveformPeaks?: number[] | null;
  variant?: 'default' | 'compact';
}

export function WaveformPlayer({
  trackId,
  audioUrl,
  initialDurationSeconds,
  trackTitle,
  authorName = 'AFTLOZ Artist',
  coverUrl = null,
  coverTheme = null,
  waveformPeaks = null,
  variant = 'default',
}: WaveformPlayerProps) {
  const {
    activeTrackId,
    isPlaying: globalIsPlaying,
    currentTime: globalCurrentTime,
    duration: globalDuration,
    updateTrackMeta,
    requestPlay,
    togglePlayPause,
    seekTo,
    getLiveCurrentTime,
  } = useAudioPlayer();
  const {activeThemeMeta} = useTheme();

  const isCompact = variant === 'compact';

  const rootRef = useRef<HTMLDivElement | null>(null);
  const progressLayerRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLSpanElement | null>(null);
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const isScrubbingRef = useRef(false);
  const lazyDecodeAttemptedRef = useRef(false);

  const safeUrl = isSafeHttpUrl(audioUrl) ? optimizeAudioStreamUrl(audioUrl) : '';
  const isActive = activeTrackId === trackId;
  const isPlaying = isActive && globalIsPlaying;

  // Priority: DB pre-computed peaks -> localStorage cache -> lazy one-time decode on play -> calm silhouette
  const dbPeaks = useMemo(() => sanitizeWaveformPeaks(waveformPeaks), [waveformPeaks]);
  const [cachedOrDecodedPeaks, setCachedOrDecodedPeaks] = useState<number[] | null>(() => {
    if (dbPeaks) return null;
    return getCachedWaveformPeaks(trackId);
  });

  useEffect(() => {
    if (dbPeaks) {
      setCachedOrDecodedPeaks(null);
      return;
    }
    const cached = getCachedWaveformPeaks(trackId);
    if (cached) setCachedOrDecodedPeaks(cached);
  }, [trackId, dbPeaks]);

  const bars = useMemo(() => {
    if (dbPeaks) return dbPeaks;
    if (cachedOrDecodedPeaks) return cachedOrDecodedPeaks;
    return buildPlaceholderBars(trackId);
  }, [dbPeaks, cachedOrDecodedPeaks, trackId]);

  const [audioError, setAudioError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<1 | 2 | 3 | 4>(1);

  useEffect(() => {
    setZoom(1);
  }, [trackId]);

  const effectiveDuration =
    isActive && globalDuration > 0
      ? globalDuration
      : initialDurationSeconds && initialDurationSeconds > 0
        ? initialDurationSeconds
        : 0;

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

  const effectiveDurationRef = useRef(effectiveDuration);
  effectiveDurationRef.current = effectiveDuration;

  // Decode real peaks once via throttled queue (DB peaks -> localStorage -> real decode)
  const triggerLazyDecodeIfNeeded = () => {
    if (dbPeaks || cachedOrDecodedPeaks || lazyDecodeAttemptedRef.current || !safeUrl) {
      return;
    }
    lazyDecodeAttemptedRef.current = true;
    void enqueuePeakDecode(safeUrl).then((extracted) => {
      if (!extracted) return;
      setCachedWaveformPeaks(trackId, extracted);
      setCachedOrDecodedPeaks(extracted);
    });
  };

  useEffect(() => {
    if (isActive) {
      triggerLazyDecodeIfNeeded();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  // Proactively decode legacy tracks once scrolled near the viewport
  useEffect(() => {
    if (dbPeaks || cachedOrDecodedPeaks || !safeUrl || lazyDecodeAttemptedRef.current) {
      return;
    }
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      triggerLazyDecodeIfNeeded();
      return;
    }

    let idleHandle: number | null = null;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: {timeout: number}) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          obs.disconnect();
          const run = () => triggerLazyDecodeIfNeeded();
          if (typeof win.requestIdleCallback === 'function') {
            idleHandle = win.requestIdleCallback(run, {timeout: 1200});
          } else {
            idleHandle = win.setTimeout(run, 150);
          }
        }
      },
      {rootMargin: '200px 0px'},
    );
    obs.observe(el);

    return () => {
      obs.disconnect();
      if (idleHandle !== null) {
        if (typeof win.cancelIdleCallback === 'function') {
          win.cancelIdleCallback(idleHandle);
        } else {
          win.clearTimeout(idleHandle);
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, safeUrl, dbPeaks, cachedOrDecodedPeaks]);

  // Direct DOM paint — zero React setState per animation frame
  const paintProgressAtTime = (targetTime: number) => {
    const dur = effectiveDurationRef.current;
    const ratio = dur > 0 ? Math.min(1, Math.max(0, targetTime / dur)) : 0;
    const pct = ratio * 100;

    if (progressLayerRef.current) {
      progressLayerRef.current.style.clipPath = `inset(0 ${Math.max(0, 100 - pct)}% 0 0)`;
    }
    if (playheadRef.current) {
      playheadRef.current.style.left = `${pct}%`;
    }
    if (clockRef.current) {
      clockRef.current.textContent = formatAudioTime(targetTime);
    }
  };

  // Single 60fps requestAnimationFrame loop only while actively playing
  useEffect(() => {
    if (!isPlaying) return;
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
  }, [isPlaying, trackId, getLiveCurrentTime]);

  useEffect(() => {
    const targetTime = isActive ? globalCurrentTime : 0;
    paintProgressAtTime(targetTime);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, globalCurrentTime, effectiveDuration]);

  const handleTogglePlay = () => {
    if (!safeUrl) {
      setAudioError('Invalid audio URL.');
      return;
    }
    setAudioError(null);
    triggerLazyDecodeIfNeeded();
    if (isActive) {
      togglePlayPause();
    } else {
      requestPlay(trackId, trackMeta);
    }
  };

  const seekByClientX = (clientX: number, el: HTMLDivElement | null) => {
    if (!el || effectiveDuration <= 0) return;
    triggerLazyDecodeIfNeeded();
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
      triggerLazyDecodeIfNeeded();
      const delta = e.key === 'ArrowRight' ? 2 : -2;
      const base = isActive ? getLiveCurrentTime(trackId) : 0;
      const next = Math.min(effectiveDuration, Math.max(0, base + delta));
      paintProgressAtTime(next);
      if (isActive) seekTo(next);
      else requestPlay(trackId, trackMeta, next);
    }
  };

  const currentTime = isActive ? globalCurrentTime : 0;
  const initialPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  if (!safeUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-[#B87A70]/30 bg-[#B87A70]/10 px-3 py-2 text-xs text-[#8C5249] dark:text-[#D19E95]">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Audio source unavailable.</span>
      </div>
    );
  }

  const svgHeight = isCompact ? 28 : 44;
  const vbWidth = Math.max(1, bars.length * 3 - 1);
  const maxBarH = isCompact ? 24 : 38;
  const minBarH = isCompact ? 3 : 4;

  const renderSvgBars = (fill: string) => (
    <svg
      viewBox={`0 0 ${vbWidth} ${svgHeight}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="block h-full w-full"
    >
      {bars.map((peak, idx) => {
        const h = Math.max(minBarH, Math.round((peak / 100) * maxBarH));
        const y = (svgHeight - h) / 2;
        return (
          <rect
            key={idx}
            x={idx * 3}
            y={y}
            width={1.9}
            height={h}
            rx={0.95}
            fill={fill}
          />
        );
      })}
    </svg>
  );

  const waveformNode = (
    <div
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
      style={zoom > 1 ? {width: `${zoom * 100}%`, minWidth: '100%'} : undefined}
      className={`group/wf relative select-none ${zoom === 1 ? 'w-full' : ''} ${
        isCompact ? 'h-7' : 'h-11'
      } ${effectiveDuration > 0 ? 'cursor-pointer touch-none' : 'cursor-default'}`}
    >
      {/* Unplayed real waveform bars — crisp SVG geometry at ANY card width */}
      <div
        aria-hidden="true"
        className="pointer-events-none h-full w-full text-zinc-300 dark:text-zinc-700/90"
      >
        {renderSvgBars('currentColor')}
      </div>

      {/* Played progress layer — GPU clip-path driven directly by rAF ref (zero re-renders) */}
      <div
        ref={progressLayerRef}
        aria-hidden="true"
        style={{
          clipPath: `inset(0 ${Math.max(0, 100 - initialPct)}% 0 0)`,
        }}
        className="pointer-events-none absolute inset-0 h-full w-full will-change-[clip-path]"
      >
        {renderSvgBars(activeThemeMeta.accentHex)}
      </div>

      {/* Subtle playhead indicator while active */}
      {isActive && effectiveDuration > 0 ? (
        <span
          ref={playheadRef}
          aria-hidden="true"
          style={{
            left: `${initialPct}%`,
            backgroundColor: activeThemeMeta.accentHex,
          }}
          className="pointer-events-none absolute inset-y-1 z-10 w-[1.5px] -translate-x-1/2 rounded-full opacity-90"
        />
      ) : null}
    </div>
  );

  if (isCompact) {
    return (
      <div
        ref={rootRef}
        className="flex items-center gap-2.5 py-1 transition-colors duration-150"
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
              : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white/[0.08] dark:text-zinc-100 dark:hover:bg-white/[0.14]'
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
    <div ref={rootRef} className="py-1.5">
      <div className="flex items-center gap-3">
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
          className={`aftloz-touch flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
            isPlaying
              ? 'hover:brightness-105'
              : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white/[0.08] dark:text-zinc-100 dark:hover:bg-white/[0.14]'
          }`}
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </motion.button>

        <div className="min-w-0 flex-1 overflow-x-auto pb-0.5">{waveformNode}</div>

        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
          {isPlaying ? <EqualizerBars playing className="shrink-0" /> : null}
          <span ref={clockRef} className="text-zinc-800 dark:text-zinc-200">
            {formatAudioTime(currentTime)}
          </span>
          <span>/</span>
          <span>{formatAudioTime(effectiveDuration)}</span>
          <div className="ml-0.5 flex items-center rounded-lg border border-zinc-200/80 bg-zinc-50 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <button
              type="button"
              disabled={zoom <= 1}
              onClick={() => setZoom((z) => (Math.max(1, z - 1) as 1 | 2 | 3 | 4))}
              title="Zoom out waveform"
              aria-label="Zoom out waveform"
              className="flex h-5 w-5 items-center justify-center rounded text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 disabled:opacity-35 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <ZoomOut className="h-3 w-3" aria-hidden="true" />
            </button>
            <span className="px-1 text-[9.5px] font-bold text-zinc-600 dark:text-zinc-300">
              {zoom}x
            </span>
            <button
              type="button"
              disabled={zoom >= 4}
              onClick={() => setZoom((z) => (Math.min(4, z + 1) as 1 | 2 | 3 | 4))}
              title="Zoom in waveform"
              aria-label="Zoom in waveform"
              className="flex h-5 w-5 items-center justify-center rounded text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 disabled:opacity-35 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <ZoomIn className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {audioError ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-[#B87A70]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{audioError}</span>
        </p>
      ) : null}
    </div>
  );
}
