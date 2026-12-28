export type EmbedProvider = 'youtube' | 'spotify' | 'tiktok';

export type EmbedKind =
  | 'video'
  | 'playlist'
  | 'track'
  | 'album'
  | 'episode';

export interface ParsedEmbedMedia {
  provider: EmbedProvider;
  kind: EmbedKind;
  id: string;
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl: string | null;
  providerLabel: string;
  isPlaylist: boolean;
  /** Safe marker saved in tracks.cloudinary_public_id for zero-migration identification */
  storagePublicId: string;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
]);

const SPOTIFY_HOSTS = new Set(['open.spotify.com']);

const TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
]);

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PLAYLIST_ID_RE = /^(PL|UU|OLAK5uy_|RD|FL)[A-Za-z0-9_-]{10,64}$/;
const SPOTIFY_ID_RE = /^[A-Za-z0-9]{22}$/;
const TIKTOK_VIDEO_ID_RE = /^\d{15,25}$/;

export function isEmbedMediaType(mediaType?: string | null): mediaType is EmbedProvider {
  return mediaType === 'youtube' || mediaType === 'spotify' || mediaType === 'tiktok';
}

export function getEmbedProviderFromPublicId(publicId?: string | null): EmbedProvider | null {
  if (!publicId || !publicId.startsWith('external:')) return null;
  const parts = publicId.split(':');
  const provider = parts[1];
  if (provider === 'youtube' || provider === 'spotify' || provider === 'tiktok') {
    return provider;
  }
  return null;
}

/**
 * Strictly validate and parse an HTTPS URL from YouTube, Spotify, or TikTok.
 * Rejects non-HTTPS URLs, unknown hosts, malformed IDs, and extra tracking/injection payloads.
 */
export function parseExternalEmbedUrl(rawInput: string): ParsedEmbedMedia | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 500) return null;

  // Reject whitespace or control characters
  if (/[\s<>'"\\]/.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  // Strictly HTTPS only
  if (parsed.protocol !== 'https:') return null;
  // Disallow userinfo tricks like https://youtube.com@evil.com
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();

  // --- YouTube ---
  if (YOUTUBE_HOSTS.has(host)) {
    const listParam = parsed.searchParams.get('list')?.trim() ?? '';
    const vParam = parsed.searchParams.get('v')?.trim() ?? '';
    const segments = parsed.pathname.split('/').filter(Boolean);

    let videoId: string | null = null;
    if (host === 'youtu.be' && segments[0] && YOUTUBE_VIDEO_ID_RE.test(segments[0])) {
      videoId = segments[0];
    } else if (vParam && YOUTUBE_VIDEO_ID_RE.test(vParam)) {
      videoId = vParam;
    } else if (
      (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live') &&
      segments[1] &&
      YOUTUBE_VIDEO_ID_RE.test(segments[1])
    ) {
      videoId = segments[1];
    }

    const validListId =
      listParam && YOUTUBE_PLAYLIST_ID_RE.test(listParam) ? listParam : null;

    if (segments[0] === 'playlist' && validListId) {
      return {
        provider: 'youtube',
        kind: 'playlist',
        id: validListId,
        canonicalUrl: `https://www.youtube.com/playlist?list=${validListId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${validListId}&rel=0&modestbranding=1`,
        thumbnailUrl: null,
        providerLabel: 'YouTube Playlist',
        isPlaylist: true,
        storagePublicId: `external:youtube:playlist:${validListId}`,
      };
    }

    if (videoId) {
      return {
        provider: 'youtube',
        kind: 'video',
        id: videoId,
        canonicalUrl: `https://www.youtube.com/watch?v=${videoId}${validListId ? `&list=${validListId}` : ''}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1&autoplay=1${validListId ? `&list=${validListId}` : ''}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        providerLabel: validListId ? 'YouTube Playlist' : 'YouTube',
        isPlaylist: Boolean(validListId),
        storagePublicId: `external:youtube:video:${videoId}`,
      };
    }

    if (validListId) {
      return {
        provider: 'youtube',
        kind: 'playlist',
        id: validListId,
        canonicalUrl: `https://www.youtube.com/playlist?list=${validListId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${validListId}&rel=0&modestbranding=1`,
        thumbnailUrl: null,
        providerLabel: 'YouTube Playlist',
        isPlaylist: true,
        storagePublicId: `external:youtube:playlist:${validListId}`,
      };
    }

    return null;
  }

  // --- Spotify ---
  if (SPOTIFY_HOSTS.has(host)) {
    // Handles optional locale prefix like /intl-de/track/<id>
    const rawSegments = parsed.pathname.split('/').filter(Boolean);
    const segments = rawSegments[0]?.startsWith('intl-')
      ? rawSegments.slice(1)
      : rawSegments;
    const maybeEmbedOffset = segments[0] === 'embed' ? 1 : 0;
    const kind = segments[maybeEmbedOffset];
    const id = segments[maybeEmbedOffset + 1];

    if (
      (kind === 'track' || kind === 'playlist' || kind === 'album' || kind === 'episode') &&
      id &&
      SPOTIFY_ID_RE.test(id)
    ) {
      const labelMap: Record<typeof kind, string> = {
        track: 'Spotify Track',
        playlist: 'Spotify Playlist',
        album: 'Spotify Album',
        episode: 'Spotify Episode',
      };
      return {
        provider: 'spotify',
        kind,
        id,
        canonicalUrl: `https://open.spotify.com/${kind}/${id}`,
        embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
        thumbnailUrl: null,
        providerLabel: labelMap[kind],
        isPlaylist: kind === 'playlist' || kind === 'album',
        storagePublicId: `external:spotify:${kind}:${id}`,
      };
    }

    return null;
  }

  // --- TikTok ---
  if (TIKTOK_HOSTS.has(host)) {
    // Match /@user/video/<id> or /embed/v2/<id> or /video/<id>
    const segments = parsed.pathname.split('/').filter(Boolean);
    const videoIdx = segments.indexOf('video');
    let id: string | null = null;

    if (videoIdx !== -1 && segments[videoIdx + 1] && TIKTOK_VIDEO_ID_RE.test(segments[videoIdx + 1])) {
      id = segments[videoIdx + 1];
    } else if (
      segments[0] === 'embed' &&
      segments[1] === 'v2' &&
      segments[2] &&
      TIKTOK_VIDEO_ID_RE.test(segments[2])
    ) {
      id = segments[2];
    }

    if (id) {
      return {
        provider: 'tiktok',
        kind: 'video',
        id,
        canonicalUrl: `https://www.tiktok.com/video/${id}`,
        embedUrl: `https://www.tiktok.com/embed/v2/${id}`,
        thumbnailUrl: null,
        providerLabel: 'TikTok',
        isPlaylist: false,
        storagePublicId: `external:tiktok:video:${id}`,
      };
    }

    return null;
  }

  return null;
}
