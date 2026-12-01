import {AlertCircle, Pause, Play, Volume2} from 'lucide-react';
import {useEffect, useRef, useState, type ChangeEvent} from 'react';
import WaveSurfer from 'wavesurfer.js';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {useTheme} from '../../context/ThemeContext';
import {formatAudioTime} from '../../lib/formatters';
import {apiLogger} from '../../lib/logger';
import {isSafeHttpUrl} from '../../lib/validation';

interface WaveformPlayerProps {
  trackId: string;
  audioUrl: string;
  initialDurationSeconds: number | null;
  trackTitle: string;
}

export function WaveformPlayer({
  trackId,
  audioUrl,
  initialDurationSeconds,
  trackTitle,
}: WaveformPlayerProps) {
  const {activeTrackId, registerAudio, requestPlay, notifyPaused, handleTrackEnded} =
    useAudioPlayer();
  const {isDarkSurface} = useTheme();

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);

  const [isVisible, setIsVisible] = useState(false);
  const [waveformReady, setWaveformReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [audioError, setAudioError] = useState<string | null>(null);

  const safeUrl = isSafeHttpUrl(audioUrl) ? audioUrl : '';

  useEffect(() => {
    registerAudio(trackId, audioRef.current);
    return () => registerAudio(trackId, null);
  }, [trackId, registerAudio]);

  useEffect(() => {
    if (activeTrackId !== trackId && isPlaying) {
      setIsPlaying(false);
    }
  }, [activeTrackId, trackId, isPlaying]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || isVisible) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      {rootMargin: '240px 0px'},
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible || !safeUrl || fallbackMode) return;
    const container = waveformRef.current;
    const audioEl = audioRef.current;
    if (!container || !audioEl) return;

    let destroyed = false;
    const ws = WaveSurfer.create({
      container,
      media: audioEl,
      waveColor: isDarkSurface ? '#2c3446' : '#CBD5E1',
      progressColor: '#00F0FF',
      cursorColor: '#FFB800',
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
      waveColor: isDarkSurface ? '#2c3446' : '#CBD5E1',
      progressColor: '#00F0FF',
    });
  }, [isDarkSurface]);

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
      <div className="flex items-center gap-2 rounded-xl border border-[#FF4D5A]/30 bg-[#FF4D5A]/10 px-3 py-2.5 text-xs text-rose-600 dark:text-rose-300">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Audio source unavailable.</span>
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={`rounded-xl border px-3 py-3 transition-all duration-150 ${
        isPlaying
          ? 'border-[#00F0FF]/55 bg-[#00F0FF]/[0.06] shadow-[0_0_24px_-10px_rgba(0,240,255,0.45)]'
          : 'border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#090a0f]'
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
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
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
          handleTrackEnded(trackId);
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
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-all duration-150 active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00F0FF] ${
            isPlaying
              ? 'bg-[#00F0FF] text-[#05080d] shadow-md shadow-[#00F0FF]/35 hover:brightness-110'
              : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-[#19202e] dark:text-zinc-100 dark:hover:bg-[#232c3f]'
          }`}
        >
          {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
        </button>

        <div className="min-w-0 flex-1">
          {!fallbackMode ? (
            <div className="relative min-h-[44px] w-full">
              {!waveformReady ? (
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center opacity-50">
                  <div className="h-1.5 w-full animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
                </div>
              ) : null}
              <div
                ref={waveformRef}
                aria-label={`Waveform for ${trackTitle}`}
                style={{touchAction: 'pan-y'}}
                className="w-full cursor-pointer"
              />
            </div>
          ) : (
            <div className="relative flex h-11 items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div className="h-full bg-[#00F0FF] transition-[width] duration-75" style={{width: `${progressPercent}%`}} />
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

          <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
            <span>{formatAudioTime(currentTime)}</span>
            <span className="flex items-center gap-1">
              <Volume2 className="h-3 w-3 opacity-70" aria-hidden="true" />
              {formatAudioTime(duration)}
            </span>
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
