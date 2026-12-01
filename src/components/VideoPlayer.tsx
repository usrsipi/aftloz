import {
  AlertCircle,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {useEffect, useRef, useState, type ChangeEvent} from 'react';
import {useAudioPlayer} from '../context/AudioPlayerContext';
import {formatAudioTime} from '../lib/formatters';
import {apiLogger} from '../lib/logger';
import {isSafeHttpUrl} from '../lib/validation';

interface VideoPlayerProps {
  trackId: string;
  videoUrl: string;
  initialDurationSeconds: number | null;
  title: string;
}

export function VideoPlayer({
  trackId,
  videoUrl,
  initialDurationSeconds,
  title,
}: VideoPlayerProps) {
  const {activeTrackId, registerAudio, requestPlay, notifyPaused} = useAudioPlayer();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [videoError, setVideoError] = useState<string | null>(null);

  const safeUrl = isSafeHttpUrl(videoUrl) ? videoUrl : '';

  useEffect(() => {
    const el = videoRef.current;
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

  const handleTogglePlay = async () => {
    const el = videoRef.current;
    if (!el || !safeUrl) {
      setVideoError('Invalid video URL.');
      return;
    }

    setVideoError(null);

    if (el.paused) {
      requestPlay(trackId);
      try {
        await el.play();
        setIsPlaying(true);
      } catch (err) {
        apiLogger.error('VideoPlayer', 'Video playback failed', err, {trackId});
        setIsPlaying(false);
        notifyPaused(trackId);
        setVideoError('Could not play this video snippet.');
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
    el.muted = !el.muted;
    setIsMuted(el.muted);
  };

  const handleFullscreen = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.requestFullscreen) {
      void el.requestFullscreen();
    }
  };

  const handleSeek = (e: ChangeEvent<HTMLInputElement>) => {
    const el = videoRef.current;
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
        <span>Video source unavailable.</span>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-xl border transition-colors duration-150 ${
        isPlaying
          ? 'border-teal-500/50 bg-zinc-950'
          : 'border-zinc-200 bg-zinc-950 dark:border-zinc-800'
      }`}
    >
      <div className="relative aspect-video w-full bg-black">
        <video
          ref={videoRef}
          src={safeUrl}
          preload="metadata"
          playsInline
          onClick={handleTogglePlay}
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
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-teal-500/95 text-zinc-950 shadow-lg transition-transform hover:scale-105 active:scale-95">
              <Play className="ml-0.5 h-6 w-6 fill-current" />
            </span>
          </button>
        ) : null}
      </div>

      {/* Compact inline video transport bar */}
      <div className="flex items-center gap-2 border-t border-zinc-800 bg-[#0E1116] px-3 py-2 text-zinc-200">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? `Pause ${title}` : `Play ${title}`}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-teal-400"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="relative flex h-6 items-center">
            <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-zinc-800">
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
              onChange={handleSeek}
              aria-label={`Seek ${title}`}
              className="aftloz-scrub relative z-10 h-6 w-full disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
        </div>

        <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">
          {formatAudioTime(currentTime)} / {formatAudioTime(duration)}
        </span>

        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={isMuted ? 'Unmute video' : 'Mute video'}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          {isMuted ? (
            <VolumeX className="h-4 w-4" />
          ) : (
            <Volume2 className="h-4 w-4" />
          )}
        </button>

        <button
          type="button"
          onClick={handleFullscreen}
          aria-label="Fullscreen video"
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {videoError ? (
        <p className="flex items-center gap-1.5 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{videoError}</span>
        </p>
      ) : null}
    </div>
  );
}
