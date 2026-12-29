import {
  AlertCircle,
  Check,
  Lock,
  Pause,
  Play,
  RotateCcw,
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
import {extractWaveformPeaksFromUrl} from '../../lib/waveformPeaks';
import type {MediaType} from '../../types/database';

type SpotIndex = 0 | 1 | 2;

interface SpotWindow {
  index: SpotIndex;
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
const MAX_RESET_SPOTS = 3;
const SPOT_INDICES: readonly SpotIndex[] = [0, 1, 2];
const FALLBACK_BAR_HEIGHTS = Array.from({length: 56}, (_, idx) => {
  const wave = Math.sin(idx * 0.72) * 0.35 + Math.cos(idx * 1.15) * 0.25 + 0.55;
  return Math.max(24, Math.min(96, Math.round(wave * 74)));
});

function buildSpotWindow(
  rawTimestamp: number,
  totalDuration: number,
  index: SpotIndex,
): SpotWindow {
  if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
    return {
      index,
      label: `Spot ${index + 1}`,
      start: 0,
      end: SLICE_LENGTH_SECONDS,
    };
  }
  const sliceLen = Math.min(SLICE_LENGTH_SECONDS, totalDuration);
  const maxStart = Math.max(0, totalDuration - sliceLen);
  const start = Math.min(maxStart, Math.max(0, rawTimestamp));
  const end = Math.min(totalDuration, start + sliceLen);
  return {
    index,
    label: `Spot ${index + 1}`,
    start,
    end,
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

  const [pickedSpots, setPickedSpots] = useState<number[]>([]);
  const [spotsLocked, setSpotsLocked] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  const [activeSpotIdx, setActiveSpotIdx] = useState<SpotIndex>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [waveformReady, setWaveformReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [decodedBars, setDecodedBars] = useState<number[] | null>(null);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reset picked spots, fallback state & playback when track media changes
  useEffect(() => {
    setPickedSpots([]);
    setSpotsLocked(false);
    setResetCount(0);
    setActiveSpotIdx(0);
    setIsPlaying(false);
    setFallbackMode(false);
    setWaveformReady(false);
    setDecodedBars(null);
    setErrorMsg(null);
    setCurrentTime(0);
    setDuration(
      initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
    );
  }, [safeUrl, initialDurationSeconds]);

  // Extract real waveform peaks whenever fallback waveform mode activates
  useEffect(() => {
    if (mediaType !== 'audio' || !safeUrl || !fallbackMode || decodedBars) return;
    let cancelled = false;
    void extractWaveformPeaksFromUrl(safeUrl, 56)
      .then((peaks) => {
        if (!cancelled && peaks && peaks.length > 0) {
          setDecodedBars(peaks);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [mediaType, safeUrl, fallbackMode, decodedBars]);

  // Eager metadata duration probe for audio so timeline spots work immediately
  useEffect(() => {
    if (mediaType !== 'audio' || !safeUrl || duration > 0) return;
    let cancelled = false;
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.src = safeUrl;
    const onMeta = () => {
      if (!cancelled && Number.isFinite(probe.duration) && probe.duration > 0) {
        setDuration(probe.duration);
      }
    };
    probe.addEventListener('loadedmetadata', onMeta);
    return () => {
      cancelled = true;
      probe.removeEventListener('loadedmetadata', onMeta);
      probe.src = '';
    };
  }, [mediaType, safeUrl, duration]);

  const spotWindows = useMemo(
    () =>
      SPOT_INDICES.map((idx) =>
        typeof pickedSpots[idx] === 'number'
          ? buildSpotWindow(pickedSpots[idx], duration, idx)
          : null,
      ),
    [pickedSpots, duration],
  );

  const activeWindow: SpotWindow = useMemo(
    () =>
      spotWindows[activeSpotIdx] ??
      spotWindows[0] ?? {
        index: 0,
        label: 'Spot 1',
        start: 0,
        end: Math.min(SLICE_LENGTH_SECONDS, duration > 0 ? duration : SLICE_LENGTH_SECONDS),
      },
    [spotWindows, activeSpotIdx, duration],
  );

  const boundsRef = useRef<{start: number; end: number}>({
    start: activeWindow.start,
    end: activeWindow.end,
  });
  boundsRef.current = {start: activeWindow.start, end: activeWindow.end};

  const spotWindowsRef = useRef(spotWindows);
  spotWindowsRef.current = spotWindows;
  const spotsLockedRef = useRef(spotsLocked);
  spotsLockedRef.current = spotsLocked;

  const posterUrl = useMemo(
    () =>
      mediaType === 'video' && isSafeHttpUrl(mediaUrl)
        ? buildVideoPosterUrl(mediaUrl)
        : undefined,
    [mediaType, mediaUrl],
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

  // Initialize WaveSurfer for audio full-track visualization & strictly clamped 5s spot playback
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

    let readySettled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (!destroyed && !readySettled) {
        setFallbackMode(true);
        setWaveformReady(false);
      }
    }, 10000);

    ws.on('ready', (wsDuration) => {
      if (destroyed) return;
      readySettled = true;
      window.clearTimeout(fallbackTimer);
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
      if (!spotsLockedRef.current) {
        try {
          ws.pause();
        } catch {
          // Ignore
        }
        setIsPlaying(false);
        return;
      }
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
      if (destroyed) return;
      if (!spotsLockedRef.current) {
        try {
          ws.pause();
        } catch {
          // Ignore
        }
        setIsPlaying(false);
        return;
      }
      setIsPlaying(true);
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
      readySettled = true;
      window.clearTimeout(fallbackTimer);
      setFallbackMode(true);
      setWaveformReady(false);
    });

    return () => {
      destroyed = true;
      window.clearTimeout(fallbackTimer);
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

  useEffect(() => {
    if (spotsLocked) {
      stopActiveMedia(true);
    }
  }, [activeSpotIdx, spotsLocked, stopActiveMedia]);

  const handleSelectAndPlaySpot = async (
    spotIdx: SpotIndex,
    customStartSeconds?: number,
  ) => {
    if (!spotsLocked) return;
    const nextWin = spotWindowsRef.current[spotIdx];
    if (!nextWin) return;
    setErrorMsg(null);
    if (spotIdx !== activeSpotIdx) {
      setActiveSpotIdx(spotIdx);
    }
    boundsRef.current = {start: nextWin.start, end: nextWin.end};
    const targetStart =
      typeof customStartSeconds === 'number'
        ? Math.min(
            Math.max(nextWin.start, nextWin.end - 0.08),
            Math.max(nextWin.start, customStartSeconds),
          )
        : nextWin.start;

    if (mediaType === 'video') {
      const vid = videoRef.current;
      if (!vid) return;
      vid.currentTime = targetStart;
      setCurrentTime(targetStart);
      try {
        await vid.play();
        setIsPlaying(true);
      } catch {
        setErrorMsg('Could not play this verification spot.');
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
        setErrorMsg('Could not play this verification spot.');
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
      setErrorMsg('Could not play this verification spot.');
    }
  };

  const handleTogglePlay = async () => {
    if (!spotsLocked) return;
    setErrorMsg(null);
    if (isPlaying) {
      stopActiveMedia(false);
      return;
    }

    const {start, end} = activeWindow;
    const shouldReset = currentTime < start || currentTime >= end - 0.1;

    if (mediaType === 'video') {
      const vid = videoRef.current;
      if (!vid) return;
      if (shouldReset) vid.currentTime = start;
      try {
        await vid.play();
        setIsPlaying(true);
      } catch {
        setErrorMsg('Could not play this verification spot.');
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
        setErrorMsg('Could not play this verification spot.');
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
      setErrorMsg('Could not play this verification spot.');
    }
  };

  const handleLockSpots = () => {
    if (pickedSpots.length !== 3) return;
    const first = buildSpotWindow(pickedSpots[0], duration, 0);
    boundsRef.current = {start: first.start, end: first.end};
    setActiveSpotIdx(0);
    setSpotsLocked(true);
    seekToClamped(first.start, {start: first.start, end: first.end});
  };

  const resetsRemaining = Math.max(0, MAX_RESET_SPOTS - resetCount);

  const handleResetSpots = () => {
    if (resetsRemaining <= 0) {
      setErrorMsg('Spot reset limit reached (max 3 resets per track).');
      return;
    }
    stopActiveMedia(false);
    setResetCount((c) => Math.min(MAX_RESET_SPOTS, c + 1));
    setSpotsLocked(false);
    setPickedSpots([]);
    setActiveSpotIdx(0);
    setCurrentTime(0);
    setErrorMsg(null);
  };

  // Click full waveform / timeline:
  // - Phase A (!spotsLocked): picks up to 3 timestamps of the user's choice.
  // - Phase B (spotsLocked): jumps ONLY into a chosen spot band or scrubs clamped inside the active 5s spot.
  const handleTimelinePointer = (
    e: ReactPointerEvent<HTMLDivElement>,
    isInitialDown: boolean,
  ) => {
    if (duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const clickedTime = ratio * duration;

    if (!spotsLocked) {
      if (!isInitialDown) return;
      const sliceLen = Math.min(SLICE_LENGTH_SECONDS, duration);
      const maxStart = Math.max(0, duration - sliceLen);
      const clampedStart = Math.min(maxStart, Math.max(0, clickedTime));
      setErrorMsg(null);
      setPickedSpots((prev) => {
        if (prev.length < 3) {
          const next = [...prev, clampedStart];
          setActiveSpotIdx((next.length - 1) as SpotIndex);
          return next;
        }
        // If 3 are already picked before locking, replace the active spot slot
        const next = [...prev];
        next[activeSpotIdx] = clampedStart;
        return next;
      });
      return;
    }

    if (isInitialDown) {
      const hitWin = spotWindowsRef.current.find(
        (w): w is SpotWindow =>
          w !== null && clickedTime >= w.start && clickedTime <= w.end,
      );
      if (hitWin && hitWin.index !== activeSpotIdx) {
        void handleSelectAndPlaySpot(hitWin.index, clickedTime);
        return;
      }
    }

    seekToClamped(clickedTime);
  };

  // Dedicated full-width scrub inside ONLY the active 5s spot [activeWindow.start, activeWindow.end]
  const scrubActiveSliceBar = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!spotsLocked) return;
    const {start, end} = boundsRef.current;
    const sliceDur = Math.max(0.1, end - start);
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    seekToClamped(start + ratio * sliceDur);
  };

  if (!safeUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-[#B87A70]/30 bg-[#B87A70]/10 px-3 py-2.5 text-xs text-[#B87A70]">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Partner full track source unavailable.</span>
      </div>
    );
  }

  const sliceLen = Math.max(0.1, activeWindow.end - activeWindow.start);
  const inSlicePct = spotsLocked
    ? Math.min(100, Math.max(0, ((currentTime - activeWindow.start) / sliceLen) * 100))
    : 0;

  const renderSpotMarkersOverlay = () => {
    if (duration <= 0) return null;
    return spotWindows.map((win, idx) => {
      if (!win) return null;
      const left = Math.min(100, Math.max(0, (win.start / duration) * 100));
      const width = Math.min(
        100 - left,
        Math.max(1.5, ((win.end - win.start) / duration) * 100),
      );
      const isCurrent = idx === activeSpotIdx;
      return (
        <div
          key={win.index}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 z-10 transition-colors ${
            isCurrent
              ? 'border-x-2 border-[#DFCFAF] bg-[#DFCFAF]/22'
              : 'border-x border-dashed border-[#DFCFAF]/55 bg-[#DFCFAF]/10'
          }`}
          style={{left: `${left}%`, width: `${width}%`}}
        >
          <span
            className={`absolute left-0.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded px-1 font-mono text-[9px] font-extrabold shadow ${
              isCurrent
                ? 'bg-[#DFCFAF] text-[#05080d]'
                : 'bg-zinc-900/85 text-[#DFCFAF]'
            }`}
          >
            {idx + 1}
          </span>
        </div>
      );
    });
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="select-none rounded-xl border border-[#C9B086]/35 bg-zinc-50 p-3 dark:bg-[#0B0A0E]"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#7A613E] dark:text-[#DFCFAF]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>
            {spotsLocked
              ? '3 Custom 5s Verification Spots'
              : `Pick 3 Verification Spots (${pickedSpots.length}/3)`}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-600 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300">
          <Lock className="h-2.5 w-2.5 text-[#DFCFAF]" />
          <span>{duration > 0 ? `${formatAudioTime(duration)} full` : 'Reading length...'}</span>
        </span>
      </div>

      {mediaType === 'video' ? (
        <div className="mb-2.5 space-y-2">
          <div className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-black">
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
                if (!spotsLockedRef.current) {
                  e.currentTarget.pause();
                  setIsPlaying(false);
                  return;
                }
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
              onPlay={(e) => {
                if (!spotsLockedRef.current) {
                  e.currentTarget.pause();
                  setIsPlaying(false);
                  return;
                }
                setIsPlaying(true);
              }}
              className="aspect-video w-full object-contain"
            />
            {spotsLocked ? (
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
            ) : (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/55 px-4 text-center">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#DFCFAF]/50 bg-[#DFCFAF]/15 text-[#DFCFAF]">
                  <Lock className="h-4 w-4" />
                </span>
                <p className="text-xs font-extrabold text-white">
                  Click 3 spots on the timeline below ({pickedSpots.length}/3)
                </p>
              </div>
            )}
          </div>

          {/* Interactive Video Full-Timeline Spot Picker */}
          <div
            role="slider"
            tabIndex={0}
            aria-label={
              spotsLocked
                ? `Jump between locked spots on ${title}`
                : `Pick 3 spots on ${title} timeline`
            }
            aria-valuemin={0}
            aria-valuemax={Math.round(duration || 100)}
            aria-valuenow={Math.round(currentTime)}
            onPointerDown={(e) => {
              fullScrubRef.current = true;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              handleTimelinePointer(e, true);
            }}
            onPointerMove={(e) => {
              if (!fullScrubRef.current || !spotsLocked) return;
              handleTimelinePointer(e, false);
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
            className="relative flex h-10 cursor-pointer touch-none items-center overflow-hidden rounded-lg border border-zinc-200/80 bg-zinc-100 px-2 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]"
          >
            {renderSpotMarkersOverlay()}
            <div className="h-2 w-full rounded-full bg-zinc-300/70 dark:bg-white/[0.08]" />
          </div>
        </div>
      ) : (
        <div className="mb-2.5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            disabled={!spotsLocked || (!waveformReady && !fallbackMode)}
            title={
              spotsLocked
                ? isPlaying
                  ? 'Pause preview spot'
                  : 'Play active 5s spot'
                : 'Pick and lock 3 spots first'
            }
            aria-label={isPlaying ? `Pause ${title} spot` : `Play ${title} spot`}
            className="aftloz-accent-bg flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {!spotsLocked ? (
              <Lock className="h-4 w-4" />
            ) : isPlaying ? (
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
                  if (!spotsLockedRef.current) {
                    e.currentTarget.pause();
                    setIsPlaying(false);
                    return;
                  }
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
                tabIndex={0}
                aria-label={`Pick or scrub ${title} spots`}
                aria-valuemin={Math.round(activeWindow.start)}
                aria-valuemax={Math.round(activeWindow.end)}
                aria-valuenow={Math.round(currentTime)}
                onPointerDown={(e) => {
                  fullScrubRef.current = true;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  handleTimelinePointer(e, true);
                }}
                onPointerMove={(e) => {
                  if (!fullScrubRef.current || !spotsLocked) return;
                  handleTimelinePointer(e, false);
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
                {renderSpotMarkersOverlay()}
                {(decodedBars ?? FALLBACK_BAR_HEIGHTS).map((heightPct, idx) => (
                  <span
                    key={idx}
                    className="flex-1 rounded-full bg-zinc-400/75 dark:bg-zinc-600/85"
                    style={{height: `${Math.max(8, Math.round(heightPct * 0.38))}px`}}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div
              role="slider"
              tabIndex={0}
              aria-label={
                spotsLocked
                  ? `Scrub locked spots on ${title}`
                  : `Click 3 timestamps on ${title} waveform`
              }
              aria-valuemin={Math.round(activeWindow.start)}
              aria-valuemax={Math.round(activeWindow.end)}
              aria-valuenow={Math.round(currentTime)}
              onPointerDown={(e) => {
                fullScrubRef.current = true;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                handleTimelinePointer(e, true);
              }}
              onPointerMove={(e) => {
                if (!fullScrubRef.current || !spotsLocked) return;
                handleTimelinePointer(e, false);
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
              {renderSpotMarkersOverlay()}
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

      {/* Phase A Picker Action Bar OR Phase B Active 5s Slice Scrubber */}
      {!spotsLocked ? (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C9B086]/35 bg-[#C9B086]/8 px-3 py-2">
          <span className="text-[11px] font-bold text-[#7A613E] dark:text-[#DFCFAF]">
            {pickedSpots.length < 3
              ? duration > 0
                ? `Tap ${3 - pickedSpots.length} more spot${3 - pickedSpots.length === 1 ? '' : 's'} along the full track`
                : 'Loading track timeline...'
              : 'All 3 spots placed — lock them to enable 5s previews.'}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pickedSpots.length === 0 || resetsRemaining <= 0}
              onClick={handleResetSpots}
              title={
                resetsRemaining <= 0
                  ? 'Maximum 3 spot resets reached'
                  : `${resetsRemaining} reset${resetsRemaining === 1 ? '' : 's'} left`
              }
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-bold text-zinc-700 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
            >
              <RotateCcw className="h-3 w-3" />
              <span>
                {resetsRemaining > 0
                  ? `Reset (${resetsRemaining})`
                  : 'Max Resets'}
              </span>
            </button>
            <button
              type="button"
              disabled={pickedSpots.length !== 3}
              onClick={handleLockSpots}
              className="aftloz-accent-bg inline-flex min-h-[30px] items-center gap-1 rounded-lg px-3 text-[11px] font-extrabold shadow-sm hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-3 w-3" />
              <span>Lock 3 Preview Spots</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-2.5 space-y-1">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Scrub inside active 5 second verification spot"
            aria-valuemin={0}
            aria-valuemax={5}
            aria-valuenow={Math.max(0, Number((currentTime - activeWindow.start).toFixed(1)))}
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
      )}

      {/* 3 Spot Cards */}
      <div className="grid grid-cols-3 gap-1.5">
        {SPOT_INDICES.map((idx) => {
          const win = spotWindows[idx];
          const selected = activeSpotIdx === idx;
          return (
            <button
              key={idx}
              type="button"
              disabled={!win}
              onClick={() => {
                if (!win) return;
                if (spotsLocked) {
                  void handleSelectAndPlaySpot(idx);
                } else {
                  setActiveSpotIdx(idx);
                }
              }}
              className={`flex flex-col items-center justify-center rounded-lg border px-2 py-1.5 text-center transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                selected && win
                  ? 'aftloz-accent-soft border-[var(--aftloz-accent-border)] shadow-sm'
                  : 'border-zinc-200/80 bg-white text-zinc-600 hover:border-[#C9B086]/40 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:text-white'
              }`}
            >
              <span className="text-[11px] font-extrabold">Spot {idx + 1}</span>
              <span className="font-mono text-[9px] tabular-nums opacity-75">
                {win
                  ? `${formatAudioTime(win.start)}–${formatAudioTime(win.end)}`
                  : 'Unpicked'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
        <span>
          {spotsLocked
            ? `Spot ${activeSpotIdx + 1}: ${formatAudioTime(currentTime)} / ${formatAudioTime(activeWindow.end)}`
            : `Picked: ${pickedSpots.length} / 3 spots`}
        </span>
        {spotsLocked ? (
          <button
            type="button"
            disabled={resetsRemaining <= 0}
            onClick={handleResetSpots}
            className="inline-flex items-center gap-1 font-sans text-[10px] font-bold text-[#7A613E] hover:underline disabled:cursor-not-allowed disabled:opacity-45 dark:text-[#DFCFAF]"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            <span>
              {resetsRemaining > 0
                ? `Reset Spots (${resetsRemaining}/3 left)`
                : 'Reset limit reached (0/3)'}
            </span>
          </button>
        ) : (
          <span>Full track locked · 5s spots only</span>
        )}
      </div>

      {errorMsg ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#B87A70]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </p>
      ) : null}
    </div>
  );
}
