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
import {useEffect, useMemo, useRef, useState, type ChangeEvent} from 'react';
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
}

const FALLBACK_WAVE_BARS = Array.from({length: 48}, (_, idx) => {
  const wave = Math.sin(idx * 0.65) * 0.35 + Math.cos(idx * 1.35) * 0.25 + 0.55;
  return Math.max(22, Math.min(96, Math.round(wave * 75)));
});

export function WaveformPlayer({
  trackId,
  audioUrl,
  initialDurationSeconds,
  trackTitle,
  authorName = 'AFTLOZ Artist',
  coverUrl = null,
  coverTheme = null,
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
  } = useAudioPlayer();
  const {isDarkSurface, activeThemeMeta} = useTheme();

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);
  const prevNonZeroVolRef = useRef<number>(defaultVolume > 0 ? defaultVolume : 0.85);

  const [isVisible, setIsVisible] = useState(false);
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

  const trackMetaRef = useRef(trackMeta);
  trackMetaRef.current = trackMeta;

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
    if (!container) return;

    let destroyed = false;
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
      height: 46,
      interact: true,
      dragToSeek: true,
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
      if (isActiveRef.current && globalCurrentTime > 0) {
        try {
          ws.setTime(globalCurrentTime);
        } catch {
          // Ignore sync failure
        }
      }
    });

    ws.on('interaction', (newTime) => {
      if (destroyed || !Number.isFinite(newTime)) return;
      if (isActiveRef.current) {
        seekTo(newTime);
      } else {
        requestPlay(trackId, trackMetaRef.current, newTime);
      }
    });

    ws.on('drag', (relativeX) => {
      if (destroyed || !Number.isFinite(relativeX)) return;
      const dur = ws.getDuration();
      if (!Number.isFinite(dur) || dur <= 0) return;
      const nextTime = Math.max(0, Math.min(dur, relativeX * dur));
      if (isActiveRef.current) {
        seekTo(nextTime);
      } else {
        requestPlay(trackId, trackMetaRef.current, nextTime);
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

  useEffect(() => {
    const ws = wavesurferRef.current;
    if (!ws || !waveformReady) return;
    const targetTime = isActive ? currentTime : 0;
    try {
      if (Math.abs(ws.getCurrentTime() - targetTime) > 0.2) {
        ws.setTime(targetTime);
      }
    } catch {
      // Safe fallback
    }
  }, [isActive, currentTime, waveformReady]);

  const handleTogglePlay = () => {
    if (!safeUrl) {
      setAudioError('Invalid audio URL.');
      return;
    }
    setAudioError(null);
    if (isActive) {
      togglePlayPause();
    } else {
      requestPlay(trackId, trackMeta);
    }
  };

  const handleSeekToStart = () => {
    if (!safeUrl) return;
    if (isActive) {
      seekTo(0);
    } else {
      requestPlay(trackId, trackMeta, 0);
    }
    try {
      wavesurferRef.current?.setTime(0);
    } catch {
      // Safe fallback
    }
  };

  const seekByClientX = (clientX: number, el: HTMLDivElement | null) => {
    if (!el || effectiveDuration <= 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const target = ratio * effectiveDuration;
    if (isActive) {
      seekTo(target);
    } else {
      requestPlay(trackId, trackMeta, target);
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
                  role={effectiveDuration > 0 ? 'slider' : undefined}
                  aria-label={`Seek ${trackTitle}`}
                  aria-valuemin={0}
                  aria-valuemax={Math.round(effectiveDuration)}
                  aria-valuenow={Math.round(currentTime)}
                  onPointerDown={(e) => {
                    if (effectiveDuration <= 0) return;
                    isScrubbingRef.current = true;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    seekByClientX(e.clientX, e.currentTarget);
                  }}
                  onPointerMove={(e) => {
                    if (!isScrubbingRef.current) return;
                    seekByClientX(e.clientX, e.currentTarget);
                  }}
                  onPointerUp={(e) => {
                    isScrubbingRef.current = false;
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                  }}
                  onPointerCancel={() => {
                    isScrubbingRef.current = false;
                  }}
                  className={`absolute inset-0 z-10 flex items-center gap-[2px] px-0.5 ${
                    effectiveDuration > 0 ? 'cursor-pointer touch-none' : 'pointer-events-none opacity-55'
                  }`}
                >
                  {FALLBACK_WAVE_BARS.map((heightPct, idx) => {
                    const barPct = ((idx + 0.5) / FALLBACK_WAVE_BARS.length) * 100;
                    const played = barPct <= progressPercent;
                    return (
                      <span
                        key={idx}
                        className="flex-1 rounded-full transition-colors"
                        style={{
                          height: `${Math.max(18, Math.round(heightPct * 0.44))}px`,
                          backgroundColor: played
                            ? activeThemeMeta.accentHex
                            : isDarkSurface
                              ? '#334155'
                              : '#CBD5E1',
                          opacity: played ? 1 : 0.65,
                        }}
                      />
                    );
                  })}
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
            <div
              ref={scrubTrackRef}
              role="slider"
              tabIndex={0}
              aria-label={`Seek ${trackTitle}`}
              aria-valuemin={0}
              aria-valuemax={Math.round(effectiveDuration)}
              aria-valuenow={Math.round(currentTime)}
              onKeyDown={(e) => {
                if (effectiveDuration <= 0) return;
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const delta = e.key === 'ArrowRight' ? 2 : -2;
                  const next = Math.min(effectiveDuration, Math.max(0, currentTime + delta));
                  if (isActive) seekTo(next);
                  else requestPlay(trackId, trackMeta, next);
                }
              }}
              onPointerDown={(e) => {
                if (effectiveDuration <= 0) return;
                isScrubbingRef.current = true;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                seekByClientX(e.clientX, e.currentTarget);
              }}
              onPointerMove={(e) => {
                if (!isScrubbingRef.current) return;
                seekByClientX(e.clientX, e.currentTarget);
              }}
              onPointerUp={(e) => {
                isScrubbingRef.current = false;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
              }}
              onPointerCancel={() => {
                isScrubbingRef.current = false;
              }}
              className="relative flex h-11 cursor-pointer touch-none select-none items-center gap-[2px] px-0.5"
            >
              {FALLBACK_WAVE_BARS.map((heightPct, idx) => {
                const barPct = ((idx + 0.5) / FALLBACK_WAVE_BARS.length) * 100;
                const played = barPct <= progressPercent;
                return (
                  <span
                    key={idx}
                    className="flex-1 rounded-full transition-colors"
                    style={{
                      height: `${Math.max(16, Math.round(heightPct * 0.44))}px`,
                      backgroundColor: played
                        ? activeThemeMeta.accentHex
                        : isDarkSurface
                          ? '#475569'
                          : '#CBD5E1',
                    }}
                  />
                );
              })}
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
                  onClick={handleToggleMute}
                  aria-label={defaultVolume === 0 ? 'Unmute track' : 'Mute track'}
                  title={defaultVolume === 0 ? 'Unmute' : 'Volume'}
                  className="flex h-7 w-7 items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                >
                  {defaultVolume === 0 ? (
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
                    value={defaultVolume}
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
