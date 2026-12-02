import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {isSafeHttpUrl, tradeOfferSchema} from '../lib/validation';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CrewSummary,
  type MediaType,
  type ProfileSummary,
  type TradeOfferRecord,
  type TradeOfferWithDetails,
} from '../types/database';
import {crewService} from './crewService';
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

export function buildCloudinaryAttachmentUrl(rawUrl: string): string {
  if (!isSafeHttpUrl(rawUrl)) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname.includes('cloudinary.com') &&
      parsed.pathname.includes('/upload/') &&
      !parsed.pathname.includes('/upload/fl_attachment')
    ) {
      parsed.pathname = parsed.pathname.replace('/upload/', '/upload/fl_attachment/');
      return parsed.toString();
    }
  } catch {
    // Ignore URL parse error
  }
  return rawUrl;
}

export async function downloadAudioFile(url: string, title: string): Promise<void> {
  if (!isSafeHttpUrl(url)) {
    throw new Error('Invalid download URL.');
  }

  const downloadUrl = buildCloudinaryAttachmentUrl(url);
  const safeBase = title
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'aftloz_track';

  const extMatch = url.split('?')[0].match(/\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i);
  const filename = `${safeBase}${extMatch ? extMatch[0].toLowerCase() : '.mp3'}`;

  try {
    const response = await fetch(downloadUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
    }, 1500);
  } catch {
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = filename;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      document.body.removeChild(link);
    }, 500);
  }
}

export const tradeService = {
  async fetchTradesForUser(
    userId: string,
    provider: AuthProviderType,
  ): Promise<TradeOfferWithDetails[]> {
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('trade_offers')
      .select('*')
      .or(
        `and(sender_id.eq.${userId},sender_provider.eq.${provider}),and(recipient_id.eq.${userId},recipient_provider.eq.${provider})`,
      )
      .order('created_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error)) {
        apiLogger.warn('Trades', 'trade_offers table missing in Supabase');
        return [];
      }
      throw new Error(error.message || 'Could not load trades.');
    }

    const rows = (data as TradeOfferRecord[] | null) ?? [];
    if (rows.length === 0) return [];

    const userIds = Array.from(
      new Set(rows.flatMap((r) => [r.sender_id, r.recipient_id])),
    );
    const trackIds = Array.from(new Set(rows.map((r) => r.target_track_id)));

    const [{data: profilesData}, {data: tracksData}, crewMap] = await Promise.all([
      supabase
        .from('profiles')
        .select(
          'id, provider, username, display_name, avatar_url, is_owner, discord_accent_color, crew_id',
        )
        .in('id', userIds),
      supabase
        .from('tracks')
        .select('id, title, audio_url, media_type, genre, duration_seconds')
        .in('id', trackIds),
      crewService.fetchApprovedCrewsSummaryMap(),
    ]);

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as Array<ProfileSummary & {crew_id?: string | null}> | null) ?? []) {
      const crew: CrewSummary | null = p.crew_id ? crewMap.get(p.crew_id) ?? null : null;
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), {
        ...p,
        crew,
      });
    }

    const trackMap = new Map<
      string,
      {
        id: string;
        title: string;
        audio_url: string;
        media_type: MediaType;
        genre: string;
        duration_seconds: number | null;
      }
    >();
    for (const t of (tracksData as Array<{
      id: string;
      title: string;
      audio_url: string;
      media_type?: MediaType;
      genre?: string | null;
      duration_seconds: number | null;
    }> | null) ?? []) {
      trackMap.set(t.id, {
        id: t.id,
        title: t.title,
        audio_url: t.audio_url,
        media_type: t.media_type === 'video' ? 'video' : 'audio',
        genre: t.genre?.trim() || UNDETERMINED_GENRE,
        duration_seconds:
          t.duration_seconds !== null ? Number(t.duration_seconds) : null,
      });
    }

    return rows.map((row) => ({
      ...row,
      senderProfile: profileMap.get(profileKey(row.sender_id, row.sender_provider)) ?? {
        id: row.sender_id,
        provider: row.sender_provider,
        username: null,
        display_name: null,
        avatar_url: null,
      },
      recipientProfile: profileMap.get(
        profileKey(row.recipient_id, row.recipient_provider),
      ) ?? {
        id: row.recipient_id,
        provider: row.recipient_provider,
        username: null,
        display_name: null,
        avatar_url: null,
      },
      targetTrack: trackMap.get(row.target_track_id) ?? null,
    }));
  },

  async createTradeOffer(params: {
    senderId: string;
    senderProvider: AuthProviderType;
    recipientId: string;
    recipientProvider: AuthProviderType;
    targetTrackId: string;
    targetTrackTitle: string;
    offeredTrackId?: string | null;
    offeredAudioUrl: string;
    offeredTitle: string;
    message?: string | null;
    isOwnerActor?: boolean;
  }): Promise<TradeOfferRecord> {
    if (
      params.senderId === params.recipientId &&
      params.senderProvider === params.recipientProvider
    ) {
      throw new Error('You cannot send a trade offer to your own track.');
    }

    if (!isSafeHttpUrl(params.offeredAudioUrl)) {
      throw new Error('Select or upload a valid audio track to offer.');
    }

    const validated = tradeOfferSchema.parse({
      offeredTitle: params.offeredTitle,
      message: params.message ?? '',
    });

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_offers')
      .insert({
        sender_id: params.senderId,
        sender_provider: params.senderProvider,
        recipient_id: params.recipientId,
        recipient_provider: params.recipientProvider,
        target_track_id: params.targetTrackId,
        offered_track_id: params.offeredTrackId ?? null,
        offered_audio_url: params.offeredAudioUrl,
        offered_title: validated.offeredTitle,
        message: validated.message,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/migrations/004_trades_bans_crews_feedback.sql in Supabase SQL Editor to enable Trades.',
        );
      }
      throw new Error(error.message || 'Could not send trade offer.');
    }

    const record = data as TradeOfferRecord;

    await notificationService.createNotification({
      recipientId: params.recipientId,
      recipientProvider: params.recipientProvider,
      actorId: params.senderId,
      actorProvider: params.senderProvider,
      type: 'trade_offer',
      trackId: params.targetTrackId,
      isOwnerActor: params.isOwnerActor,
      metadata: {
        tradeOfferId: record.id,
        trackTitle: params.targetTrackTitle,
        offeredTitle: validated.offeredTitle,
        preview: validated.message ?? `Offered "${validated.offeredTitle}"`,
      },
    });

    return record;
  },

  async respondToTradeOffer(params: {
    offer: TradeOfferWithDetails;
    status: 'accepted' | 'declined';
    responderId: string;
    responderProvider: AuthProviderType;
    isOwnerActor?: boolean;
  }): Promise<TradeOfferRecord> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_offers')
      .update({
        status: params.status,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', params.offer.id)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not update trade offer.');
    }

    await notificationService.createNotification({
      recipientId: params.offer.sender_id,
      recipientProvider: params.offer.sender_provider,
      actorId: params.responderId,
      actorProvider: params.responderProvider,
      type: params.status === 'accepted' ? 'trade_accepted' : 'trade_declined',
      trackId: params.offer.target_track_id,
      isOwnerActor: params.isOwnerActor,
      metadata: {
        tradeOfferId: params.offer.id,
        trackTitle: params.offer.targetTrack?.title ?? 'track',
        offeredTitle: params.offer.offered_title,
        status: params.status === 'accepted' ? 'approved' : 'rejected',
      },
    });

    return data as TradeOfferRecord;
  },

  async deleteTradeOffer(offerId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase.from('trade_offers').delete().eq('id', offerId);
    if (error) {
      throw new Error(error.message || 'Could not delete trade offer.');
    }
  },

  subscribeToTradesRealtime(
    userId: string,
    provider: AuthProviderType,
    onEvent: () => void,
  ): () => void {
    if (!canConnectRealtime()) return () => {};

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel(`trades-${userId}-${provider}`)
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'trade_offers'},
          (payload) => {
            const newRow = payload.new as Partial<TradeOfferRecord> | undefined;
            const oldRow = payload.old as Partial<TradeOfferRecord> | undefined;
            const row = newRow?.id ? newRow : oldRow;
            if (!row) {
              onEvent();
              return;
            }
            const touchesMe =
              (row.sender_id === userId && row.sender_provider === provider) ||
              (row.recipient_id === userId && row.recipient_provider === provider);
            if (touchesMe || (!row.sender_id && !row.recipient_id)) {
              onEvent();
            }
          },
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
