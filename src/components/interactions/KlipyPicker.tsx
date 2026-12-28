import {AlertCircle, Clapperboard, Loader2, RotateCcw, Search, Sparkles, X} from 'lucide-react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  klipyAnalytics,
  KlipyRateLimitError,
  klipyService,
} from '../../services/klipyService';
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
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const gridBodyRef = useRef<HTMLDivElement | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const [popoverStyle, setPopoverStyle] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    width: number;
  }>({left: 12, bottom: 72, width: 320});

  const [mediaTab, setMediaTab] = useState<KlipyMediaType>('gif');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [items, setItems] = useState<KlipyMediaItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const adMaxWidthRef = useRef(310);
  const customerIdRef = useRef(customerId);
  customerIdRef.current = customerId;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const configured = klipyService.isConfigured();

  // Measure actual grid container width in a ref (never triggers refetch loops)
  useEffect(() => {
    if (!isOpen || !gridBodyRef.current) return;
    const el = gridBodyRef.current;

    const updateWidth = () => {
      const measured = Math.floor(el.clientWidth - 20);
      if (measured > 0) {
        adMaxWidthRef.current = Math.min(400, Math.max(50, measured));
      }
    };

    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    return undefined;
  }, [isOpen]);

  const updatePopoverPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === 'undefined') return;
    const rect = trigger.getBoundingClientRect();
    const margin = 12;
    const desiredWidth = window.innerWidth >= 640 ? 340 : 300;
    const width = Math.min(desiredWidth, Math.max(240, window.innerWidth - margin * 2));
    const preferredLeft = align === 'right' ? rect.right - width : rect.left;
    const left = Math.min(window.innerWidth - width - margin, Math.max(margin, preferredLeft));

    const estimatedHeight = 408;
    const spaceAbove = rect.top - margin;
    const spaceBelow = window.innerHeight - rect.bottom - margin;

    if (spaceAbove >= estimatedHeight || spaceAbove >= spaceBelow) {
      setPopoverStyle({
        left,
        width,
        bottom: Math.max(margin, window.innerHeight - rect.top + 8),
      });
    } else {
      setPopoverStyle({
        left,
        width,
        top: Math.max(margin, rect.bottom + 8),
      });
    }
  }, [align]);

  useEffect(() => {
    if (!isOpen) return;
    updatePopoverPosition();

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        onCloseRef.current();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };

    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, updatePopoverPosition]);

  // Clear items/state when picker closes so fresh ads load on next open (no long-cache across re-opens)
  useEffect(() => {
    if (!isOpen) {
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      setItems([]);
      setPage(1);
      setHasMore(false);
      setErrorMsg(null);
      setLoading(false);
      setLoadingMore(false);
      setQuery('');
      setDebouncedQuery('');
    }
  }, [isOpen]);

  // Debounce search query by 550ms (min 2 chars; empty query resets immediately to trending)
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      setDebouncedQuery('');
      return;
    }
    if (trimmed.length === 1) {
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 550);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, query]);

  // Fetch ONLY when picker opens, mediaTab switches, or debouncedQuery changes
  useEffect(() => {
    if (!isOpen || !configured) return;

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setLoading(true);
    setErrorMsg(null);
    setPage(1);

    const activeCustomerId = customerIdRef.current;
    const activeAdMaxWidth = adMaxWidthRef.current;

    const req =
      debouncedQuery.length >= 2
        ? klipyService.searchKlipyMedia(mediaTab, debouncedQuery, activeCustomerId, {
            perPage: 24,
            page: 1,
            adMaxWidth: activeAdMaxWidth,
            signal: controller.signal,
          })
        : klipyService.fetchKlipyTrending(mediaTab, activeCustomerId, {
            perPage: 24,
            page: 1,
            adMaxWidth: activeAdMaxWidth,
            signal: controller.signal,
          });

    void req
      .then((res) => {
        if (controller.signal.aborted) return;
        setItems(res.items);
        setHasMore(res.hasNext);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof KlipyRateLimitError) {
          setErrorMsg(err.message);
        } else {
          setErrorMsg(
            err instanceof Error ? err.message : 'Could not load KLIPY media.',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [isOpen, configured, mediaTab, debouncedQuery, retryNonce]);

  const handleLoadMore = async () => {
    if (loading || loadingMore || !hasMore || !configured) return;

    const nextPage = page + 1;
    const activeQuery = debouncedQuery;
    const activeCustomerId = customerIdRef.current;
    const activeAdMaxWidth = adMaxWidthRef.current;

    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setLoadingMore(true);
    setErrorMsg(null);
    try {
      const res =
        activeQuery.length >= 2
          ? await klipyService.searchKlipyMedia(mediaTab, activeQuery, activeCustomerId, {
              perPage: 24,
              page: nextPage,
              adMaxWidth: activeAdMaxWidth,
              signal: controller.signal,
            })
          : await klipyService.fetchKlipyTrending(mediaTab, activeCustomerId, {
              perPage: 24,
              page: nextPage,
              adMaxWidth: activeAdMaxWidth,
              signal: controller.signal,
            });
      if (controller.signal.aborted) return;
      setItems((prev) => [...prev, ...res.items]);
      setPage(nextPage);
      setHasMore(res.hasNext);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(
        err instanceof KlipyRateLimitError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Could not load more items.',
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false);
      }
    }
  };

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

  const trimmedQuery = query.trim();

  return (
    <div ref={containerRef} className="relative shrink-0">
      {isOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popoverRef}
              style={{
                left: popoverStyle.left,
                top: popoverStyle.top,
                bottom: popoverStyle.bottom,
                width: popoverStyle.width,
              }}
              className="aftloz-glass fixed z-[80] overflow-hidden rounded-2xl border border-zinc-200/85 bg-white/95 shadow-2xl dark:border-white/[0.1] dark:bg-[#100F14]/95"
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
          <div ref={gridBodyRef} className="h-[260px] overflow-y-auto p-2.5">
            {!configured ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <Sparkles className="aftloz-accent-text h-6 w-6 opacity-80" />
                <p className="mt-2 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  KLIPY GIFs &amp; Stickers
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Set <code className="font-mono">KLIPY_API_KEY</code> on the server to browse trending GIFs and stickers.
                </p>
              </div>
            ) : trimmedQuery.length === 1 ? (
              <div className="flex h-full items-center justify-center px-4 text-center">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Type at least 2 characters to search KLIPY.
                </p>
              </div>
            ) : loading ? (
              <div
                aria-busy="true"
                aria-label="Loading KLIPY media"
                className="grid grid-cols-3 gap-1.5"
              >
                {Array.from({length: 9}).map((_, idx) => (
                  <div
                    key={idx}
                    className="aftloz-shimmer aspect-square rounded-xl border border-zinc-200/70 bg-zinc-100/80 dark:border-white/[0.07] dark:bg-white/[0.04]"
                  />
                ))}
              </div>
            ) : errorMsg ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <AlertCircle className="h-5 w-5 text-[#C9B086] dark:text-[#DFCFAF]" aria-hidden="true" />
                <p className="mt-2 text-xs font-semibold text-[#7A613E] dark:text-[#DFCFAF]">
                  {errorMsg}
                </p>
                <button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="mt-3 inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50 px-3 text-[11px] font-bold text-zinc-700 transition-colors hover:border-[var(--aftloz-accent)] hover:text-[var(--aftloz-accent)] dark:border-white/[0.1] dark:bg-[#0B0A0E] dark:text-zinc-200"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Try Again</span>
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <Clapperboard className="h-5 w-5 text-zinc-400 dark:text-[#a1a1aa]" aria-hidden="true" />
                <p className="mt-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  No {mediaTab === 'sticker' ? 'stickers' : 'GIFs'} found
                  {trimmedQuery ? ` for "${trimmedQuery}"` : ''}.
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-[#a1a1aa]">
                  Try another search term or switch tabs.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {items.map((item, idx) => {
                    if (item.kind === 'ad' && item.adHtml) {
                      const trimmedAd = item.adHtml.trim();
                      const isDirectUrl =
                        /^https?:\/\/\S+$/i.test(trimmedAd) && !trimmedAd.includes('<');
                      const adHeight = Math.min(250, Math.max(92, item.adHeight ?? 110));
                      const adSrcDoc = isDirectUrl
                        ? undefined
                        : `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><style>html,body{margin:0;padding:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:transparent;overflow:hidden;}img,iframe{max-width:100%;height:auto;border:0;}</style></head><body>${trimmedAd}</body></html>`;

                      return (
                        <div
                          key={`ad-${item.id}-${idx}`}
                          className="col-span-full my-1.5 overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-100/85 p-1.5 dark:border-white/[0.1] dark:bg-zinc-900/75"
                        >
                          <div className="mb-1 flex items-center justify-between px-1">
                            <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                              Sponsored
                            </span>
                          </div>
                          <iframe
                            title={item.title || 'Sponsored'}
                            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                            src={isDirectUrl ? trimmedAd : undefined}
                            srcDoc={adSrcDoc}
                            style={{
                              width: '100%',
                              height: adHeight,
                              minHeight: 92,
                            }}
                            className="block w-full rounded-lg border-0 bg-transparent"
                          />
                        </div>
                      );
                    }

                    return (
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
                    );
                  })}
                </div>

                {hasMore ? (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                    className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 text-[11px] font-extrabold text-zinc-700 transition-colors hover:border-[var(--aftloz-accent)] hover:text-[var(--aftloz-accent)] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#0B0A0E] dark:text-zinc-200"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Loading...</span>
                      </>
                    ) : (
                      <span>Load More</span>
                    )}
                  </button>
                ) : null}
              </div>
            )}
          </div>

          {/* Required Attribution Footer */}
          <div className="flex items-center justify-between border-t border-zinc-200/75 bg-zinc-50/70 px-3 py-1.5 text-[10px] font-semibold text-zinc-500 dark:border-white/[0.07] dark:bg-[#0B0A0E] dark:text-zinc-400">
            <span>{mediaTab === 'sticker' ? 'Stickers' : 'GIFs'}</span>
            <span className="font-mono tracking-wide">Powered by KLIPY</span>
          </div>
            </div>,
            document.body,
          )
        : null}

      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        aria-label="Send GIF or Sticker"
        aria-expanded={isOpen}
        title="GIFs & Stickers (KLIPY)"
        className={`aftloz-touch flex items-center justify-center gap-1 rounded-xl border font-mono text-[10px] font-extrabold transition-colors ${
          compactButton ? 'min-h-[38px] px-2.5' : 'min-h-[44px] px-2.5'
        } ${
          isOpen
            ? 'aftloz-accent-soft'
            : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/[0.1] dark:hover:text-white'
        }`}
      >
        <Clapperboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>GIF</span>
      </button>
    </div>
  );
}
