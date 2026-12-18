import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {genreNameSchema} from '../lib/validation';
import {
  DEFAULT_GENRES,
  type AuthProviderType,
  type GenreRecord,
  type GenreRequestRecord,
  type GenreSuggestionRecord,
  type MediaType,
  type ProfileSummary,
} from '../types/database';
import {notificationService} from './notificationService';

function isMissingTableError(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (err.message ?? '').toLowerCase().includes('does not exist')
  );
}

function profileKey(id: string, provider: string): string {
  return `${id}:${provider}`;
}

export const genreService = {
  async fetchApprovedGenres(): Promise<string[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('genres')
      .select('id, name, created_at')
      .order('name', {ascending: true});

    if (error) {
      if (!isMissingTableError(error)) {
        apiLogger.warn('Genres', 'Falling back to default genre list', {
          message: error.message,
        });
      }
      return [...DEFAULT_GENRES];
    }

    const hiddenGenres = new Set(['troll', 'r19']);
    const dbNames = ((data as GenreRecord[] | null) ?? [])
      .map((g) => g.name.trim())
      .filter((name) => Boolean(name) && !hiddenGenres.has(name.toLowerCase()));

    if (dbNames.length === 0) {
      return [...DEFAULT_GENRES];
    }

    const merged = new Set<string>([...DEFAULT_GENRES, ...dbNames]);
    return Array.from(merged);
  },

  async submitGenreRequest(params: {
    userId: string;
    provider: AuthProviderType;
    requestedGenre: string;
    trackId?: string | null;
    trackTitle?: string | null;
    mediaType?: MediaType;
  }): Promise<GenreRequestRecord> {
    const cleanGenre = genreNameSchema.parse(params.requestedGenre);
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('genre_requests')
      .insert({
        track_id: params.trackId ?? null,
        requester_id: params.userId,
        requester_provider: params.provider,
        requested_genre: cleanGenre,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to enable Genre Requests.',
        );
      }
      throw new Error(error.message || 'Could not submit genre request.');
    }

    const record = data as GenreRequestRecord;

    try {
      const {data: owners} = await supabase
        .from('profiles')
        .select('id, provider')
        .eq('is_owner', true);

      for (const owner of owners ?? []) {
        await notificationService.createNotification({
          recipientId: owner.id,
          recipientProvider: (owner.provider ?? 'google') as AuthProviderType,
          actorId: params.userId,
          actorProvider: params.provider,
          type: 'genre_request',
          trackId: params.trackId ?? null,
          metadata: {
            genreName: cleanGenre,
            genreRequestId: record.id,
            trackTitle: params.trackTitle ?? undefined,
            mediaType: params.mediaType,
            preview: `Requested new genre "${cleanGenre}"`,
          },
        });
      }
    } catch (notifyErr) {
      apiLogger.warn('Genres', 'Optional owner notification skipped', {
        reason: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
      });
    }

    return record;
  },

  async submitGenreSuggestion(params: {
    trackId: string;
    trackTitle: string;
    mediaType: MediaType;
    suggesterId: string;
    suggesterProvider: AuthProviderType;
    suggestedGenre: string;
    isNewGenre: boolean;
  }): Promise<GenreSuggestionRecord> {
    const cleanGenre = genreNameSchema.parse(params.suggestedGenre);
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('genre_suggestions')
      .insert({
        track_id: params.trackId,
        suggester_id: params.suggesterId,
        suggester_provider: params.suggesterProvider,
        suggested_genre: cleanGenre,
        is_new_genre: params.isNewGenre,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to enable Genre Suggestions.',
        );
      }
      throw new Error(error.message || 'Could not submit genre suggestion.');
    }

    const record = data as GenreSuggestionRecord;

    try {
      const {data: owners} = await supabase
        .from('profiles')
        .select('id, provider')
        .eq('is_owner', true);

      for (const owner of owners ?? []) {
        await notificationService.createNotification({
          recipientId: owner.id,
          recipientProvider: (owner.provider ?? 'google') as AuthProviderType,
          actorId: params.suggesterId,
          actorProvider: params.suggesterProvider,
          type: 'genre_suggestion',
          trackId: params.trackId,
          metadata: {
            genreName: cleanGenre,
            genreSuggestionId: record.id,
            trackTitle: params.trackTitle,
            mediaType: params.mediaType,
            preview: `Suggested "${cleanGenre}" for "${params.trackTitle}"`,
          },
        });
      }
    } catch (notifyErr) {
      apiLogger.warn('Genres', 'Optional owner suggestion notification skipped', {
        reason: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
      });
    }

    return record;
  },

  async fetchGenreRequests(): Promise<GenreRequestRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('genre_requests')
      .select('*')
      .order('created_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error)) return [];
      throw new Error(error.message || 'Could not load genre requests.');
    }

    const rows = (data as GenreRequestRecord[] | null) ?? [];
    if (rows.length === 0) return [];

    const requesterIds = Array.from(new Set(rows.map((r) => r.requester_id)));
    const trackIds = Array.from(
      new Set(rows.map((r) => r.track_id).filter((id): id is string => Boolean(id))),
    );

    const [{data: profilesData}, {data: tracksData}] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, provider, username, display_name, avatar_url, is_owner')
        .in('id', requesterIds),
      trackIds.length > 0
        ? supabase.from('tracks').select('id, title').in('id', trackIds)
        : Promise.resolve({data: []}),
    ]);

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), p);
    }

    const trackTitleMap = new Map<string, string>();
    for (const t of (tracksData as Array<{id: string; title: string}> | null) ?? []) {
      trackTitleMap.set(t.id, t.title);
    }

    return rows.map((row) => ({
      ...row,
      trackTitle: row.track_id ? trackTitleMap.get(row.track_id) ?? null : null,
      requesterProfile: profileMap.get(
        profileKey(row.requester_id, row.requester_provider),
      ) ?? {
        id: row.requester_id,
        provider: row.requester_provider,
        username: null,
        display_name: null,
        avatar_url: null,
      },
    }));
  },

  async fetchGenreSuggestions(): Promise<GenreSuggestionRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('genre_suggestions')
      .select('*')
      .order('created_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error)) return [];
      throw new Error(error.message || 'Could not load genre suggestions.');
    }

    const rows = (data as GenreSuggestionRecord[] | null) ?? [];
    if (rows.length === 0) return [];

    const suggesterIds = Array.from(new Set(rows.map((r) => r.suggester_id)));
    const trackIds = Array.from(new Set(rows.map((r) => r.track_id)));

    const [{data: profilesData}, {data: tracksData}] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, provider, username, display_name, avatar_url, is_owner')
        .in('id', suggesterIds),
      supabase.from('tracks').select('id, title, media_type').in('id', trackIds),
    ]);

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), p);
    }

    const trackMap = new Map<string, {title: string; media_type?: MediaType}>();
    for (const t of (tracksData as Array<{id: string; title: string; media_type?: MediaType}> | null) ?? []) {
      trackMap.set(t.id, t);
    }

    return rows.map((row) => {
      const trackInfo = trackMap.get(row.track_id);
      return {
        ...row,
        trackTitle: trackInfo?.title ?? null,
        trackMediaType: trackInfo?.media_type ?? null,
        suggesterProfile: profileMap.get(
          profileKey(row.suggester_id, row.suggester_provider),
        ) ?? {
          id: row.suggester_id,
          provider: row.suggester_provider,
          username: null,
          display_name: null,
          avatar_url: null,
        },
      };
    });
  },

  async reviewGenreRequest(params: {
    request: GenreRequestRecord;
    status: 'approved' | 'rejected';
    reviewerId: string;
    reviewerProvider: AuthProviderType;
  }): Promise<GenreRequestRecord> {
    const supabase = getSupabaseClient();
    const req = params.request;

    if (params.status === 'approved') {
      const {error: genreErr} = await supabase
        .from('genres')
        .insert({name: req.requested_genre.trim()});
      if (genreErr && genreErr.code !== '23505' && !isMissingTableError(genreErr)) {
        throw new Error(genreErr.message || 'Could not add approved genre.');
      }

      if (req.track_id) {
        await supabase
          .from('tracks')
          .update({genre: req.requested_genre.trim()})
          .eq('id', req.track_id);
      }
    }

    const {data, error} = await supabase
      .from('genre_requests')
      .update({
        status: params.status,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', req.id)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not update genre request.');
    }

    await notificationService.createNotification({
      recipientId: req.requester_id,
      recipientProvider: req.requester_provider,
      actorId: params.reviewerId,
      actorProvider: params.reviewerProvider,
      type: 'genre_request',
      trackId: req.track_id,
      metadata: {
        genreName: req.requested_genre,
        genreRequestId: req.id,
        trackTitle: req.trackTitle ?? undefined,
        status: params.status,
        preview:
          params.status === 'approved'
            ? `Genre "${req.requested_genre}" approved and added to AFTLOZ.`
            : `Genre request "${req.requested_genre}" was declined.`,
      },
    });

    return data as GenreRequestRecord;
  },

  async reviewGenreSuggestion(params: {
    suggestion: GenreSuggestionRecord;
    status: 'approved' | 'rejected';
    reviewerId: string;
    reviewerProvider: AuthProviderType;
  }): Promise<GenreSuggestionRecord> {
    const supabase = getSupabaseClient();
    const sug = params.suggestion;

    if (params.status === 'approved') {
      if (sug.is_new_genre) {
        const {error: genreErr} = await supabase
          .from('genres')
          .insert({name: sug.suggested_genre.trim()});
        if (genreErr && genreErr.code !== '23505' && !isMissingTableError(genreErr)) {
          throw new Error(genreErr.message || 'Could not add approved genre.');
        }
      }

      const {error: trackErr} = await supabase
        .from('tracks')
        .update({genre: sug.suggested_genre.trim()})
        .eq('id', sug.track_id);
      if (trackErr) {
        throw new Error(trackErr.message || 'Could not update post genre.');
      }
    }

    const {data, error} = await supabase
      .from('genre_suggestions')
      .update({
        status: params.status,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', sug.id)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not update genre suggestion.');
    }

    await notificationService.createNotification({
      recipientId: sug.suggester_id,
      recipientProvider: sug.suggester_provider,
      actorId: params.reviewerId,
      actorProvider: params.reviewerProvider,
      type: 'genre_suggestion',
      trackId: sug.track_id,
      metadata: {
        genreName: sug.suggested_genre,
        genreSuggestionId: sug.id,
        trackTitle: sug.trackTitle ?? undefined,
        mediaType: sug.trackMediaType ?? undefined,
        status: params.status,
        preview:
          params.status === 'approved'
            ? `Your genre tag "${sug.suggested_genre}" was applied!`
            : `Your genre suggestion "${sug.suggested_genre}" was declined.`,
      },
    });

    return data as GenreSuggestionRecord;
  },

  async deleteGenreRequests(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const supabase = getSupabaseClient();
    const {error} = await supabase.from('genre_requests').delete().in('id', ids);
    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not delete genre requests.');
    }
  },

  async deleteGenreSuggestions(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const supabase = getSupabaseClient();
    const {error} = await supabase.from('genre_suggestions').delete().in('id', ids);
    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not delete genre suggestions.');
    }
  },

  async addGenreDirect(rawName: string): Promise<string> {
    const cleanName = genreNameSchema.parse(rawName);
    const supabase = getSupabaseClient();

    const {error: rpcErr} = await supabase.rpc('owner_add_genre', {
      target_name: cleanName,
    });

    if (!rpcErr) {
      return cleanName;
    }

    if (
      rpcErr.code === '42883' ||
      rpcErr.code === 'PGRST202' ||
      (rpcErr.message ?? '').includes('owner_add_genre')
    ) {
      const {error: insertErr} = await supabase
        .from('genres')
        .insert({name: cleanName});
      if (insertErr && insertErr.code !== '23505') {
        throw new Error(insertErr.message || 'Could not add genre.');
      }
      return cleanName;
    }

    throw new Error(rpcErr.message || 'Could not add genre.');
  },

  async deleteGenreDirect(rawName: string): Promise<void> {
    const cleanName = rawName.trim();
    if (!cleanName || cleanName.toLowerCase() === 'undetermined') return;
    const supabase = getSupabaseClient();

    const {error: rpcErr} = await supabase.rpc('owner_delete_genre', {
      target_name: cleanName,
    });

    if (!rpcErr) {
      return;
    }

    if (
      rpcErr.code === '42883' ||
      rpcErr.code === 'PGRST202' ||
      (rpcErr.message ?? '').includes('owner_delete_genre')
    ) {
      await supabase
        .from('tracks')
        .update({genre: 'Undetermined'})
        .ilike('genre', cleanName);

      const {error: delErr} = await supabase
        .from('genres')
        .delete()
        .ilike('name', cleanName);
      if (delErr && !isMissingTableError(delErr)) {
        throw new Error(delErr.message || 'Could not delete genre.');
      }
      return;
    }

    throw new Error(rpcErr.message || 'Could not delete genre.');
  },

  subscribeToGenresRealtime(onEvent: () => void): () => void {
    if (!canConnectRealtime()) {
      return () => {};
    }

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel('genres-live')
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'genres'},
          () => onEvent(),
        )
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'genre_requests'},
          () => onEvent(),
        )
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'genre_suggestions'},
          () => onEvent(),
        )
        .subscribe();

      return () => {
        try {
          void supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      return () => {};
    }
  },
};
