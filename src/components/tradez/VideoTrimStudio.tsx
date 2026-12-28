import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Film,
  Loader2,
  Pause,
  Play,
  Scissors,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {useTheme} from '../../context/ThemeContext';
import {applyVideoTrimTransform} from '../../lib/cloudinaryUrl';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {MAX_SNIPPET_SECONDS, MIN_SNIPPET_SECONDS} from '../../lib/validation';
import {uploadService} from '../../services/uploadService';

interface VideoTrimStudioProps {
  file: File;
  fallbackDuration: number | null;
  headingLabel?: string;
  deferUpload?: boolean;
  onConfirmTrimRange?: (range: {
    startSec: number;
    endSec: number;
    durationSeconds: number;
    originalFilename: string;
  }) => void;
  onConfirmTrim?: (result: {
    fullUrl: string;
    trimmedUrl: string;
    publicId: string;
    bytes: number;
    durationSeconds: number;
    originalFilename: string;
  }) => void;
  onCancel: () => void;
}

type DragTarget = 'start' | 'end' | 'window' | null;

export function VideoTrimStudio({
  file,
  fallbackDuration,
  headingLabel = `Trim ${MIN_SNIPPET_SECONDS}s – ${MAX_SNIPPET_SECONDS}s Video Snippet`,
  deferUpload = false,
  onConfirmTrimRange,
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

  const initialDuration = Math.max(
    1,
    Math.floor(fallbackDuration && fallbackDuration > 0 ? fallbackDuration : 60),
  );
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [durationInt, setDurationInt] = useState<number>(initialDuration);
  const [startSec, setStartSec] = useState(0);
  const [clipLengthSec, setClipLengthSec] = useState(
    Math.min(MAX_SNIPPET_SECONDS, initialDuration),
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

  const minClip = Math.min(MIN_SNIPPET_SECONDS, durationInt);
  const maxClip = Math.min(MAX_SNIPPET_SECONDS, durationInt);
  const safeClipLength = Math.max(minClip, Math.min(maxClip, clipLengthSec));
  const safeStartSec = Math.max(
    0,
    Math.min(Math.max(0, durationInt - safeClipLength), startSec),
  );
  const safeEndSec = Math.min(durationInt, safeStartSec + safeClipLength);
  const exactDisplayLength = Math.max(0, safeEndSec - safeStartSec);

  const setBounds = useCallback(
    (nextStart: number, nextEnd: number) => {
      const clampedStart = Math.max(
        0,
        Math.min(Math.max(0, durationInt - minClip), Math.round(nextStart)),
      );
      const clampedEnd = Math.max(
        Math.min(durationInt, clampedStart + minClip),
        Math.min(durationInt, Math.min(clampedStart + maxClip, Math.round(nextEnd))),
      );
      const nextLen = Math.max(minClip, Math.min(maxClip, clampedEnd - clampedStart));
      const finalStart = Math.max(0, Math.min(durationInt - nextLen, clampedStart));
      setStartSec(finalStart);
      setClipLengthSec(nextLen);
      return {finalStart, finalEnd: finalStart + nextLen};
    },
    [durationInt, maxClip, minClip],
  );

  const seekVideoTo = (sec: number) => {
    const el = videoRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(durationInt, sec));
    el.currentTime = clamped;
    setPlayheadSec(clamped);
  };

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    const raw = el.duration;
    if (Number.isFinite(raw) && raw > 0) {
      const whole = Math.max(1, Math.floor(raw));
      setDurationInt(whole);
      setStartSec(0);
      setClipLengthSec(Math.min(MAX_SNIPPET_SECONDS, whole));
      setPlayheadSec(0);
    }
  };

  const handleTogglePlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      if (el.currentTime < safeStartSec || el.currentTime >= safeEndSec - 0.1) {
        el.currentTime = safeStartSec;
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
    if (cur >= safeEndSec) {
      el.currentTime = safeStartSec;
      setPlayheadSec(safeStartSec);
    }
  };

  const applyStartDelta = (delta: number) => {
    const targetStart = safeStartSec + delta;
    const resultingLen = safeEndSec - targetStart;
    if (targetStart >= 0 && resultingLen >= minClip && resultingLen <= maxClip) {
      const {finalStart} = setBounds(targetStart, safeEndSec);
      seekVideoTo(finalStart);
    } else {
      const slidStart = Math.max(0, Math.min(durationInt - safeClipLength, targetStart));
      setStartSec(slidStart);
      seekVideoTo(slidStart);
    }
  };

  const applyEndDelta = (delta: number) => {
    const targetEnd = safeEndSec + delta;
    const resultingLen = targetEnd - safeStartSec;
    if (targetEnd <= durationInt && resultingLen >= minClip && resultingLen <= maxClip) {
      const {finalEnd} = setBounds(safeStartSec, targetEnd);
      seekVideoTo(Math.max(safeStartSec, finalEnd - 1.5));
    } else {
      const slidEnd = Math.max(safeClipLength, Math.min(durationInt, targetEnd));
      setStartSec(Math.max(0, slidEnd - safeClipLength));
      seekVideoTo(Math.max(0, slidEnd - 1.5));
    }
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
      originStart: safeStartSec,
      originEnd: safeEndSec,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture issues
    }
  };

  const moveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state.target || !trackRef.current || durationInt <= 0) return;

    const width = trackRef.current.getBoundingClientRect().width;
    if (width <= 0) return;
    const deltaSec = ((e.clientX - state.originClientX) / width) * durationInt;

    if (state.target === 'start') {
      const minStart = Math.max(0, state.originEnd - maxClip);
      const maxStart = Math.max(0, state.originEnd - minClip);
      const next = Math.round(
        Math.max(minStart, Math.min(maxStart, state.originStart + deltaSec)),
      );
      setBounds(next, state.originEnd);
      seekVideoTo(next);
    } else if (state.target === 'end') {
      const minEnd = Math.min(durationInt, state.originStart + minClip);
      const maxEnd = Math.min(durationInt, state.originStart + maxClip);
      const next = Math.round(
        Math.max(minEnd, Math.min(maxEnd, state.originEnd + deltaSec)),
      );
      setBounds(state.originStart, next);
      seekVideoTo(Math.max(safeStartSec, next - 1));
    } else if (state.target === 'window') {
      const len = Math.max(minClip, Math.min(maxClip, state.originEnd - state.originStart));
      const clampedStart = Math.round(
        Math.max(0, Math.min(durationInt - len, state.originStart + deltaSec)),
      );
      setStartSec(clampedStart);
      setClipLengthSec(len);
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

  const handleConfirm = async () => {
    if (uploading) return;
    const el = videoRef.current;
    if (el && !el.paused) {
      el.pause();
      setIsPlaying(false);
    }

    if (deferUpload && onConfirmTrimRange) {
      onConfirmTrimRange({
        startSec: safeStartSec,
        endSec: safeEndSec,
        durationSeconds: Math.max(1, exactDisplayLength),
        originalFilename: file.name,
      });
      return;
    }

    if (!onConfirmTrim) return;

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

      const trimmedUrl = applyVideoTrimTransform(
        uploaded.secure_url,
        safeStartSec,
        safeEndSec,
      );
      setUploadPercent(100);
      onConfirmTrim({
        fullUrl: uploaded.secure_url,
        trimmedUrl,
        publicId: uploaded.public_id,
        bytes: uploaded.bytes ?? file.size,
        durationSeconds: Math.max(1, exactDisplayLength),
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

  const leftPct = durationInt > 0 ? Math.min(100, Math.max(0, (safeStartSec / durationInt) * 100)) : 0;
  const rightPct = durationInt > 0 ? Math.min(100, Math.max(0, (safeEndSec / durationInt) * 100)) : 100;
  const widthPct = Math.max(2, rightPct - leftPct);
  const playheadPct =
    durationInt > 0 ? Math.min(100, Math.max(0, (playheadSec / durationInt) * 100)) : 0;

  return (
    <div className="mt-4 space-y-4">
      <div className="flex items-center gap-2.5 border-b border-zinc-200/70 pb-3 dark:border-white/[0.07]">
        <span className="aftloz-accent-soft flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border">
          <Film className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-zinc-900 dark:text-white">
            {headingLabel}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
            {file.name} · {formatFileSize(file.size)} ·{' '}
            <span className="font-mono font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">
              {formatAudioTime(durationInt)}
            </span>
          </p>
        </div>
      </div>

      {/* Live Video Preview */}
      <div className="relative max-h-[240px] w-full overflow-hidden rounded-xl border border-zinc-200/80 bg-black dark:border-white/[0.07]">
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
            className="aspect-video max-h-[240px] w-full cursor-pointer object-contain"
          />
        ) : null}

        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          aria-label={isPlaying ? 'Pause clip preview' : 'Play clip preview'}
          className="absolute bottom-3 left-3 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-black/75 px-3 text-xs font-semibold text-white hover:bg-black/90"
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5 fill-current" />
              <span>Pause</span>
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

        <span className="absolute bottom-3 right-3 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white">
          {formatAudioTime(playheadSec)}
        </span>
      </div>

      {/* Timeline Track */}
      <div className="space-y-3">
        <div
          ref={trackRef}
          className="relative flex h-14 w-full touch-none select-none items-center overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-900 dark:border-white/[0.07]"
        >
          {/* Filmstrip ticks */}
          <div className="flex h-full w-full items-center justify-between px-2 opacity-30">
            {Array.from({length: 32}).map((_, idx) => (
              <span
                key={idx}
                className="h-7 w-[1.5px] rounded-[1px] bg-zinc-500"
              />
            ))}
          </div>

          {/* Outside dimmers */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 bg-black/60"
            style={{width: `${leftPct}%`}}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 bg-black/60"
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
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
            }}
            className="absolute inset-y-0 cursor-grab border-y active:cursor-grabbing"
          />

          {/* Playhead */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 z-20 w-[1.5px] bg-white"
            style={{left: `${playheadPct}%`}}
          />

          {/* Slim Start Handle */}
          <button
            type="button"
            aria-label="Drag video start"
            onPointerDown={(e) => beginDrag('start', e)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{left: `calc(${leftPct}% - 14px)`}}
            className="group absolute inset-y-0 z-30 flex w-7 cursor-ew-resize touch-none items-center justify-center bg-transparent focus:outline-none"
          >
            <span
              style={{backgroundColor: activeThemeMeta.accentHex}}
              className="flex h-full w-[2.5px] items-center justify-center"
            >
              <span
                style={{backgroundColor: activeThemeMeta.accentHex}}
                className="h-5 w-1.5 rounded-full shadow-sm"
              />
            </span>
          </button>

          {/* Slim End Handle */}
          <button
            type="button"
            aria-label="Drag video end"
            onPointerDown={(e) => beginDrag('end', e)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{left: `calc(${rightPct}% - 14px)`}}
            className="group absolute inset-y-0 z-30 flex w-7 cursor-ew-resize touch-none items-center justify-center bg-transparent focus:outline-none"
          >
            <span
              style={{backgroundColor: activeThemeMeta.accentHex}}
              className="flex h-full w-[2.5px] items-center justify-center"
            >
              <span
                style={{backgroundColor: activeThemeMeta.accentHex}}
                className="h-5 w-1.5 rounded-full shadow-sm"
              />
            </span>
          </button>
        </div>

        {/* Synchronized Readouts */}
        <div className="grid grid-cols-3 items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-2 py-2.5 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              Start
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-zinc-900 dark:text-white">
              {formatAudioTime(safeStartSec)}
            </p>
            <div className="mt-1.5 flex items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => applyStartDelta(-1)}
                aria-label="Move start back 1 second"
                className="flex h-6 w-7 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyStartDelta(1)}
                aria-label="Move start forward 1 second"
                className="flex h-6 w-7 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="border-x border-zinc-200/70 px-2 dark:border-white/[0.06]">
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              Cut Length
            </p>
            <p
              className="mt-0.5 font-mono text-sm font-bold tabular-nums"
              style={{color: activeThemeMeta.accentHex}}
            >
              {formatAudioTime(exactDisplayLength)}
            </p>
            <p className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400">
              {MIN_SNIPPET_SECONDS}s – {MAX_SNIPPET_SECONDS}s
            </p>
          </div>

          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              End
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-zinc-900 dark:text-white">
              {formatAudioTime(safeEndSec)}
            </p>
            <div className="mt-1.5 flex items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => applyEndDelta(-1)}
                aria-label="Move end back 1 second"
                className="flex h-6 w-7 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyEndDelta(1)}
                aria-label="Move end forward 1 second"
                className="flex h-6 w-7 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {uploading ? (
        <div className="rounded-xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] p-3">
          <div className="flex items-center justify-between text-xs font-semibold">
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
        <div className="flex items-start gap-2 rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 px-3.5 py-2.5 text-xs font-medium text-[#8C5249] dark:text-[#D19E95]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B87A70]" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={uploading}
          className="min-h-[40px] rounded-xl px-4 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-white/[0.06]"
        >
          Pick Different File
        </button>
        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={uploading}
          style={{
            backgroundColor: activeThemeMeta.accentHex,
            color: activeThemeMeta.accentContrastHex,
          }}
          className="aftloz-touch inline-flex min-h-[40px] items-center gap-2 rounded-xl px-5 text-xs font-bold transition-all hover:brightness-105 disabled:opacity-50"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Uploading {uploadPercent}%</span>
            </>
          ) : (
            <>
              <Scissors className="h-4 w-4" />
              <span>Confirm Cut</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
