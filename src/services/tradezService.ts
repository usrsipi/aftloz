import {UPLOAD_COOLDOWN_CONFIG} from '../config/rateLimits';
import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {commentSchema, reactionEmojiSchema} from '../lib/validation';
import {
  ALLOWED_REACTION_EMOJIS,
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CommentWithProfile,
  type CooldownStatus,
  type KlipyMediaType,
  type MediaType,
  type Profile,
  type Reaction,
  type ReactionCount,
  type ReactionEmoji,
  type Track,
  type TrackWithDetails,
} from '../types/database';
import {crewService} from './crewService';
import {notificationService} from './notificationService';

type ProfileSummary = Pick<
  Profile,
  | 'id'
  | 'provider'
  | 'username'
  | 'display_name'
  | 'avatar_url'
  | 'is_owner'
  | 'is_vip'
  | 'successful_trades_count'
  | 'discord_accent_color'
  | 'crew_id'
  | 'crew'
>;
type UploaderProfile = Pick<
  Profile,
  | 'id'
  | 'provider'
  | 'username'
  | 'display_name'
  | 'avatar_url'
  | 'bio'
  | 'is_owner'
  | 'is_vip'
  | 'successful_trades_count'
  | 'discord_accent_color'
  | 'crew_id'
  | 'crew'
>;

const REPLY_TOKEN_PREFIX = /^\[reply:([a-zA-Z0-9-]+):([a-zA-Z0-9_.-]+)\]\s*/;

const TRACK_SELECT_WITH_PROVIDER = `
  *,
  profiles (
    id,
    provider,
    username,
    display_name,
    avatar_url,
    bio,
    is_owner,
    is_vip,
    successful_trades_count,
    streak_days,
    discord_accent_color,
    crew_id,
    country_code,
    youtube_url,
    tiktok_url,
    instagram_url,
    discord_handle,
    roblox_url
  ),
  reactions (
    id,
    track_id,
    user_id,
    provider,
    emoji,
    created_at
  ),
  comments (
    *,
    profiles (
      id,
      provider,
      username,
      display_name,
      avatar_url,
      is_owner,
      is_vip,
      successful_trades_count,
      discord_accent_color,
      crew_id,
      country_code
    )
  )
`;

const TRACK_SELECT_WITH_PROVIDER_NO_V2_PROFILE = `
  *,
  profiles (
    id,
    provider,
    username,
    avatar_url,
    bio,
    is_owner
  ),
  reactions (
    id,
    track_id,
    user_id,
    provider,
    emoji,
    created_at
  ),
  comments (
    *,
    profiles (
      id,
      provider,
      username,
      avatar_url,
      is_owner
    )
  )
`;

const TRACK_SELECT_WITH_PROVIDER_NO_OWNER = `
  *,
  profiles (
    id,
    provider,
    username,
    avatar_url,
    bio
  ),
  reactions (
    id,
    track_id,
    user_id,
    provider,
    emoji,
    created_at
  ),
  comments (
    *,
    profiles (
      id,
      provider,
      username,
      avatar_url
    )
  )
`;

const TRACK_SELECT_LEGACY = `
  *,
  profiles (
    id,
    username,
    avatar_url,
    bio
  ),
  reactions (
    id,
    track_id,
    user_id,
    emoji,
    created_at
  ),
  comments (
    *,
    profiles (
      id,
      username,
      avatar_url
    )
  )
`;

function extractProfile<T>(rel: T | T[] | null | undefined): T | null {
  if (!rel) return null;
  return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

function isMissingV2ProfileColumn(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  const msg = err.message ?? '';
  return (
    (err.code === '42703' || err.code === 'PGRST204') &&
    (msg.includes('display_name') ||
      msg.includes('discord_accent_color') ||
      msg.includes('crew_id') ||
      msg.includes('country_code') ||
      msg.includes('is_vip') ||
      msg.includes('successful_trades_count') ||
      msg.includes('streak_days') ||
      msg.includes('youtube_url') ||
      msg.includes('tiktok_url') ||
      msg.includes('instagram_url') ||
      msg.includes('discord_handle') ||
      msg.includes('roblox_url'))
  );
}

function isMissingOwnerColumn(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (err.message ?? '').includes('is_owner');
}

function isMissingProviderColumn(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    (err.message ?? '').includes('provider')
  );
}

function isNetworkFetchError(err: {message?: string} | null | undefined): boolean {
  const msg = (err?.message ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('fetch failed')
  );
}

function formatReadError(
  err: {message?: string} | null | undefined,
  fallback: string,
): string {
  if (isNetworkFetchError(err)) {
    return 'Could not connect to Supabase. Check your connection and try again.';
  }
  return err?.message || fallback;
}

function inferMediaType(row: {
  media_type?: string | null;
  audio_url?: string | null;
  cloudinary_public_id?: string | null;
}): MediaType {
  if (
    row.media_type === 'video' ||
    row.media_type === 'audio' ||
    row.media_type === 'youtube' ||
    row.media_type === 'spotify' ||
    row.media_type === 'tiktok'
  ) {
    return row.media_type;
  }
  const pubId = row.cloudinary_public_id ?? '';
  if (pubId.startsWith('external:youtube:')) return 'youtube';
  if (pubId.startsWith('external:spotify:')) return 'spotify';
  if (pubId.startsWith('external:tiktok:')) return 'tiktok';
  const rawUrl = (row.audio_url ?? '').toLowerCase();
  if (rawUrl.includes('youtube.com/') || rawUrl.includes('youtu.be/')) return 'youtube';
  if (rawUrl.includes('open.spotify.com/')) return 'spotify';
  if (rawUrl.includes('tiktok.com/')) return 'tiktok';
  const url = rawUrl.split('?')[0];
  if (
    url.endsWith('.mp4') ||
    url.endsWith('.mov') ||
    url.endsWith('.webm') ||
    url.endsWith('.m4v')
  ) {
    return 'video';
  }
  return 'audio';
}

interface RawCommentRow {
  id: string;
  track_id: string;
  user_id: string;
  provider?: string | null;
  parent_id?: string | null;
  body: string;
  media_url?: string | null;
  media_type?: KlipyMediaType | null;
  created_at: string;
  profile?: ProfileSummary | ProfileSummary[] | null;
  profiles?: ProfileSummary | ProfileSummary[] | null;
}

interface RawTrackRow extends Track {
  profile?: UploaderProfile | UploaderProfile[] | null;
  profiles?: UploaderProfile | UploaderProfile[] | null;
  reactions?: Reaction[];
  comments?: RawCommentRow[];
}

const LIKE_VARIANTS: ReadonlyArray<string> = ['like', '🔥', '💯', '🎧', '⚡'];
const DISLIKE_VARIANTS: ReadonlyArray<string> = ['dislike', '😐', '💀', '🤡'];

function normalizeReactionType(rawEmoji: string): ReactionEmoji | null {
  if (rawEmoji === 'like' || LIKE_VARIANTS.includes(rawEmoji)) {
    return 'like';
  }
  if (rawEmoji === 'dislike' || DISLIKE_VARIANTS.includes(rawEmoji)) {
    return 'dislike';
  }
  return null;
}

function summarizeReactions(
  rows: Reaction[],
  currentUserId: string | null,
  currentProvider?: AuthProviderType | null,
): ReactionCount[] {
  const seenKeys = new Set<string>();
  const normalizedRows: Array<{
    user_id: string;
    provider?: string | null;
    kind: ReactionEmoji;
  }> = [];

  for (const r of rows) {
    const kind = normalizeReactionType(String(r.emoji));
    if (!kind) continue;
    const dedupKey = `${r.user_id}:${r.provider ?? ''}:${kind}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    normalizedRows.push({
      user_id: r.user_id,
      provider: r.provider,
      kind,
    });
  }

  return ALLOWED_REACTION_EMOJIS.map((emoji) => {
    const matching = normalizedRows.filter((r) => r.kind === emoji);
    return {
      emoji,
      count: matching.length,
      reactedByMe: Boolean(
        currentUserId &&
          matching.some(
            (r) =>
              r.user_id === currentUserId &&
              (!currentProvider || !r.provider || r.provider === currentProvider),
          ),
      ),
    };
  });
}

function mapCommentRow(
  row: RawCommentRow,
  postOwnerProfile?: UploaderProfile | null,
): CommentWithProfile {
  let parsedParentId = row.parent_id ?? null;
  let replyToUsername: string | null = null;
  let cleanBody = row.body;

  const tokenMatch = cleanBody.match(REPLY_TOKEN_PREFIX);
  if (tokenMatch) {
    if (!parsedParentId) {
      parsedParentId = tokenMatch[1];
    }
    replyToUsername = tokenMatch[2];
    cleanBody = cleanBody.slice(tokenMatch[0].length);
  }

  let profile = extractProfile(row.profile) ?? extractProfile(row.profiles);
  if (
    !profile &&
    postOwnerProfile &&
    row.user_id === postOwnerProfile.id &&
    (!row.provider || !postOwnerProfile.provider || row.provider === postOwnerProfile.provider)
  ) {
    profile = {
      id: postOwnerProfile.id,
      provider: postOwnerProfile.provider,
      username: postOwnerProfile.username,
      display_name: postOwnerProfile.display_name,
      avatar_url: postOwnerProfile.avatar_url,
      is_owner: postOwnerProfile.is_owner,
      discord_accent_color: postOwnerProfile.discord_accent_color,
    };
  }

  return {
    id: row.id,
    track_id: row.track_id,
    user_id: row.user_id,
    provider: row.provider ?? undefined,
    parent_id: parsedParentId,
    reply_to_username: replyToUsername,
    body: cleanBody,
    media_url: row.media_url ?? null,
    media_type: row.media_type ?? null,
    created_at: row.created_at,
    profile,
  };
}

function mapTrackRow(
  row: RawTrackRow,
  currentUserId: string | null,
  currentProvider?: AuthProviderType | null,
): TrackWithDetails {
  const uploaderProfile =
    extractProfile(row.profile) ?? extractProfile(row.profiles);
  const rawComments = Array.isArray(row.comments) ? row.comments : [];

  const mappedComments = rawComments
    .map((c) => mapCommentRow(c, uploaderProfile))
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );

  const commentById = new Map(mappedComments.map((c) => [c.id, c]));
  const comments: CommentWithProfile[] = mappedComments.map((c) => {
    if (c.parent_id && !c.reply_to_username) {
      const parent = commentById.get(c.parent_id);
      return {
        ...c,
        reply_to_username: parent?.profile?.username ?? null,
      };
    }
    return c;
  });

  const normalizedGenre =
    typeof row.genre === 'string' && row.genre.trim().length > 0
      ? row.genre.trim()
      : UNDETERMINED_GENRE;

  return {
    id: row.id,
    user_id: row.user_id,
    provider: row.provider,
    title: row.title,
    description: row.description,
    genre: normalizedGenre,
    audio_url: row.audio_url,
    cloudinary_public_id: row.cloudinary_public_id,
    duration_seconds:
      row.duration_seconds !== null ? Number(row.duration_seconds) : null,
    file_size_bytes:
      row.file_size_bytes !== null ? Number(row.file_size_bytes) : null,
    media_type: inferMediaType(row),
    cover_url: row.cover_url ?? null,
    cover_theme: row.cover_theme ?? null,
    waveform_peaks: Array.isArray(row.waveform_peaks) ? row.waveform_peaks : null,
    plays_count:
      typeof row.plays_count === 'number' && Number.isFinite(row.plays_count)
        ? Math.max(0, Math.floor(row.plays_count))
        : 0,
    is_hidden: row.is_hidden,
    created_at: row.created_at,
    profile: uploaderProfile,
    reactions: summarizeReactions(
      Array.isArray(row.reactions) ? row.reactions : [],
      currentUserId,
      currentProvider,
    ),
    comments,
  };
}

async function hydrateTracksWithCrews(
  tracks: TrackWithDetails[],
): Promise<TrackWithDetails[]> {
  const needsHydration = tracks.some(
    (t) =>
      Boolean(t.profile?.crew_id) ||
      t.comments.some((c) => Boolean(c.profile?.crew_id)),
  );
  if (!needsHydration) return tracks;

  try {
    const crewMap = await crewService.fetchApprovedCrewsSummaryMap();
    return tracks.map((t) => ({
      ...t,
      profile: t.profile
        ? {
            ...t.profile,
            crew: t.profile.crew_id ? crewMap.get(t.profile.crew_id) ?? null : null,
          }
        : null,
      comments: t.comments.map((c) => ({
        ...c,
        profile: c.profile
          ? {
              ...c.profile,
              crew: c.profile.crew_id ? crewMap.get(c.profile.crew_id) ?? null : null,
            }
          : null,
      })),
    }));
  } catch {
    return tracks;
  }
}

async function hydrateCommentLikes(
  tracks: TrackWithDetails[],
  currentUserId: string | null,
  currentProvider?: AuthProviderType | null,
): Promise<TrackWithDetails[]> {
  const commentIds: string[] = [];
  for (const t of tracks) {
    for (const c of t.comments) {
      commentIds.push(c.id);
    }
  }
  if (commentIds.length === 0) return tracks;

  try {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('comment_likes')
      .select('comment_id, user_id, provider')
      .in('comment_id', commentIds);

    if (error) {
      return tracks;
    }

    const rows =
      (data as Array<{
        comment_id: string;
        user_id: string;
        provider?: string | null;
      }> | null) ?? [];

    const countByComment = new Map<string, number>();
    const likedSet = new Set<string>();

    for (const row of rows) {
      countByComment.set(
        row.comment_id,
        (countByComment.get(row.comment_id) ?? 0) + 1,
      );
      if (
        currentUserId &&
        row.user_id === currentUserId &&
        (!currentProvider || !row.provider || row.provider === currentProvider)
      ) {
        likedSet.add(row.comment_id);
      }
    }

    return tracks.map((t) => ({
      ...t,
      comments: t.comments.map((c) => ({
        ...c,
        likeCount: countByComment.get(c.id) ?? 0,
        likedByMe: likedSet.has(c.id),
      })),
    }));
  } catch {
    return tracks;
  }
}

export const tradezService = {
  async fetchTracksFeed(
    currentUserId: string | null,
    currentProvider?: AuthProviderType | null,
  ): Promise<TrackWithDetails[]> {
    const endTimer = apiLogger.startTimer('Tradez', 'fetchTracksFeed', {
      currentUserId,
      currentProvider: currentProvider ?? null,
    });
    const supabase = getSupabaseClient();

    const runQuery = (selectClause: string) =>
      supabase
        .from('tracks')
        .select(selectClause)
        .eq('is_hidden', false)
        .order('created_at', {ascending: false});

    let {data, error} = await runQuery(TRACK_SELECT_WITH_PROVIDER);

    if (error && isMissingV2ProfileColumn(error)) {
      const v1 = await runQuery(TRACK_SELECT_WITH_PROVIDER_NO_V2_PROFILE);
      data = v1.data;
      error = v1.error;
    }

    if (error && isMissingOwnerColumn(error)) {
      const noOwner = await runQuery(TRACK_SELECT_WITH_PROVIDER_NO_OWNER);
      data = noOwner.data;
      error = noOwner.error;
    }

    if (error && isMissingProviderColumn(error)) {
      const legacy = await runQuery(TRACK_SELECT_LEGACY);
      data = legacy.data;
      error = legacy.error;
    } else if (error && isNetworkFetchError(error)) {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      const retry = await runQuery(TRACK_SELECT_WITH_PROVIDER);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      const friendlyMsg = formatReadError(error, 'Could not load Tradez.');
      if (isNetworkFetchError(error)) {
        apiLogger.warn('Tradez', 'Network unreachable while fetching feed', {
          message: error.message,
        });
      } else {
        apiLogger.error('Tradez', 'Failed to fetch tracks feed', error);
      }
      throw new Error(friendlyMsg);
    }

    const rawRows = (data as unknown as RawTrackRow[] | null) ?? [];
    const crewHydrated = await hydrateTracksWithCrews(
      rawRows.map((row) => mapTrackRow(row, currentUserId, currentProvider)),
    );
    const mapped = await hydrateCommentLikes(
      crewHydrated,
      currentUserId,
      currentProvider,
    );

    endTimer();
    return mapped;
  },

  async fetchTracksFeedPage(params: {
    currentUserId: string | null;
    currentProvider?: AuthProviderType | null;
    mediaType: 'all' | MediaType;
    limit?: number;
    offset?: number;
  }): Promise<{tracks: TrackWithDetails[]; hasMore: boolean}> {
    const limit = params.limit ?? 15;
    const offset = params.offset ?? 0;
    const supabase = getSupabaseClient();
    const wantsFilteredMedia = params.mediaType !== 'all';

    const runQuery = (selectClause: string, filterMediaType: boolean) => {
      let query = supabase
        .from('tracks')
        .select(selectClause)
        .eq('is_hidden', false);
      if (filterMediaType && wantsFilteredMedia) {
        query = query.eq('media_type', params.mediaType);
      }
      return query
        .order('created_at', {ascending: false})
        .range(offset, offset + limit);
    };

    let usedMediaFilter = wantsFilteredMedia;
    let {data, error} = await runQuery(TRACK_SELECT_WITH_PROVIDER, usedMediaFilter);

    if (error && (error.message ?? '').includes('media_type')) {
      usedMediaFilter = false;
      const allFallback = await runQuery(TRACK_SELECT_WITH_PROVIDER, false);
      data = allFallback.data;
      error = allFallback.error;
    }

    if (error && isMissingV2ProfileColumn(error)) {
      const v1 = await runQuery(
        TRACK_SELECT_WITH_PROVIDER_NO_V2_PROFILE,
        usedMediaFilter,
      );
      data = v1.data;
      error = v1.error;
    }

    if (error && isMissingOwnerColumn(error)) {
      const noOwner = await runQuery(
        TRACK_SELECT_WITH_PROVIDER_NO_OWNER,
        usedMediaFilter,
      );
      data = noOwner.data;
      error = noOwner.error;
    }

    if (error && isMissingProviderColumn(error)) {
      const legacy = await runQuery(TRACK_SELECT_LEGACY, usedMediaFilter);
      data = legacy.data;
      error = legacy.error;
    } else if (error && isNetworkFetchError(error)) {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      const retry = await runQuery(TRACK_SELECT_WITH_PROVIDER, usedMediaFilter);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(formatReadError(error, 'Could not load Tradez.'));
    }

    const rawRows = (data as unknown as RawTrackRow[] | null) ?? [];
    const hasMore = rawRows.length > limit;
    const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;
    const crewHydrated = await hydrateTracksWithCrews(
      pageRows.map((row) =>
        mapTrackRow(row, params.currentUserId, params.currentProvider),
      ),
    );
    const mapped = await hydrateCommentLikes(
      crewHydrated,
      params.currentUserId,
      params.currentProvider,
    );

    return {
      tracks:
        !wantsFilteredMedia || usedMediaFilter
          ? mapped
          : mapped.filter((item) => item.media_type === params.mediaType),
      hasMore,
    };
  },

  async fetchMediaCounts(): Promise<{audio: number; video: number}> {
    const supabase = getSupabaseClient();
    const [audioRes, videoRes] = await Promise.all([
      supabase
        .from('tracks')
        .select('id', {count: 'exact', head: true})
        .eq('is_hidden', false)
        .eq('media_type', 'audio'),
      supabase
        .from('tracks')
        .select('id', {count: 'exact', head: true})
        .eq('is_hidden', false)
        .eq('media_type', 'video'),
    ]);

    return {
      audio: audioRes.count ?? 0,
      video: videoRes.count ?? 0,
    };
  },

  async fetchUserTracks(
    targetUserId: string,
    viewerUserId: string | null,
    targetProvider?: string | null,
    viewerProvider?: AuthProviderType | null,
  ): Promise<TrackWithDetails[]> {
    const supabase = getSupabaseClient();

    const buildQuery = (selectClause: string, useProviderFilter: boolean) => {
      let query = supabase
        .from('tracks')
        .select(selectClause)
        .eq('user_id', targetUserId)
        .eq('is_hidden', false);

      if (useProviderFilter && targetProvider) {
        query = query.eq('provider', targetProvider);
      }
      return query.order('created_at', {ascending: false});
    };

    let {data, error} = await buildQuery(TRACK_SELECT_WITH_PROVIDER, true);

    if (error && isMissingV2ProfileColumn(error)) {
      const v1 = await buildQuery(TRACK_SELECT_WITH_PROVIDER_NO_V2_PROFILE, true);
      data = v1.data;
      error = v1.error;
    }

    if (error && isMissingOwnerColumn(error)) {
      const noOwner = await buildQuery(TRACK_SELECT_WITH_PROVIDER_NO_OWNER, true);
      data = noOwner.data;
      error = noOwner.error;
    }

    if (error && isMissingProviderColumn(error)) {
      const legacy = await buildQuery(TRACK_SELECT_LEGACY, false);
      data = legacy.data;
      error = legacy.error;
    }

    if (error) {
      throw new Error(formatReadError(error, 'Could not load user demos.'));
    }

    const rawRows = (data as unknown as RawTrackRow[] | null) ?? [];
    const crewHydrated = await hydrateTracksWithCrews(
      rawRows.map((row) => mapTrackRow(row, viewerUserId, viewerProvider)),
    );
    return hydrateCommentLikes(crewHydrated, viewerUserId, viewerProvider);
  },

  async checkUploadCooldown(
    userId: string,
    provider?: AuthProviderType | null,
  ): Promise<CooldownStatus> {
    const supabase = getSupabaseClient();

    const runQuery = (useProvider: boolean) => {
      let q = supabase
        .from('tracks')
        .select('created_at')
        .eq('user_id', userId);
      if (useProvider && provider) {
        q = q.eq('provider', provider);
      }
      return q
        .order('created_at', {ascending: false})
        .limit(UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_BEFORE_COOLDOWN);
    };

    let {data, error} = await runQuery(true);
    if (error && isMissingProviderColumn(error)) {
      const legacy = await runQuery(false);
      data = legacy.data;
      error = legacy.error;
    }

    if (error) {
      return {
        isBlocked: false,
        remainingSeconds: 0,
        retryAtIso: null,
        reason: null,
      };
    }

    const nowMs = Date.now();
    const timestamps = ((data as Array<{created_at: string}> | null) ?? [])
      .map((row) => new Date(row.created_at).getTime())
      .filter((ms) => Number.isFinite(ms))
      .sort((a, b) => b - a);

    if (timestamps.length < UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_BEFORE_COOLDOWN) {
      return {
        isBlocked: false,
        remainingSeconds: 0,
        retryAtIso: null,
        reason: null,
      };
    }

    const latestMs = timestamps[0];
    const thirdLatestMs =
      timestamps[UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_BEFORE_COOLDOWN - 1];
    const rollingWindowMs = UPLOAD_COOLDOWN_CONFIG.ROLLING_WINDOW_MINUTES * 60_000;
    const cooldownMs = UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES * 60_000;

    if (latestMs - thirdLatestMs <= rollingWindowMs) {
      const blockedUntilMs = latestMs + cooldownMs;
      if (blockedUntilMs > nowMs) {
        const remainingSeconds = Math.ceil((blockedUntilMs - nowMs) / 1000);
        return {
          isBlocked: true,
          remainingSeconds,
          retryAtIso: new Date(blockedUntilMs).toISOString(),
          reason: `Cooldown: posted ${UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_BEFORE_COOLDOWN} times in ${UPLOAD_COOLDOWN_CONFIG.ROLLING_WINDOW_MINUTES}m`,
        };
      }
    }

    return {
      isBlocked: false,
      remainingSeconds: 0,
      retryAtIso: null,
      reason: null,
    };
  },

  async createTrack(params: {
    userId: string;
    provider: AuthProviderType;
    title: string;
    description: string | null;
    genre?: string;
    audioUrl: string;
    cloudinaryPublicId: string;
    durationSeconds: number | null;
    fileSizeBytes: number;
    mediaType: MediaType;
    coverUrl?: string | null;
    coverTheme?: string | null;
    waveformPeaks?: number[] | null;
    fullAudioUrl?: string | null;
    fullCloudinaryPublicId?: string | null;
    fullDurationSeconds?: number | null;
  }): Promise<Track> {
    const supabase = getSupabaseClient();
    const normalizedGenre =
      params.genre && params.genre.trim().length > 0
        ? params.genre.trim().slice(0, 40)
        : UNDETERMINED_GENRE;

    const buildPayload = (
      dur: number | null,
      opts: {
        withProvider: boolean;
        withMediaType: boolean;
        withGenre: boolean;
        withCover: boolean;
        withPeaks?: boolean;
      },
    ): Record<string, unknown> => {
      const payload: Record<string, unknown> = {
        user_id: params.userId,
        title: params.title,
        description: params.description,
        audio_url: params.audioUrl,
        cloudinary_public_id: params.cloudinaryPublicId,
        duration_seconds: dur,
        file_size_bytes: params.fileSizeBytes,
        is_hidden: false,
      };
      if (opts.withProvider) payload.provider = params.provider;
      if (opts.withMediaType) payload.media_type = params.mediaType;
      if (opts.withGenre) payload.genre = normalizedGenre;
      if (opts.withCover) {
        if (params.coverUrl) payload.cover_url = params.coverUrl;
        if (params.coverTheme) payload.cover_theme = params.coverTheme;
      }
      if (opts.withPeaks && Array.isArray(params.waveformPeaks) && params.waveformPeaks.length >= 16) {
        payload.waveform_peaks = params.waveformPeaks;
      }
      return payload;
    };

    let durValue = params.durationSeconds;
    let {data, error} = await supabase
      .from('tracks')
      .insert(
        buildPayload(durValue, {
          withProvider: true,
          withMediaType: true,
          withGenre: true,
          withCover: true,
          withPeaks: true,
        }),
      )
      .select()
      .single();

    if (error && (error.code === '42703' || error.code === 'PGRST204') && params.waveformPeaks) {
      const retryNoPeaks = await supabase
        .from('tracks')
        .insert(
          buildPayload(durValue, {
            withProvider: true,
            withMediaType: true,
            withGenre: true,
            withCover: true,
            withPeaks: false,
          }),
        )
        .select()
        .single();
      data = retryNoPeaks.data;
      error = retryNoPeaks.error;
    }

    if (error && error.code === '22P02' && durValue !== null) {
      durValue = Math.round(durValue);
      const retryInt = await supabase
        .from('tracks')
        .insert(
          buildPayload(durValue, {
            withProvider: true,
            withMediaType: true,
            withGenre: true,
            withCover: true,
            withPeaks: false,
          }),
        )
        .select()
        .single();
      data = retryInt.data;
      error = retryInt.error;
    }

    // Fallback if tracks.media_type CHECK constraint only allows 'audio'/'video'
    if (
      error &&
      error.code === '23514' &&
      (params.mediaType === 'youtube' ||
        params.mediaType === 'spotify' ||
        params.mediaType === 'tiktok')
    ) {
      const compatPayload = buildPayload(durValue, {
        withProvider: true,
        withMediaType: false,
        withGenre: true,
        withCover: true,
        withPeaks: false,
      });
      compatPayload.media_type = params.mediaType === 'youtube' || params.mediaType === 'tiktok' ? 'video' : 'audio';
      const retryCompat = await supabase
        .from('tracks')
        .insert(compatPayload)
        .select()
        .single();
      data = retryCompat.data;
      error = retryCompat.error;
    }

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const retryNoCover = await supabase
        .from('tracks')
        .insert(
          buildPayload(durValue, {
            withProvider: true,
            withMediaType: true,
            withGenre: true,
            withCover: false,
            withPeaks: false,
          }),
        )
        .select()
        .single();
      data = retryNoCover.data;
      error = retryNoCover.error;

      if (error && (error.code === '42703' || error.code === 'PGRST204')) {
        const retryNoGenre = await supabase
          .from('tracks')
          .insert(
            buildPayload(durValue, {
              withProvider: true,
              withMediaType: true,
              withGenre: false,
              withCover: false,
            }),
          )
          .select()
          .single();
        data = retryNoGenre.data;
        error = retryNoGenre.error;

        if (error && (error.code === '42703' || error.code === 'PGRST204')) {
          const retryMedia = await supabase
            .from('tracks')
            .insert(
              buildPayload(durValue, {
                withProvider: false,
                withMediaType: true,
                withGenre: false,
                withCover: false,
              }),
            )
            .select()
            .single();
          data = retryMedia.data;
          error = retryMedia.error;

          if (error && (error.code === '42703' || error.code === 'PGRST204')) {
            const legacy = await supabase
              .from('tracks')
              .insert(
                buildPayload(durValue, {
                  withProvider: false,
                  withMediaType: false,
                  withGenre: false,
                  withCover: false,
                }),
              )
              .select()
              .single();
            data = legacy.data;
            error = legacy.error;
          }
        }
      }
    }

    if (error) {
      apiLogger.error('Tradez', 'Failed to insert track row', error);
      throw new Error(error.message || 'Could not save drop.');
    }

    const created = data as Track;
    if (params.fullAudioUrl) {
      await supabase
        .from('media_vault')
        .upsert(
          {
            owner_id: params.userId,
            owner_provider: params.provider,
            entity_type: 'track',
            entity_id: created.id,
            full_media_url: params.fullAudioUrl,
            cloudinary_public_id: params.fullCloudinaryPublicId ?? null,
            media_type: params.mediaType,
            duration_seconds: params.fullDurationSeconds ?? null,
          },
          {onConflict: 'entity_type,entity_id'},
        )
        .then(() => undefined, () => undefined);
    }

    return created;
  },

  async updateTrack(params: {
    trackId: string;
    userId: string;
    provider?: AuthProviderType;
    isOwner?: boolean;
    title: string;
    description: string | null;
    genre: string;
    coverUrl?: string | null;
    coverTheme?: string | null;
  }): Promise<Track> {
    const supabase = getSupabaseClient();
    const cleanTitle = params.title.trim().slice(0, 80);
    if (!cleanTitle) {
      throw new Error('Title is required.');
    }
    const cleanDesc =
      params.description && params.description.trim().length > 0
        ? params.description.trim().slice(0, 400)
        : null;
    const cleanGenre =
      params.genre && params.genre.trim().length > 0
        ? params.genre.trim().slice(0, 40)
        : UNDETERMINED_GENRE;

    const runUpdate = (includeGenre: boolean, includeCover: boolean) => {
      const payload: Record<string, unknown> = {
        title: cleanTitle,
        description: cleanDesc,
      };
      if (includeGenre) payload.genre = cleanGenre;
      if (includeCover) {
        if (params.coverUrl !== undefined) payload.cover_url = params.coverUrl;
        if (params.coverTheme !== undefined) payload.cover_theme = params.coverTheme;
      }

      let query = supabase
        .from('tracks')
        .update(payload)
        .eq('id', params.trackId);

      if (!params.isOwner) {
        query = query.eq('user_id', params.userId);
        if (params.provider) {
          query = query.eq('provider', params.provider);
        }
      }
      return query.select().single();
    };

    let {data, error} = await runUpdate(true, true);
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const retryNoCover = await runUpdate(true, false);
      data = retryNoCover.data;
      error = retryNoCover.error;

      if (error && (error.code === '42703' || error.code === 'PGRST204')) {
        const retry = await runUpdate(false, false);
        data = retry.data;
        error = retry.error;
      }
    }

    if (error) {
      throw new Error(error.message || 'Could not update post.');
    }

    return data as Track;
  },

  async deleteTrack(
    trackId: string,
    userId: string,
    provider?: AuthProviderType,
    isOwner?: boolean,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    let query = supabase.from('tracks').delete().eq('id', trackId);

    if (!isOwner) {
      query = query.eq('user_id', userId);
      if (provider) {
        query = query.eq('provider', provider);
      }
    }

    let {error} = await query;
    if (!isOwner && error && isMissingProviderColumn(error)) {
      const legacy = await supabase
        .from('tracks')
        .delete()
        .eq('id', trackId)
        .eq('user_id', userId);
      error = legacy.error;
    }

    if (error) {
      throw new Error(error.message || 'Could not delete post.');
    }
  },

  async toggleReaction(
    trackId: string,
    userId: string,
    provider: AuthProviderType,
    emoji: ReactionEmoji,
    notifyTarget?: {
      recipientId: string;
      recipientProvider: AuthProviderType;
      trackTitle: string;
      mediaType: MediaType;
      isOwnerActor?: boolean;
    },
  ): Promise<{added: boolean}> {
    const validEmoji = reactionEmojiSchema.parse(emoji);
    const sameVariants = validEmoji === 'like' ? LIKE_VARIANTS : DISLIKE_VARIANTS;
    const oppositeVariants =
      validEmoji === 'like' ? DISLIKE_VARIANTS : LIKE_VARIANTS;
    const supabase = getSupabaseClient();

    let lookup = await supabase
      .from('reactions')
      .select('id')
      .eq('track_id', trackId)
      .eq('user_id', userId)
      .eq('provider', provider)
      .in('emoji', [...sameVariants]);

    const useProvider = !lookup.error || !isMissingProviderColumn(lookup.error);

    if (!useProvider) {
      lookup = await supabase
        .from('reactions')
        .select('id')
        .eq('track_id', trackId)
        .eq('user_id', userId)
        .in('emoji', [...sameVariants]);
    }

    if (lookup.error) {
      throw new Error(lookup.error.message || 'Could not update reaction.');
    }

    if (lookup.data && lookup.data.length > 0) {
      const ids = lookup.data.map((r) => r.id);
      const {error: deleteError} = await supabase
        .from('reactions')
        .delete()
        .in('id', ids)
        .eq('user_id', userId);

      if (deleteError) {
        throw new Error(deleteError.message || 'Could not remove reaction.');
      }
      return {added: false};
    }

    // Clear opposite reaction cleanly for Like/Dislike mutual exclusion
    let clearOpposite = supabase
      .from('reactions')
      .delete()
      .eq('track_id', trackId)
      .eq('user_id', userId)
      .in('emoji', [...oppositeVariants]);
    if (useProvider) {
      clearOpposite = clearOpposite.eq('provider', provider);
    }
    await clearOpposite;

    const payload: {
      track_id: string;
      user_id: string;
      emoji: ReactionEmoji;
      provider?: AuthProviderType;
    } = useProvider
      ? {track_id: trackId, user_id: userId, provider, emoji: validEmoji}
      : {track_id: trackId, user_id: userId, emoji: validEmoji};

    const {error: insertError} = await supabase.from('reactions').insert(payload);

    if (insertError) {
      throw new Error(insertError.message || 'Could not add reaction.');
    }

    if (notifyTarget) {
      await notificationService.createNotification({
        recipientId: notifyTarget.recipientId,
        recipientProvider: notifyTarget.recipientProvider,
        actorId: userId,
        actorProvider: provider,
        type: 'reaction',
        trackId,
        isOwnerActor: notifyTarget.isOwnerActor,
        dedupKey: `reaction:${trackId}:${userId}:${validEmoji}`,
        metadata: {
          emoji: validEmoji,
          trackTitle: notifyTarget.trackTitle,
          mediaType: notifyTarget.mediaType,
        },
      });
    }

    return {added: true};
  },

  async setReactionState(
    trackId: string,
    userId: string,
    provider: AuthProviderType,
    emoji: ReactionEmoji,
    shouldExist: boolean,
    notifyTarget?: {
      recipientId: string;
      recipientProvider: AuthProviderType;
      trackTitle: string;
      mediaType: MediaType;
      isOwnerActor?: boolean;
    },
  ): Promise<void> {
    const validEmoji = reactionEmojiSchema.parse(emoji);
    const sameVariants = validEmoji === 'like' ? LIKE_VARIANTS : DISLIKE_VARIANTS;
    const oppositeVariants =
      validEmoji === 'like' ? DISLIKE_VARIANTS : LIKE_VARIANTS;
    const supabase = getSupabaseClient();

    if (!shouldExist) {
      let {error: delError} = await supabase
        .from('reactions')
        .delete()
        .eq('track_id', trackId)
        .eq('user_id', userId)
        .eq('provider', provider)
        .in('emoji', [...sameVariants]);

      if (delError && isMissingProviderColumn(delError)) {
        const legacy = await supabase
          .from('reactions')
          .delete()
          .eq('track_id', trackId)
          .eq('user_id', userId)
          .in('emoji', [...sameVariants]);
        delError = legacy.error;
      }

      if (delError) {
        throw new Error(delError.message || 'Could not remove reaction.');
      }
      return;
    }

    let lookup = await supabase
      .from('reactions')
      .select('id, emoji')
      .eq('track_id', trackId)
      .eq('user_id', userId)
      .eq('provider', provider)
      .in('emoji', [...sameVariants]);

    const useProvider = !lookup.error || !isMissingProviderColumn(lookup.error);
    if (!useProvider) {
      lookup = await supabase
        .from('reactions')
        .select('id, emoji')
        .eq('track_id', trackId)
        .eq('user_id', userId)
        .in('emoji', [...sameVariants]);
    }

    if (lookup.error) {
      throw new Error(lookup.error.message || 'Could not update reaction.');
    }

    // Remove opposite reaction before ensuring active reaction
    let clearOpposite = supabase
      .from('reactions')
      .delete()
      .eq('track_id', trackId)
      .eq('user_id', userId)
      .in('emoji', [...oppositeVariants]);
    if (useProvider) {
      clearOpposite = clearOpposite.eq('provider', provider);
    }
    await clearOpposite;

    if (lookup.data && lookup.data.length > 0) {
      // Already reacted with this sentiment in DB — idempotent success
      return;
    }

    const payload: {
      track_id: string;
      user_id: string;
      emoji: ReactionEmoji;
      provider?: AuthProviderType;
    } = useProvider
      ? {track_id: trackId, user_id: userId, provider, emoji: validEmoji}
      : {track_id: trackId, user_id: userId, emoji: validEmoji};

    const {error: insertError} = await supabase.from('reactions').insert(payload);

    if (insertError) {
      // PostgreSQL unique violation (23505) means concurrent request already added it
      if (insertError.code === '23505') return;
      throw new Error(insertError.message || 'Could not add reaction.');
    }

    if (notifyTarget) {
      await notificationService.createNotification({
        recipientId: notifyTarget.recipientId,
        recipientProvider: notifyTarget.recipientProvider,
        actorId: userId,
        actorProvider: provider,
        type: 'reaction',
        trackId,
        isOwnerActor: notifyTarget.isOwnerActor,
        dedupKey: `reaction:${trackId}:${userId}:${validEmoji}`,
        metadata: {
          emoji: validEmoji,
          trackTitle: notifyTarget.trackTitle,
          mediaType: notifyTarget.mediaType,
        },
      });
    }
  },

  async addComment(
    trackId: string,
    userId: string,
    provider: AuthProviderType,
    rawBody: string,
    replyTarget?: {
      parentId: string;
      username: string;
      recipientId?: string;
      recipientProvider?: AuthProviderType;
    } | null,
    trackContext?: {
      ownerId: string;
      ownerProvider: AuthProviderType;
      trackTitle: string;
      mediaType: MediaType;
      isOwnerActor?: boolean;
    },
    media?: {
      url: string;
      type: KlipyMediaType;
    } | null,
  ): Promise<CommentWithProfile> {
    const validated = commentSchema.parse({
      body: rawBody,
      mediaUrl: media?.url ?? null,
      mediaType: media?.type ?? null,
    });
    const supabase = getSupabaseClient();

    const selectWithProvider = `
      *,
      profiles (
        id,
        provider,
        username,
        display_name,
        avatar_url,
        is_owner,
        discord_accent_color
      )
    `;
    const selectNoV2 = `
      *,
      profiles (
        id,
        provider,
        username,
        avatar_url,
        is_owner
      )
    `;
    const selectWithProviderNoOwner = `
      *,
      profiles (
        id,
        provider,
        username,
        avatar_url
      )
    `;
    const selectLegacy = `
      *,
      profiles (
        id,
        username,
        avatar_url
      )
    `;

    const fullInsert: {
      track_id: string;
      user_id: string;
      provider: AuthProviderType;
      body: string;
      parent_id?: string;
      media_url?: string;
      media_type?: KlipyMediaType;
    } = {
      track_id: trackId,
      user_id: userId,
      provider,
      body: validated.body,
      ...(replyTarget ? {parent_id: replyTarget.parentId} : {}),
      ...(media?.url ? {media_url: media.url, media_type: media.type} : {}),
    };

    let {data, error} = await supabase
      .from('comments')
      .insert(fullInsert)
      .select(selectWithProvider)
      .single();

    if (error && isMissingV2ProfileColumn(error)) {
      const retryV1 = await supabase
        .from('comments')
        .insert(fullInsert)
        .select(selectNoV2)
        .single();
      data = retryV1.data;
      error = retryV1.error;
    }

    if (error && isMissingOwnerColumn(error)) {
      const retryNoOwner = await supabase
        .from('comments')
        .insert(fullInsert)
        .select(selectWithProviderNoOwner)
        .single();
      data = retryNoOwner.data;
      error = retryNoOwner.error;
    }

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      if (media?.url && !validated.body) {
        throw new Error(
          'Run supabase/schema.sql to enable GIF/sticker comments.',
        );
      }
      const legacyBody = replyTarget
        ? `[reply:${replyTarget.parentId}:${replyTarget.username}] ${validated.body}`
        : validated.body;
      const retry = await supabase
        .from('comments')
        .insert({
          track_id: trackId,
          user_id: userId,
          body: legacyBody,
        })
        .select(selectLegacy)
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(error.message || 'Could not post comment.');
    }

    const row = data as unknown as RawCommentRow;
    const mapped = mapCommentRow(row);
    if (replyTarget && !mapped.reply_to_username) {
      mapped.reply_to_username = replyTarget.username;
    }

    const preview = (
      validated.body ||
      (media?.type === 'sticker' ? 'Sent a sticker' : media ? 'Sent a GIF' : '')
    ).slice(0, 120);

    if (replyTarget?.recipientId && replyTarget.recipientProvider) {
      await notificationService.createNotification({
        recipientId: replyTarget.recipientId,
        recipientProvider: replyTarget.recipientProvider,
        actorId: userId,
        actorProvider: provider,
        type: 'reply',
        trackId,
        commentId: mapped.id,
        isOwnerActor: trackContext?.isOwnerActor,
        dedupKey: `reply:${trackId}:${replyTarget.parentId}:${userId}`,
        metadata: {
          preview,
          trackTitle: trackContext?.trackTitle,
          mediaType: trackContext?.mediaType,
        },
      });
    }

    if (
      trackContext &&
      (!replyTarget?.recipientId ||
        replyTarget.recipientId !== trackContext.ownerId ||
        replyTarget.recipientProvider !== trackContext.ownerProvider)
    ) {
      await notificationService.createNotification({
        recipientId: trackContext.ownerId,
        recipientProvider: trackContext.ownerProvider,
        actorId: userId,
        actorProvider: provider,
        type: 'comment',
        trackId,
        commentId: mapped.id,
        isOwnerActor: trackContext.isOwnerActor,
        dedupKey: `comment:${trackId}:${userId}`,
        metadata: {
          preview,
          trackTitle: trackContext?.trackTitle,
          mediaType: trackContext?.mediaType,
        },
      });
    }

    return mapped;
  },

  async deleteComment(
    commentId: string,
    userId: string,
    provider?: AuthProviderType,
    isOwner?: boolean,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    let query = supabase.from('comments').delete().eq('id', commentId);
    if (!isOwner) {
      query = query.eq('user_id', userId);
      if (provider) {
        query = query.eq('provider', provider);
      }
    }

    let {error} = await query;
    if (!isOwner && error && isMissingProviderColumn(error)) {
      const legacy = await supabase
        .from('comments')
        .delete()
        .eq('id', commentId)
        .eq('user_id', userId);
      error = legacy.error;
    }

    if (error) {
      throw new Error(error.message || 'Could not delete comment.');
    }
  },

  async toggleCommentLike(params: {
    commentId: string;
    trackId: string;
    userId: string;
    provider: AuthProviderType;
    shouldLike: boolean;
    trackTitle?: string;
    commentOwnerId?: string;
    commentOwnerProvider?: AuthProviderType;
    isOwnerActor?: boolean;
  }): Promise<void> {
    const supabase = getSupabaseClient();

    if (!params.shouldLike) {
      const {error} = await supabase
        .from('comment_likes')
        .delete()
        .eq('comment_id', params.commentId)
        .eq('user_id', params.userId)
        .eq('provider', params.provider);

      if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
        throw new Error(error.message || 'Could not remove comment like.');
      }
      return;
    }

    const {error} = await supabase.from('comment_likes').insert({
      comment_id: params.commentId,
      track_id: params.trackId,
      user_id: params.userId,
      provider: params.provider,
    });

    if (error) {
      if (error.code === '23505') return;
      if (error.code === '42P01' || error.code === 'PGRST205') {
        throw new Error(
          'Run supabase/schema.sql to enable comment likes.',
        );
      }
      throw new Error(error.message || 'Could not like comment.');
    }

    if (params.commentOwnerId && params.commentOwnerProvider) {
      await notificationService.createNotification({
        recipientId: params.commentOwnerId,
        recipientProvider: params.commentOwnerProvider,
        actorId: params.userId,
        actorProvider: params.provider,
        type: 'comment_like',
        trackId: params.trackId,
        commentId: params.commentId,
        isOwnerActor: params.isOwnerActor,
        dedupKey: `comment_like:${params.commentId}:${params.userId}`,
        metadata: {
          trackTitle: params.trackTitle,
        },
      });
    }
  },

  async fetchTrackById(
    trackId: string,
    currentUserId: string | null,
    currentProvider?: AuthProviderType | null,
  ): Promise<TrackWithDetails | null> {
    const supabase = getSupabaseClient();

    const runQuery = (selectClause: string) =>
      supabase
        .from('tracks')
        .select(selectClause)
        .eq('id', trackId)
        .eq('is_hidden', false)
        .maybeSingle();

    let {data, error} = await runQuery(TRACK_SELECT_WITH_PROVIDER);
    if (error && isMissingV2ProfileColumn(error)) {
      const v1 = await runQuery(TRACK_SELECT_WITH_PROVIDER_NO_V2_PROFILE);
      data = v1.data;
      error = v1.error;
    }
    if (error && isMissingOwnerColumn(error)) {
      const noOwner = await runQuery(TRACK_SELECT_WITH_PROVIDER_NO_OWNER);
      data = noOwner.data;
      error = noOwner.error;
    }
    if (error && isMissingProviderColumn(error)) {
      const legacy = await runQuery(TRACK_SELECT_LEGACY);
      data = legacy.data;
      error = legacy.error;
    }

    if (error || !data) return null;
    const mapped = mapTrackRow(
      data as unknown as RawTrackRow,
      currentUserId,
      currentProvider,
    );
    const crewHydrated = await hydrateTracksWithCrews([mapped]);
    const [hydrated] = await hydrateCommentLikes(
      crewHydrated,
      currentUserId,
      currentProvider,
    );
    return hydrated;
  },

  async fetchTrackReactions(
    trackId: string,
    currentUserId: string | null,
    currentProvider?: AuthProviderType | null,
  ): Promise<ReactionCount[] | null> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('reactions')
      .select('id, track_id, user_id, provider, emoji, created_at')
      .eq('track_id', trackId);

    if (error) {
      if (isMissingProviderColumn(error)) {
        const legacy = await supabase
          .from('reactions')
          .select('id, track_id, user_id, emoji, created_at')
          .eq('track_id', trackId);
        if (legacy.error || !legacy.data) return null;
        return summarizeReactions(
          legacy.data as Reaction[],
          currentUserId,
          currentProvider,
        );
      }
      return null;
    }

    return summarizeReactions(
      (data as Reaction[] | null) ?? [],
      currentUserId,
      currentProvider,
    );
  },

  async fetchCommentById(commentId: string): Promise<CommentWithProfile | null> {
    const supabase = getSupabaseClient();

    const selectWithProvider = `
      *,
      profiles (
        id,
        provider,
        username,
        display_name,
        avatar_url,
        is_owner,
        discord_accent_color
      )
    `;
    const selectNoV2 = `
      *,
      profiles (
        id,
        provider,
        username,
        avatar_url,
        is_owner
      )
    `;
    const selectNoOwner = `
      *,
      profiles (
        id,
        provider,
        username,
        avatar_url
      )
    `;

    let {data, error} = await supabase
      .from('comments')
      .select(selectWithProvider)
      .eq('id', commentId)
      .maybeSingle();

    if (error && isMissingV2ProfileColumn(error)) {
      const v1 = await supabase
        .from('comments')
        .select(selectNoV2)
        .eq('id', commentId)
        .maybeSingle();
      data = v1.data;
      error = v1.error;
    }

    if (error && isMissingOwnerColumn(error)) {
      const retry = await supabase
        .from('comments')
        .select(selectNoOwner)
        .eq('id', commentId)
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) return null;
    return mapCommentRow(data as unknown as RawCommentRow);
  },

  subscribeToTradezRealtime(handlers: {
    onTrackInsert: (trackId: string) => void;
    onTrackUpdate: (track: Partial<Track> & {id: string}) => void;
    onTrackDelete: (trackId: string) => void;
    onReactionChange: (trackId: string | null) => void;
    onCommentInsert: (commentId: string, trackId: string) => void;
    onCommentDelete: (commentId: string, trackId: string | null) => void;
  }): () => void {
    if (!canConnectRealtime()) {
      return () => {};
    }

    let disposed = false;
    let channel: ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | null = null;
    let supabase: ReturnType<typeof getSupabaseClient> | null = null;

    try {
      supabase = getSupabaseClient();
      const channelName = `tradez-live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {event: 'INSERT', schema: 'public', table: 'tracks'},
          (payload) => {
            if (disposed) return;
            const row = payload.new as Partial<Track> | undefined;
            if (row?.id && !row.is_hidden) {
              handlers.onTrackInsert(row.id);
            }
          },
        )
        .on(
          'postgres_changes',
          {event: 'UPDATE', schema: 'public', table: 'tracks'},
          (payload) => {
            if (disposed) return;
            const row = payload.new as (Partial<Track> & {id?: string}) | undefined;
            if (row?.id) {
              handlers.onTrackUpdate(row as Partial<Track> & {id: string});
            }
          },
        )
        .on(
          'postgres_changes',
          {event: 'DELETE', schema: 'public', table: 'tracks'},
          (payload) => {
            if (disposed) return;
            const row = payload.old as Partial<Track> | undefined;
            if (row?.id) {
              handlers.onTrackDelete(row.id);
            }
          },
        )
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'reactions'},
          (payload) => {
            if (disposed) return;
            const newRow = payload.new as Partial<Reaction> | undefined;
            const oldRow = payload.old as Partial<Reaction> | undefined;
            const trackId = newRow?.track_id ?? oldRow?.track_id ?? null;
            handlers.onReactionChange(trackId);
          },
        )
        .on(
          'postgres_changes',
          {event: 'INSERT', schema: 'public', table: 'comments'},
          (payload) => {
            if (disposed) return;
            const row = payload.new as Partial<CommentWithProfile> | undefined;
            if (row?.id && row?.track_id) {
              handlers.onCommentInsert(row.id, row.track_id);
            }
          },
        )
        .on(
          'postgres_changes',
          {event: 'DELETE', schema: 'public', table: 'comments'},
          (payload) => {
            if (disposed) return;
            const row = payload.old as Partial<CommentWithProfile> | undefined;
            if (row?.id) {
              handlers.onCommentDelete(row.id, row.track_id ?? null);
            }
          },
        );

      channel.subscribe((status, err) => {
        if (disposed) return;
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          apiLogger.warn('Tradez', 'Tradez Realtime channel warning', {
            status,
            reason: err instanceof Error ? err.message : err ? String(err) : undefined,
          });
        }
      });

      return () => {
        disposed = true;
        if (supabase && channel) {
          const toRemove = channel;
          channel = null;
          void supabase.removeChannel(toRemove).catch(() => undefined);
        }
      };
    } catch (err) {
      disposed = true;
      apiLogger.warn('Tradez', 'Could not start Tradez Realtime subscription', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return () => {};
    }
  },
};
