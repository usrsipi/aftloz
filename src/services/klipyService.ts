import {isSafeHttpUrl} from '../lib/validation';
import type {KlipyMediaItem, KlipyMediaType} from '../types/database';

const KLIPY_BASE_URL = 'https://api.klipy.com/api/v1';

export class KlipyRateLimitError extends Error {
  constructor(message = 'GIFs cooling down — try again shortly') {
    super(message);
    this.name = 'KlipyRateLimitError';
  }
}

export interface KlipyPageResult {
  items: KlipyMediaItem[];
  hasNext: boolean;
}

function getKlipyAppKey(): string {
  const raw = import.meta.env.VITE_KLIPY_API_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function isKlipyConfigured(): boolean {
  return getKlipyAppKey().length > 0;
}

function getAnonCustomerId(userId?: string | null): string {
  if (userId && userId.trim().length > 0) {
    return userId.trim();
  }
  if (typeof window === 'undefined') return 'aftloz-web';
  try {
    const key = 'aftloz_klipy_cid';
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const generated = `aftloz_${Math.random().toString(36).slice(2, 11)}`;
    window.localStorage.setItem(key, generated);
    return generated;
  } catch {
    return 'aftloz-web';
  }
}

function getBrowserLocale(): string {
  if (typeof navigator === 'undefined') return 'en';
  return (navigator.language || 'en').slice(0, 12);
}

function clampAdMaxWidth(width?: number): number {
  if (typeof width !== 'number' || !Number.isFinite(width)) return 320;
  return Math.min(400, Math.max(50, Math.round(width)));
}

type RawKlipyFileVariant = {
  url?: string;
  width?: number;
  height?: number;
  size?: number;
};

type RawKlipySizeBucket =
  | Record<string, RawKlipyFileVariant | string | undefined>
  | string
  | undefined;

interface RawKlipyItem {
  id?: string | number;
  slug?: string;
  title?: string;
  type?: string;
  content?: string;
  width?: number;
  height?: number;
  file?: {
    xs?: RawKlipySizeBucket;
    sm?: RawKlipySizeBucket;
    md?: RawKlipySizeBucket;
    hd?: RawKlipySizeBucket;
  };
}

function pickVariantUrl(bucket: RawKlipySizeBucket): string | null {
  if (!bucket) return null;
  if (typeof bucket === 'string') {
    return isSafeHttpUrl(bucket) ? bucket : null;
  }
  const formatPriority = ['gif', 'webp', 'png', 'jpg', 'jpeg'];
  for (const fmt of formatPriority) {
    const entry = bucket[fmt];
    if (typeof entry === 'string' && isSafeHttpUrl(entry)) return entry;
    if (
      entry &&
      typeof entry === 'object' &&
      typeof entry.url === 'string' &&
      isSafeHttpUrl(entry.url)
    ) {
      return entry.url;
    }
  }
  for (const entry of Object.values(bucket)) {
    if (typeof entry === 'string' && isSafeHttpUrl(entry)) return entry;
    if (
      entry &&
      typeof entry === 'object' &&
      typeof entry.url === 'string' &&
      isSafeHttpUrl(entry.url)
    ) {
      return entry.url;
    }
  }
  return null;
}

function mapKlipyItems(rawList: unknown, mediaType: KlipyMediaType): KlipyMediaItem[] {
  if (!Array.isArray(rawList)) return [];
  const results: KlipyMediaItem[] = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i] as RawKlipyItem | null;
    if (!item || typeof item !== 'object') continue;

    // Preserve KLIPY ad items in exact API order
    if (item.type === 'ad') {
      const adHtml = typeof item.content === 'string' ? item.content : '';
      if (!adHtml.trim()) continue;
      const rawHeight = typeof item.height === 'number' && item.height > 0 ? item.height : 110;
      results.push({
        kind: 'ad',
        id: item.id ?? `ad-${i}`,
        slug: item.slug ?? `ad-${i}`,
        title: item.title ?? 'Sponsored',
        mediaType,
        previewUrl: '',
        shareUrl: '',
        adHtml,
        adWidth: typeof item.width === 'number' && item.width > 0 ? item.width : 320,
        adHeight: Math.min(250, Math.max(90, rawHeight)),
      });
      continue;
    }

    const previewUrl =
      pickVariantUrl(item.file?.sm) ??
      pickVariantUrl(item.file?.xs) ??
      pickVariantUrl(item.file?.md);
    const shareUrl =
      pickVariantUrl(item.file?.md) ??
      pickVariantUrl(item.file?.hd) ??
      pickVariantUrl(item.file?.sm) ??
      previewUrl;

    if (!previewUrl || !shareUrl) continue;

    results.push({
      kind: 'media',
      id: item.id ?? item.slug ?? `${mediaType}-${i}`,
      slug: String(item.slug ?? item.id ?? `${mediaType}-${i}`),
      title:
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim()
          : mediaType.toUpperCase(),
      mediaType,
      previewUrl,
      shareUrl,
    });
  }

  return results;
}

function extractRawDataPayload(json: unknown): {rawList: unknown[]; hasNext: boolean} {
  if (!json || typeof json !== 'object') return {rawList: [], hasNext: false};
  const obj = json as {data?: unknown};
  if (Array.isArray(obj.data)) {
    return {rawList: obj.data, hasNext: obj.data.length >= 24};
  }
  if (obj.data && typeof obj.data === 'object') {
    const inner = obj.data as {data?: unknown; has_next?: boolean};
    const rawList = Array.isArray(inner.data) ? inner.data : [];
    const hasNext =
      typeof inner.has_next === 'boolean' ? inner.has_next : rawList.length >= 24;
    return {rawList, hasNext};
  }
  return {rawList: [], hasNext: false};
}

export const klipyService = {
  isConfigured(): boolean {
    return isKlipyConfigured();
  },

  async fetchKlipyTrending(
    mediaType: KlipyMediaType,
    customerId?: string | null,
    options?: {
      perPage?: number;
      page?: number;
      adMaxWidth?: number;
      signal?: AbortSignal;
    },
  ): Promise<KlipyPageResult> {
    const appKey = getKlipyAppKey();
    if (!appKey) return {items: [], hasNext: false};

    const perPage = options?.perPage ?? 24;
    const page = Math.max(1, options?.page ?? 1);
    const adMaxWidth = clampAdMaxWidth(options?.adMaxWidth);
    const resource = mediaType === 'sticker' ? 'stickers' : 'gifs';
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(perPage),
      customer_id: getAnonCustomerId(customerId),
      locale: getBrowserLocale(),
      content_filter: 'medium',
      'ad-min-width': '50',
      'ad-max-width': String(adMaxWidth),
      'ad-min-height': '50',
      'ad-max-height': '250',
    });

    const res = await fetch(
      `${KLIPY_BASE_URL}/${encodeURIComponent(appKey)}/${resource}/trending?${params.toString()}`,
      {signal: options?.signal},
    );
    if (res.status === 429) {
      throw new KlipyRateLimitError();
    }
    if (!res.ok) {
      throw new Error(`KLIPY trending request failed (${res.status}).`);
    }
    const json: unknown = await res.json();
    const {rawList, hasNext} = extractRawDataPayload(json);
    return {
      items: mapKlipyItems(rawList, mediaType),
      hasNext,
    };
  },

  async searchKlipyMedia(
    mediaType: KlipyMediaType,
    query: string,
    customerId?: string | null,
    options?: {
      perPage?: number;
      page?: number;
      adMaxWidth?: number;
      signal?: AbortSignal;
    },
  ): Promise<KlipyPageResult> {
    const clean = query.trim();
    if (!clean) {
      return this.fetchKlipyTrending(mediaType, customerId, options);
    }

    const appKey = getKlipyAppKey();
    if (!appKey) return {items: [], hasNext: false};

    const perPage = options?.perPage ?? 24;
    const page = Math.max(1, options?.page ?? 1);
    const adMaxWidth = clampAdMaxWidth(options?.adMaxWidth);
    const resource = mediaType === 'sticker' ? 'stickers' : 'gifs';
    const params = new URLSearchParams({
      q: clean,
      page: String(page),
      per_page: String(perPage),
      customer_id: getAnonCustomerId(customerId),
      locale: getBrowserLocale(),
      content_filter: 'medium',
      rating: 'pg-13',
      'ad-min-width': '50',
      'ad-max-width': String(adMaxWidth),
      'ad-min-height': '50',
      'ad-max-height': '250',
    });

    const res = await fetch(
      `${KLIPY_BASE_URL}/${encodeURIComponent(appKey)}/${resource}/search?${params.toString()}`,
      {signal: options?.signal},
    );
    if (res.status === 429) {
      throw new KlipyRateLimitError();
    }
    if (!res.ok) {
      throw new Error(`KLIPY search failed (${res.status}).`);
    }
    const json: unknown = await res.json();
    const {rawList, hasNext} = extractRawDataPayload(json);
    return {
      items: mapKlipyItems(rawList, mediaType),
      hasNext,
    };
  },

  async registerKlipyShare(
    mediaType: KlipyMediaType,
    slug: string,
    customerId?: string | null,
    searchQuery?: string,
  ): Promise<void> {
    const appKey = getKlipyAppKey();
    if (!appKey || !slug) return;
    const resource = mediaType === 'sticker' ? 'stickers' : 'gifs';

    try {
      await fetch(
        `${KLIPY_BASE_URL}/${encodeURIComponent(appKey)}/${resource}/share/${encodeURIComponent(slug)}`,
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            customer_id: getAnonCustomerId(customerId),
            ...(searchQuery?.trim() ? {q: searchQuery.trim()} : {}),
          }),
          keepalive: true,
        },
      );
    } catch {
      // Non-blocking telemetry
    }
  },
};

interface KlipyAnalyticsState {
  initialized: boolean;
  customerId: string | null;
  sessionId: string;
  lastView: string | null;
  lastViewAt: number;
}

const analyticsState: KlipyAnalyticsState = {
  initialized: false,
  customerId: null,
  sessionId:
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  lastView: null,
  lastViewAt: 0,
};

function sendKlipyEvent(
  eventName: string,
  payload: Record<string, string | number | boolean | null | undefined>,
): void {
  const appKey = getKlipyAppKey();
  if (!appKey || typeof window === 'undefined') return;

  const body = JSON.stringify({
    event: eventName,
    customer_id: getAnonCustomerId(analyticsState.customerId),
    session_id: analyticsState.sessionId,
    locale: getBrowserLocale(),
    path: window.location.pathname,
    timestamp: new Date().toISOString(),
    ...payload,
  });

  const endpoint = `${KLIPY_BASE_URL}/${encodeURIComponent(appKey)}/analytics/events`;

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], {type: 'application/json'});
      if (navigator.sendBeacon(endpoint, blob)) {
        return;
      }
    }
    void fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Non-blocking analytics
  }
}

export const klipyAnalytics = {
  initKlipy(customerId?: string | null): void {
    const nextCid = customerId ?? null;
    const changed = analyticsState.customerId !== nextCid;
    analyticsState.customerId = nextCid;
    if (!analyticsState.initialized || changed) {
      analyticsState.initialized = true;
      sendKlipyEvent('session_init', {authenticated: Boolean(nextCid)});
    }
  },

  trackPageView(
    viewName: string,
    extra?: Record<string, string | number | boolean | null | undefined>,
  ): void {
    const now = Date.now();
    if (analyticsState.lastView === viewName && now - analyticsState.lastViewAt < 1200) {
      return;
    }
    analyticsState.lastView = viewName;
    analyticsState.lastViewAt = now;
    sendKlipyEvent('page_view', {
      view: viewName,
      title: typeof document !== 'undefined' ? document.title : 'Aftloz',
      ...extra,
    });
  },

  trackEngagement(
    action: string,
    metadata?: Record<string, string | number | boolean | null | undefined>,
  ): void {
    sendKlipyEvent('engagement', {
      action,
      ...metadata,
    });
  },
};
