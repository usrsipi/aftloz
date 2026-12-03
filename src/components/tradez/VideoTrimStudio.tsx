import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  Loader2,
  Pause,
  Play,
  Scissors,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {useTheme} from '../../context/ThemeContext';
import {applyVideoTrimTransform} from '../../lib/cloudinaryUrl';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {MAX_VIDEO_DURATION_SECONDS} from '../../lib/validation';
import {uploadService} from '../../services/uploadService';

interface VideoTrimStudioProps {
  file: File;
  fallbackDuration: number | null;
  allowKeepOriginal?: boolean;
  onConfirmTrim: (result: {
    trimmedUrl: string;
    publicId: string;
    bytes: number;
    durationSeconds: number;
    originalFilename: string;
  }) => void;
  onCancel: () => void;
}

type DragTarget = 'start' | 'end' | 'window' | null;

const MIN_VIDEO_TRIM_SECONDS = 5;

export function VideoTrimStudio({
  file,
  fallbackDuration,
  allowKeepOriginal = false,
  onConfirmTrim,
  onCancel,
}: VideoTrimStudioProps) {
  const {activeThemeMeta} = useTheme();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    target: DragTarget;
    originClientX: number;
    originStart: number;
    originEnd: number;
  }>({
    target: null,
    originClientX: 0,
    originStart: 0,
    originEnd: 0,
  });

  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [duration, setDuration] = useState<number>(
    fallbackDuration && fallbackDuration > 0 ? fallbackDuration : 60,
  );
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(
    Math.min(MAX_VIDEO_DURATION_SECONDS, fallbackDuration && fallbackDuration > 0 ? fallbackDuration : 60),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const minClip = Math.min(MIN_VIDEO_TRIM_SECONDS, Math.max(1, duration));
  const clipLength = Math.max(0, endSec - startSec);

  const seekVideoTo = (sec: number) => {
    const el = videoRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(duration, sec));
    el.currentTime = clamped;
    setPlayheadSec(clamped);
  };

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    const raw = el.duration;
    if (Number.isFinite(raw) && raw > 0) {
      const rounded = Math.round(raw * 10) / 10;
      setDuration(rounded);
      setStartSec(0);
      setEndSec(Math.min(MAX_VIDEO_DURATION_SECONDS, rounded));
      setPlayheadSec(0);
    }
  };

  const handleTogglePlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      if (el.currentTime < startSec || el.currentTime >= endSec - 0.1) {
        el.currentTime = startSec;
      }
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const cur = el.currentTime;
    setPlayheadSec(cur);
    if (cur >= endSec) {
      el.currentTime = startSec;
      setPlayheadSec(startSec);
    }
  };

  const applyStartDelta = (delta: number) => {
    const next = Math.max(
      Math.max(0, endSec - MAX_VIDEO_DURATION_SECONDS),
      Math.min(Math.max(0, endSec - minClip), Number((startSec + delta).toFixed(1))),
    );
    setStartSec(next);
    seekVideoTo(next);
  };

  const applyEndDelta = (delta: number) => {
    const next = Math.max(
      Math.min(duration, startSec + minClip),
      Math.min(Math.min(duration, startSec + MAX_VIDEO_DURATION_SECONDS), Number((endSec + delta).toFixed(1))),
    );
    setEndSec(next);
    seekVideoTo(Math.max(startSec, next - 1.5));
  };

  const beginDrag = (
    target: Exclude<DragTarget, null>,
    e: ReactPointerEvent<HTMLElement>,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const el = videoRef.current;
    if (el && !el.paused) {
      el.pause();
      setIsPlaying(false);
    }
    dragStateRef.current = {
      target,
      originClientX: e.clientX,
      originStart: startSec,
      originEnd: endSec,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture issues
    }
  };

  const moveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state.target || !trackRef.current || duration <= 0) return;

    const width = trackRef.current.getBoundingClientRect().width;
    if (width <= 0) return;
    const deltaSec = ((e.clientX - state.originClientX) / width) * duration;

    if (state.target === 'start') {
      const minStart = Math.max(0, state.originEnd - MAX_VIDEO_DURATION_SECONDS);
      const maxStart = Math.max(0, state.originEnd - minClip);
      const next = Number(
        Math.max(minStart, Math.min(maxStart, state.originStart + deltaSec)).toFixed(1),
      );
      setStartSec(next);
      seekVideoTo(next);
    } else if (state.target === 'end') {
      const minEnd = Math.min(duration, state.originStart + minClip);
      const maxEnd = Math.min(duration, state.originStart + MAX_VIDEO_DURATION_SECONDS);
      const next = Number(
        Math.max(minEnd, Math.min(maxEnd, state.originEnd + deltaSec)).toFixed(1),
      );
      setEndSec(next);
      seekVideoTo(Math.max(startSec, next - 1));
    } else if (state.target === 'window') {
      const len = state.originEnd - state.originStart;
      const clampedStart = Number(
        Math.max(0, Math.min(duration - len, state.originStart + deltaSec)).toFixed(1),
      );
      setStartSec(clampedStart);
      setEndSec(Number((clampedStart + len).toFixed(1)));
      seekVideoTo(clampedStart);
    }
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragStateRef.current.target) return;
    dragStateRef.current.target = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleApplyAndUpload = async () => {
    if (uploading) return;
    const el = videoRef.current;
    if (el && !el.paused) {
      el.pause();
      setIsPlaying(false);
    }

    setErrorMsg(null);
    setUploading(true);
    setUploadPercent(8);

    try {
      await uploadService.verifyFileReadable(file);
      setUploadPercent(14);
      await uploadService.ensureFreshAuthToken();
      setUploadPercent(20);
      const signed = await uploadService.fetchSignedUploadPayload();
      setUploadPercent(24);

      const uploaded = await uploadService.uploadMediaToCloudinary(
        file,
        signed,
        (pct) => {
          setUploadPercent(Math.max(24, Math.min(96, Math.round(24 + (pct * 72) / 100))));
        },
      );

      const trimmedUrl = applyVideoTrimTransform(uploaded.secure_url, startSec, endSec);
      setUploadPercent(100);
      onConfirmTrim({
        trimmedUrl,
        publicId: uploaded.public_id,
        bytes: uploaded.bytes ?? file.size,
        durationSeconds: Math.max(1, Math.round((endSec - startSec) * 10) / 10),
        originalFilename: file.name,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not upload trimmed video clip.',
      );
    } finally {
      setUploading(false);
    }
  };

  const leftPct = duration > 0 ? Math.min(100, Math.max(0, (startSec / duration) * 100)) : 0;
  const rightPct = duration > 0 ? Math.min(100, Math.max(0, (endSec / duration) * 100)) : 100;
  const widthPct = Math.max(2, rightPct - leftPct);
  const playheadPct =
    duration > 0 ? Math.min(100, Math.max(0, (playheadSec / duration) * 100)) : 0;

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-[#FFB800]/45 bg-[#FFB800]/10 p-3.5">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFB800]/20 text-amber-700 dark:text-[#FFB800]">
            <Film className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold text-zinc-900 dark:text-white">
              CapCut Video Trim Studio (5s – 1:00)
            </p>
            <p className="mt-0.5 truncate text-[11px] text-zinc-600 dark:text-zinc-300">
              {file.name} · {formatFileSize(file.size)} ·{' '}
              <span className="font-mono font-bold tabular-nums">
                {formatAudioTime(duration)}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Live Video Preview */}
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-zinc-200 bg-black dark:border-white/[0.08]">
        {previewUrl ? (
          <video
            ref={videoRef}
            src={previewUrl}
            playsInline
            preload="metadata"
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            onPause={() => setIsPlaying(false)}
            onPlay={() => setIsPlaying(true)}
            onClick={() => void handleTogglePlay()}
            className="h-full w-full cursor-pointer object-contain"
          />
        ) : null}

        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          aria-label={isPlaying ? 'Pause clip preview' : 'Play clip preview'}
          className="absolute bottom-3 left-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-black/75 px-3 text-xs font-bold text-white backdrop-blur-md hover:bg-black/90"
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5 fill-current" />
              <span>Pause Loop</span>
            </>
          ) : (
            <>
              <Play
                className="h-3.5 w-3.5 fill-current"
                style={{color: activeThemeMeta.accentHex}}
              />
              <span>Preview Clip</span>
            </>
          )}
        </button>

        <span className="absolute bottom-3 right-3 rounded-lg bg-black/75 px-2.5 py-1 font-mono text-[11px] font-bold tabular-nums text-white backdrop-blur-md">
          {formatAudioTime(playheadSec)}
        </span>
      </div>

      {/* CapCut-style Timeline Track */}
      <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
        <div
          ref={trackRef}
          className="relative flex h-14 w-full touch-none select-none items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-900 dark:border-zinc-800"
        >
          {/* Filmstrip ticks */}
          <div className="flex h-full w-full items-center justify-between px-2 opacity-30">
            {Array.from({length: 24}).map((_, idx) => (
              <span
                key={idx}
                className="h-7 w-0.5 rounded-full bg-zinc-400"
              />
            ))}
          </div>

          {/* Outside dimmers */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 bg-black/65"
            style={{width: `${leftPct}%`}}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 bg-black/65"
            style={{width: `${Math.max(0, 100 - rightPct)}%`}}
          />

          {/* Selected Trim Window */}
          <div
            role="presentation"
            onPointerDown={(e) => beginDrag('window', e)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              left: `${leftPct}%`,
              width: `${widthPct}%`,
              borderColor: activeThemeMeta.accentHex,
              backgroundColor: 'rgba(245, 158, 11, 0.14)',
            }}
            className="absolute inset-y-0 cursor-grab border-y-2 active:cursor-grabbing"
          />

          {/* Playhead */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-white shadow-[0_0_8px_#fff]"
            style={{left: `${playheadPct}%`}}
          />

          {/* Start Handle */}
          <button
            type="button"
            aria-label="Drag video start"
            onPointerDown={(e) => beginDrag('start', e)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              left: `calc(${leftPct}% - 10px)`,
              backgroundColor: activeThemeMeta.accentHex,
              color: activeThemeMeta.accentContrastHex,
            }}
            className="absolute inset-y-0 z-30 flex w-5 cursor-ew-resize touch-none items-center justify-center rounded-l-lg shadow-md"
          >
            <span className="h-6 w-1 rounded-full bg-current opacity-90" />
          </button>

          {/* End Handle */}
          <button
            type="button"
            aria-label="Drag video end"
            onPointerDown={(e) => beginDrag('end', e)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              left: `calc(${rightPct}% - 10px)`,
              backgroundColor: activeThemeMeta.accentHex,
              color: activeThemeMeta.accentContrastHex,
            }}
            className="absolute inset-y-0 z-30 flex w-5 cursor-ew-resize touch-none items-center justify-center rounded-r-lg shadow-md"
          >
            <span className="h-6 w-1 rounded-full bg-current opacity-90" />
          </button>
        </div>

        {/* Precision Readouts & Nudges */}
        <div className="mt-3 grid grid-cols-3 items-center gap-2 text-center">
          <div className="rounded-xl border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-800 dark:bg-[#11141c]">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              In
            </p>
            <p className="font-mono text-xs font-extrabold tabular-nums text-zinc-900 dark:text-white">
              {formatAudioTime(startSec)}
            </p>
            <div className="mt-1 flex items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => applyStartDelta(-1)}
                aria-label="Move start back 1 second"
                className="flex h-7 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyStartDelta(1)}
                aria-label="Move start forward 1 second"
                className="flex h-7 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-800 dark:bg-[#11141c]">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Clip
            </p>
            <p
              className="font-mono text-sm font-extrabold tabular-nums"
              style={{color: activeThemeMeta.accentHex}}
            >
              {formatAudioTime(clipLength)}
            </p>
            <p className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400">
              Max 1:00
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-800 dark:bg-[#11141c]">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Out
            </p>
            <p className="font-mono text-xs font-extrabold tabular-nums text-zinc-900 dark:text-white">
              {formatAudioTime(endSec)}
            </p>
            <div className="mt-1 flex items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => applyEndDelta(-1)}
                aria-label="Move end back 1 second"
                className="flex h-7 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyEndDelta(1)}
                aria-label="Move end forward 1 second"
                className="flex h-7 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {uploading ? (
        <div className="rounded-xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] p-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-2 text-zinc-900 dark:text-white">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Uploading clipped video...
            </span>
            <span className="font-mono tabular-nums">{uploadPercent}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/20">
            <div
              className="aftloz-accent-bg h-full transition-[width] duration-150"
              style={{width: `${uploadPercent}%`}}
            />
          </div>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="flex items-start gap-2 rounded-xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/15 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D5A]" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={uploading}
          className="min-h-[44px] rounded-xl px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          {allowKeepOriginal ? 'Back' : 'Pick Different File'}
        </button>
        <button
          type="button"
          onClick={() => void handleApplyAndUpload()}
          disabled={uploading}
          style={{
            backgroundColor: activeThemeMeta.accentHex,
            color: activeThemeMeta.accentContrastHex,
          }}
          className="aftloz-touch inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110 disabled:opacity-50"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Uploading {uploadPercent}%</span>
            </>
          ) : (
            <>
              {allowKeepOriginal ? (
                <Check className="h-4 w-4" />
              ) : (
                <Scissors className="h-4 w-4" />
              )}
              <span>Apply &amp; Upload Clip</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
