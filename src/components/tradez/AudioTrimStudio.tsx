import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Play,
  Scissors,
  Square,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {usePerformance} from '../../context/PerformanceContext';
import {useTheme} from '../../context/ThemeContext';
import {
  MAX_TRIM_SECONDS,
  MIN_TRIM_SECONDS,
  decodeAudioForTrim,
  sliceAndEncodeAudio,
  type DecodedAudioForTrim,
} from '../../lib/audioTrimmer';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';

interface AudioTrimStudioProps {
  file: File;
  fallbackDuration: number | null;
  headingLabel?: string;
  onConfirmTrim: (
    trimmedFile: File,
    durationSeconds: number,
    originalFilename: string,
  ) => void;
  onCancel: () => void;
}

type DragTarget = 'start' | 'end' | 'window' | 'scrub' | null;

export function AudioTrimStudio({
  file,
  fallbackDuration,
  headingLabel = `Select ${MIN_TRIM_SECONDS}s – ${MAX_TRIM_SECONDS}s Feed Snippet`,
  onConfirmTrim,
  onCancel,
}: AudioTrimStudioProps) {
  const {isLiteMode} = usePerformance();
  const {activeThemeMeta} = useTheme();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    target: DragTarget;
    originClientX: number;
    originStart: number;
    originEnd: number;
    hasMoved: boolean;
  }>({
    target: null,
    originClientX: 0,
    originStart: 0,
    originEnd: 0,
    hasMoved: false,
  });

  const [decoded, setDecoded] = useState<DecodedAudioForTrim | null>(null);
  const [loading, setLoading] = useState(true);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(MAX_TRIM_SECONDS);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState<number | null>(null);
  const [encoding, setEncoding] = useState(false);
  const [encodeProgress, setEncodeProgress] = useState(0);
  const [encodeError, setEncodeError] = useState<string | null>(null);

  const stopPreview = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.stop();
        previewSourceRef.current.disconnect();
      } catch {
        // Ignore already stopped source
      }
      previewSourceRef.current = null;
    }
    if (previewCtxRef.current) {
      void previewCtxRef.current.close().catch(() => undefined);
      previewCtxRef.current = null;
    }
    setIsPreviewPlaying(false);
    setPlayheadSec(null);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDecodeError(null);
    stopPreview();

    void decodeAudioForTrim(file)
      .then((res) => {
        if (!active) return;
        setDecoded(res);
        setStartSec(0);
        setEndSec(Math.min(MAX_TRIM_SECONDS, res.duration));
      })
      .catch((err) => {
        if (!active) return;
        setDecodeError(
          err instanceof Error
            ? err.message
            : 'Could not open this audio file for trimming.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      stopPreview();
    };
  }, [file, stopPreview]);

  const duration = decoded?.duration ?? fallbackDuration ?? 60;
  const minClip = Math.min(MIN_TRIM_SECONDS, duration);
  const clipLength = Math.max(0, endSec - startSec);

  const startPreviewAt = useCallback(
    async (fromSec: number, stopAtSec?: number) => {
      if (!decoded) return;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtx) return;

      stopPreview();
      const ctx = new AudioCtx();
      previewCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }

      const source = ctx.createBufferSource();
      source.buffer = decoded.buffer;
      source.connect(ctx.destination);
      previewSourceRef.current = source;

      const safeStart = Math.max(0, Math.min(decoded.duration - 0.1, fromSec));
      const targetEnd =
        typeof stopAtSec === 'number' && stopAtSec > safeStart
          ? Math.min(decoded.duration, stopAtSec)
          : decoded.duration;
      const cutLen = Math.max(0.25, targetEnd - safeStart);
      const startedAt = ctx.currentTime;

      setIsPreviewPlaying(true);
      setPlayheadSec(safeStart);

      source.onended = () => {
        if (previewSourceRef.current === source) {
          stopPreview();
        }
      };

      source.start(0, safeStart, cutLen);

      let lastPaint = 0;
      const minIntervalMs = isLiteMode ? 90 : 0;
      const tick = (now: number) => {
        if (!previewCtxRef.current || previewCtxRef.current !== ctx) return;
        const elapsed = ctx.currentTime - startedAt;
        if (elapsed >= cutLen) {
          stopPreview();
          return;
        }
        if (minIntervalMs === 0 || now - lastPaint >= minIntervalMs) {
          lastPaint = now;
          setPlayheadSec(safeStart + elapsed);
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [decoded, isLiteMode, stopPreview],
  );

  const handleTogglePreview = async () => {
    if (!decoded) return;
    if (isPreviewPlaying) {
      stopPreview();
      return;
    }
    await startPreviewAt(startSec, endSec);
  };

  const applyStartDelta = (delta: number) => {
    stopPreview();
    setStartSec((prev) => {
      const maxStart = Math.max(0, endSec - minClip);
      const minStart = Math.max(0, endSec - MAX_TRIM_SECONDS);
      return Math.max(minStart, Math.min(maxStart, Number((prev + delta).toFixed(1))));
    });
  };

  const applyEndDelta = (delta: number) => {
    stopPreview();
    setEndSec((prev) => {
      const minEnd = Math.min(duration, startSec + minClip);
      const maxEnd = Math.min(duration, startSec + MAX_TRIM_SECONDS);
      return Math.max(minEnd, Math.min(maxEnd, Number((prev + delta).toFixed(1))));
    });
  };

  const getTimeFromClientX = (clientX: number): number => {
    if (!trackRef.current || duration <= 0) return 0;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Number((ratio * duration).toFixed(1));
  };

  const beginDrag = (
    target: Exclude<DragTarget, null>,
    e: ReactPointerEvent<HTMLElement>,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (target !== 'scrub') {
      stopPreview();
    }
    dragStateRef.current = {
      target,
      originClientX: e.clientX,
      originStart: startSec,
      originEnd: endSec,
      hasMoved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture issues on virtual pointers
    }
    if (target === 'scrub') {
      const targetTime = getTimeFromClientX(e.clientX);
      void startPreviewAt(targetTime, Math.min(duration, targetTime + MAX_TRIM_SECONDS));
    }
  };

  const moveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state.target || !trackRef.current || duration <= 0) return;

    if (Math.abs(e.clientX - state.originClientX) >= 4) {
      state.hasMoved = true;
    }

    if (state.target === 'scrub') {
      const targetTime = getTimeFromClientX(e.clientX);
      setPlayheadSec(targetTime);
      return;
    }

    if (!state.hasMoved && state.target === 'window') return;

    const width = trackRef.current.getBoundingClientRect().width;
    if (width <= 0) return;

    const deltaSec = ((e.clientX - state.originClientX) / width) * duration;

    if (state.target === 'start') {
      const minStart = Math.max(0, state.originEnd - MAX_TRIM_SECONDS);
      const maxStart = Math.max(0, state.originEnd - minClip);
      const next = Math.max(minStart, Math.min(maxStart, state.originStart + deltaSec));
      setStartSec(Number(next.toFixed(1)));
    } else if (state.target === 'end') {
      const minEnd = Math.min(duration, state.originStart + minClip);
      const maxEnd = Math.min(duration, state.originStart + MAX_TRIM_SECONDS);
      const next = Math.max(minEnd, Math.min(maxEnd, state.originEnd + deltaSec));
      setEndSec(Number(next.toFixed(1)));
    } else if (state.target === 'window') {
      const len = state.originEnd - state.originStart;
      const clampedStart = Math.max(
        0,
        Math.min(duration - len, state.originStart + deltaSec),
      );
      setStartSec(Number(clampedStart.toFixed(1)));
      setEndSec(Number((clampedStart + len).toFixed(1)));
    }
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state.target) return;
    const prevTarget = state.target;
    const moved = state.hasMoved;
    dragStateRef.current.target = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (prevTarget === 'window' && !moved) {
      const clickedSec = getTimeFromClientX(e.clientX);
      void startPreviewAt(clickedSec, endSec);
    } else if (prevTarget === 'scrub' && moved) {
      const releaseSec = getTimeFromClientX(e.clientX);
      void startPreviewAt(releaseSec, Math.min(duration, releaseSec + MAX_TRIM_SECONDS));
    }
  };

  const handleConfirmCut = async () => {
    if (!decoded || encoding) return;
    stopPreview();
    setEncodeError(null);
    setEncoding(true);
    setEncodeProgress(5);
    try {
      const res = await sliceAndEncodeAudio(
        decoded.buffer,
        startSec,
        endSec,
        file.name,
        (pct) => setEncodeProgress(pct),
      );
      onConfirmTrim(res.file, res.durationSeconds, file.name);
    } catch (err) {
      setEncodeError(
        err instanceof Error ? err.message : 'Could not slice audio segment.',
      );
    } finally {
      setEncoding(false);
      setEncodeProgress(0);
    }
  };

  const leftPct = duration > 0 ? Math.min(100, Math.max(0, (startSec / duration) * 100)) : 0;
  const rightPct = duration > 0 ? Math.min(100, Math.max(0, (endSec / duration) * 100)) : 100;
  const widthPct = Math.max(1, rightPct - leftPct);
  const playheadPct =
    playheadSec !== null && duration > 0
      ? Math.min(100, Math.max(0, (playheadSec / duration) * 100))
      : null;

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] p-3.5">
        <div className="flex items-start gap-2.5">
          <span className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border">
            <Scissors className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold text-zinc-900 dark:text-white">
              {headingLabel}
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

      {loading ? (
        <div className="flex h-44 flex-col items-center justify-center gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
          <Loader2
            className="h-6 w-6 animate-spin"
            style={{color: activeThemeMeta.accentHex}}
          />
          <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Building waveform editor...
          </p>
        </div>
      ) : decodeError ? (
        <div className="space-y-3 rounded-2xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/10 p-4 text-rose-800 dark:text-rose-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D5A]" />
            <p className="text-xs font-medium leading-relaxed">{decodeError}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-[#11141c] dark:text-zinc-100"
          >
            Pick Another File
          </button>
        </div>
      ) : decoded ? (
        <>
          {/* Interactive Waveform Cropper */}
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
            <div
              ref={trackRef}
              onPointerDown={(e) => beginDrag('scrub', e)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="relative flex h-28 w-full cursor-pointer touch-none select-none items-center overflow-hidden rounded-xl border border-zinc-200 bg-white px-1 dark:border-zinc-800 dark:bg-[#080a0f]"
            >
              {/* Waveform Bars */}
              <div className="pointer-events-none flex h-full w-full items-center gap-[2px]">
                {decoded.peaks.map((peak, idx) => {
                  const barPct = ((idx + 0.5) / decoded.peaks.length) * 100;
                  const inside = barPct >= leftPct && barPct <= rightPct;
                  return (
                    <div
                      key={idx}
                      className="flex-1 rounded-full transition-colors"
                      style={{
                        height: `${Math.round(peak * 82)}%`,
                        backgroundColor: inside
                          ? activeThemeMeta.accentHex
                          : activeThemeMeta.isDark
                            ? '#334155'
                            : '#CBD5E1',
                        opacity: inside ? 1 : 0.45,
                      }}
                    />
                  );
                })}
              </div>

              {/* Dimmed outside overlays */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 bg-black/35 dark:bg-black/55"
                style={{width: `${leftPct}%`}}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 bg-black/35 dark:bg-black/55"
                style={{width: `${Math.max(0, 100 - rightPct)}%`}}
              />

              {/* Draggable Active Window */}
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
                }}
                className="absolute inset-y-0 cursor-grab border-y-2 active:cursor-grabbing"
              />

              {/* Playhead Line */}
              {playheadPct !== null ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-[#FFB800] shadow-[0_0_8px_#FFB800]"
                  style={{left: `${playheadPct}%`}}
                />
              ) : null}

              {/* Start Handle */}
              <button
                type="button"
                aria-label="Drag trim start"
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
                <span className="h-7 w-1 rounded-full bg-current opacity-85" />
              </button>

              {/* End Handle */}
              <button
                type="button"
                aria-label="Drag trim end"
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
                <span className="h-7 w-1 rounded-full bg-current opacity-85" />
              </button>
            </div>

            {/* Time Readout + Fine Controls */}
            <div className="mt-3 grid grid-cols-3 items-center gap-2 text-center">
              <div className="rounded-xl border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-800 dark:bg-[#11141c]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Start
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
                  Cut Length
                </p>
                <p
                  className="font-mono text-sm font-extrabold tabular-nums"
                  style={{color: activeThemeMeta.accentHex}}
                >
                  {formatAudioTime(clipLength)}
                </p>
                <p className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400">
                  {MIN_TRIM_SECONDS}s – {MAX_TRIM_SECONDS}s
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-800 dark:bg-[#11141c]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  End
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

            <div className="mt-3 flex items-center justify-center">
              <button
                type="button"
                onClick={() => void handleTogglePreview()}
                className="aftloz-touch inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#11141c] dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                {isPreviewPlaying ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current text-[#FF4D5A]" />
                    <span>Stop Preview</span>
                  </>
                ) : (
                  <>
                    <Play
                      className="h-3.5 w-3.5 fill-current"
                      style={{color: activeThemeMeta.accentHex}}
                    />
                    <span>Play Cut Preview</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {encodeError ? (
            <p className="rounded-xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/15 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {encodeError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={encoding}
              className="min-h-[44px] rounded-xl px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Pick Different File
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmCut()}
              disabled={encoding}
              style={{
                backgroundColor: activeThemeMeta.accentHex,
                color: activeThemeMeta.accentContrastHex,
              }}
              className="aftloz-touch inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110 disabled:opacity-50"
            >
              {encoding ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Preparing stereo audio... {encodeProgress}%</span>
                </>
              ) : (
                <>
                  <Scissors className="h-4 w-4" />
                  <span>Cut &amp; Upload</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
