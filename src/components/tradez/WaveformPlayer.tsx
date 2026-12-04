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
import {useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent} from 'react';
import WaveSurfer from 'wavesurfer.js';
import {useAudioPlayer, type ActiveTrackMeta} from '../../context/AudioPlayerContext';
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
  maxPreviewSeconds?: number;
}

export function WaveformPlayer({
  trackId,
  audioUrl,
  initialDurationSeconds,
  trackTitle,
  authorName = 'AFTLOZ Artist',
  coverUrl = null,
  coverTheme = null,
  maxPreviewSeconds,
}: WaveformPlayerProps) {
  const {
    activeTrackId,
    defaultVolume,
    registerAudio,
    updateTrackMeta,
    requestPlay,
    notifyPaused,
    handleTrackEnded,
  } = useAudioPlayer();
  const {isDarkSurface, activeThemeMeta} = useTheme();

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);

  const [isVisible, setIsVisible] = useState(false);
  const [waveformReady, setWaveformReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [localVolume, setLocalVolume] = useState<number>(defaultVolume);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [audioError, setAudioError] = useState<string | null>(null);

  const safeUrl = isSafeHttpUrl(audioUrl) ? optimizeAudioStreamUrl(audioUrl) : '';

  const trackMeta = useMemo<ActiveTrackMeta>(
    () => ({
      id: trackId,
      title: trackTitle,
      author: authorName,
      mediaType: 'audio',
      coverUrl,
      coverTheme,
      durationSeconds: duration > 0 ? duration : initialDurationSeconds,
    }),
    [trackId, trackTitle, authorName, coverUrl, coverTheme, duration, initialDurationSeconds],
  );

  const applyVolume = useCallback(
    (vol: number, isMuted: boolean) => {
      const el = audioRef.current;
      if (!el) return;
      const effective = isMuted ? 0 : Math.min(1, Math.max(0, vol));
      el.muted = isMuted;

      try {
        el.volume = effective;
      } catch {
        // Ignore read-only volume assignment errors on iOS
      }

      const nativeIgnored =
        effective < 0.99 && Math.abs(el.volume - effective) > 0.05;

      if (nativeIgnored && !gainNodeRef.current && typeof window !== 'undefined') {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as {webkitAudioContext?: typeof AudioContext})
              .webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const source = ctx.createMediaElementSource(el);
            const gain = ctx.createGain();
            gain.gain.value = effective;
            source.connect(gain);
            gain.connect(ctx.destination);
            audioCtxRef.current = ctx;
            gainNodeRef.current = gain;
          }
        } catch {
          // Graceful fallback
        }
      }

      if (gainNodeRef.current) {
        gainNodeRef.current.gain.value = effective;
        if (audioCtxRef.current?.state === 'suspended') {
          void audioCtxRef.current.resume().catch(() => undefined);
        }
      }
    },
    [],
  );

  useEffect(() => {
    registerAudio(trackId, audioRef.current, trackMeta);
    return () => {
      registerAudio(trackId, null);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
        gainNodeRef.current = null;
      }
    };
  }, [trackId, registerAudio, trackMeta]);

  useEffect(() => {
    updateTrackMeta(trackId, trackMeta);
  }, [trackId, trackMeta, updateTrackMeta]);

  useEffect(() => {
    setLocalVolume(defaultVolume);
  }, [defaultVolume]);

  useEffect(() => {
    applyVolume(localVolume, muted);
  }, [localVolume, muted, applyVolume]);

  useEffect(() => {
    if (activeTrackId !== trackId && isPlaying) {
      setIsPlaying(false);
    }
  }, [activeTrackId, trackId, isPlaying]);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.some((entry) => entry.isIntersecting);
        if (intersecting) {
          setIsVisible(true);
        } else if (!isPlayingRef.current) {
          setIsVisible(false);
          setWaveformReady(false);
        }
      },
      {rootMargin: '360px 0px'},
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible || !safeUrl || fallbackMode) return;
    const container = waveformRef.current;
    const audioEl = audioRef.current;
    if (!container || !audioEl) return;

    let destroyed = false;
    const ws = WaveSurfer.create({
      container,
      media: audioEl,
      waveColor: isDarkSurface ? '#475569' : '#CBD5E1',
      progressColor: activeThemeMeta.accentHex,
      cursorColor: activeThemeMeta.secondaryHex,
      cursorWidth: 2,
      barWidth: 2.5,
      barGap: 2,
      barRadius: 3,
      height: 46,
      dragToSeek: true,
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
  }, [isVisible, safeUrl, trackId, fallbackMode]);

  useEffect(() => {
    wavesurferRef.current?.setOptions({
      waveColor: isDarkSurface ? '#475569' : '#CBD5E1',
      progressColor: activeThemeMeta.accentHex,
      cursorColor: activeThemeMeta.secondaryHex,
    });
  }, [isDarkSurface, activeThemeMeta.accentHex, activeThemeMeta.secondaryHex]);

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el || !safeUrl) {
      setAudioError('Invalid audio URL.');
      return;
    }
    setAudioError(null);

    if (el.paused) {
      if (maxPreviewSeconds && el.currentTime >= maxPreviewSeconds) {
        el.currentTime = 0;
        setCurrentTime(0);
      }
      requestPlay(trackId, trackMeta);
      applyVolume(localVolume, muted);
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => undefined);
      }
      try {
        await el.play();
        setIsPlaying(true);
      } catch (err) {
        apiLogger.error('WaveformPlayer', 'Playback failed', err, {trackId});
        setIsPlaying(false);
        notifyPaused(trackId);
        setAudioError('Could not stream this audio track.');
      }
    } else {
      el.pause();
      setIsPlaying(false);
      notifyPaused(trackId);
    }
  };

  const handleSeekToStart = () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
    try {
      wavesurferRef.current?.setTime(0);
    } catch {
      // Safe fallback
    }
  };

  const handleFallbackSeek = (e: ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const rawTarget = Number(e.target.value);
    if (!el || !Number.isFinite(rawTarget)) return;
    const targetTime = maxPreviewSeconds ? Math.min(maxPreviewSeconds, rawTarget) : rawTarget;
    el.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const handleVolumeChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    if (!Number.isFinite(next)) return;
    const clamped = Math.min(1, Math.max(0, next));
    setLocalVolume(clamped);
    const nextMuted = clamped === 0;
    setMuted(nextMuted);
    applyVolume(clamped, nextMuted);
  };

  const effectiveDuration =
    maxPreviewSeconds && duration > 0
      ? Math.min(duration, maxPreviewSeconds)
      : maxPreviewSeconds ?? duration;

  const progressPercent =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  if (!safeUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-[#FF4D5A]/30 bg-[#FF4D5A]/10 px-3 py-2.5 text-xs text-rose-600 dark:text-rose-300">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Audio source unavailable.</span>
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={`rounded-xl border px-3 py-2.5 transition-all duration-150 ${
        isPlaying
          ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] shadow-[0_0_24px_-10px_var(--aftloz-glow)]'
          : 'border-zinc-200 bg-zinc-50 dark:border-white/[0.08] dark:bg-[#0B0A0E]'
      }`}
    >
      <audio
        ref={audioRef}
        src={safeUrl}
        preload="metadata"
        crossOrigin="anonymous"
        onLoadedMetadata={(e) => {
          const raw = e.currentTarget.duration;
          if (Number.isFinite(raw) && raw > 0) setDuration(raw);
          applyVolume(localVolume, muted);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (maxPreviewSeconds && el.currentTime >= maxPreviewSeconds) {
            el.pause();
            el.currentTime = 0;
            setCurrentTime(0);
            setIsPlaying(false);
            notifyPaused(trackId);
            return;
          }
          setCurrentTime(el.currentTime);
        }}
        onPause={() => {
          setIsPlaying(false);
          notifyPaused(trackId);
        }}
        onPlay={() => {
          requestPlay(trackId, trackMeta);
          setIsPlaying(true);
        }}
        onEnded={() => {
          const el = audioRef.current;
          if (isLooping && el) {
            el.currentTime = 0;
            setCurrentTime(0);
            try {
              wavesurferRef.current?.setTime(0);
            } catch {
              // Ignore
            }
            requestPlay(trackId, trackMeta);
            void el
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => {
                setIsPlaying(false);
                notifyPaused(trackId);
              });
            return;
          }
          setIsPlaying(false);
          setCurrentTime(0);
          handleTrackEnded(trackId);
        }}
        onError={() => {
          setIsPlaying(false);
          notifyPaused(trackId);
          setAudioError('Audio failed to load.');
        }}
      />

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
          className={`aftloz-touch flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
            isPlaying
              ? 'shadow-[0_6px_18px_-4px_var(--aftloz-glow)] hover:brightness-110'
              : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-[#19202e] dark:text-zinc-100 dark:hover:bg-[#232c3f]'
          }`}
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </motion.button>

        <div className="min-w-0 flex-1">
          {!fallbackMode ? (
            <div className="relative min-h-[46px] w-full">
              {!waveformReady ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center opacity-50"
                >
                  <div className="h-1.5 w-full animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
                </div>
              ) : null}
              <div
                ref={waveformRef}
                aria-label={`Waveform for ${trackTitle}`}
                style={{
                  touchAction: 'pan-y',
                  filter: isPlaying ? `drop-shadow(0 0 8px ${activeThemeMeta.accentHex}88)` : undefined,
                }}
                className="w-full cursor-pointer transition-[filter] duration-200"
              />
            </div>
          ) : (
            <div className="relative flex h-11 items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full transition-[width] duration-75"
                  style={{
                    width: `${progressPercent}%`,
                    backgroundColor: activeThemeMeta.accentHex,
                  }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={effectiveDuration > 0 ? effectiveDuration : 100}
                step={0.1}
                value={effectiveDuration > 0 ? currentTime : 0}
                disabled={effectiveDuration <= 0}
                onChange={handleFallbackSeek}
                aria-label={`Seek ${trackTitle}`}
                className="aftloz-scrub relative z-10 h-6 w-full disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
              {isPlaying ? <EqualizerBars playing className="shrink-0" /> : null}
              <span className="text-zinc-800 dark:text-zinc-200">
                {formatAudioTime(currentTime)}
              </span>
              <span>/</span>
              <span>{formatAudioTime(effectiveDuration)}</span>
              {maxPreviewSeconds ? (
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-500">
                  {maxPreviewSeconds}s Preview
                </span>
              ) : null}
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
                onClick={() => setIsLooping((prev) => !prev)}
                aria-pressed={isLooping}
                aria-label={isLooping ? `Disable loop for ${trackTitle}` : `Loop ${trackTitle}`}
                title={isLooping ? 'Loop ON' : 'Loop OFF'}
                className={`aftloz-touch flex h-8 w-8 items-center justify-center rounded-lg border transition-all ${
                  isLooping
                    ? 'aftloz-accent-soft shadow-[0_0_12px_-2px_var(--aftloz-glow)]'
                    : 'border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <div className="group/vol relative flex items-center rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !muted;
                    setMuted(nextMuted);
                    if (!nextMuted && localVolume === 0) {
                      setLocalVolume(0.75);
                      applyVolume(0.75, false);
                    } else {
                      applyVolume(localVolume, nextMuted);
                    }
                  }}
                  aria-label={muted ? 'Unmute track' : 'Mute track'}
                  title={muted ? 'Unmute' : 'Volume'}
                  className="flex h-7 w-7 items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                >
                  {muted || localVolume === 0 ? (
                    <VolumeX className="h-3.5 w-3.5 text-[#FF4D5A]" aria-hidden="true" />
                  ) : (
                    <Volume2 className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
                <div className="w-0 overflow-hidden opacity-0 transition-all duration-200 ease-out group-hover/vol:w-20 group-hover/vol:opacity-100 group-focus-within/vol:w-20 group-focus-within/vol:opacity-100 sm:group-hover/vol:w-24 sm:group-focus-within/vol:w-24">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : localVolume}
                    onChange={handleVolumeChange}
                    aria-label={`Volume for ${trackTitle}`}
                    style={{accentColor: activeThemeMeta.accentHex}}
                    className="ml-1 mr-1.5 h-2 w-16 sm:w-20 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {audioError ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-[#FF4D5A]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{audioError}</span>
        </p>
      ) : null}
    </div>
  );
}
