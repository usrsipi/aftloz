import {Check, MoveVertical, X} from 'lucide-react';
import {useEffect, useRef, useState, type PointerEvent} from 'react';

interface BannerCropperModalProps {
  isOpen: boolean;
  file: File | null;
  initialPositionY?: number;
  saving?: boolean;
  onCancel: () => void;
  onApply: (croppedFile: File, positionY: number) => Promise<void>;
}

const TARGET_WIDTH = 1500;
const TARGET_HEIGHT = 500; // Exact 3:1 aspect ratio

async function cropBannerToThreeByOne(
  file: File,
  objectUrl: string,
  positionY: number,
): Promise<File> {
  // Preserve animated GIFs directly while still saving vertical offset
  if (
    file.type === 'image/gif' ||
    file.name.toLowerCase().endsWith('.gif')
  ) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          resolve(file);
          return;
        }

        const targetAspect = TARGET_WIDTH / TARGET_HEIGHT; // 3.0
        const srcAspect = srcW / srcH;

        let cropX = 0;
        let cropY = 0;
        let cropW = srcW;
        let cropH = srcH;

        if (srcAspect < targetAspect) {
          // Taller than 3:1 -> full width, vertical slice determined by positionY
          cropW = srcW;
          cropH = Math.min(srcH, srcW / targetAspect);
          const maxOffsetY = Math.max(0, srcH - cropH);
          cropY = (Math.max(0, Math.min(100, positionY)) / 100) * maxOffsetY;
        } else {
          // Wider than 3:1 -> full height, centered horizontally
          cropH = srcH;
          cropW = Math.min(srcW, srcH * targetAspect);
          cropX = Math.max(0, (srcW - cropW) / 2);
        }

        const canvas = document.createElement('canvas');
        canvas.width = TARGET_WIDTH;
        canvas.height = TARGET_HEIGHT;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(
          img,
          cropX,
          cropY,
          cropW,
          cropH,
          0,
          0,
          TARGET_WIDTH,
          TARGET_HEIGHT,
        );

        const mime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
        const ext = mime === 'image/webp' ? 'webp' : 'jpg';

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'banner';
            const outFile = new File([blob], `${baseName}-3x1.${ext}`, {
              type: mime,
            });
            resolve(outFile);
          },
          mime,
          0.9,
        );
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => resolve(file);
    img.src = objectUrl;
  });
}

export function BannerCropperModal({
  isOpen,
  file,
  initialPositionY = 50,
  saving = false,
  onCancel,
  onApply,
}: BannerCropperModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [positionY, setPositionY] = useState(initialPositionY);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{y: number; startPos: number} | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen || !file) {
      setPreviewUrl(null);
      return;
    }
    setPositionY(initialPositionY);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [isOpen, file, initialPositionY]);

  if (!isOpen || !file || !previewUrl) return null;

  const isGif =
    file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (saving) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {y: e.clientY, startPos: positionY};
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current || !previewRef.current) return;
    const rect = previewRef.current.getBoundingClientRect();
    const deltaY = e.clientY - dragStartRef.current.y;
    // Dragging image down reveals higher part of image (smaller % Y)
    const sensitivity = Math.max(100, rect.height);
    const deltaPercent = (deltaY / sensitivity) * 100;
    const next = Math.max(
      0,
      Math.min(100, Math.round(dragStartRef.current.startPos - deltaPercent)),
    );
    setPositionY(next);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      setDragging(false);
      dragStartRef.current = null;
    }
  };

  const handleConfirm = async () => {
    const cropped = await cropBannerToThreeByOne(file, previewUrl, positionY);
    // If cropped on canvas to exact 3:1, focal center is 50%; for GIF keep chosen positionY
    await onApply(cropped, isGif ? positionY : 50);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust profile banner"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-[#1f2432]">
          <div>
            <h2 className="font-display text-base font-extrabold text-zinc-900 dark:text-white">
              Frame Your Banner (3:1)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Drag vertically or use the slider to position your banner cleanly across desktop &amp; mobile.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Cancel banner framing"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div
            ref={previewRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative aspect-[3/1] w-full overflow-hidden rounded-xl border border-zinc-300 bg-zinc-950 select-none touch-none dark:border-zinc-700 ${
              dragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <img
              src={previewUrl}
              alt="Banner crop preview"
              draggable={false}
              style={{objectPosition: `center ${positionY}%`}}
              className="h-full w-full object-cover"
            />

            <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/20" />
            <div className="pointer-events-none absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-lg bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
              <MoveVertical className="h-3.5 w-3.5 text-[var(--aftloz-accent)]" />
              <span>Drag to reposition</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label
              htmlFor="banner-pos-y"
              className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 whitespace-nowrap"
            >
              Vertical Focus
            </label>
            <input
              id="banner-pos-y"
              type="range"
              min={0}
              max={100}
              value={positionY}
              disabled={saving}
              onChange={(e) => setPositionY(Number(e.target.value))}
              className="h-2 w-full accent-[var(--aftloz-accent)] cursor-pointer"
            />
            <span className="w-10 text-right font-mono text-xs font-bold tabular-nums text-zinc-700 dark:text-zinc-300">
              {positionY}%
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="min-h-[44px] rounded-xl border border-zinc-200 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={saving}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--aftloz-accent)] px-5 text-xs font-extrabold text-[var(--aftloz-accent-contrast)] shadow-md shadow-sm hover:brightness-110 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>{saving ? 'Saving Banner...' : 'Apply & Save Banner'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
