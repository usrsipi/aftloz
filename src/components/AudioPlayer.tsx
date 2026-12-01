import {AlertCircle, Pause, Play, Volume2} from 'lucide-react';
import {useEffect, useRef, useState, type ChangeEvent} from 'react';
import WaveSurfer from 'wavesurfer.js';
import {useAudioPlayer} from '../context/AudioPlayerContext';
import {useTheme} from '../context/ThemeContext';
import {formatAudioTime} from '../lib/formatters';
import {apiLogger} from '../lib/logger';
import {isSafeHttpUrl} from '../lib/validation';

interface AudioPlayerProps {
  trackId: string;
  audioUrl: string;
  initialDurationSeconds: number | null;
  trackTitle: string;
}

export function AudioPlayer({
  trackId,
  audioUrl,
  initialDurationSeconds,
  trackTitle,
}: AudioPlayerProps) {
  const {activeTrackId, registerAudio, requestPlay, notifyPaused} = useAudioPlayer();
  const {theme} = useTheme();

  const containerWrapperRef = useRef<HTMLDivElement | null>(null);
  const waveformElRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);

  const [isVisibleNearViewport, setIsVisibleNearViewport] = useState(false);
  const [waveformReady, setWaveformReady] = useState(false);
  const [waveformFallback, setWaveformFallback] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [audioError, setAudioError] = useState<string | null>(null);

  const safeUrl = isSafeHttpUrl(audioUrl) ? audioUrl : '';

  useEffect(() => {
    const el = audioRef.current;
    registerAudio(trackId, el);
    return () => {
      registerAudio(trackId, null);
    };
  }, [trackId, registerAudio]);

  useEffect(() => {
    if (activeTrackId !== trackId && isPlaying) {
      setIsPlaying(false);
    }
  }, [activeTrackId, trackId, isPlaying]);

  // Lazy-init WaveSurfer only when the card enters or nears the viewport
  useEffect(() => {
    const target = containerWrapperRef.current;
    if (!target || isVisibleNearViewport) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisibleNearViewport(true);
          observer.disconnect();
        }
      },
      {rootMargin: '250px 0px'},
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [isVisibleNearViewport]);

  // Create WaveSurfer bound to the native <audio> element
  useEffect(() => {
    if (!isVisibleNearViewport || !safeUrl || waveformFallback) return;
    const container = waveformElRef.current;
    const audioEl = audioRef.current;
    if (!container || !audioEl) return;

    const waveColor = theme === 'dark' ? '#3B4252' : '#CBD5E1';
    const progressColor = '#14B8A6';

    let destroyed = false;
    const ws = WaveSurfer.create({
      container,
      media: audioEl,
      waveColor,
      progressColor,
      cursorColor: '#F59E0B',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      height: 44,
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
      apiLogger.warn('AudioPlayer', 'Waveform decode fell back to standard seek bar', {
        trackId,
        reason: err instanceof Error ? err.message : String(err),
      });
      setWaveformFallback(true);
      setWaveformReady(false);
    });

    return () => {
      destroyed = true;
      wavesurferRef.current = null;
      ws.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisibleNearViewport, safeUrl, trackId, waveformFallback]);

  // Sync waveform colors dynamically on light/dark theme toggle
  useEffect(() => {
    const ws = wavesurferRef.current;
    if (!ws) return;
    ws.setOptions({
      waveColor: theme === 'dark' ? '#3B4252' : '#CBD5E1',
      progressColor: '#14B8A6',
    });
  }, [theme]);

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el || !safeUrl) {
      setAudioError('Invalid audio URL.');
      return;
    }

    setAudioError(null);

    if (el.paused) {
      requestPlay(trackId);
      try {
        await el.play();
        setIsPlaying(true);
      } catch (err) {
        apiLogger.error('AudioPlayer', 'Playback failed', err, {trackId});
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

  const handleFallbackSeek = (e: ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const targetTime = Number(e.target.value);
    if (!el || !Number.isFinite(targetTime)) return;
    el.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  if (!safeUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-600 dark:text-rose-300">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Audio source unavailable.</span>
      </div>
    );
  }

  return (
    <div
      ref={containerWrapperRef}
      className={`rounded-xl border px-3 py-3 transition-colors duration-150 ${
        isPlaying
          ? 'border-teal-500/50 bg-teal-500/[0.06] dark:bg-teal-500/[0.08]'
          : 'border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#0E1116]'
      }`}
    >
      <audio
        ref={audioRef}
        src={safeUrl}
        preload="metadata"
        crossOrigin="anonymous"
        onLoadedMetadata={(e) => {
          const raw = e.currentTarget.duration;
          if (Number.isFinite(raw) && raw > 0) {
            setDuration(raw);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPause={() => {
          setIsPlaying(false);
          notifyPaused(trackId);
        }}
        onPlay={() => {
          requestPlay(trackId);
          setIsPlaying(true);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          notifyPaused(trackId);
        }}
        onError={() => {
          setIsPlaying(false);
          notifyPaused(trackId);
          setAudioError('Audio failed to load.');
        }}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? `Pause ${trackTitle}` : `Play ${trackTitle}`}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-all duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 ${
            isPlaying
              ? 'bg-teal-500 text-zinc-950 shadow-sm shadow-teal-500/25 hover:bg-teal-400'
              : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700'
          }`}
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          {!waveformFallback ? (
            <div className="relative min-h-[44px] w-full">
              {!waveformReady ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center gap-1 opacity-50"
                >
                  <div className="h-1.5 w-full animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
                </div>
              ) : null}
              <div
                ref={waveformElRef}
                aria-label={`Interactive audio waveform for ${trackTitle}`}
                style={{touchAction: 'pan-y'}}
                className="w-full cursor-pointer"
              />
            </div>
          ) : (
            <div className="relative flex h-11 items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full bg-teal-500 transition-[width] duration-75"
                  style={{width: `${progressPercent}%`}}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 100}
                step={0.1}
                value={duration > 0 ? currentTime : 0}
                disabled={duration <= 0}
                onChange={handleFallbackSeek}
                aria-label={`Seek ${trackTitle}`}
                className="aftloz-scrub relative z-10 h-6 w-full disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>
          )}

          <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            <span>{formatAudioTime(currentTime)}</span>
            <span className="flex items-center gap-1">
              <Volume2 className="h-3 w-3 opacity-70" aria-hidden="true" />
              {formatAudioTime(duration)}
            </span>
          </div>
        </div>
      </div>

      {audioError ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{audioError}</span>
        </p>
      ) : null}
    </div>
  );
}
