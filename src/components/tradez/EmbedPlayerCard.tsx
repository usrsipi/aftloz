import {ExternalLink, ListMusic, Play, Radio, Tv2} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {parseExternalEmbedUrl, validateEmbedViaOEmbed} from '../../lib/embedMedia';
import {recordTrackPlayOncePerSession} from '../../lib/playCounter';
import {isSafeHttpUrl} from '../../lib/validation';
import {SpotifyBrandIcon, TikTokLogoIcon, YouTubeBrandIcon} from '../layout/ProviderBadge';

interface EmbedPlayerCardProps {
  trackId: string;
  url: string;
  title: string;
  coverUrl?: string | null;
  compact?: boolean;
  gridFacade?: boolean;
}

const THUMB_CACHE_KEY = 'aftloz_embed_thumbs_v1';
const memoryThumbCache = new Map<string, string>();

function readCachedThumb(canonicalUrl: string): string | null {
  const mem = memoryThumbCache.get(canonicalUrl);
  if (mem) return mem;
  try {
    const raw = window.localStorage.getItem(THUMB_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    const hit = map[canonicalUrl];
    if (hit && isSafeHttpUrl(hit)) {
      memoryThumbCache.set(canonicalUrl, hit);
      return hit;
    }
  } catch {
    // Ignore storage failures
  }
  return null;
}

function writeCachedThumb(canonicalUrl: string, thumbUrl: string): void {
  if (!isSafeHttpUrl(thumbUrl)) return;
  memoryThumbCache.set(canonicalUrl, thumbUrl);
  try {
    const raw = window.localStorage.getItem(THUMB_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[canonicalUrl] = thumbUrl;
    // Keep cache compact
    const keys = Object.keys(map);
    if (keys.length > 120) {
      delete map[keys[0]];
    }
    window.localStorage.setItem(THUMB_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Renders the official/native YouTube, YouTube Music, Spotify, or TikTok embed player.
 * Never autoplays on load.
 * - Compact cards display the real thumbnail (auto-resolved via oEmbed for YouTube playlists).
 * - Grid facade cards show a crisp thumbnail + play button to prevent YouTube overlays
 *   from colliding with card titles in dense 4-column grids.
 */
export function EmbedPlayerCard({
  trackId,
  url,
  title,
  coverUrl = null,
  compact = false,
  gridFacade = false,
}: EmbedPlayerCardProps) {
  const parsed = useMemo(() => parseExternalEmbedUrl(url), [url]);
  const [facadeActivated, setFacadeActivated] = useState(false);
  const [resolvedThumb, setResolvedThumb] = useState<string | null>(() => {
    if (coverUrl && isSafeHttpUrl(coverUrl)) return coverUrl;
    if (parsed?.thumbnailUrl) return parsed.thumbnailUrl;
    if (parsed?.canonicalUrl) return readCachedThumb(parsed.canonicalUrl);
    return null;
  });
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
    setFacadeActivated(false);
    if (coverUrl && isSafeHttpUrl(coverUrl)) {
      setResolvedThumb(coverUrl);
      return;
    }
    if (parsed?.thumbnailUrl) {
      setResolvedThumb(parsed.thumbnailUrl);
      return;
    }
    if (!parsed) {
      setResolvedThumb(null);
      return;
    }
    const cached = readCachedThumb(parsed.canonicalUrl);
    if (cached) {
      setResolvedThumb(cached);
      return;
    }

    // Lazily fetch real YouTube playlist / Spotify / TikTok thumbnail via oEmbed proxy
    let cancelled = false;
    void validateEmbedViaOEmbed(parsed).then((res) => {
      if (cancelled) return;
      if (res.thumbnailUrl && isSafeHttpUrl(res.thumbnailUrl)) {
        writeCachedThumb(parsed.canonicalUrl, res.thumbnailUrl);
        setResolvedThumb(res.thumbnailUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [coverUrl, parsed]);

  if (!parsed) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-500 dark:border-white/[0.07] dark:bg-[#09090B] dark:text-zinc-400">
        <span>External link unavailable</span>
      </div>
    );
  }

  const providerBadgeText = parsed.providerLabel;
  const isSpotify = parsed.provider === 'spotify';
  const isTikTok = parsed.provider === 'tiktok';
  const displayThumb = !thumbFailed ? resolvedThumb : null;
  const BrandIcon = isSpotify
    ? SpotifyBrandIcon
    : isTikTok
      ? TikTokLogoIcon
      : YouTubeBrandIcon;
  const brandColorClass = isSpotify
    ? 'text-[#1DB954]'
    : isTikTok
      ? 'text-zinc-900 dark:text-white'
      : 'text-[#FF0000]';

  if (compact) {
    const Icon = parsed.isPlaylist
      ? ListMusic
      : isSpotify
        ? Radio
        : Tv2;

    return (
      <a
        href={parsed.canonicalUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="group flex min-h-[58px] items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 transition-colors hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[#0B0B0F] dark:hover:border-white/[0.16]"
      >
        <div className="flex min-w-0 items-center gap-3">
          {displayThumb ? (
            <div className="relative h-10 w-16 shrink-0 overflow-hidden rounded-lg bg-[#09090B] ring-1 ring-white/[0.06]">
              <img
                src={displayThumb}
                alt={title}
                loading="lazy"
                decoding="async"
                onError={() => setThumbFailed(true)}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
              {parsed.isPlaylist ? (
                <span className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded bg-black/75 text-white">
                  <ListMusic className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              ) : null}
            </div>
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-600 dark:border-white/[0.08] dark:bg-[#141418] dark:text-zinc-300">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {title}
            </p>
            <p className="truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
              {providerBadgeText}
            </p>
          </div>
        </div>
        <ExternalLink
          className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-colors group-hover:text-zinc-900 dark:group-hover:text-white"
          aria-hidden="true"
        />
      </a>
    );
  }

  // Clean click-to-play facade for dense 4-column Grid cards
  if (gridFacade && !facadeActivated) {
    const Icon = parsed.isPlaylist ? ListMusic : isSpotify ? Radio : Tv2;
    return (
      <div
        className="overflow-hidden rounded-xl border border-zinc-200/80 bg-[#09090B] dark:border-white/[0.07]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setFacadeActivated(true);
            void recordTrackPlayOncePerSession(trackId);
          }}
          aria-label={`Play ${title}`}
          className="group relative block aspect-video w-full overflow-hidden bg-[#111114] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aftloz-accent)]"
        >
          {displayThumb ? (
            <img
              src={displayThumb}
              alt={title}
              loading="lazy"
              decoding="async"
              onError={() => setThumbFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#111114] text-zinc-500">
              <Icon className="h-8 w-8" aria-hidden="true" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                {parsed.isPlaylist ? 'Playlist' : providerBadgeText}
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent transition-opacity group-hover:from-black/55" />
          <span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/75 text-white ring-1 ring-white/25 backdrop-blur-sm transition-transform duration-200 group-hover:scale-110 group-hover:bg-[var(--aftloz-accent)] group-hover:text-zinc-950">
            <Play className="h-4 w-4 translate-x-0.5 fill-current" aria-hidden="true" />
          </span>
          {parsed.isPlaylist ? (
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
              <ListMusic className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Playlist</span>
            </span>
          ) : null}
        </button>
        <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0B0B0F] px-2.5 py-1.5 text-[10px] text-zinc-400">
          <span className="flex min-w-0 items-center gap-1.5" title={providerBadgeText}>
            <BrandIcon className={`h-3.5 w-3.5 ${isTikTok ? 'text-white' : brandColorClass}`} />
            <span className="truncate font-mono">
              {parsed.isPlaylist ? 'Playlist' : parsed.isYouTubeMusic ? 'YT Music' : parsed.kind}
            </span>
          </span>
          <a
            href={parsed.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex shrink-0 items-center gap-1 font-medium text-zinc-300 transition-colors hover:text-white"
          >
            <span>Open</span>
            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  const frameHeightClass = isSpotify
    ? parsed.isPlaylist
      ? 'h-[352px]'
      : 'h-[152px]'
    : isTikTok
      ? 'mx-auto h-[520px] max-w-[340px]'
      : 'aspect-video w-full';

  return (
    <div
      className="overflow-hidden rounded-xl border border-zinc-200/80 bg-[#09090B] dark:border-white/[0.08]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className={`relative w-full bg-[#09090B] ${frameHeightClass}`}>
        <iframe
          src={parsed.embedUrl}
          title={`${title} (${providerBadgeText})`}
          className="h-full w-full border-0"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
          allow="clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
        />
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0B0B0F] px-3 py-1.5 text-[11px] text-zinc-400">
        <span className="flex min-w-0 items-center gap-1.5" title={providerBadgeText}>
          <BrandIcon className={`h-3.5 w-3.5 ${isTikTok ? 'text-white' : brandColorClass}`} />
          <span className="truncate font-mono">{providerBadgeText}</span>
        </span>
        <a
          href={parsed.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex shrink-0 items-center gap-1 font-medium text-zinc-300 transition-colors hover:text-white"
        >
          <span>Open</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
