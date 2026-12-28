import {
  AlertCircle,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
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
  compactStage?: boolean;
}

export function VideoSnippetPlayer({
  trackId,
  videoUrl,
  initialDurationSeconds = null,
  title,
  authorName = 'AFTLOZ Artist',
  compactStage = false,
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
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const clockRef = useRef<HTMLSpanElement | null>(null);

  const [hasInteracted, setHasInteracted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(defaultVolume);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDurationSeconds && initialDurationSeconds > 0 ? initialDurationSeconds : 0,
  );
  const [videoError, setVideoError] = useState<string | null>(null);
  const [posterFailed, setPosterFailed] = useState(false);

  // Stream the original MP4 directly so first-click playback never stalls on on-the-fly vc_auto transcoding.
  const safeUrl = isSafeHttpUrl(videoUrl) ? videoUrl : '';
  const posterUrl = useMemo(() => buildVideoPosterUrl(safeUrl), [safeUrl]);

  useEffect(() => {
    setPosterFailed(false);
  }, [posterUrl]);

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

  // Smooth 60fps progress loop via direct DOM refs while playing.
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      const el = videoRef.current;
      if (el && !scrubbingRef.current) {
        const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
        const pct = dur > 0 ? Math.min(100, Math.max(0, (el.currentTime / dur) * 100)) : 0;
        if (progressFillRef.current) {
          progressFillRef.current.style.width = `${pct}%`;
        }
        if (clockRef.current) {
          clockRef.current.textContent = `${formatAudioTime(el.currentTime)} / ${formatAudioTime(dur)}`;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, duration]);

  const handleTogglePlay = async () => {
    const el = videoRef.current;
    if (!el || !safeUrl) {
      setVideoError('Invalid video URL.');
      return;
    }

    setHasInteracted(true);
    setVideoError(null);
    if (el.getAttribute('src') !== safeUrl) {
      el.src = safeUrl;
      el.load();
    }
    if (el.paused) {
      requestPlay(trackId, trackMeta);
      try {
        await el.play();
        setVideoError(null);
        setIsPlaying(true);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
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
    const el = videoRef.current as
      | (HTMLVideoElement & {webkitEnterFullscreen?: () => void})
      | null;
    if (!el) return;
    if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => undefined);
    } else if (typeof el.webkitEnterFullscreen === 'function') {
      el.webkitEnterFullscreen();
    }
  };

  const seekToSeconds = (rawTarget: number) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(rawTarget)) return;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const clamped = dur > 0 ? Math.min(dur, Math.max(0, rawTarget)) : Math.max(0, rawTarget);
    const pct = dur > 0 ? Math.min(100, Math.max(0, (clamped / dur) * 100)) : 0;
    if (progressFillRef.current) {
      progressFillRef.current.style.width = `${pct}%`;
    }
    if (clockRef.current) {
      clockRef.current.textContent = `${formatAudioTime(clamped)} / ${formatAudioTime(dur)}`;
    }
    if (el.getAttribute('src') !== safeUrl && safeUrl) {
      setHasInteracted(true);
      el.src = safeUrl;
      el.load();
    }
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const scrubFromPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || effectiveDuration <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    seekToSeconds(ratio * effectiveDuration);
  };

  const handleScrubKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (effectiveDuration <= 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 2 : -2;
      const el = videoRef.current;
      const base = el ? el.currentTime : currentTime;
      seekToSeconds(base + delta);
    }
  };

  const effectiveDuration = duration;

  const progressPercent =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  if (!safeUrl) {
    return (
      <div className="flex h-full items-center justify-center gap-2 rounded-xl border border-[#B87A70]/30 bg-[#B87A70]/10 px-3 py-2.5 text-xs text-[#D19E95]">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>Video source unavailable.</span>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-xl border transition-colors duration-150 ${
        compactStage ? 'h-full' : ''
      } ${
        isPlaying
          ? 'border-[var(--aftloz-accent-border)] bg-[#09090A]'
          : 'border-zinc-200/75 bg-[#09090A] dark:border-white/[0.06]'
      }`}
    >
      <div
        className={`relative flex w-full items-center justify-center overflow-hidden bg-[#09090A] ${
          compactStage
            ? 'min-h-0 flex-1'
            : 'min-h-[180px] max-h-[260px] sm:max-h-[320px]'
        }`}
      >
        {!hasInteracted && posterUrl && !posterFailed ? (
          <img
            src={posterUrl}
            alt={title}
            loading="lazy"
            onClick={handleTogglePlay}
            onError={() => setPosterFailed(true)}
            className={`w-full cursor-pointer bg-[#09090A] ${
              compactStage
                ? 'h-full object-cover'
                : 'max-h-[260px] object-contain sm:max-h-[320px]'
            }`}
          />
        ) : null}

        <video
          ref={videoRef}
          src={hasInteracted ? safeUrl : undefined}
          data-deferred-src={safeUrl}
          poster={posterUrl}
          preload="none"
          playsInline
          onClick={handleTogglePlay}
          onLoadedMetadata={(e) => {
            setVideoError(null);
            const raw = e.currentTarget.duration;
            if (Number.isFinite(raw) && raw > 0) setDuration(raw);
          }}
          onCanPlay={() => {
            setVideoError(null);
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onPause={() => {
            setIsPlaying(false);
            notifyPaused(trackId);
          }}
          onPlay={() => {
            setHasInteracted(true);
            setVideoError(null);
            requestPlay(trackId, trackMeta);
            setIsPlaying(true);
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
            handleTrackEnded(trackId);
          }}
          onError={() => {
            if (!videoRef.current?.getAttribute('src')) return;
            setIsPlaying(false);
            notifyPaused(trackId);
            setVideoError('Could not play this video demo.');
          }}
          className={`w-full cursor-pointer bg-[#09090A] [&:fullscreen]:h-full [&:fullscreen]:max-h-none ${
            compactStage
              ? 'h-full object-contain'
              : 'max-h-[260px] object-contain sm:max-h-[320px]'
          } ${
            !hasInteracted && posterUrl && !posterFailed ? 'hidden' : 'block'
          }`}
        />

        {!isPlaying && !videoError ? (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={`Play ${title}`}
            className="group absolute inset-0 flex items-center justify-center bg-black/25 transition-colors hover:bg-black/40"
          >
            <span
              className={`flex items-center justify-center rounded-full bg-black/70 text-[#F4F2EE] ring-1 ring-white/25 backdrop-blur-sm transition-all group-hover:scale-110 group-hover:bg-[var(--aftloz-accent)] group-hover:text-[var(--aftloz-accent-contrast)] group-hover:ring-transparent active:scale-95 ${
                compactStage ? 'h-10 w-10' : 'h-12 w-12'
              }`}
            >
              <Play className={`ml-0.5 fill-current ${compactStage ? 'h-4 w-4' : 'h-5 w-5'}`} />
            </span>
          </button>
        ) : null}
      </div>

      <div
        className={`flex shrink-0 items-center border-t border-white/[0.06] bg-[#0B0B0D] text-zinc-200 ${
          compactStage ? 'h-7 gap-1.5 px-2' : 'flex-wrap gap-2 px-3 py-2'
        }`}
      >
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? `Pause ${title}` : `Play ${title}`}
          className={`flex shrink-0 items-center justify-center rounded-md text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-[var(--aftloz-accent)] ${
            compactStage ? 'h-5 w-5' : 'min-h-[38px] min-w-[38px]'
          }`}
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        <div className="min-w-[100px] flex-1">
          <div
            role="slider"
            tabIndex={effectiveDuration > 0 ? 0 : -1}
            aria-label={`Seek ${title}`}
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(currentTime)}
            aria-disabled={effectiveDuration <= 0}
            onKeyDown={handleScrubKeyDown}
            onPointerDown={(e) => {
              if (effectiveDuration <= 0) return;
              scrubbingRef.current = true;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              scrubFromPointer(e);
            }}
            onPointerMove={(e) => {
              if (!scrubbingRef.current) return;
              scrubFromPointer(e);
            }}
            onPointerUp={(e) => {
              scrubbingRef.current = false;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
            }}
            onPointerCancel={() => {
              scrubbingRef.current = false;
            }}
            className={`group/vscrub relative flex h-6 w-full touch-none select-none items-center ${
              effectiveDuration > 0 ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
            }`}
          >
            <div className="relative h-1.5 w-full rounded-full bg-zinc-800">
              <div
                ref={progressFillRef}
                className="aftloz-accent-bg relative h-full rounded-full"
                style={{width: `${progressPercent}%`}}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 top-1/2 h-2.5 w-2.5 translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0B0B0D] shadow-sm transition-transform duration-150 group-hover/vscrub:scale-110"
                  style={{backgroundColor: activeThemeMeta.accentHex}}
                />
              </div>
            </div>
          </div>
        </div>

        <span
          ref={clockRef}
          className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400"
        >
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
              <VolumeX className="h-3.5 w-3.5 text-[#B87A70]" />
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
          className={`flex shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100 ${
            compactStage ? 'h-5 w-5' : 'min-h-[38px] min-w-[38px]'
          }`}
        >
          <Maximize2 className={compactStage ? 'h-3 w-3' : 'h-4 w-4'} />
        </button>
      </div>

      {videoError ? (
        <p className="flex items-center gap-1.5 bg-[#B87A70]/15 px-3 py-1.5 text-[11px] text-[#D19E95]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{videoError}</span>
        </p>
      ) : null}
    </div>
  );
}
