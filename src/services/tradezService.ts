import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {commentSchema, reactionEmojiSchema} from '../lib/validation';
import {
  ALLOWED_REACTION_EMOJIS,
  type CommentWithProfile,
  type Profile,
  type Reaction,
  type ReactionCount,
  type ReactionEmoji,
  type Track,
  type TrackWithDetails,
} from '../types/database';

type ProfileSummary = Pick<Profile, 'id' | 'username' | 'avatar_url'>;
type UploaderProfile = Pick<Profile, 'id' | 'username' | 'avatar_url' | 'bio'>;

function extractProfile<T>(rel: T | T[] | null | undefined): T | null {
  if (!rel) return null;
  return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

interface RawCommentRow {
  id: string;
  track_id: string;
  user_id: string;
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
  return ALLOWED_REACTION_EMOJIS.map((emoji) => {
    const matching = rows.filter((r) => r.emoji === emoji);
    return {
      emoji,
      count: matching.length,
      reactedByMe: Boolean(
        currentUserId && matching.some((r) => r.user_id === currentUserId),
      ),
    };
  });
}

function mapTrackRow(
  row: RawTrackRow,
  currentUserId: string | null,
): TrackWithDetails {
  const uploaderProfile = extractProfile(row.profile) ?? extractProfile(row.profiles);
  const rawComments = Array.isArray(row.comments) ? row.comments : [];
  const comments: CommentWithProfile[] = rawComments
    .map((c) => ({
      id: c.id,
      track_id: c.track_id,
      user_id: c.user_id,
      body: c.body,
      created_at: c.created_at,
      profile: extractProfile(c.profile) ?? extractProfile(c.profiles),
    }))
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );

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

export const tradezService = {
  async fetchTracksFeed(currentUserId: string | null): Promise<TrackWithDetails[]> {
    const endTimer = apiLogger.startTimer('Tradez', 'fetchTracksFeed', {
      currentUserId,
    });
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('tracks')
      .select(
        `
        id,
        user_id,
        title,
        description,
        audio_url,
        cloudinary_public_id,
        duration_seconds,
        file_size_bytes,
        is_hidden,
        created_at,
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
          id,
          track_id,
          user_id,
          body,
          created_at,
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

    if (error) {
      apiLogger.error('Tradez', 'Failed to fetch tracks feed', error);
      throw new Error(error.message || 'Could not load the Tradez feed.');
    }

    const rawRows = (data as unknown as RawTrackRow[] | null) ?? [];
    const mapped = rawRows.map((row) => mapTrackRow(row, currentUserId));

    apiLogger.info('Tradez', 'Fetched tracks feed', {
      trackCount: mapped.length,
    });
    endTimer();
    return mapped;
  },

  async createTrack(params: {
    userId: string;
    title: string;
    description: string | null;
    audioUrl: string;
    cloudinaryPublicId: string;
    durationSeconds: number | null;
    fileSizeBytes: number;
  }): Promise<Track> {
    const endTimer = apiLogger.startTimer('Tradez', 'createTrack', {
      userId: params.userId,
      title: params.title,
      fileSizeBytes: params.fileSizeBytes,
    });
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('tracks')
      .insert({
        user_id: params.userId,
        title: params.title,
        description: params.description,
        audio_url: params.audioUrl,
        cloudinary_public_id: params.cloudinaryPublicId,
        duration_seconds: params.durationSeconds,
        file_size_bytes: params.fileSizeBytes,
        is_hidden: false,
      })
      .select()
      .single();

    if (error) {
      apiLogger.error('Tradez', 'Failed to insert track row', error, {
        userId: params.userId,
      });
      throw new Error(error.message || 'Could not save track to Tradez.');
    }

    apiLogger.info('Tradez', 'Track created in database', {
      trackId: (data as Track).id,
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
      throw new Error(error.message || 'Could not delete track.');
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
  ): Promise<CommentWithProfile> {
    const validated = commentSchema.parse({body: rawBody});
    const endTimer = apiLogger.startTimer('Comments', 'addComment', {
      trackId,
      userId,
    });
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('comments')
      .insert({
        track_id: trackId,
        user_id: userId,
        body: validated.body,
      })
      .select(
        `
        id,
        track_id,
        user_id,
        body,
        created_at,
        profiles (
          id,
          username,
          avatar_url
        )
      `,
      )
      .single();

    if (error) {
      apiLogger.error('Comments', 'Failed to post comment', error, {trackId});
      throw new Error(error.message || 'Could not post comment.');
    }

    const row = data as unknown as RawCommentRow;
    const mapped: CommentWithProfile = {
      id: row.id,
      track_id: row.track_id,
      user_id: row.user_id,
      body: row.body,
      created_at: row.created_at,
      profile: extractProfile(row.profile) ?? extractProfile(row.profiles),
    };

    apiLogger.info('Comments', 'Comment posted', {
      trackId,
      commentId: mapped.id,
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
