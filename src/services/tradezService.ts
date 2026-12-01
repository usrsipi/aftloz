import {UPLOAD_COOLDOWN_CONFIG} from '../config/rateLimits';
import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {commentSchema, reactionEmojiSchema} from '../lib/validation';
import {
  REACTION_CONFIG,
  type CommentWithProfile,
  type CooldownStatus,
  type MediaType,
  type Profile,
  type Reaction,
  type ReactionCount,
  type ReactionEmoji,
  type Track,
  type TrackWithDetails,
} from '../types/database';

type ProfileSummary = Pick<Profile, 'id' | 'username' | 'avatar_url'>;
type UploaderProfile = Pick<Profile, 'id' | 'username' | 'avatar_url' | 'bio'>;

const REPLY_TOKEN_PREFIX = /^\[reply:([a-zA-Z0-9-]+):([a-zA-Z0-9_.-]+)\]\s*/;

function extractProfile<T>(rel: T | T[] | null | undefined): T | null {
  if (!rel) return null;
  return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

function inferMediaType(row: {
  media_type?: string | null;
  audio_url?: string | null;
}): MediaType {
  if (row.media_type === 'video' || row.media_type === 'audio') {
    return row.media_type;
  }
  const url = (row.audio_url ?? '').split('?')[0].toLowerCase();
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
  parent_id?: string | null;
  body: string;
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

function summarizeReactions(
  rows: Reaction[],
  currentUserId: string | null,
): ReactionCount[] {
  return REACTION_CONFIG.map(({emoji, label}) => {
    const matching = rows.filter((r) => r.emoji === emoji);
    return {
      emoji,
      label,
      count: matching.length,
      reactedByMe: Boolean(
        currentUserId && matching.some((r) => r.user_id === currentUserId),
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
  if (!profile && postOwnerProfile && row.user_id === postOwnerProfile.id) {
    profile = {
      id: postOwnerProfile.id,
      username: postOwnerProfile.username,
      avatar_url: postOwnerProfile.avatar_url,
    };
  }

  return {
    id: row.id,
    track_id: row.track_id,
    user_id: row.user_id,
    parent_id: parsedParentId,
    reply_to_username: replyToUsername,
    body: cleanBody,
    created_at: row.created_at,
    profile,
  };
}

function mapTrackRow(
  row: RawTrackRow,
  currentUserId: string | null,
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

  // Fill reply_to_username from parent comment when parent_id came from DB column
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

  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    description: row.description,
    audio_url: row.audio_url,
    cloudinary_public_id: row.cloudinary_public_id,
    duration_seconds:
      row.duration_seconds !== null ? Number(row.duration_seconds) : null,
    file_size_bytes:
      row.file_size_bytes !== null ? Number(row.file_size_bytes) : null,
    media_type: inferMediaType(row),
    is_hidden: row.is_hidden,
    created_at: row.created_at,
    profile: uploaderProfile,
    reactions: summarizeReactions(
      Array.isArray(row.reactions) ? row.reactions : [],
      currentUserId,
    ),
    comments,
  };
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
    return 'Could not connect to Supabase. Check your network connection or Supabase project status, then try again.';
  }
  return err?.message || fallback;
}

export const tradezService = {
  async fetchTracksFeed(currentUserId: string | null): Promise<TrackWithDetails[]> {
    const endTimer = apiLogger.startTimer('Tradez', 'fetchTracksFeed', {
      currentUserId,
    });
    const supabase = getSupabaseClient();

    const runQuery = () =>
      supabase
        .from('tracks')
        .select(
          `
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
        `,
        )
        .eq('is_hidden', false)
        .order('created_at', {ascending: false});

    let {data, error} = await runQuery();

    if (error && isNetworkFetchError(error)) {
      apiLogger.warn('Tradez', 'Network blip loading feed; retrying once...');
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      const retry = await runQuery();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      const friendlyMsg = formatReadError(error, 'Could not load the Tradez feed.');
      if (isNetworkFetchError(error)) {
        apiLogger.warn('Tradez', 'Network unreachable while fetching tracks feed', {
          message: error.message,
        });
      } else {
        apiLogger.error('Tradez', 'Failed to fetch tracks feed', error);
      }
      throw new Error(friendlyMsg);
    }

    const rawRows = (data as unknown as RawTrackRow[] | null) ?? [];
    const mapped = rawRows.map((row) => mapTrackRow(row, currentUserId));

    apiLogger.info('Tradez', 'Fetched tracks feed', {
      totalCount: mapped.length,
      audioCount: mapped.filter((t) => t.media_type === 'audio').length,
      videoCount: mapped.filter((t) => t.media_type === 'video').length,
    });
    endTimer();
    return mapped;
  },

  async fetchUserTracks(
    targetUserId: string,
    viewerUserId: string | null,
  ): Promise<TrackWithDetails[]> {
    const endTimer = apiLogger.startTimer('Tradez', 'fetchUserTracks', {
      targetUserId,
    });
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('tracks')
      .select(
        `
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
      `,
      )
      .eq('user_id', targetUserId)
      .eq('is_hidden', false)
      .order('created_at', {ascending: false});

    if (error) {
      const friendlyMsg = formatReadError(error, 'Could not load user demos.');
      if (isNetworkFetchError(error)) {
        apiLogger.warn('Tradez', 'Network unreachable while fetching user tracks', {
          targetUserId,
        });
      } else {
        apiLogger.error('Tradez', 'Failed to fetch user tracks', error, {
          targetUserId,
        });
      }
      throw new Error(friendlyMsg);
    }

    const rawRows = (data as unknown as RawTrackRow[] | null) ?? [];
    const mapped = rawRows.map((row) => mapTrackRow(row, viewerUserId));

    apiLogger.info('Tradez', 'Fetched user tracks', {
      targetUserId,
      count: mapped.length,
    });
    endTimer();
    return mapped;
  },

  async checkUploadCooldown(userId: string): Promise<CooldownStatus> {
    const endTimer = apiLogger.startTimer('Tradez', 'checkUploadCooldown', {
      userId,
    });
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('tracks')
      .select('created_at')
      .eq('user_id', userId)
      .order('created_at', {ascending: false})
      .limit(UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_PER_WINDOW);

    if (error) {
      apiLogger.error('Tradez', 'Cooldown check failed', error, {userId});
      endTimer();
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

    if (timestamps.length === 0) {
      endTimer();
      return {
        isBlocked: false,
        remainingSeconds: 0,
        retryAtIso: null,
        reason: null,
      };
    }

    const cooldownMs = UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES * 60_000;
    const windowMs = UPLOAD_COOLDOWN_CONFIG.WINDOW_MINUTES * 60_000;

    let blockedUntilMs = 0;
    let reason: string | null = null;

    // Rule 1: Minimum spacing between consecutive drops
    const latestMs = timestamps[0];
    const spacingUnlockMs = latestMs + cooldownMs;
    if (spacingUnlockMs > nowMs) {
      blockedUntilMs = spacingUnlockMs;
      reason = `Please wait ${UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES} minutes between consecutive drops.`;
    }

    // Rule 2: Max posts per rolling window
    const recentInWindow = timestamps.filter((ms) => nowMs - ms < windowMs);
    if (recentInWindow.length >= UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_PER_WINDOW) {
      const oldestInWindowMs = recentInWindow[recentInWindow.length - 1];
      const windowUnlockMs = oldestInWindowMs + windowMs;
      if (windowUnlockMs > blockedUntilMs) {
        blockedUntilMs = windowUnlockMs;
        reason = `Limit of ${UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_PER_WINDOW} drops per ${UPLOAD_COOLDOWN_CONFIG.WINDOW_MINUTES} minutes reached.`;
      }
    }

    const remainingSeconds =
      blockedUntilMs > nowMs ? Math.ceil((blockedUntilMs - nowMs) / 1000) : 0;

    apiLogger.info('Tradez', 'Evaluated upload cooldown', {
      userId,
      isBlocked: remainingSeconds > 0,
      remainingSeconds,
    });
    endTimer();

    return {
      isBlocked: remainingSeconds > 0,
      remainingSeconds,
      retryAtIso:
        remainingSeconds > 0 ? new Date(blockedUntilMs).toISOString() : null,
      reason,
    };
  },

  async createTrack(params: {
    userId: string;
    title: string;
    description: string | null;
    audioUrl: string;
    cloudinaryPublicId: string;
    durationSeconds: number | null;
    fileSizeBytes: number;
    mediaType: MediaType;
  }): Promise<Track> {
    const endTimer = apiLogger.startTimer('Tradez', 'createTrack', {
      userId: params.userId,
      title: params.title,
      mediaType: params.mediaType,
      fileSizeBytes: params.fileSizeBytes,
    });
    const supabase = getSupabaseClient();

    const basePayload = {
      user_id: params.userId,
      title: params.title,
      description: params.description,
      audio_url: params.audioUrl,
      cloudinary_public_id: params.cloudinaryPublicId,
      duration_seconds: params.durationSeconds,
      file_size_bytes: params.fileSizeBytes,
      is_hidden: false,
    };

    // Include media_type when column exists; fall back gracefully if schema hasn't added it yet
    let {data, error} = await supabase
      .from('tracks')
      .insert({...basePayload, media_type: params.mediaType})
      .select()
      .single();

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      apiLogger.warn(
        'Tradez',
        'tracks.media_type column not found; falling back to base insert (extension inference active)',
      );
      const retry = await supabase
        .from('tracks')
        .insert(basePayload)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      apiLogger.error('Tradez', 'Failed to insert track row', error, {
        userId: params.userId,
      });
      throw new Error(error.message || 'Could not save post to Tradez.');
    }

    apiLogger.info('Tradez', 'Track created in database', {
      trackId: (data as Track).id,
      mediaType: params.mediaType,
    });
    endTimer();
    return data as Track;
  },

  async deleteTrack(trackId: string, userId: string): Promise<void> {
    const endTimer = apiLogger.startTimer('Tradez', 'deleteTrack', {
      trackId,
      userId,
    });
    const supabase = getSupabaseClient();

    const {error} = await supabase
      .from('tracks')
      .delete()
      .eq('id', trackId)
      .eq('user_id', userId);

    if (error) {
      apiLogger.error('Tradez', 'Failed to delete track', error, {trackId});
      throw new Error(error.message || 'Could not delete post.');
    }

    apiLogger.info('Tradez', 'Track deleted', {trackId});
    endTimer();
  },

  async toggleReaction(
    trackId: string,
    userId: string,
    emoji: ReactionEmoji,
  ): Promise<{added: boolean}> {
    const validEmoji = reactionEmojiSchema.parse(emoji);
    const endTimer = apiLogger.startTimer('Reactions', 'toggleReaction', {
      trackId,
      userId,
      emoji: validEmoji,
    });
    const supabase = getSupabaseClient();

    const {data: existing, error: lookupError} = await supabase
      .from('reactions')
      .select('id')
      .eq('track_id', trackId)
      .eq('user_id', userId)
      .eq('emoji', validEmoji)
      .maybeSingle();

    if (lookupError) {
      apiLogger.error('Reactions', 'Failed to look up reaction', lookupError, {
        trackId,
      });
      throw new Error(lookupError.message || 'Could not update reaction.');
    }

    if (existing?.id) {
      const {error: deleteError} = await supabase
        .from('reactions')
        .delete()
        .eq('id', existing.id)
        .eq('user_id', userId);

      if (deleteError) {
        apiLogger.error('Reactions', 'Failed to remove reaction', deleteError, {
          trackId,
          reactionId: existing.id,
        });
        throw new Error(deleteError.message || 'Could not remove reaction.');
      }

      apiLogger.info('Reactions', 'Reaction removed', {
        trackId,
        emoji: validEmoji,
      });
      endTimer();
      return {added: false};
    }

    const {error: insertError} = await supabase.from('reactions').insert({
      track_id: trackId,
      user_id: userId,
      emoji: validEmoji,
    });

    if (insertError) {
      apiLogger.error('Reactions', 'Failed to add reaction', insertError, {
        trackId,
        emoji: validEmoji,
      });
      throw new Error(insertError.message || 'Could not add reaction.');
    }

    apiLogger.info('Reactions', 'Reaction added', {
      trackId,
      emoji: validEmoji,
    });
    endTimer();
    return {added: true};
  },

  async addComment(
    trackId: string,
    userId: string,
    rawBody: string,
    replyTarget?: {parentId: string; username: string} | null,
  ): Promise<CommentWithProfile> {
    const validated = commentSchema.parse({body: rawBody});
    const endTimer = apiLogger.startTimer('Comments', 'addComment', {
      trackId,
      userId,
      isReply: Boolean(replyTarget),
    });
    const supabase = getSupabaseClient();

    const selectClause = `
      *,
      profiles (
        id,
        username,
        avatar_url
      )
    `;

    let {data, error} = await supabase
      .from('comments')
      .insert(
        replyTarget
          ? {
              track_id: trackId,
              user_id: userId,
              parent_id: replyTarget.parentId,
              body: validated.body,
            }
          : {
              track_id: trackId,
              user_id: userId,
              body: validated.body,
            },
      )
      .select(selectClause)
      .single();

    if (
      replyTarget &&
      error &&
      (error.code === '42703' || error.code === 'PGRST204')
    ) {
      apiLogger.warn(
        'Comments',
        'comments.parent_id column not found; falling back to reply token prefix',
      );
      const encodedBody = `[reply:${replyTarget.parentId}:${replyTarget.username}] ${validated.body}`;
      const retry = await supabase
        .from('comments')
        .insert({
          track_id: trackId,
          user_id: userId,
          body: encodedBody,
        })
        .select(selectClause)
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      apiLogger.error('Comments', 'Failed to post comment', error, {trackId});
      throw new Error(error.message || 'Could not post comment.');
    }

    const row = data as unknown as RawCommentRow;
    const mapped = mapCommentRow(row);
    if (replyTarget && !mapped.reply_to_username) {
      mapped.reply_to_username = replyTarget.username;
    }

    apiLogger.info('Comments', 'Comment posted', {
      trackId,
      commentId: mapped.id,
      parentId: mapped.parent_id ?? null,
    });
    endTimer();
    return mapped;
  },

  async deleteComment(commentId: string, userId: string): Promise<void> {
    const endTimer = apiLogger.startTimer('Comments', 'deleteComment', {
      commentId,
      userId,
    });
    const supabase = getSupabaseClient();

    const {error} = await supabase
      .from('comments')
      .delete()
      .eq('id', commentId)
      .eq('user_id', userId);

    if (error) {
      apiLogger.error('Comments', 'Failed to delete comment', error, {commentId});
      throw new Error(error.message || 'Could not delete comment.');
    }

    apiLogger.info('Comments', 'Comment deleted', {commentId});
    endTimer();
  },
};
