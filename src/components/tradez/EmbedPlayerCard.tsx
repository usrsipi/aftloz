import {ExternalLink, ListMusic, Play, Radio, Tv2} from 'lucide-react';
import {useMemo} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {parseExternalEmbedUrl} from '../../lib/embedMedia';

interface EmbedPlayerCardProps {
  trackId: string;
  url: string;
  title: string;
  compact?: boolean;
}

export function EmbedPlayerCard({
  trackId,
  url,
  title,
  compact = false,
}: EmbedPlayerCardProps) {
  const {activeEmbedId, requestEmbedPlay, clearActiveEmbed} = useAudioPlayer();
  const parsed = useMemo(() => parseExternalEmbedUrl(url), [url]);

  if (!parsed) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-500 dark:border-white/[0.07] dark:bg-[#09090B] dark:text-zinc-400">
        <span>External link unavailable</span>
      </div>
    );
  }

  const isExpanded = activeEmbedId === trackId;

  const providerBadgeText =
    parsed.provider === 'youtube'
      ? parsed.isPlaylist
        ? 'YouTube Playlist'
        : 'YouTube'
      : parsed.provider === 'spotify'
        ? parsed.providerLabel
        : 'TikTok';

  const handleActivate = () => {
    requestEmbedPlay(trackId);
  };

  if (isExpanded) {
    const isSpotify = parsed.provider === 'spotify';
    const isTikTok = parsed.provider === 'tiktok';
    const frameHeightClass = isSpotify
      ? parsed.isPlaylist
        ? 'h-[352px]'
        : 'h-[152px]'
      : isTikTok
        ? 'h-[480px] max-w-[340px] mx-auto'
        : 'aspect-video w-full';

    return (
      <div className="overflow-hidden rounded-xl border border-zinc-200/80 bg-[#09090B] dark:border-white/[0.08]">
        <div className={`relative w-full bg-[#09090B] ${frameHeightClass}`}>
          <iframe
            src={parsed.embedUrl}
            title={`${title} (${providerBadgeText})`}
            className="h-full w-full border-0"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
          />
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0B0B0F] px-3 py-1.5 text-[11px] text-zinc-400">
          <span className="truncate font-mono">{providerBadgeText}</span>
          <div className="flex shrink-0 items-center gap-3">
            <a
              href={parsed.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 transition-colors hover:text-zinc-100"
            >
              <span>Open</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => clearActiveEmbed(trackId)}
              className="font-medium text-zinc-400 transition-colors hover:text-zinc-100"
            >
              Unload
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Click-to-load dark studio facade (zero third-party iframe overhead on initial feed load)
  const ProviderIcon = parsed.isPlaylist
    ? ListMusic
    : parsed.provider === 'spotify'
      ? Radio
      : Tv2;

  return (
    <div
      className={`group relative overflow-hidden rounded-xl border border-zinc-200/80 bg-[#09090B] transition-colors hover:border-zinc-300 dark:border-white/[0.07] dark:hover:border-white/[0.15] ${
        compact ? 'min-h-[82px]' : ''
      }`}
    >
      <button
        type="button"
        onClick={handleActivate}
        aria-label={`Load and play ${title} on ${providerBadgeText}`}
        className={`relative flex w-full text-left ${
          parsed.thumbnailUrl && !compact
            ? 'aspect-video max-h-[260px] items-center justify-center sm:max-h-[300px]'
            : compact
              ? 'min-h-[78px] items-center justify-between gap-3 px-3.5 py-3'
              : 'min-h-[120px] items-center justify-between gap-4 px-5 py-5'
        }`}
      >
        {parsed.thumbnailUrl && !compact ? (
          <>
            <img
              src={parsed.thumbnailUrl}
              alt={title}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-300 group-hover:scale-[1.02] group-hover:opacity-95"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/20"
            />
            <span className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-black/75 text-white shadow-lg transition-transform group-hover:scale-105">
              <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
            </span>
            <div className="pointer-events-none absolute inset-x-3 bottom-2.5 z-10 flex items-center justify-between gap-2 text-[11px] text-zinc-200">
              <span className="font-mono font-medium">{providerBadgeText}</span>
              <span className="text-zinc-300/90">Tap to load player</span>
            </div>
          </>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#141418] text-zinc-200">
                <ProviderIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-zinc-100">
                  {title}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
                  {providerBadgeText} · Tap to load player
                </p>
              </div>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.07] text-white transition-transform group-hover:scale-105 group-hover:bg-white/[0.14]">
              <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
            </span>
          </>
        )}
      </button>

      {!compact ? (
        <a
          href={parsed.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          aria-label={`Open ${title} on ${providerBadgeText}`}
          className="absolute right-2.5 top-2.5 z-10 inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/70 px-2 py-1 text-[10px] font-medium text-zinc-200 transition-colors hover:bg-black/90"
        >
          <span>Open</span>
          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}
