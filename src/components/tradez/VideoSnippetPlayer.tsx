import {
  AlertCircle,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState, type ChangeEvent} from 'react';
import {useAudioPlayer, type ActiveTrackMeta} from '../../context/AudioPlayerContext';
import {useTheme} from '../../context/ThemeContext';
import {buildVideoPosterUrl} from '../../lib/cloudinaryUrl';
import {formatAudioTime} from '../../lib/formatters';
import {apiLogger} from '../../lib/logger';
import {isSafeHttpUrl} from '../../lib/validation';

interface VideoSnippetPlayerProps {
  trackId: string;
  videoUrl: string;
  initialDurationSeconds?: number | null;
  title: string;
  authorName?: string;
  maxPreviewSeconds?: number;
}

export function VideoSnippetPlayer({
  trackId,
  videoUrl,
  initialDurationSeconds = null,
  title,
  authorName = 'AFTLOZ Artist',
  maxPreviewSeconds,
}: VideoSnippetPlayerProps) {
  const {
    activeTrackId,
    defaultVolume,
    registerAudio,
    updateTrackMeta,
    requestPlay,
    notifyPaused,
    handleTrackEnded,
  } = useAudioPlayer();
  const {activeThemeMeta} = useTheme();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(defaultVolume);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [videoError, setVideoError] = useState<string | null>(null);

  const safeUrl = isSafeHttpUrl(videoUrl) ? videoUrl : '';
  const posterUrl = useMemo(() => buildVideoPosterUrl(safeUrl), [safeUrl]);
  const effectiveSrc = useMemo(() => {
    if (!safeUrl) return '';
    return safeUrl.includes('#') ? safeUrl : `${safeUrl}#t=0.1`;
  }, [safeUrl]);

  const trackMeta = useMemo<ActiveTrackMeta>(
    () => ({
      id: trackId,
      title,
      author: authorName,
      mediaType: 'video',
      coverUrl: posterUrl ?? null,
      durationSeconds: duration > 0 ? duration : initialDurationSeconds,
    }),
    [trackId, title, authorName, posterUrl, duration, initialDurationSeconds],
  );

  useEffect(() => {
    registerAudio(trackId, videoRef.current, trackMeta);
    return () => registerAudio(trackId, null);
  }, [trackId, registerAudio, trackMeta]);

  useEffect(() => {
    updateTrackMeta(trackId, trackMeta);
  }, [trackId, trackMeta, updateTrackMeta]);

  useEffect(() => {
    setVolume(defaultVolume);
  }, [defaultVolume]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = isMuted;
    try {
      el.volume = isMuted ? 0 : volume;
    } catch {
      // Ignore read-only mobile volume
    }
  }, [volume, isMuted]);

  useEffect(() => {
    if (activeTrackId !== trackId && isPlaying) {
      setIsPlaying(false);
    }
  }, [activeTrackId, trackId, isPlaying]);

  const handleTogglePlay = async () => {
    const el = videoRef.current;
    if (!el || !safeUrl) {
      setVideoError('Invalid video URL.');
      return;
    }

    setVideoError(null);
    if (el.paused) {
      if (maxPreviewSeconds && el.currentTime >= maxPreviewSeconds) {
        el.currentTime = 0;
        setCurrentTime(0);
      }
      requestPlay(trackId, trackMeta);
      try {
        await el.play();
        setIsPlaying(true);
      } catch (err) {
        apiLogger.error('VideoSnippetPlayer', 'Video playback failed', err, {trackId});
        setIsPlaying(false);
        notifyPaused(trackId);
        setVideoError('Could not play this video demo.');
      }
    } else {
      el.pause();
      setIsPlaying(false);
      notifyPaused(trackId);
    }
  };

  const handleToggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    const nextMuted = !isMuted;
    el.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted && volume === 0) {
      setVolume(0.75);
    }
  };

  const handleVolumeChange = (e: ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    if (!Number.isFinite(next)) return;
    const clamped = Math.min(1, Math.max(0, next));
    setVolume(clamped);
    setIsMuted(clamped === 0);
  };

  const handleFullscreen = () => {
    const el = videoRef.current;
    if (el?.requestFullscreen) {
      void el.requestFullscreen();
    }
  };

  const handleSeek = (e: ChangeEvent<HTMLInputElement>) => {
    const el = videoRef.current;
    const rawTarget = Number(e.target.value);
    if (!el || !Number.isFinite(rawTarget)) return;
    const targetTime = maxPreviewSeconds ? Math.min(maxPreviewSeconds, rawTarget) : rawTarget;
    el.currentTime = targetTime;
    setCurrentTime(targetTime);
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
        <span>Video source unavailable.</span>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-xl border transition-all duration-150 ${
        isPlaying
          ? 'border-[var(--aftloz-accent-border)] bg-black shadow-[0_0_24px_-10px_var(--aftloz-glow)]'
          : 'border-zinc-200 bg-black dark:border-white/[0.08]'
      }`}
    >
      <div className="relative aspect-video w-full bg-black">
        <video
          ref={videoRef}
          src={effectiveSrc}
          poster={posterUrl}
          preload="metadata"
          playsInline
          onClick={handleTogglePlay}
          onLoadedMetadata={(e) => {
            const raw = e.currentTarget.duration;
            if (Number.isFinite(raw) && raw > 0) setDuration(raw);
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
            setIsPlaying(false);
            setCurrentTime(0);
            handleTrackEnded(trackId);
          }}
          onError={() => {
            setIsPlaying(false);
            notifyPaused(trackId);
            setVideoError('Video failed to load.');
          }}
          className="h-full w-full cursor-pointer object-contain"
        />

        {!isPlaying && !videoError ? (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={`Play ${title}`}
            className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors hover:bg-black/35"
          >
            <span className="aftloz-accent-bg flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95">
              <Play className="ml-0.5 h-6 w-6 fill-current" />
            </span>
          </button>
        ) : null}

        {maxPreviewSeconds ? (
          <span className="absolute right-2.5 top-2.5 rounded-lg bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-400 backdrop-blur-md">
            {maxPreviewSeconds}s Blind Preview
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] bg-[#0B0A0E] px-3 py-2 text-zinc-200">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? `Pause ${title}` : `Play ${title}`}
          className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-lg text-zinc-200 transition-colors hover:bg-white/[0.06] hover:text-[var(--aftloz-accent)]"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        <div className="min-w-[100px] flex-1">
          <div className="relative flex h-6 items-center">
            <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="aftloz-accent-bg h-full transition-[width] duration-75"
                style={{width: `${progressPercent}%`}}
              />
            </div>
            <input
              type="range"
              min={0}
              max={effectiveDuration > 0 ? effectiveDuration : 100}
              step={0.1}
              value={effectiveDuration > 0 ? currentTime : 0}
              disabled={effectiveDuration <= 0}
              onChange={handleSeek}
              aria-label={`Seek ${title}`}
              className="aftloz-scrub relative z-10 h-6 w-full disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
        </div>

        <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">
          {formatAudioTime(currentTime)} / {formatAudioTime(effectiveDuration)}
        </span>

        <div className="group/vol flex shrink-0 items-center rounded-lg border border-white/[0.08] bg-[var(--aftloz-surface)] p-0.5">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
            className="flex h-7 w-7 items-center justify-center text-zinc-300 hover:text-white"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="h-3.5 w-3.5 text-[#FF4D5A]" />
            ) : (
              <Volume2 className="aftloz-accent-text h-3.5 w-3.5" />
            )}
          </button>
          <div className="w-0 overflow-hidden opacity-0 transition-all duration-200 ease-out group-hover/vol:w-16 group-hover/vol:opacity-100 group-focus-within/vol:w-16 group-focus-within/vol:opacity-100">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              aria-label={`Volume for ${title}`}
              style={{accentColor: activeThemeMeta.accentHex}}
              className="ml-1 mr-1.5 h-1.5 w-14 cursor-pointer"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleFullscreen}
          aria-label="Fullscreen video"
          className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {videoError ? (
        <p className="flex items-center gap-1.5 bg-[#FF4D5A]/15 px-3 py-2 text-xs text-rose-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{videoError}</span>
        </p>
      ) : null}
    </div>
  );
}
