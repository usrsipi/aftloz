import {Clapperboard, Loader2, Search, Sparkles, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {klipyAnalytics, klipyService} from '../../services/klipyService';
import type {KlipyMediaItem, KlipyMediaType} from '../../types/database';

export interface SelectedKlipyMedia {
  url: string;
  type: KlipyMediaType;
  slug: string;
  title: string;
}

interface KlipyPickerProps {
  isOpen: boolean;
  customerId?: string | null;
  align?: 'left' | 'right';
  compactButton?: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelectMedia: (media: SelectedKlipyMedia) => void;
}

export function KlipyPicker({
  isOpen,
  customerId,
  align = 'left',
  compactButton = false,
  onToggle,
  onClose,
  onSelectMedia,
}: KlipyPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mediaTab, setMediaTab] = useState<KlipyMediaType>('gif');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<KlipyMediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const configured = klipyService.isConfigured();

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !configured) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      setLoading(true);
      setErrorMsg(null);
      const request = query.trim()
        ? klipyService.searchKlipyMedia(mediaTab, query, customerId, 24)
        : klipyService.fetchKlipyTrending(mediaTab, customerId, 24);

      void request
        .then((results) => {
          if (cancelled) return;
          setItems(results);
        })
        .catch((err) => {
          if (cancelled) return;
          setErrorMsg(
            err instanceof Error ? err.message : 'Could not load KLIPY media.',
          );
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, query.trim() ? 260 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, configured, mediaTab, query, customerId]);

  const handleSelectItem = (item: KlipyMediaItem) => {
    if (item.kind !== 'media') return;
    void klipyService.registerKlipyShare(item.mediaType, item.slug, customerId, query);
    klipyAnalytics.trackEngagement('klipy_media_select', {
      mediaType: item.mediaType,
      slug: item.slug,
    });
    onSelectMedia({
      url: item.shareUrl,
      type: item.mediaType,
      slug: item.slug,
      title: item.title,
    });
    onClose();
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      {isOpen ? (
        <div
          className={`aftloz-glass absolute bottom-12 z-40 w-[300px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-zinc-200/85 bg-white/95 shadow-2xl sm:w-[330px] dark:border-white/[0.1] dark:bg-[#100F14]/95 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {/* Tabs: GIFs | Stickers */}
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200/75 px-3 py-2 dark:border-white/[0.07]">
            <div className="inline-flex rounded-xl border border-zinc-200/80 bg-zinc-100 p-0.5 dark:border-white/[0.08] dark:bg-[#0B0A0E]">
              <button
                type="button"
                onClick={() => setMediaTab('gif')}
                className={`rounded-lg px-3 py-1 text-[11px] font-extrabold transition-colors ${
                  mediaTab === 'gif'
                    ? 'aftloz-accent-bg shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                GIFs
              </button>
              <button
                type="button"
                onClick={() => setMediaTab('sticker')}
                className={`rounded-lg px-3 py-1 text-[11px] font-extrabold transition-colors ${
                  mediaTab === 'sticker'
                    ? 'aftloz-accent-bg shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                Stickers
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close GIF and sticker picker"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Search Bar */}
          <div className="border-b border-zinc-200/75 px-3 py-2 dark:border-white/[0.07]">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search KLIPY"
                aria-label="Search KLIPY"
                className="min-h-[34px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[#0B0A0E] dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Grid Body */}
          <div className="h-[250px] overflow-y-auto p-2.5">
            {!configured ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <Sparkles className="aftloz-accent-text h-6 w-6 opacity-80" />
                <p className="mt-2 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  KLIPY GIFs &amp; Stickers
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Configure <code className="font-mono">VITE_KLIPY_API_KEY</code> in your environment to browse trending GIFs and stickers.
                </p>
              </div>
            ) : loading ? (
              <div className="flex h-full items-center justify-center">
                <Loader2 className="aftloz-accent-text h-5 w-5 animate-spin" />
              </div>
            ) : errorMsg ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <p className="text-xs font-semibold text-red-400">{errorMsg}</p>
              </div>
            ) : items.length === 0 ? (
              <div className="flex h-full items-center justify-center px-4 text-center">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No {mediaTab === 'sticker' ? 'stickers' : 'GIFs'} found.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {items.map((item, idx) =>
                  item.kind === 'ad' && item.adHtml ? (
                    <div
                      key={`ad-${item.id}-${idx}`}
                      className="col-span-full my-1 overflow-hidden rounded-xl border border-white/[0.08] bg-black/30 p-1"
                    >
                      <iframe
                        title={item.title || 'Sponsored'}
                        sandbox="allow-scripts allow-popups"
                        srcDoc={item.adHtml}
                        style={{
                          width: '100%',
                          height: Math.min(180, Math.max(70, item.adHeight ?? 110)),
                        }}
                        className="w-full rounded-lg border-0"
                      />
                    </div>
                  ) : (
                    <button
                      key={`${item.id}-${idx}`}
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      title={item.title}
                      className={`group relative aspect-square overflow-hidden rounded-xl border border-zinc-200/70 transition-transform hover:scale-[1.03] hover:border-[var(--aftloz-accent)] dark:border-white/[0.07] ${
                        mediaTab === 'sticker' ? 'bg-white/[0.03] p-1' : 'bg-black/40'
                      }`}
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className={`h-full w-full ${
                          mediaTab === 'sticker' ? 'object-contain' : 'object-cover'
                        }`}
                      />
                    </button>
                  ),
                )}
              </div>
            )}
          </div>

          {/* Required Attribution Footer */}
          <div className="flex items-center justify-between border-t border-zinc-200/75 bg-zinc-50/70 px-3 py-1.5 text-[10px] font-semibold text-zinc-500 dark:border-white/[0.07] dark:bg-[#0B0A0E] dark:text-zinc-400">
            <span>{mediaTab === 'sticker' ? 'Stickers' : 'GIFs'}</span>
            <span className="font-mono tracking-wide">Powered by KLIPY</span>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        onClick={onToggle}
        aria-label="Attach GIF or Sticker"
        aria-expanded={isOpen}
        title="GIFs & Stickers (KLIPY)"
        className={`aftloz-touch flex items-center justify-center gap-1 rounded-xl border font-mono text-[10px] font-extrabold transition-colors ${
          compactButton ? 'min-h-[38px] px-2.5' : 'min-h-[44px] px-2.5'
        } ${
          isOpen
            ? 'aftloz-accent-soft'
            : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:bg-zinc-800'
        }`}
      >
        <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>GIF</span>
      </button>
    </div>
  );
}
