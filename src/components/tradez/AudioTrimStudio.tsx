import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Play,
  Scissors,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {useTheme} from '../../context/ThemeContext';
import {
  MAX_TRIM_SECONDS,
  MIN_TRIM_SECONDS,
  decodeAudioForTrim,
  sliceAndEncodeAudio,
  type DecodedAudioForTrim,
} from '../../lib/audioTrimmer';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {normalizePeaks} from '../../lib/waveformPeaks';

interface AudioTrimStudioProps {
  file: File;
  fallbackDuration: number | null;
  headingLabel?: string;
  onConfirmTrim: (
    trimmedFile: File,
    durationSeconds: number,
    originalFilename: string,
    trimmedPeaks?: number[],
  ) => void;
  onCancel: () => void;
}

type DragTarget = 'start' | 'end' | 'window' | 'scrub' | null;

export function AudioTrimStudio({
  file,
  fallbackDuration,
  headingLabel = `Trim ${MIN_TRIM_SECONDS}s – ${MAX_TRIM_SECONDS}s Snippet`,
  onConfirmTrim,
  onCancel,
}: AudioTrimStudioProps) {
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

  // Single-source integer-second trim state so Start + Cut Length === End always holds cleanly
  const [startSec, setStartSec] = useState(0);
  const [clipLengthSec, setClipLengthSec] = useState(MAX_TRIM_SECONDS);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const zoomLevelRef = useRef(1);
  zoomLevelRef.current = zoomLevel;
  const pinchStateRef = useRef<{
    initialDistance: number;
    initialZoom: number;
    focalRatio: number;
  } | null>(null);
  const activeTouchCountRef = useRef(0);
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

    const timeoutId = window.setTimeout(() => {
      if (!active) return;
      setDecodeError(
        'Waveform preview took too long to load. Try a smaller file or convert to MP3/WAV.',
      );
      setLoading(false);
    }, 15000);

    void decodeAudioForTrim(file)
      .then((res) => {
        if (!active) return;
        window.clearTimeout(timeoutId);
        setDecoded(res);
        const totalWholeSec = Math.max(1, Math.floor(res.duration));
        setStartSec(0);
        setClipLengthSec(Math.min(MAX_TRIM_SECONDS, totalWholeSec));
        setZoomLevel(1);
      })
      .catch((err) => {
        if (!active) return;
        window.clearTimeout(timeoutId);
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
      window.clearTimeout(timeoutId);
      stopPreview();
    };
  }, [file, stopPreview]);

  const rawDuration = decoded?.duration ?? fallbackDuration ?? 60;
  const durationInt = Math.max(1, Math.floor(rawDuration));
  const minClip = Math.min(MIN_TRIM_SECONDS, durationInt);
  const maxClip = Math.min(MAX_TRIM_SECONDS, durationInt);

  const safeClipLength = Math.max(minClip, Math.min(maxClip, clipLengthSec));
  const safeStartSec = Math.max(
    0,
    Math.min(Math.max(0, durationInt - safeClipLength), startSec),
  );
  const safeEndSec = Math.min(durationInt, safeStartSec + safeClipLength);
  const exactDisplayLength = Math.max(0, safeEndSec - safeStartSec);

  const setBounds = useCallback(
    (nextStart: number, nextEnd: number) => {
      const clampedStart = Math.max(0, Math.min(Math.max(0, durationInt - minClip), Math.round(nextStart)));
      const clampedEnd = Math.max(
        Math.min(durationInt, clampedStart + minClip),
        Math.min(durationInt, Math.min(clampedStart + maxClip, Math.round(nextEnd))),
      );
      const nextLen = Math.max(minClip, Math.min(maxClip, clampedEnd - clampedStart));
      const finalStart = Math.max(0, Math.min(durationInt - nextLen, clampedStart));
      setStartSec(finalStart);
      setClipLengthSec(nextLen);
    },
    [durationInt, maxClip, minClip],
  );

  // Smooth anchored zoom helper (1x to 8x) keeping focalRatio visually stable
  const applyZoomAnchored = useCallback((nextZoomRaw: number, focalRatio = 0.5, clientOffsetX?: number) => {
    const nextZoom = Math.max(1, Math.min(8, Math.round(nextZoomRaw * 100) / 100));
    setZoomLevel(nextZoom);
    window.requestAnimationFrame(() => {
      const scroller = scrollContainerRef.current;
      if (!scroller) return;
      const anchorOffset =
        typeof clientOffsetX === 'number' ? clientOffsetX : scroller.clientWidth / 2;
      scroller.scrollLeft = Math.max(
        0,
        scroller.scrollWidth * focalRatio - anchorOffset,
      );
    });
  }, []);

  // Gentle low-sensitivity Ctrl+wheel / Cmd+wheel zoom anchored at cursor
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller || !decoded) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = scroller.getBoundingClientRect();
        const offsetX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const focalRatio =
          scroller.scrollWidth > 0
            ? (scroller.scrollLeft + offsetX) / scroller.scrollWidth
            : 0.5;
        // Low-sensitivity exponential zoom so trackpads & mice feel silky and controlled
        const factor = Math.exp(-e.deltaY * 0.0022);
        applyZoomAnchored(zoomLevelRef.current * factor, focalRatio, offsetX);
      }
    };
    scroller.addEventListener('wheel', handleWheel, {passive: false});
    return () => scroller.removeEventListener('wheel', handleWheel);
  }, [decoded, applyZoomAnchored]);

  // Two-finger touch pinch-to-zoom anchored at midpoint
  const handleTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    activeTouchCountRef.current = e.touches.length;
    if (e.touches.length === 2) {
      const scroller = scrollContainerRef.current;
      if (!scroller) return;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      if (dist < 10) return;
      const rect = scroller.getBoundingClientRect();
      const midX = (t0.clientX + t1.clientX) / 2 - rect.left;
      const focalRatio =
        scroller.scrollWidth > 0
          ? (scroller.scrollLeft + midX) / scroller.scrollWidth
          : 0.5;
      pinchStateRef.current = {
        initialDistance: dist,
        initialZoom: zoomLevelRef.current,
        focalRatio,
      };
      // Cancel any accidental single-finger scrub while pinching
      dragStateRef.current.target = null;
    }
  };

  const handleTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    activeTouchCountRef.current = e.touches.length;
    if (e.touches.length === 2 && pinchStateRef.current) {
      e.preventDefault();
      const scroller = scrollContainerRef.current;
      if (!scroller) return;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      if (dist < 10) return;
      const rect = scroller.getBoundingClientRect();
      const midX = (t0.clientX + t1.clientX) / 2 - rect.left;
      const scale = dist / pinchStateRef.current.initialDistance;
      applyZoomAnchored(
        pinchStateRef.current.initialZoom * scale,
        pinchStateRef.current.focalRatio,
        midX,
      );
    }
  };

  const handleTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    activeTouchCountRef.current = e.touches.length;
    if (e.touches.length < 2) {
      pinchStateRef.current = null;
    }
  };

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

      const clampedStart = Math.max(0, Math.min(decoded.duration - 0.1, fromSec));
      const targetEnd =
        typeof stopAtSec === 'number' && stopAtSec > clampedStart
          ? Math.min(decoded.duration, stopAtSec)
          : decoded.duration;
      const cutLen = Math.max(0.25, targetEnd - clampedStart);
      const startedAt = ctx.currentTime;

      setIsPreviewPlaying(true);
      setPlayheadSec(clampedStart);

      source.onended = () => {
        if (previewSourceRef.current === source) {
          stopPreview();
        }
      };

      source.start(0, clampedStart, cutLen);

      const tick = () => {
        if (!previewCtxRef.current || previewCtxRef.current !== ctx) return;
        const elapsed = ctx.currentTime - startedAt;
        if (elapsed >= cutLen) {
          stopPreview();
          return;
        }
        setPlayheadSec(clampedStart + elapsed);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [decoded, stopPreview],
  );

  const handleTogglePreview = async () => {
    if (!decoded) return;
    if (isPreviewPlaying) {
      stopPreview();
      return;
    }
    await startPreviewAt(safeStartSec, safeEndSec);
  };

  const applyStartDelta = (delta: number) => {
    stopPreview();
    const targetStart = safeStartSec + delta;
    // Shift start while keeping end fixed if within [minClip, maxClip], otherwise slide window cleanly
    const resultingLen = safeEndSec - targetStart;
    if (targetStart >= 0 && resultingLen >= minClip && resultingLen <= maxClip) {
      setBounds(targetStart, safeEndSec);
    } else {
      const slidStart = Math.max(0, Math.min(durationInt - safeClipLength, targetStart));
      setStartSec(slidStart);
    }
  };

  const applyEndDelta = (delta: number) => {
    stopPreview();
    const targetEnd = safeEndSec + delta;
    const resultingLen = targetEnd - safeStartSec;
    if (targetEnd <= durationInt && resultingLen >= minClip && resultingLen <= maxClip) {
      setBounds(safeStartSec, targetEnd);
    } else {
      const slidEnd = Math.max(safeClipLength, Math.min(durationInt, targetEnd));
      setStartSec(Math.max(0, slidEnd - safeClipLength));
    }
  };

  const getTimeFromClientX = (clientX: number): number => {
    if (!trackRef.current || rawDuration <= 0) return 0;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * rawDuration;
  };

  const beginDrag = (
    target: Exclude<DragTarget, null>,
    e: ReactPointerEvent<HTMLElement>,
  ) => {
    // Let two-finger pinch gestures and horizontal pan work naturally on touch
    if (e.pointerType === 'touch' && activeTouchCountRef.current >= 2) {
      return;
    }
    if (target === 'scrub' && e.pointerType === 'touch' && zoomLevelRef.current > 1.05) {
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    if (target !== 'scrub') {
      stopPreview();
    }
    dragStateRef.current = {
      target,
      originClientX: e.clientX,
      originStart: safeStartSec,
      originEnd: safeEndSec,
      hasMoved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture issues on virtual pointers
    }
    if (target === 'scrub') {
      const targetTime = getTimeFromClientX(e.clientX);
      void startPreviewAt(targetTime, Math.min(rawDuration, targetTime + MAX_TRIM_SECONDS));
    }
  };

  const moveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const state = dragStateRef.current;
    if (!state.target || !trackRef.current || durationInt <= 0) return;

    if (Math.abs(e.clientX - state.originClientX) >= 3) {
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

    const deltaSec = ((e.clientX - state.originClientX) / width) * durationInt;

    if (state.target === 'start') {
      const minStart = Math.max(0, state.originEnd - maxClip);
      const maxStart = Math.max(0, state.originEnd - minClip);
      const nextStart = Math.round(
        Math.max(minStart, Math.min(maxStart, state.originStart + deltaSec)),
      );
      setBounds(nextStart, state.originEnd);
    } else if (state.target === 'end') {
      const minEnd = Math.min(durationInt, state.originStart + minClip);
      const maxEnd = Math.min(durationInt, state.originStart + maxClip);
      const nextEnd = Math.round(
        Math.max(minEnd, Math.min(maxEnd, state.originEnd + deltaSec)),
      );
      setBounds(state.originStart, nextEnd);
    } else if (state.target === 'window') {
      const len = Math.max(minClip, Math.min(maxClip, state.originEnd - state.originStart));
      const clampedStart = Math.round(
        Math.max(0, Math.min(durationInt - len, state.originStart + deltaSec)),
      );
      setStartSec(clampedStart);
      setClipLengthSec(len);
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
      void startPreviewAt(clickedSec, safeEndSec);
    } else if (prevTarget === 'scrub' && moved) {
      const releaseSec = getTimeFromClientX(e.clientX);
      void startPreviewAt(releaseSec, Math.min(rawDuration, releaseSec + MAX_TRIM_SECONDS));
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
        safeStartSec,
        safeEndSec,
        file.name,
        (pct) => setEncodeProgress(pct),
      );
      let trimmedPeaks: number[] | undefined;
      if (decoded.peaks.length > 0 && decoded.duration > 0) {
        const startRatio = Math.max(0, Math.min(1, safeStartSec / decoded.duration));
        const endRatio = Math.max(startRatio + 0.01, Math.min(1, safeEndSec / decoded.duration));
        const startIdx = Math.floor(startRatio * decoded.peaks.length);
        const endIdx = Math.max(startIdx + 1, Math.ceil(endRatio * decoded.peaks.length));
        const slice = decoded.peaks.slice(startIdx, endIdx);
        const normalized = normalizePeaks(slice, 72);
        if (normalized.length >= 16) trimmedPeaks = normalized;
      }
      onConfirmTrim(
        res.file,
        exactDisplayLength || res.durationSeconds,
        file.name,
        trimmedPeaks,
      );
    } catch (err) {
      setEncodeError(
        err instanceof Error ? err.message : 'Could not slice audio segment.',
      );
    } finally {
      setEncoding(false);
      setEncodeProgress(0);
    }
  };

  const leftPct = durationInt > 0 ? Math.min(100, Math.max(0, (safeStartSec / durationInt) * 100)) : 0;
  const rightPct = durationInt > 0 ? Math.min(100, Math.max(0, (safeEndSec / durationInt) * 100)) : 100;
  const widthPct = Math.max(1, rightPct - leftPct);
  const playheadPct =
    playheadSec !== null && rawDuration > 0
      ? Math.min(100, Math.max(0, (playheadSec / rawDuration) * 100))
      : null;

  return (
    <div className="mt-4 space-y-4">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-200/70 pb-3 dark:border-white/[0.07]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="aftloz-accent-soft flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border">
            <Scissors className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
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
      </div>

      {loading ? (
        <div className="flex h-36 flex-col items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
          <Loader2
            className="h-5 w-5 animate-spin"
            style={{color: activeThemeMeta.accentHex}}
          />
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Loading waveform...
          </p>
        </div>
      ) : decodeError ? (
        <div className="space-y-3 rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 p-4 text-[#8C5249] dark:text-[#D19E95]">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B87A70]" />
            <p className="text-xs font-medium leading-relaxed">{decodeError}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[38px] items-center rounded-lg border border-zinc-300 bg-white px-3.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-50 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100"
          >
            Pick Another File
          </button>
        </div>
      ) : decoded ? (
        <>
          {/* High-contrast Waveform Trimmer with Pinch-to-Zoom, Ctrl+Wheel & Smooth Scroll */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {zoomLevel > 1.05
                  ? 'Swipe or scroll to pan · pinch or Ctrl+scroll to zoom'
                  : 'Pinch / Ctrl+scroll to zoom · drag handles to trim'}
              </span>
              <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-200/80 bg-zinc-50 p-0.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                <button
                  type="button"
                  disabled={zoomLevel <= 1.01}
                  onClick={() => {
                    const centerRatio =
                      durationInt > 0 ? (safeStartSec + safeEndSec) / 2 / durationInt : 0.5;
                    const next = Math.max(1, zoomLevel / 1.5);
                    applyZoomAnchored(next <= 1.05 ? 1 : next, centerRatio);
                  }}
                  aria-label="Zoom out waveform"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-200/70 disabled:opacity-35 dark:text-zinc-300 dark:hover:bg-white/[0.08]"
                >
                  <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="min-w-[2.5rem] text-center font-mono text-[10px] font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">
                  {Number.isInteger(zoomLevel) ? `${zoomLevel}x` : `${zoomLevel.toFixed(1)}x`}
                </span>
                <button
                  type="button"
                  disabled={zoomLevel >= 7.99}
                  onClick={() => {
                    const centerRatio =
                      durationInt > 0 ? (safeStartSec + safeEndSec) / 2 / durationInt : 0.5;
                    applyZoomAnchored(Math.min(8, zoomLevel * 1.5), centerRatio);
                  }}
                  aria-label="Zoom in waveform"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-200/70 disabled:opacity-35 dark:text-zinc-300 dark:hover:bg-white/[0.08]"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              ref={scrollContainerRef}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchEnd}
              className="w-full overflow-x-auto overscroll-x-contain scroll-smooth rounded-xl border border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[#09090B]"
            >
              <div
                ref={trackRef}
                onPointerDown={(e) => beginDrag('scrub', e)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{width: `${zoomLevel * 100}%`}}
                className={`relative flex h-28 min-w-full cursor-pointer select-none items-center overflow-hidden px-1.5 ${
                  zoomLevel > 1.05 ? 'touch-pan-x' : 'touch-pan-y'
                }`}
              >
                {/* Crisp high-contrast vertical waveform bars */}
                <div className="pointer-events-none flex h-full w-full items-center gap-[1.5px]">
                {decoded.peaks.map((peak, idx) => {
                  const barPct = ((idx + 0.5) / decoded.peaks.length) * 100;
                  const inside = barPct >= leftPct && barPct <= rightPct;
                  return (
                    <div
                      key={idx}
                      className="flex-1 rounded-[1px]"
                      style={{
                        height: `${Math.max(10, Math.round(peak * 86))}%`,
                        backgroundColor: inside
                          ? activeThemeMeta.accentHex
                          : activeThemeMeta.isDark
                            ? '#27272A'
                            : '#D4D4D8',
                        opacity: inside ? 1 : 0.7,
                      }}
                    />
                  );
                })}
              </div>

              {/* Subtle dimmers outside selected snippet */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 bg-black/25 dark:bg-black/50"
                style={{width: `${leftPct}%`}}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 bg-black/25 dark:bg-black/50"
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
                  backgroundColor: 'rgba(245, 158, 11, 0.06)',
                }}
                className="absolute inset-y-0 cursor-grab border-y active:cursor-grabbing"
              />

              {/* Crisp Playhead */}
              {playheadPct !== null ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 z-20 w-[1.5px] bg-white"
                  style={{left: `${playheadPct}%`}}
                />
              ) : null}

              {/* Slim Start Handle (2px visual bar inside wide touch hitbox so peaks stay unobstructed) */}
              <button
                type="button"
                aria-label="Drag trim start"
                onPointerDown={(e) => beginDrag('start', e)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{left: `calc(${leftPct}% - 14px)`}}
                className="group absolute inset-y-0 z-30 flex w-7 cursor-ew-resize touch-none items-center justify-center bg-transparent focus:outline-none"
              >
                <span
                  style={{backgroundColor: activeThemeMeta.accentHex}}
                  className="relative flex h-full w-[2.5px] items-center justify-center"
                >
                  <span
                    style={{backgroundColor: activeThemeMeta.accentHex}}
                    className="h-5 w-1.5 rounded-full shadow-sm transition-transform group-hover:scale-110"
                  />
                </span>
              </button>

              {/* Slim End Handle (2px visual bar inside wide touch hitbox so peaks stay unobstructed) */}
              <button
                type="button"
                aria-label="Drag trim end"
                onPointerDown={(e) => beginDrag('end', e)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{left: `calc(${rightPct}% - 14px)`}}
                className="group absolute inset-y-0 z-30 flex w-7 cursor-ew-resize touch-none items-center justify-center bg-transparent focus:outline-none"
              >
                <span
                  style={{backgroundColor: activeThemeMeta.accentHex}}
                  className="relative flex h-full w-[2.5px] items-center justify-center"
                >
                  <span
                    style={{backgroundColor: activeThemeMeta.accentHex}}
                    className="h-5 w-1.5 rounded-full shadow-sm transition-transform group-hover:scale-110"
                  />
                </span>
              </button>
              </div>
            </div>

            {/* Clean Synchronized Timestamp Readouts */}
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
                  {MIN_TRIM_SECONDS}s – {MAX_TRIM_SECONDS}s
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

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => void handleTogglePreview()}
                className="aftloz-touch inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:hover:bg-white/[0.05]"
              >
                {isPreviewPlaying ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current text-[#B87A70]" />
                    <span>Stop Preview</span>
                  </>
                ) : (
                  <>
                    <Play
                      className="h-3.5 w-3.5 fill-current"
                      style={{color: activeThemeMeta.accentHex}}
                    />
                    <span>Play Preview</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {encodeError ? (
            <p className="rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 px-3.5 py-2.5 text-xs font-medium text-[#8C5249] dark:text-[#D19E95]">
              {encodeError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={encoding}
              className="min-h-[40px] rounded-xl px-4 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-white/[0.06]"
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
              className="aftloz-touch inline-flex min-h-[40px] items-center gap-2 rounded-xl px-5 text-xs font-bold transition-all hover:brightness-105 disabled:opacity-50"
            >
              {encoding ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Trimming... {encodeProgress}%</span>
                </>
              ) : (
                <>
                  <Scissors className="h-4 w-4" />
                  <span>Confirm Cut</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
