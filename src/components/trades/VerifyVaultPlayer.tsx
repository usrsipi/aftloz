import {
  AlertCircle,
  Lock,
  Pause,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import WaveSurfer from 'wavesurfer.js';
import {useTheme} from '../../context/ThemeContext';
import {buildVideoPosterUrl, optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {formatAudioTime} from '../../lib/formatters';
import {isSafeHttpUrl} from '../../lib/validation';
import type {MediaType} from '../../types/database';

type VerifySliceKey = 'start' | 'middle' | 'end';

interface VerifyVaultPlayerProps {
  mediaUrl: string;
  mediaType: MediaType;
  title: string;
  initialDurationSeconds?: number | null;
}

const SLICE_LENGTH_SECONDS = 5;

function computeSliceBounds(
  slice: VerifySliceKey,
  totalDuration: number,
): {start: number; end: number} {
  if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
    return {start: 0, end: SLICE_LENGTH_SECONDS};
  }
  if (totalDuration <= SLICE_LENGTH_SECONDS) {
    return {start: 0, end: totalDuration};
  }
  if (slice === 'start') {
    return {start: 0, end: Math.min(totalDuration, SLICE_LENGTH_SECONDS)};
  }
  if (slice === 'middle') {
    const midStart = Math.max(0, totalDuration / 2 - SLICE_LENGTH_SECONDS / 2);
    return {
      start: midStart,
      end: Math.min(totalDuration, midStart + SLICE_LENGTH_SECONDS),
    };
  }
  const endStart = Math.max(0, totalDuration - SLICE_LENGTH_SECONDS);
  return {start: endStart, end: totalDuration};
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

  const [activeSlice, setActiveSlice] = useState<VerifySliceKey>('start');
  const [isPlaying, setIsPlaying] = useState(false);
  const [waveformReady, setWaveformReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bounds = useMemo(
    () => computeSliceBounds(activeSlice, duration),
    [activeSlice, duration],
  );

  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  const posterUrl = useMemo(
    () => (mediaType === 'video' && safeUrl ? buildVideoPosterUrl(safeUrl) : undefined),
    [mediaType, safeUrl],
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

  // Reposition playhead when slice tab changes
  useEffect(() => {
    stopActiveMedia(true);
  }, [activeSlice, stopActiveMedia]);

  const handleSelectAndPlaySlice = async (slice: VerifySliceKey) => {
    setErrorMsg(null);
    const nextBounds = computeSliceBounds(slice, duration);
    if (slice !== activeSlice) {
      setActiveSlice(slice);
    }
    boundsRef.current = nextBounds;

    if (mediaType === 'video') {
      const vid = videoRef.current;
      if (!vid) return;
      vid.currentTime = nextBounds.start;
      setCurrentTime(nextBounds.start);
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
      aud.currentTime = nextBounds.start;
      setCurrentTime(nextBounds.start);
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
      ws.setTime(nextBounds.start);
      setCurrentTime(nextBounds.start);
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

  if (!safeUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-[#FF4D5A]/30 bg-[#FF4D5A]/10 px-3 py-2.5 text-xs text-rose-500">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Partner full track source unavailable.</span>
      </div>
    );
  }

  const sliceProgressPct =
    duration > 0 ? Math.min(100, Math.max(0, (bounds.start / duration) * 100)) : 0;
  const sliceWidthPct =
    duration > 0
      ? Math.min(100 - sliceProgressPct, Math.max(2, ((bounds.end - bounds.start) / duration) * 100))
      : 100;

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
              <div className="relative h-8 overflow-hidden rounded-lg border border-zinc-200/80 bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                <div
                  className="absolute inset-y-0 border-x border-amber-400/70 bg-amber-400/20"
                  style={{left: `${sliceProgressPct}%`, width: `${sliceWidthPct}%`}}
                />
                <div className="relative z-10 flex h-full items-center justify-between px-3 font-mono text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                  <span>{formatAudioTime(bounds.start)}</span>
                  <span>5s Slice Locked</span>
                  <span>{formatAudioTime(bounds.end)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="relative min-h-[54px] flex-1 overflow-hidden rounded-lg border border-zinc-200/80 bg-white px-1.5 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]">
              {duration > 0 ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 z-10 border-x-2 border-amber-400/80 bg-amber-400/12"
                  style={{left: `${sliceProgressPct}%`, width: `${sliceWidthPct}%`}}
                />
              ) : null}
              {!waveformReady ? (
                <div className="pointer-events-none absolute inset-0 flex items-center px-3 opacity-50">
                  <div className="h-1.5 w-full animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
                </div>
              ) : null}
              <div
                ref={waveformRef}
                aria-label={`Full track waveform preview for ${title}`}
                className="w-full"
              />
            </div>
          )}
        </div>
      )}

      {/* 3x 5-Second Slice Selector */}
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            {id: 'start' as const, label: 'Start (5s)'},
            {id: 'middle' as const, label: 'Middle (5s)'},
            {id: 'end' as const, label: 'End (5s)'},
          ] as const
        ).map((slice) => {
          const sliceBounds = computeSliceBounds(slice.id, duration);
          const selected = activeSlice === slice.id;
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
              <span className="font-mono text-[9px] opacity-75">
                {formatAudioTime(sliceBounds.start)}–{formatAudioTime(sliceBounds.end)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
        <span>
          Slice: {formatAudioTime(currentTime)} / {formatAudioTime(bounds.end)}
        </span>
        <span>Downloads disabled until 2/2 verify</span>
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
