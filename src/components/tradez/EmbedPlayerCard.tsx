import {ExternalLink, ListMusic, Radio, Tv2} from 'lucide-react';
import {useMemo} from 'react';
import {parseExternalEmbedUrl} from '../../lib/embedMedia';

interface EmbedPlayerCardProps {
  trackId: string;
  url: string;
  title: string;
  compact?: boolean;
}

/**
 * Renders the official/native YouTube, YouTube Music, Spotify, or TikTok embed player.
 * Never autoplays on load. Compact cards show a clean minimal link card to stay fast in dense grids.
 */
export function EmbedPlayerCard({
  url,
  title,
  compact = false,
}: EmbedPlayerCardProps) {
  const parsed = useMemo(() => parseExternalEmbedUrl(url), [url]);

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
        className="group flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 transition-colors hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[#0B0B0F] dark:hover:border-white/[0.16]"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {parsed.thumbnailUrl ? (
            <img
              src={parsed.thumbnailUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-9 w-12 shrink-0 rounded-md object-cover"
            />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-600 dark:border-white/[0.08] dark:bg-[#141418] dark:text-zinc-300">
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

  const frameHeightClass = isSpotify
    ? parsed.isPlaylist
      ? 'h-[352px]'
      : 'h-[152px]'
    : isTikTok
      ? 'mx-auto h-[520px] max-w-[340px]'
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
          allow="clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
        />
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0B0B0F] px-3 py-1.5 text-[11px] text-zinc-400">
        <span className="truncate font-mono">{providerBadgeText}</span>
        <a
          href={parsed.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-medium text-zinc-300 transition-colors hover:text-white"
        >
          <span>Open</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
