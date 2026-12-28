export type EmbedProvider = 'youtube' | 'spotify' | 'tiktok';

export type EmbedSubtype =
  | 'youtube_video'
  | 'youtube_music'
  | 'youtube_playlist'
  | 'spotify_track'
  | 'spotify_playlist'
  | 'spotify_album'
  | 'spotify_episode'
  | 'tiktok_video';

export type EmbedKind =
  | 'video'
  | 'playlist'
  | 'track'
  | 'album'
  | 'episode';

export interface ParsedEmbedMedia {
  provider: EmbedProvider;
  subtype: EmbedSubtype;
  kind: EmbedKind;
  id: string;
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl: string | null;
  providerLabel: string;
  isPlaylist: boolean;
  isYouTubeMusic: boolean;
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
 * Strictly validate and parse an HTTPS URL from YouTube, YouTube Music, Spotify, or TikTok.
 * Rejects non-HTTPS URLs, unknown hosts, malformed IDs, and extra tracking/injection payloads.
 * Note: Embed URLs NEVER include autoplay=1 so feeds never autoplay unexpectedly.
 */
export function parseExternalEmbedUrl(rawInput: string): ParsedEmbedMedia | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 500) return null;

  if (/[\s<>'"\\]/.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();

  // --- YouTube / YouTube Music ---
  if (YOUTUBE_HOSTS.has(host)) {
    const isMusicHost = host === 'music.youtube.com';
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
        subtype: 'youtube_playlist',
        kind: 'playlist',
        id: validListId,
        canonicalUrl: isMusicHost
          ? `https://music.youtube.com/playlist?list=${validListId}`
          : `https://www.youtube.com/playlist?list=${validListId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${validListId}&rel=0&modestbranding=1`,
        thumbnailUrl: null,
        providerLabel: isMusicHost ? 'YouTube Music Playlist' : 'YouTube Playlist',
        isPlaylist: true,
        isYouTubeMusic: isMusicHost,
        storagePublicId: `external:youtube:${isMusicHost ? 'music_playlist' : 'playlist'}:${validListId}`,
      };
    }

    if (videoId) {
      return {
        provider: 'youtube',
        subtype: validListId
          ? 'youtube_playlist'
          : isMusicHost
            ? 'youtube_music'
            : 'youtube_video',
        kind: 'video',
        id: videoId,
        canonicalUrl: isMusicHost
          ? `https://music.youtube.com/watch?v=${videoId}${validListId ? `&list=${validListId}` : ''}`
          : `https://www.youtube.com/watch?v=${videoId}${validListId ? `&list=${validListId}` : ''}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1${validListId ? `&list=${validListId}` : ''}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        providerLabel: validListId
          ? isMusicHost
            ? 'YouTube Music Playlist'
            : 'YouTube Playlist'
          : isMusicHost
            ? 'YouTube Music'
            : 'YouTube',
        isPlaylist: Boolean(validListId),
        isYouTubeMusic: isMusicHost,
        storagePublicId: `external:youtube:${isMusicHost ? 'music' : 'video'}:${videoId}`,
      };
    }

    if (validListId) {
      return {
        provider: 'youtube',
        subtype: 'youtube_playlist',
        kind: 'playlist',
        id: validListId,
        canonicalUrl: isMusicHost
          ? `https://music.youtube.com/playlist?list=${validListId}`
          : `https://www.youtube.com/playlist?list=${validListId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${validListId}&rel=0&modestbranding=1`,
        thumbnailUrl: null,
        providerLabel: isMusicHost ? 'YouTube Music Playlist' : 'YouTube Playlist',
        isPlaylist: true,
        isYouTubeMusic: isMusicHost,
        storagePublicId: `external:youtube:${isMusicHost ? 'music_playlist' : 'playlist'}:${validListId}`,
      };
    }

    return null;
  }

  // --- Spotify ---
  if (SPOTIFY_HOSTS.has(host)) {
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
      const subtypeMap: Record<typeof kind, EmbedSubtype> = {
        track: 'spotify_track',
        playlist: 'spotify_playlist',
        album: 'spotify_album',
        episode: 'spotify_episode',
      };
      return {
        provider: 'spotify',
        subtype: subtypeMap[kind],
        kind,
        id,
        canonicalUrl: `https://open.spotify.com/${kind}/${id}`,
        embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
        thumbnailUrl: null,
        providerLabel: labelMap[kind],
        isPlaylist: kind === 'playlist' || kind === 'album',
        isYouTubeMusic: false,
        storagePublicId: `external:spotify:${kind}:${id}`,
      };
    }

    return null;
  }

  // --- TikTok ---
  if (TIKTOK_HOSTS.has(host)) {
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
        subtype: 'tiktok_video',
        kind: 'video',
        id,
        canonicalUrl: `https://www.tiktok.com/video/${id}`,
        embedUrl: `https://www.tiktok.com/embed/v2/${id}`,
        thumbnailUrl: null,
        providerLabel: 'TikTok',
        isPlaylist: false,
        isYouTubeMusic: false,
        storagePublicId: `external:tiktok:video:${id}`,
      };
    }

    return null;
  }

  return null;
}

export interface OEmbedValidationResult {
  valid: boolean;
  title?: string;
  authorName?: string;
  thumbnailUrl?: string | null;
  reason?: string;
}

/**
 * Verify via our server-side /api/oembed proxy (with graceful direct fallback when offline/dev)
 * that a YouTube, Spotify, or TikTok link is public and playable (not private, deleted, or invalid).
 */
export async function validateEmbedViaOEmbed(
  parsed: ParsedEmbedMedia,
): Promise<OEmbedValidationResult> {
  const safeTarget = parsed.canonicalUrl;

  try {
    const proxyRes = await fetch(
      `/api/oembed?url=${encodeURIComponent(safeTarget)}`,
      {method: 'GET', headers: {Accept: 'application/json'}},
    );
    if (proxyRes.ok) {
      const data = (await proxyRes.json()) as OEmbedValidationResult;
      if (typeof data.valid === 'boolean') return data;
    } else if (proxyRes.status === 404 || proxyRes.status === 422) {
      const data = (await proxyRes.json().catch(() => null)) as {reason?: string} | null;
      return {
        valid: false,
        reason:
          data?.reason ??
          'This link appears to be private, deleted, or unavailable to embed.',
      };
    }
  } catch {
    // Proxy unavailable in local preview; try public CORS-friendly oEmbed endpoints below
  }

  try {
    let directEndpoint = '';
    if (parsed.provider === 'youtube') {
      directEndpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(safeTarget)}&format=json`;
    } else if (parsed.provider === 'spotify') {
      directEndpoint = `https://open.spotify.com/oembed?url=${encodeURIComponent(safeTarget)}`;
    } else if (parsed.provider === 'tiktok') {
      directEndpoint = `https://www.tiktok.com/oembed?url=${encodeURIComponent(safeTarget)}`;
    }
    if (directEndpoint) {
      const res = await fetch(directEndpoint, {method: 'GET'});
      if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
        return {
          valid: false,
          reason: 'This link appears to be private, deleted, or restricted from embedding.',
        };
      }
      if (res.ok) {
        const json = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        return {
          valid: true,
          title: json.title,
          authorName: json.author_name,
          thumbnailUrl: json.thumbnail_url ?? parsed.thumbnailUrl,
        };
      }
    }
  } catch {
    // CORS blocked in browser without proxy — fall through to allowing valid-format HTTPS link
  }

  return {valid: true};
}
