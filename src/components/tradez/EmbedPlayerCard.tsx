import {Disc3, ExternalLink, ListMusic, Play, Radio, Tv2} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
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
  /** When true (inside FullPlayerModal), reliably counts plays on click/focus or 3s active dwell. */
  countPlayOnMount?: boolean;
  /** Called when a grid facade is tapped so parent can open FullPlayerModal cleanly if desired. */
  onActivateFacade?: () => void;
  /** Optional callback invoked when oEmbed resolves a real thumbnail missing from tracks.cover_url. */
  onCoverResolved?: (thumbnailUrl: string) => void;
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
 * Renders YouTube, YouTube Music, Spotify, and TikTok embeds with uniform grid geometry.
 * - Grid mode (`gridFacade`): ALL providers (including Spotify playlists & TikTok) render
 *   as uniform dark 16:9 thumbnail facades so rows never stretch and TikTok never shows white edges.
 * - Full Player mode (`!gridFacade`): renders centered dark-framed TikTok, bounded Spotify playlist
 *   (380px), and full YouTube iframe while reliably counting plays via click/focus or 3s active dwell.
 */
export function EmbedPlayerCard({
  trackId,
  url,
  title,
  coverUrl = null,
  compact = false,
  gridFacade = false,
  countPlayOnMount = false,
  onActivateFacade,
  onCoverResolved,
}: EmbedPlayerCardProps) {
  const parsed = useMemo(() => parseExternalEmbedUrl(url), [url]);
  const onCoverResolvedRef = useRef(onCoverResolved);
  useEffect(() => {
    onCoverResolvedRef.current = onCoverResolved;
  }, [onCoverResolved]);
  const [facadeActivated, setFacadeActivated] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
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
      onCoverResolvedRef.current?.(cached);
      return;
    }

    let cancelled = false;
    void validateEmbedViaOEmbed(parsed).then((res) => {
      if (cancelled) return;
      if (res.thumbnailUrl && isSafeHttpUrl(res.thumbnailUrl)) {
        writeCachedThumb(parsed.canonicalUrl, res.thumbnailUrl);
        setResolvedThumb(res.thumbnailUrl);
        onCoverResolvedRef.current?.(res.thumbnailUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [coverUrl, parsed]);

  // Count plays reliably when an iframe is actively mounted inside FullPlayerModal
  // (covers Spotify/YouTube/TikTok embeds where no separate facade Play button is clicked).
  const isIframeMounted = !compact && (!gridFacade || facadeActivated) && Boolean(parsed);
  useEffect(() => {
    if (!isIframeMounted || !countPlayOnMount) return;

    const handleWindowBlur = () => {
      // User clicked inside the cross-origin embed iframe (e.g., Play button)
      if (document.activeElement === iframeRef.current) {
        void recordTrackPlayOncePerSession(trackId);
      }
    };

    const dwellTimer = window.setTimeout(() => {
      void recordTrackPlayOncePerSession(trackId);
    }, 3000);

    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.clearTimeout(dwellTimer);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [isIframeMounted, countPlayOnMount, trackId]);

  if (!parsed) {
    return (
      <div className="flex h-[164px] items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-500 dark:border-white/[0.06] dark:bg-[#0D0D10] dark:text-zinc-400">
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

  const brandMutedClass = isSpotify
    ? 'text-[#739F82]'
    : isTikTok
      ? 'text-zinc-200'
      : 'text-[#C2847C]';

  if (compact) {
    const isAlbum = parsed.kind === 'album';
    const isPlaylistOnly = parsed.kind === 'playlist';
    const Icon = isPlaylistOnly
      ? ListMusic
      : isAlbum
        ? Disc3
        : isSpotify
          ? Radio
          : Tv2;

    return (
      <a
        href={parsed.canonicalUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.stopPropagation();
          void recordTrackPlayOncePerSession(trackId);
        }}
        className="group flex min-h-[58px] items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 transition-colors hover:border-zinc-300 dark:border-white/[0.06] dark:bg-[#0D0D10] dark:hover:border-white/[0.14]"
      >
        <div className="flex min-w-0 items-center gap-3">
          {displayThumb ? (
            <div className="relative h-10 w-16 shrink-0 overflow-hidden rounded-lg bg-[#09090A] ring-1 ring-white/[0.06]">
              <img
                src={displayThumb}
                alt={title}
                loading="lazy"
                decoding="async"
                onError={() => setThumbFailed(true)}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
              {isPlaylistOnly ? (
                <span className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded bg-black/80 text-white">
                  <ListMusic className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              ) : isAlbum ? (
                <span className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded bg-black/80 text-white">
                  <Disc3 className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              ) : null}
            </div>
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-500 dark:border-white/[0.07] dark:bg-[#141417] dark:text-zinc-300">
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

  // Uniform dark click-to-play facade for ALL embeds inside the 4-column Grid
  // Guarantees zero playlist row stretching and zero white TikTok clipping/edges.
  if (gridFacade && !facadeActivated) {
    const isAlbum = parsed.kind === 'album';
    const isPlaylistOnly = parsed.kind === 'playlist';
    const Icon = isPlaylistOnly
      ? ListMusic
      : isAlbum
        ? Disc3
        : isSpotify
          ? Radio
          : Tv2;
    const providerGradient = isSpotify
      ? 'from-[#142019] via-[#101413] to-[#0B0C0E]'
      : isTikTok
        ? 'from-[#19171B] via-[#121215] to-[#0B0C0E]'
        : 'from-[#1E1414] via-[#131214] to-[#0B0C0E]';

    const typeBadgeLabel = isPlaylistOnly
      ? 'Playlist'
      : isAlbum
        ? 'Album'
        : isTikTok
          ? 'TikTok'
          : isSpotify
            ? 'Track'
            : parsed.isYouTubeMusic
              ? 'YT Music'
              : 'Video';

    return (
      <div
        className={`relative flex h-full flex-col ${isPlaylistOnly ? 'pt-3 px-1.5' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Prominent stacked offset playlist cards peeking behind thumbnail */}
        {isPlaylistOnly ? (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-5 top-0 h-3.5 rounded-t-lg border border-b-0 border-zinc-300 bg-zinc-200/90 dark:border-white/[0.16] dark:bg-[#242B3A]"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-1.5 h-3.5 rounded-t-lg border border-b-0 border-zinc-400/80 bg-zinc-300/95 dark:border-white/[0.22] dark:bg-[#2E374A]"
            />
          </>
        ) : null}

        <div
          className={`relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-[#0B0D11] ${
            isPlaylistOnly
              ? 'border border-[var(--aftloz-accent-border)] ring-1 ring-white/[0.06]'
              : 'border border-zinc-200/75 dark:border-white/[0.09]'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void recordTrackPlayOncePerSession(trackId);
              if (onActivateFacade) {
                onActivateFacade();
              } else {
                setFacadeActivated(true);
              }
            }}
            aria-label={`Play ${title}`}
            className="group relative block min-h-0 flex-1 w-full overflow-hidden bg-[#10131A] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aftloz-accent)]"
          >
            {displayThumb ? (
              <img
                src={displayThumb}
                alt={title}
                loading="lazy"
                decoding="async"
                onError={() => setThumbFailed(true)}
                className={`h-full w-full transition-transform duration-300 group-hover:scale-[1.03] ${
                  isTikTok ? 'object-cover object-center' : 'object-cover'
                }`}
              />
            ) : (
              <div
                className={`flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br ${providerGradient} px-3 text-center`}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.06] text-zinc-200">
                  {isTikTok ? (
                    <TikTokLogoIcon className="h-4.5 w-4.5" />
                  ) : isSpotify ? (
                    <SpotifyBrandIcon className="h-4.5 w-4.5 text-[#2CD18F]" />
                  ) : (
                    <Icon className="h-4.5 w-4.5 text-zinc-200" aria-hidden="true" />
                  )}
                </span>
                <span className="line-clamp-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-300">
                  {typeBadgeLabel}
                </span>
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent transition-opacity group-hover:from-black/55" />

            <span className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/70 text-[#F4F2EE] ring-1 ring-white/25 backdrop-blur-sm transition-all duration-200 group-hover:scale-110 group-hover:bg-[var(--aftloz-accent)] group-hover:text-[var(--aftloz-accent-contrast)] group-hover:ring-transparent">
              <Play className="h-4 w-4 translate-x-0.5 fill-current" aria-hidden="true" />
            </span>

            {/* Crisp distinct corner media type badge */}
            {isPlaylistOnly ? (
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-white/20 bg-black/85 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#F5CC70] shadow-md backdrop-blur-sm">
                <ListMusic className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Playlist</span>
              </span>
            ) : (
              <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md border border-white/12 bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-100 backdrop-blur-sm">
                <Icon className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                <span>{typeBadgeLabel}</span>
              </span>
            )}
          </button>

          <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0B0C0E] px-2.5 text-[10px] text-zinc-400">
            <span className="flex min-w-0 items-center gap-1.5" title={providerBadgeText}>
              <BrandIcon className={`h-3 w-3 shrink-0 ${brandMutedClass}`} />
              <span className="truncate font-mono">{providerBadgeText}</span>
            </span>
            <a
              href={parsed.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                void recordTrackPlayOncePerSession(trackId);
              }}
              className="inline-flex shrink-0 items-center gap-1 font-medium text-zinc-400 transition-colors hover:text-[#F4F2EE]"
            >
              <span>Open</span>
              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Expanded Full Player stage (dark matte framing, centered TikTok, full playlist height)
  const frameContainerClass = isTikTok
    ? 'flex justify-center bg-[#09090A] py-3 px-2'
    : 'bg-[#09090A]';
  const frameInnerClass = isSpotify
    ? parsed.isPlaylist
      ? 'h-[380px] w-full'
      : 'h-[152px] w-full'
    : isTikTok
      ? 'h-[540px] w-full max-w-[325px] overflow-hidden rounded-xl bg-[#09090A] ring-1 ring-white/[0.08]'
      : 'aspect-video w-full';

  return (
    <div
      className="overflow-hidden rounded-xl border border-zinc-200/80 bg-[#09090A] dark:border-white/[0.08]"
      onClick={(e) => e.stopPropagation()}
    >
      <div className={frameContainerClass}>
        <div className={`relative ${frameInnerClass}`}>
          <iframe
            ref={iframeRef}
            src={parsed.embedUrl}
            title={`${title} (${providerBadgeText})`}
            className="h-full w-full border-0 bg-[#09090A]"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
            allow="clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0B0B0D] px-3 py-2 text-[11px] text-zinc-400">
        <span className="flex min-w-0 items-center gap-1.5" title={providerBadgeText}>
          <BrandIcon className={`h-3.5 w-3.5 shrink-0 ${brandMutedClass}`} />
          <span className="truncate font-mono">{providerBadgeText}</span>
        </span>
        <a
          href={parsed.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            void recordTrackPlayOncePerSession(trackId);
          }}
          className="inline-flex shrink-0 items-center gap-1 font-medium text-zinc-300 transition-colors hover:text-white"
        >
          <span>Open</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
