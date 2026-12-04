import {
  AlertCircle,
  Lock,
  Pause,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import WaveSurfer from 'wavesurfer.js';
import {useTheme} from '../../context/ThemeContext';
import {buildVideoPosterUrl, optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {formatAudioTime} from '../../lib/formatters';
import {isSafeHttpUrl} from '../../lib/validation';
import type {MediaType} from '../../types/database';

type VerifySliceKey = 'slice1' | 'slice2' | 'slice3';

interface SliceWindow {
  id: VerifySliceKey;
  label: string;
  start: number;
  end: number;
}

interface VerifyVaultPlayerProps {
  mediaUrl: string;
  mediaType: MediaType;
  title: string;
  initialDurationSeconds?: number | null;
}

const SLICE_LENGTH_SECONDS = 5;
const SLICE_ORDER: readonly VerifySliceKey[] = ['slice1', 'slice2', 'slice3'];
const FALLBACK_BAR_HEIGHTS = Array.from({length: 44}, (_, idx) => {
  const wave = Math.sin(idx * 0.72) * 0.35 + Math.cos(idx * 1.15) * 0.25 + 0.55;
  return Math.max(24, Math.min(96, Math.round(wave * 74)));
});

function computeRandomSlices(
  totalDuration: number,
  randomFactors: [number, number, number],
): Record<VerifySliceKey, SliceWindow> {
  if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
    return {
      slice1: {id: 'slice1', label: 'Slice 1 (5s)', start: 0, end: SLICE_LENGTH_SECONDS},
      slice2: {id: 'slice2', label: 'Slice 2 (5s)', start: 0, end: SLICE_LENGTH_SECONDS},
      slice3: {id: 'slice3', label: 'Slice 3 (5s)', start: 0, end: SLICE_LENGTH_SECONDS},
    };
  }

  if (totalDuration <= SLICE_LENGTH_SECONDS) {
    return {
      slice1: {id: 'slice1', label: 'Slice 1 (5s)', start: 0, end: totalDuration},
      slice2: {id: 'slice2', label: 'Slice 2 (5s)', start: 0, end: totalDuration},
      slice3: {id: 'slice3', label: 'Slice 3 (5s)', start: 0, end: totalDuration},
    };
  }

  const zoneSize = totalDuration / 3;
  const sliceLen = Math.min(SLICE_LENGTH_SECONDS, zoneSize);

  const buildZone = (index: 0 | 1 | 2, id: VerifySliceKey, label: string): SliceWindow => {
    const zStart = index * zoneSize;
    const zEnd = (index + 1) * zoneSize;
    const slack = Math.max(0, zEnd - zStart - sliceLen);
    const start = Math.max(zStart, Math.min(zEnd - sliceLen, zStart + randomFactors[index] * slack));
    const end = Math.min(totalDuration, start + sliceLen);
    return {id, label, start, end};
  };

  return {
    slice1: buildZone(0, 'slice1', 'Slice 1 (5s)'),
    slice2: buildZone(1, 'slice2', 'Slice 2 (5s)'),
    slice3: buildZone(2, 'slice3', 'Slice 3 (5s)'),
  };
}

export function VerifyVaultPlayer({
  mediaUrl,
  mediaType,
  title,
  initialDurationSeconds = null,
}: VerifyVaultPlayerProps) {
  const {isDarkSurface, activeThemeMeta} = useTheme();
  const safeUrl = isSafeHttpUrl(mediaUrl)
    ? mediaType === 'audio'
      ? optimizeAudioStreamUrl(mediaUrl)
      : mediaUrl
    : '';

  const waveformRef = useRef<HTMLDivElement | null>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fullScrubRef = useRef(false);
  const sliceScrubRef = useRef(false);

  const [randomFactors, setRandomFactors] = useState<[number, number, number]>(() => [
    Math.random(),
    Math.random(),
    Math.random(),
  ]);
  const [activeSlice, setActiveSlice] = useState<VerifySliceKey>('slice1');
  const [isPlaying, setIsPlaying] = useState(false);
  const [waveformReady, setWaveformReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Re-randomize 3 non-overlapping 5s slices whenever track media URL changes
  useEffect(() => {
    setRandomFactors([Math.random(), Math.random(), Math.random()]);
    setActiveSlice('slice1');
    setIsPlaying(false);
    setCurrentTime(0);
  }, [safeUrl]);

  const slices = useMemo(
    () => computeRandomSlices(duration, randomFactors),
    [duration, randomFactors],
  );
  const bounds = slices[activeSlice];

  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const slicesRef = useRef(slices);
  slicesRef.current = slices;

  const posterUrl = useMemo(
    () => (mediaType === 'video' && safeUrl ? buildVideoPosterUrl(safeUrl) : undefined),
    [mediaType, safeUrl],
  );

  const seekToClamped = useCallback(
    (targetSeconds: number, overrideBounds?: {start: number; end: number}) => {
      const b = overrideBounds ?? boundsRef.current;
      const maxTime = Math.max(b.start, b.end - 0.08);
      const clamped = Math.min(maxTime, Math.max(b.start, targetSeconds));

      if (mediaType === 'video') {
        if (videoRef.current) {
          videoRef.current.currentTime = clamped;
        }
      } else if (fallbackMode) {
        if (fallbackAudioRef.current) {
          fallbackAudioRef.current.currentTime = clamped;
        }
      } else if (wavesurferRef.current) {
        try {
          wavesurferRef.current.setTime(clamped);
        } catch {
          // Ignore seek errors while unloading
        }
      }
      setCurrentTime(clamped);
    },
    [mediaType, fallbackMode],
  );

  const stopActiveMedia = useCallback((resetToStart = true) => {
    const start = boundsRef.current.start;
    if (wavesurferRef.current) {
      try {
        wavesurferRef.current.pause();
        if (resetToStart) wavesurferRef.current.setTime(start);
      } catch {
        // Ignore cleanup errors
      }
    }
    if (fallbackAudioRef.current) {
      fallbackAudioRef.current.pause();
      if (resetToStart) fallbackAudioRef.current.currentTime = start;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      if (resetToStart) videoRef.current.currentTime = start;
    }
    setIsPlaying(false);
    if (resetToStart) setCurrentTime(start);
  }, []);

  // Initialize WaveSurfer for audio full-track visualization & clamped 5s slice playback
  useEffect(() => {
    if (mediaType !== 'audio' || !safeUrl || fallbackMode) return;
    const container = waveformRef.current;
    if (!container) return;

    let destroyed = false;
    setWaveformReady(false);
    setErrorMsg(null);

    const ws = WaveSurfer.create({
      container,
      url: safeUrl,
      waveColor: isDarkSurface ? '#475569' : '#CBD5E1',
      progressColor: activeThemeMeta.accentHex,
      cursorColor: activeThemeMeta.secondaryHex,
      cursorWidth: 2,
      barWidth: 2.5,
      barGap: 2,
      barRadius: 3,
      height: 54,
      dragToSeek: false,
      interact: false,
      normalize: true,
      fillParent: true,
    });

    wavesurferRef.current = ws;

    ws.on('ready', (wsDuration) => {
      if (destroyed) return;
      setWaveformReady(true);
      if (Number.isFinite(wsDuration) && wsDuration > 0) {
        setDuration(wsDuration);
      }
      try {
        ws.setTime(boundsRef.current.start);
        setCurrentTime(boundsRef.current.start);
      } catch {
        // Ignore
      }
    });

    ws.on('timeupdate', (t) => {
      if (destroyed) return;
      const {start, end} = boundsRef.current;
      setCurrentTime(t);
      if (t >= end - 0.04) {
        try {
          ws.pause();
          ws.setTime(start);
        } catch {
          // Ignore
        }
        setIsPlaying(false);
        setCurrentTime(start);
      }
    });

    ws.on('play', () => {
      if (!destroyed) setIsPlaying(true);
    });
    ws.on('pause', () => {
      if (!destroyed) setIsPlaying(false);
    });
    ws.on('finish', () => {
      if (destroyed) return;
      setIsPlaying(false);
      const start = boundsRef.current.start;
      try {
        ws.setTime(start);
      } catch {
        // Ignore
      }
      setCurrentTime(start);
    });

    ws.on('error', () => {
      if (destroyed) return;
      setFallbackMode(true);
      setWaveformReady(false);
    });

    return () => {
      destroyed = true;
      wavesurferRef.current = null;
      ws.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaType, safeUrl, fallbackMode]);

  useEffect(() => {
    wavesurferRef.current?.setOptions({
      waveColor: isDarkSurface ? '#475569' : '#CBD5E1',
      progressColor: activeThemeMeta.accentHex,
      cursorColor: activeThemeMeta.secondaryHex,
    });
  }, [isDarkSurface, activeThemeMeta.accentHex, activeThemeMeta.secondaryHex]);

  // Reposition playhead when active slice changes
  useEffect(() => {
    stopActiveMedia(true);
  }, [activeSlice, stopActiveMedia]);

  const handleSelectAndPlaySlice = async (
    sliceKey: VerifySliceKey,
    customStartSeconds?: number,
  ) => {
    setErrorMsg(null);
    const nextBounds = slicesRef.current[sliceKey];
    if (sliceKey !== activeSlice) {
      setActiveSlice(sliceKey);
    }
    boundsRef.current = nextBounds;
    const targetStart =
      typeof customStartSeconds === 'number'
        ? Math.min(Math.max(nextBounds.start, nextBounds.end - 0.08), Math.max(nextBounds.start, customStartSeconds))
        : nextBounds.start;

    if (mediaType === 'video') {
      const vid = videoRef.current;
      if (!vid) return;
      vid.currentTime = targetStart;
      setCurrentTime(targetStart);
      try {
        await vid.play();
        setIsPlaying(true);
      } catch {
        setErrorMsg('Could not play this verification preview.');
      }
      return;
    }

    if (fallbackMode) {
      const aud = fallbackAudioRef.current;
      if (!aud) return;
      aud.currentTime = targetStart;
      setCurrentTime(targetStart);
      try {
        await aud.play();
        setIsPlaying(true);
      } catch {
        setErrorMsg('Could not play this verification preview.');
      }
      return;
    }

    const ws = wavesurferRef.current;
    if (!ws) return;
    try {
      ws.setTime(targetStart);
      setCurrentTime(targetStart);
      await ws.play();
      setIsPlaying(true);
    } catch {
      setErrorMsg('Could not play this verification preview.');
    }
  };

  const handleTogglePlay = async () => {
    setErrorMsg(null);
    if (isPlaying) {
      stopActiveMedia(false);
      return;
    }

    const {start, end} = bounds;
    const shouldReset = currentTime < start || currentTime >= end - 0.1;

    if (mediaType === 'video') {
      const vid = videoRef.current;
      if (!vid) return;
      if (shouldReset) vid.currentTime = start;
      try {
        await vid.play();
        setIsPlaying(true);
      } catch {
        setErrorMsg('Could not play this verification preview.');
      }
      return;
    }

    if (fallbackMode) {
      const aud = fallbackAudioRef.current;
      if (!aud) return;
      if (shouldReset) aud.currentTime = start;
      try {
        await aud.play();
        setIsPlaying(true);
      } catch {
        setErrorMsg('Could not play this verification preview.');
      }
      return;
    }

    const ws = wavesurferRef.current;
    if (!ws) return;
    try {
      if (shouldReset) ws.setTime(start);
      await ws.play();
      setIsPlaying(true);
    } catch {
      setErrorMsg('Could not play this verification preview.');
    }
  };

  // Interactive scrub across full waveform (switches slice only on direct click into another slice band; always strictly clamped to active 5s slice)
  const scrubFullWaveform = (e: ReactPointerEvent<HTMLDivElement>, isInitialDown: boolean) => {
    if (duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const clickedTime = ratio * duration;

    if (isInitialDown) {
      const hitSliceKey = SLICE_ORDER.find((key) => {
        const w = slicesRef.current[key];
        return clickedTime >= w.start && clickedTime <= w.end;
      });
      if (hitSliceKey && hitSliceKey !== activeSlice) {
        void handleSelectAndPlaySlice(hitSliceKey, clickedTime);
        return;
      }
    }

    seekToClamped(clickedTime);
  };

  // Dedicated full-width scrub inside ONLY the active 5s slice [bounds.start, bounds.end]
  const scrubActiveSliceBar = (e: ReactPointerEvent<HTMLDivElement>) => {
    const {start, end} = boundsRef.current;
    const sliceDur = Math.max(0.1, end - start);
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    seekToClamped(start + ratio * sliceDur);
  };

  if (!safeUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-[#FF4D5A]/30 bg-[#FF4D5A]/10 px-3 py-2.5 text-xs text-rose-500">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Partner full track source unavailable.</span>
      </div>
    );
  }

  const sliceLen = Math.max(0.1, bounds.end - bounds.start);
  const inSlicePct = Math.min(100, Math.max(0, ((currentTime - bounds.start) / sliceLen) * 100));

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="select-none rounded-xl border border-amber-500/35 bg-zinc-50 p-3 dark:bg-[#0B0A0E]"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-amber-600 dark:text-amber-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Full Track Verification Preview</span>
        </span>
        <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-600 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300">
          <Lock className="h-2.5 w-2.5 text-amber-400" />
          <span>{duration > 0 ? `${formatAudioTime(duration)} full` : 'Verifying length...'}</span>
        </span>
      </div>

      {mediaType === 'video' ? (
        <div className="relative mb-2.5 overflow-hidden rounded-lg border border-white/[0.08] bg-black">
          <video
            ref={videoRef}
            src={safeUrl}
            poster={posterUrl}
            preload="metadata"
            playsInline
            controlsList="nodownload noplaybackrate"
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              if (t >= boundsRef.current.end - 0.04) {
                e.currentTarget.pause();
                e.currentTarget.currentTime = boundsRef.current.start;
                setCurrentTime(boundsRef.current.start);
                setIsPlaying(false);
              }
            }}
            onPause={() => setIsPlaying(false)}
            onPlay={() => setIsPlaying(true)}
            className="aspect-video w-full object-contain"
          />
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            aria-label={isPlaying ? `Pause ${title} preview` : `Play ${title} preview`}
            className="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors hover:bg-black/30"
          >
            {!isPlaying ? (
              <span className="aftloz-accent-bg flex h-12 w-12 items-center justify-center rounded-full shadow-lg">
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </span>
            ) : null}
          </button>
        </div>
      ) : (
        <div className="mb-2.5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            disabled={!waveformReady && !fallbackMode}
            aria-label={isPlaying ? `Pause ${title} slice` : `Play ${title} slice`}
            className="aftloz-accent-bg flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm hover:brightness-110 disabled:opacity-50"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>

          {fallbackMode ? (
            <div className="flex-1">
              <audio
                ref={fallbackAudioRef}
                src={safeUrl}
                preload="metadata"
                controlsList="nodownload"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) setDuration(d);
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  setCurrentTime(t);
                  if (t >= boundsRef.current.end - 0.04) {
                    e.currentTarget.pause();
                    e.currentTarget.currentTime = boundsRef.current.start;
                    setCurrentTime(boundsRef.current.start);
                    setIsPlaying(false);
                  }
                }}
                className="hidden"
              />
              <div
                role="slider"
                aria-label={`Scrub ${title} active slice`}
                aria-valuemin={Math.round(bounds.start)}
                aria-valuemax={Math.round(bounds.end)}
                aria-valuenow={Math.round(currentTime)}
                onPointerDown={(e) => {
                  fullScrubRef.current = true;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  scrubFullWaveform(e, true);
                }}
                onPointerMove={(e) => {
                  if (!fullScrubRef.current) return;
                  scrubFullWaveform(e, false);
                }}
                onPointerUp={(e) => {
                  fullScrubRef.current = false;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                }}
                onPointerCancel={() => {
                  fullScrubRef.current = false;
                }}
                className="relative flex h-12 cursor-pointer touch-none items-center gap-[2px] overflow-hidden rounded-lg border border-zinc-200/80 bg-zinc-100 px-2 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]"
              >
                {duration > 0
                  ? SLICE_ORDER.map((sliceKey) => {
                      const w = slices[sliceKey];
                      const left = Math.min(100, Math.max(0, (w.start / duration) * 100));
                      const width = Math.min(
                        100 - left,
                        Math.max(1.5, ((w.end - w.start) / duration) * 100),
                      );
                      const isCurrent = sliceKey === activeSlice;
                      return (
                        <div
                          key={sliceKey}
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-y-0 z-10 ${
                            isCurrent
                              ? 'border-x-2 border-amber-400 bg-amber-400/20'
                              : 'border-x border-dashed border-zinc-400/50 bg-zinc-500/10'
                          }`}
                          style={{left: `${left}%`, width: `${width}%`}}
                        />
                      );
                    })
                  : null}
                {FALLBACK_BAR_HEIGHTS.map((heightPct, idx) => (
                  <span
                    key={idx}
                    className="flex-1 rounded-full bg-zinc-400/70 dark:bg-zinc-600/80"
                    style={{height: `${Math.max(14, Math.round(heightPct * 0.42))}px`}}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div
              role="slider"
              aria-label={`Scrub ${title} waveform`}
              aria-valuemin={Math.round(bounds.start)}
              aria-valuemax={Math.round(bounds.end)}
              aria-valuenow={Math.round(currentTime)}
              onPointerDown={(e) => {
                fullScrubRef.current = true;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                scrubFullWaveform(e, true);
              }}
              onPointerMove={(e) => {
                if (!fullScrubRef.current) return;
                scrubFullWaveform(e, false);
              }}
              onPointerUp={(e) => {
                fullScrubRef.current = false;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
              }}
              onPointerCancel={() => {
                fullScrubRef.current = false;
              }}
              className="relative min-h-[54px] flex-1 cursor-pointer touch-none overflow-hidden rounded-lg border border-zinc-200/80 bg-white px-1.5 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]"
            >
              {duration > 0
                ? SLICE_ORDER.map((sliceKey) => {
                    const w = slices[sliceKey];
                    const left = Math.min(100, Math.max(0, (w.start / duration) * 100));
                    const width = Math.min(
                      100 - left,
                      Math.max(1.5, ((w.end - w.start) / duration) * 100),
                    );
                    const isCurrent = sliceKey === activeSlice;
                    return (
                      <div
                        key={sliceKey}
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-y-0 z-10 transition-colors ${
                          isCurrent
                            ? 'border-x-2 border-amber-400/90 bg-amber-400/18'
                            : 'border-x border-dashed border-zinc-400/45 bg-zinc-400/8'
                        }`}
                        style={{left: `${left}%`, width: `${width}%`}}
                      />
                    );
                  })
                : null}
              {!waveformReady ? (
                <div className="pointer-events-none absolute inset-0 flex items-center px-3 opacity-50">
                  <div className="h-1.5 w-full animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
                </div>
              ) : null}
              <div
                ref={waveformRef}
                aria-label={`Full track waveform preview for ${title}`}
                className="pointer-events-none w-full"
              />
            </div>
          )}
        </div>
      )}

      {/* Clickable & Scrubbable Active 5s Slice Bar */}
      <div className="mb-2.5 space-y-1">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Scrub inside active 5 second verification slice"
          aria-valuemin={0}
          aria-valuemax={5}
          aria-valuenow={Math.max(0, Number((currentTime - bounds.start).toFixed(1)))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              seekToClamped(currentTime + (e.key === 'ArrowRight' ? 0.5 : -0.5));
            }
          }}
          onPointerDown={(e) => {
            sliceScrubRef.current = true;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            scrubActiveSliceBar(e);
          }}
          onPointerMove={(e) => {
            if (!sliceScrubRef.current) return;
            scrubActiveSliceBar(e);
          }}
          onPointerUp={(e) => {
            sliceScrubRef.current = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
          }}
          onPointerCancel={() => {
            sliceScrubRef.current = false;
          }}
          className="group/slice relative flex h-4 w-full cursor-pointer touch-none items-center"
        >
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 transition-all group-hover/slice:h-2 dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${inSlicePct}%`,
                backgroundColor: activeThemeMeta.accentHex,
              }}
            />
          </div>
        </div>
      </div>

      {/* 3 Randomized Non-Overlapping 5-Second Slice Selectors */}
      <div className="grid grid-cols-3 gap-1.5">
        {SLICE_ORDER.map((sliceKey) => {
          const slice = slices[sliceKey];
          const selected = activeSlice === sliceKey;
          return (
            <button
              key={slice.id}
              type="button"
              onClick={() => void handleSelectAndPlaySlice(slice.id)}
              className={`flex flex-col items-center justify-center rounded-lg border px-2 py-1.5 text-center transition-all ${
                selected
                  ? 'aftloz-accent-soft border-[var(--aftloz-accent-border)] shadow-sm'
                  : 'border-zinc-200/80 bg-white text-zinc-600 hover:border-amber-500/40 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:text-white'
              }`}
            >
              <span className="text-[11px] font-extrabold">{slice.label}</span>
              <span className="font-mono text-[9px] tabular-nums opacity-75">
                {formatAudioTime(slice.start)}–{formatAudioTime(slice.end)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
        <span>
          Slice: {formatAudioTime(currentTime)} / {formatAudioTime(bounds.end)}
        </span>
        <span>3 random 5s checks · Scrub inside slice</span>
      </div>

      {errorMsg ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#FF4D5A]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </p>
      ) : null}
    </div>
  );
}
