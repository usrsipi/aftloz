import {buildAttachmentDownloadUrl} from '../lib/cloudinaryUrl';
import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {
  isSafeHttpUrl,
  tradeBountySchema,
  tradeOfferSchema,
  tradeRoomMessageSchema,
  tradeRoomOfferSchema,
} from '../lib/validation';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CrewSummary,
  type KlipyMediaType,
  type MediaType,
  type MediaVaultEntityType,
  type MediaVaultRecord,
  type ProfileSummary,
  type TradeBountyRecord,
  type TradeOfferRecord,
  type TradeOfferWithDetails,
  type TradeRoomMediaType,
  type TradeRoomMessageRecord,
  type TradeRoomOfferRecord,
  type TradeRoomRecord,
  type TradeRoomStage,
  type TradeRoomWithDetails,
} from '../types/database';
import {crewService} from './crewService';
import {notificationService} from './notificationService';
import {uploadService} from './uploadService';

function isMissingTableError(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (err.message ?? '').toLowerCase().includes('does not exist')
  );
}

function isMissingColumnError(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return err.code === '42703' || err.code === 'PGRST204';
}

function profileKey(id: string, provider: string): string {
  return `${id}:${provider}`;
}

export function buildCloudinaryAttachmentUrl(rawUrl: string): string {
  if (!isSafeHttpUrl(rawUrl)) return rawUrl;
  return buildAttachmentDownloadUrl(rawUrl);
}

const ALLOWED_TRADE_ROOM_MEDIA_TYPES = new Set<TradeRoomMediaType>([
  'audio',
  'video',
  'youtube',
  'youtube_music',
  'spotify',
  'tiktok',
  'link',
]);

const HISTORY_DELETE_STORAGE_KEY = 'aftloz_deleted_trade_history_v1';
let roomPresenceColumnsMissing = false;
let roomNameColumnMissing = false;
let disputeClearedColumnMissing = false;

export function normalizeTradeMediaType(raw: string | null | undefined): TradeRoomMediaType | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (ALLOWED_TRADE_ROOM_MEDIA_TYPES.has(cleaned as TradeRoomMediaType)) {
    return cleaned as TradeRoomMediaType;
  }
  return null;
}

function readLocalDeletedHistoryIds(userId: string, provider: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(`${HISTORY_DELETE_STORAGE_KEY}:${userId}:${provider}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function addLocalDeletedHistoryId(userId: string, provider: string, roomId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${HISTORY_DELETE_STORAGE_KEY}:${userId}:${provider}`;
    const existing = readLocalDeletedHistoryIds(userId, provider);
    existing.add(roomId);
    window.localStorage.setItem(key, JSON.stringify(Array.from(existing)));
  } catch {
    // Ignore storage quota errors
  }
}

export function isRoomDeletedForUser(
  room: TradeRoomRecord,
  userId: string,
  provider: AuthProviderType,
): boolean {
  const isOwner = room.owner_id === userId && room.owner_provider === provider;
  const isReq = room.requester_id === userId && room.requester_provider === provider;
  if (isOwner && room.deleted_by_owner) return true;
  if (isReq && room.deleted_by_requester) return true;
  return readLocalDeletedHistoryIds(userId, provider).has(room.id);
}

export async function downloadMediaFile(
  url: string,
  title: string,
  mediaType?: MediaType | TradeRoomMediaType | null,
): Promise<void> {
  if (!isSafeHttpUrl(url)) {
    throw new Error('Invalid download URL.');
  }

  const downloadUrl = buildCloudinaryAttachmentUrl(url);
  const safeBase =
    title
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'aftloz_demo';

  const extMatch = url
    .split('?')[0]
    .match(/\.(mp3|wav|m4a|aac|ogg|flac|opus|mp4|mov|webm|m4v)$/i);
  const defaultExt = mediaType === 'video' ? '.mp4' : '.mp3';
  const filename = `${safeBase}${extMatch ? extMatch[0].toLowerCase() : defaultExt}`;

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

export const downloadAudioFile = downloadMediaFile;

async function fetchProfilesAndTracksMaps(params: {
  userIds: string[];
  trackIds: Array<string | null | undefined>;
  bountyIds?: Array<string | null | undefined>;
}): Promise<{
  profileMap: Map<string, ProfileSummary>;
  trackMap: Map<
    string,
    {
      id: string;
      title: string;
      audio_url: string;
      media_type: MediaType;
      genre: string;
      duration_seconds: number | null;
    }
  >;
  bountyMap: Map<string, TradeBountyRecord>;
}> {
  const supabase = getSupabaseClient();
  const profileMap = new Map<string, ProfileSummary>();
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
  const bountyMap = new Map<string, TradeBountyRecord>();

  const uniqueUserIds = Array.from(new Set(params.userIds.filter(Boolean)));
  const uniqueTrackIds = Array.from(
    new Set(params.trackIds.filter((id): id is string => Boolean(id))),
  );
  const uniqueBountyIds = Array.from(
    new Set((params.bountyIds ?? []).filter((id): id is string => Boolean(id))),
  );

  const [profilesRes, tracksRes, bountiesRes, crewMap] = await Promise.all([
    uniqueUserIds.length > 0
      ? supabase
          .from('profiles')
          .select(
            'id, provider, username, display_name, avatar_url, is_owner, is_vip, successful_trades_count, discord_accent_color, crew_id',
          )
          .in('id', uniqueUserIds)
      : Promise.resolve({data: [], error: null}),
    uniqueTrackIds.length > 0
      ? supabase
          .from('tracks')
          .select('id, title, audio_url, media_type, genre, duration_seconds')
          .in('id', uniqueTrackIds)
      : Promise.resolve({data: [], error: null}),
    uniqueBountyIds.length > 0
      ? supabase.from('trade_bounties').select('*').in('id', uniqueBountyIds)
      : Promise.resolve({data: [], error: null}),
    crewService.fetchApprovedCrewsSummaryMap(),
  ]);

  let profilesData = profilesRes.data;
  if (profilesRes.error && isMissingColumnError(profilesRes.error) && uniqueUserIds.length > 0) {
    const fallback = await supabase
      .from('profiles')
      .select(
        'id, provider, username, display_name, avatar_url, is_owner, discord_accent_color, crew_id',
      )
      .in('id', uniqueUserIds);
    profilesData = fallback.data as typeof profilesData;
  }

  for (const p of (profilesData as Array<ProfileSummary & {crew_id?: string | null}> | null) ?? []) {
    const crew: CrewSummary | null = p.crew_id ? crewMap.get(p.crew_id) ?? null : null;
    profileMap.set(profileKey(p.id, p.provider ?? 'google'), {
      ...p,
      crew,
    });
  }

  for (const t of (tracksRes.data as Array<{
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

  for (const b of (bountiesRes.data as TradeBountyRecord[] | null) ?? []) {
    bountyMap.set(b.id, b);
  }

  return {profileMap, trackMap, bountyMap};
}

function buildFallbackProfile(id: string, provider: AuthProviderType): ProfileSummary {
  return {
    id,
    provider,
    username: null,
    display_name: null,
    avatar_url: null,
  };
}

export function resolveTradeRoomStage(room: TradeRoomRecord): TradeRoomStage {
  if (room.status === 'cancelled' || room.stage === 'cancelled') return 'cancelled';
  if (room.status === 'completed' || room.stage === 'revealed') return 'revealed';
  if (room.stage === 'verify') return 'verify';
  if (
    room.stage === 'vault' ||
    (room.requester_lock_in && room.owner_lock_in && Boolean(room.accepted_offer_id))
  ) {
    return 'vault';
  }
  return 'sampling';
}

function sealTradeRoomForViewer(
  room: TradeRoomRecord,
  viewerId?: string,
  viewerProvider?: AuthProviderType,
): TradeRoomRecord & {
  stage: TradeRoomStage;
  owner_vault_ready: boolean;
  requester_vault_ready: boolean;
} {
  const stage = resolveTradeRoomStage(room);
  const ownerReady = Boolean(room.owner_full_track_url?.trim());
  const requesterReady = Boolean(room.requester_full_track_url?.trim());
  const isRevealed = stage === 'revealed' || room.status === 'completed';
  const isVerify = stage === 'verify';

  const viewerIsOwner =
    Boolean(viewerId && viewerProvider) &&
    room.owner_id === viewerId &&
    room.owner_provider === viewerProvider;
  const viewerIsRequester =
    Boolean(viewerId && viewerProvider) &&
    room.requester_id === viewerId &&
    room.requester_provider === viewerProvider;
  const viewerIsParticipant = viewerIsOwner || viewerIsRequester;

  return {
    ...room,
    stage,
    owner_vault_ready: ownerReady,
    requester_vault_ready: requesterReady,
    owner_full_track_url:
      isRevealed || (isVerify && viewerIsParticipant) || viewerIsOwner
        ? (room.owner_full_track_url ?? null)
        : null,
    requester_full_track_url:
      isRevealed || (isVerify && viewerIsParticipant) || viewerIsRequester
        ? (room.requester_full_track_url ?? null)
        : null,
  };
}

export const tradeService = {
  async saveMediaVaultEntry(params: {
    ownerId: string;
    ownerProvider: AuthProviderType;
    entityType: MediaVaultEntityType;
    entityId: string;
    fullMediaUrl: string;
    cloudinaryPublicId?: string | null;
    mediaType: MediaType;
    durationSeconds?: number | null;
  }): Promise<void> {
    if (!isSafeHttpUrl(params.fullMediaUrl)) return;
    try {
      const supabase = getSupabaseClient();
      const {error} = await supabase.from('media_vault').upsert(
        {
          owner_id: params.ownerId,
          owner_provider: params.ownerProvider,
          entity_type: params.entityType,
          entity_id: params.entityId,
          full_media_url: params.fullMediaUrl,
          cloudinary_public_id: params.cloudinaryPublicId ?? null,
          media_type: params.mediaType,
          duration_seconds: params.durationSeconds ?? null,
        },
        {onConflict: 'entity_type,entity_id'},
      );
      if (error && !isMissingTableError(error)) {
        apiLogger.warn('MediaVault', 'Could not save vault entry', {
          message: error.message,
        });
      }
    } catch {
      // Non-fatal if migration 012 hasn't been applied yet
    }
  },

  async fetchOwnMediaVaultEntry(
    entityType: MediaVaultEntityType,
    entityId: string,
    ownerId: string,
    ownerProvider: AuthProviderType,
  ): Promise<MediaVaultRecord | null> {
    try {
      const supabase = getSupabaseClient();
      const {data, error} = await supabase
        .from('media_vault')
        .select('*')
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .eq('owner_id', ownerId)
        .eq('owner_provider', ownerProvider)
        .maybeSingle();
      if (error || !data) return null;
      return data as MediaVaultRecord;
    } catch {
      return null;
    }
  },
  async fetchTradeRoomTtlMinutes(): Promise<number> {
    try {
      const supabase = getSupabaseClient();
      const {data, error} = await supabase
        .from('site_settings')
        .select('trade_room_ttl_minutes')
        .eq('id', 'global')
        .maybeSingle();
      if (error || !data) return 15;
      const val = Number((data as {trade_room_ttl_minutes?: number}).trade_room_ttl_minutes);
      return [5, 15, 60, 1440].includes(val) ? val : 15;
    } catch {
      return 15;
    }
  },

  async updateTradeRoomTtlMinutes(minutes: 5 | 15 | 60 | 1440): Promise<number> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('site_settings')
      .upsert(
        {
          id: 'global',
          trade_room_ttl_minutes: minutes,
          updated_at: new Date().toISOString(),
        },
        {onConflict: 'id'},
      )
      .select('trade_room_ttl_minutes')
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor first.',
        );
      }
      throw new Error(error.message || 'Could not update trade room expiry timer.');
    }

    return Number((data as {trade_room_ttl_minutes?: number}).trade_room_ttl_minutes ?? minutes);
  },

  async purgeExpiredTradeRooms(): Promise<number> {
    // Trade room expiration timer is disabled; rooms stay open until completed or ended.
    return 0;
  },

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

    const offerIds = rows.map((r) => r.id);
    const [maps, roomsRes] = await Promise.all([
      fetchProfilesAndTracksMaps({
        userIds: rows.flatMap((r) => [r.sender_id, r.recipient_id]),
        trackIds: rows.map((r) => r.target_track_id),
        bountyIds: rows.map((r) => r.target_bounty_id),
      }),
      supabase
        .from('trade_rooms')
        .select('id, trade_offer_id')
        .in('trade_offer_id', offerIds),
    ]);

    const roomByOfferId = new Map<string, string>();
    if (!roomsRes.error && Array.isArray(roomsRes.data)) {
      for (const rm of roomsRes.data as Array<{id: string; trade_offer_id: string | null}>) {
        if (rm.trade_offer_id) {
          roomByOfferId.set(rm.trade_offer_id, rm.id);
        }
      }
    }

    return rows.map((row) => ({
      ...row,
      roomId: roomByOfferId.get(row.id) ?? null,
      senderProfile:
        maps.profileMap.get(profileKey(row.sender_id, row.sender_provider)) ??
        buildFallbackProfile(row.sender_id, row.sender_provider),
      recipientProfile:
        maps.profileMap.get(profileKey(row.recipient_id, row.recipient_provider)) ??
        buildFallbackProfile(row.recipient_id, row.recipient_provider),
      targetTrack: row.target_track_id
        ? maps.trackMap.get(row.target_track_id) ?? null
        : null,
      targetBounty: row.target_bounty_id
        ? maps.bountyMap.get(row.target_bounty_id) ?? null
        : null,
    }));
  },

  async fetchTradeRoomsForUser(
    userId: string,
    provider: AuthProviderType,
  ): Promise<TradeRoomWithDetails[]> {
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('trade_rooms')
      .select('*')
      .or(
        `and(requester_id.eq.${userId},requester_provider.eq.${provider}),and(owner_id.eq.${userId},owner_provider.eq.${provider})`,
      )
      .order('created_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error)) {
        return [];
      }
      throw new Error(error.message || 'Could not load trade rooms.');
    }

    const rooms = (data as TradeRoomRecord[] | null) ?? [];
    if (rooms.length === 0) return [];

    const roomIds = rooms.map((r) => r.id);
    const [maps, offersRes, messagesRes] = await Promise.all([
      fetchProfilesAndTracksMaps({
        userIds: rooms.flatMap((r) => [r.requester_id, r.owner_id]),
        trackIds: rooms.map((r) => r.target_track_id),
        bountyIds: rooms.map((r) => r.target_bounty_id),
      }),
      supabase
        .from('trade_room_offers')
        .select('*')
        .in('room_id', roomIds)
        .order('attempt_number', {ascending: true}),
      supabase
        .from('trade_room_messages')
        .select('*')
        .in('room_id', roomIds)
        .order('created_at', {ascending: true}),
    ]);

    const offersByRoom = new Map<string, TradeRoomOfferRecord[]>();
    for (const o of (offersRes.data as TradeRoomOfferRecord[] | null) ?? []) {
      const list = offersByRoom.get(o.room_id) ?? [];
      list.push(o);
      offersByRoom.set(o.room_id, list);
    }

    const messagesByRoom = new Map<string, TradeRoomMessageRecord[]>();
    for (const m of (messagesRes.data as TradeRoomMessageRecord[] | null) ?? []) {
      const list = messagesByRoom.get(m.room_id) ?? [];
      list.push({
        ...m,
        senderProfile:
          maps.profileMap.get(profileKey(m.sender_id, m.sender_provider)) ??
          buildFallbackProfile(m.sender_id, m.sender_provider),
      });
      messagesByRoom.set(m.room_id, list);
    }

    return rooms.map((room) => {
      const sealed = sealTradeRoomForViewer(room, userId, provider);
      return {
        ...sealed,
        requesterProfile:
          maps.profileMap.get(profileKey(room.requester_id, room.requester_provider)) ??
          buildFallbackProfile(room.requester_id, room.requester_provider),
        ownerProfile:
          maps.profileMap.get(profileKey(room.owner_id, room.owner_provider)) ??
          buildFallbackProfile(room.owner_id, room.owner_provider),
        targetTrack: room.target_track_id
          ? maps.trackMap.get(room.target_track_id) ?? null
          : null,
        targetBounty: room.target_bounty_id
          ? maps.bountyMap.get(room.target_bounty_id) ?? null
          : null,
        offers: offersByRoom.get(room.id) ?? [],
        messages: messagesByRoom.get(room.id) ?? [],
      };
    });
  },

  async fetchTradeRoomById(
    roomId: string,
    viewerId?: string,
    viewerProvider?: AuthProviderType,
  ): Promise<TradeRoomWithDetails | null> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_rooms')
      .select('*')
      .eq('id', roomId)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) return null;
      throw new Error(error.message || 'Could not load trade room.');
    }

    const room = data as TradeRoomRecord | null;
    if (!room) return null;

    const [maps, offersRes, messagesRes] = await Promise.all([
      fetchProfilesAndTracksMaps({
        userIds: [room.requester_id, room.owner_id],
        trackIds: [room.target_track_id],
        bountyIds: [room.target_bounty_id],
      }),
      supabase
        .from('trade_room_offers')
        .select('*')
        .eq('room_id', room.id)
        .order('attempt_number', {ascending: true}),
      supabase
        .from('trade_room_messages')
        .select('*')
        .eq('room_id', room.id)
        .order('created_at', {ascending: true}),
    ]);

    const messages: TradeRoomMessageRecord[] = (
      (messagesRes.data as TradeRoomMessageRecord[] | null) ?? []
    ).map((m) => ({
      ...m,
      senderProfile:
        maps.profileMap.get(profileKey(m.sender_id, m.sender_provider)) ??
        buildFallbackProfile(m.sender_id, m.sender_provider),
    }));

    const sealed = sealTradeRoomForViewer(room, viewerId, viewerProvider);

    return {
      ...sealed,
      requesterProfile:
        maps.profileMap.get(profileKey(room.requester_id, room.requester_provider)) ??
        buildFallbackProfile(room.requester_id, room.requester_provider),
      ownerProfile:
        maps.profileMap.get(profileKey(room.owner_id, room.owner_provider)) ??
        buildFallbackProfile(room.owner_id, room.owner_provider),
      targetTrack: room.target_track_id
        ? maps.trackMap.get(room.target_track_id) ?? null
        : null,
      targetBounty: room.target_bounty_id
        ? maps.bountyMap.get(room.target_bounty_id) ?? null
        : null,
      offers: (offersRes.data as TradeRoomOfferRecord[] | null) ?? [],
      messages,
    };
  },

  async createTradeOffer(params: {
    senderId: string;
    senderProvider: AuthProviderType;
    recipientId: string;
    recipientProvider: AuthProviderType;
    targetTrackId: string | null;
    targetBountyId?: string | null;
    targetTrackTitle: string;
    targetMediaType?: MediaType;
    offeredTrackId?: string | null;
    offeredAudioUrl?: string | null;
    offeredDurationSeconds?: number | null;
    fullMediaUrl?: string | null;
    fullCloudinaryPublicId?: string | null;
    fullDurationSeconds?: number | null;
    offeredTitle?: string | null;
    offeredMediaType?: TradeRoomMediaType | string | null;
    message?: string | null;
    isOwnerActor?: boolean;
  }): Promise<TradeOfferRecord> {
    if (
      params.senderId === params.recipientId &&
      params.senderProvider === params.recipientProvider
    ) {
      throw new Error('You cannot send a trade request to yourself.');
    }

    if (normalizeTradeMediaType(params.offeredMediaType) === 'spotify') {
      throw new Error('Spotify links cannot be offered in trades. Pick Audio, Video, YouTube, or TikTok.');
    }

    const hasMediaUrl = Boolean(params.offeredAudioUrl && isSafeHttpUrl(params.offeredAudioUrl));
    const validated = tradeOfferSchema.parse({
      offeredTitle: params.offeredTitle ?? '',
      message: params.message ?? '',
    });

    const finalOfferedTitle =
      validated.offeredTitle ||
      (hasMediaUrl
        ? 'Demo Offer'
        : params.targetTrackTitle
          ? `Trade for ${params.targetTrackTitle}`.slice(0, 120)
          : 'Direct Trade Request');

    const supabase = getSupabaseClient();
    const insertPayload: Record<string, unknown> = {
      sender_id: params.senderId,
      sender_provider: params.senderProvider,
      recipient_id: params.recipientId,
      recipient_provider: params.recipientProvider,
      target_track_id: params.targetTrackId ?? null,
      target_bounty_id: params.targetBountyId ?? null,
      offered_track_id: params.offeredTrackId ?? null,
      offered_audio_url: hasMediaUrl ? params.offeredAudioUrl : null,
      offered_title: finalOfferedTitle,
      offered_media_type: normalizeTradeMediaType(params.offeredMediaType),
      duration_seconds: params.offeredDurationSeconds ?? null,
      message: validated.message,
      status: 'pending',
    };

    let {data, error} = await supabase
      .from('trade_offers')
      .insert(insertPayload)
      .select()
      .single();

    if (error && isMissingColumnError(error)) {
      if (!params.targetTrackId) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to enable Want List trades.',
        );
      }
      const legacyPayload = {...insertPayload};
      delete legacyPayload.duration_seconds;
      delete legacyPayload.offered_media_type;
      delete legacyPayload.target_bounty_id;
      const retry = await supabase
        .from('trade_offers')
        .insert(legacyPayload)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to enable Trades.',
        );
      }
      throw new Error(error.message || 'Could not send trade request.');
    }

    const record = data as TradeOfferRecord;

    let resolvedFullUrl =
      params.fullMediaUrl && isSafeHttpUrl(params.fullMediaUrl) ? params.fullMediaUrl : null;
    let resolvedFullPublicId = params.fullCloudinaryPublicId ?? null;
    let resolvedFullDur = params.fullDurationSeconds ?? null;

    if (!resolvedFullUrl && params.offeredTrackId) {
      const trackVault = await this.fetchOwnMediaVaultEntry(
        'track',
        params.offeredTrackId,
        params.senderId,
        params.senderProvider,
      );
      if (trackVault) {
        resolvedFullUrl = trackVault.full_media_url;
        resolvedFullPublicId = trackVault.cloudinary_public_id ?? null;
        resolvedFullDur = trackVault.duration_seconds ?? null;
      }
    }

    const safeNotificationMediaType: MediaType = (() => {
      const normalized = normalizeTradeMediaType(params.offeredMediaType);
      if (normalized === 'youtube_music') return 'youtube';
      return normalized && normalized !== 'link' ? normalized : 'audio';
    })();

    if (resolvedFullUrl) {
      await this.saveMediaVaultEntry({
        ownerId: params.senderId,
        ownerProvider: params.senderProvider,
        entityType: 'trade_offer',
        entityId: record.id,
        fullMediaUrl: resolvedFullUrl,
        cloudinaryPublicId: resolvedFullPublicId,
        mediaType: safeNotificationMediaType,
        durationSeconds: resolvedFullDur,
      });
    }

    await notificationService.createNotification({
      recipientId: params.recipientId,
      recipientProvider: params.recipientProvider,
      actorId: params.senderId,
      actorProvider: params.senderProvider,
      type: 'trade_offer',
      trackId: params.targetTrackId ?? null,
      isOwnerActor: params.isOwnerActor,
      dedupKey: `trade_offer:${params.targetTrackId ?? params.targetBountyId ?? 'trade'}:${params.senderId}:${params.senderProvider}`,
      metadata: {
        tradeOfferId: record.id,
        trackTitle: params.targetTrackTitle,
        mediaType: params.targetMediaType ?? 'audio',
        offeredTitle: hasMediaUrl ? finalOfferedTitle : undefined,
        offeredAudioUrl: hasMediaUrl ? (params.offeredAudioUrl ?? undefined) : undefined,
        offeredMediaType: hasMediaUrl ? safeNotificationMediaType : undefined,
        offeredDurationSeconds: hasMediaUrl ? (params.offeredDurationSeconds ?? null) : undefined,
        preview:
          validated.message ??
          (hasMediaUrl
            ? `Offered "${finalOfferedTitle}"`
            : `Wants to trade for "${params.targetTrackTitle}"`),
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
  }): Promise<{offer: TradeOfferRecord; roomId: string | null}> {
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
      throw new Error(error.message || 'Could not update trade request.');
    }

    let roomId: string | null = null;

    if (params.status === 'accepted') {
      const {data: existingRoom} = await supabase
        .from('trade_rooms')
        .select('id')
        .eq('trade_offer_id', params.offer.id)
        .maybeSingle();

      if (existingRoom?.id) {
        roomId = existingRoom.id;
      } else {
        let {data: newRoom, error: roomErr} = await supabase
          .from('trade_rooms')
          .insert({
            trade_offer_id: params.offer.id,
            target_track_id: params.offer.target_track_id ?? null,
            target_bounty_id: params.offer.target_bounty_id ?? null,
            requester_id: params.offer.sender_id,
            requester_provider: params.offer.sender_provider,
            owner_id: params.offer.recipient_id,
            owner_provider: params.offer.recipient_provider,
            status: 'active',
          })
          .select('id')
          .single();

        if (roomErr && isMissingColumnError(roomErr) && params.offer.target_track_id) {
          const retry = await supabase
            .from('trade_rooms')
            .insert({
              trade_offer_id: params.offer.id,
              target_track_id: params.offer.target_track_id,
              requester_id: params.offer.sender_id,
              requester_provider: params.offer.sender_provider,
              owner_id: params.offer.recipient_id,
              owner_provider: params.offer.recipient_provider,
              status: 'active',
            })
            .select('id')
            .single();
          newRoom = retry.data;
          roomErr = retry.error;
        }

        if (roomErr) {
          if (isMissingTableError(roomErr)) {
            throw new Error(
              'Run supabase/schema.sql in Supabase SQL Editor to open Trade Rooms.',
            );
          }
          throw new Error(roomErr.message || 'Could not create trade room.');
        }

        roomId = (newRoom as {id: string}).id;

        if (params.offer.offered_audio_url && isSafeHttpUrl(params.offer.offered_audio_url)) {
          const {data: existingRoomOffers} = await supabase
            .from('trade_room_offers')
            .select('id')
            .eq('room_id', roomId)
            .limit(1);

          if (!existingRoomOffers || existingRoomOffers.length === 0) {
            let {data: insertedRoomOffer, error: offerCopyErr} = await supabase
              .from('trade_room_offers')
              .insert({
                room_id: roomId,
                sender_id: params.offer.sender_id,
                sender_provider: params.offer.sender_provider,
                attempt_number: 1,
                title: params.offer.offered_title || 'Initial Offer',
                media_url: params.offer.offered_audio_url,
                media_type: normalizeTradeMediaType(params.offer.offered_media_type) ?? 'audio',
                duration_seconds: params.offer.duration_seconds ?? null,
                status: 'pending',
              })
              .select('id')
              .single();

            if (offerCopyErr && isMissingColumnError(offerCopyErr)) {
              const retryCopy = await supabase
                .from('trade_room_offers')
                .insert({
                  room_id: roomId,
                  sender_id: params.offer.sender_id,
                  sender_provider: params.offer.sender_provider,
                  attempt_number: 1,
                  title: params.offer.offered_title || 'Initial Offer',
                  media_url: params.offer.offered_audio_url,
                  media_type: normalizeTradeMediaType(params.offer.offered_media_type) ?? 'audio',
                  status: 'pending',
                })
                .select('id')
                .single();
              insertedRoomOffer = retryCopy.data;
              offerCopyErr = retryCopy.error;
            }

            if (offerCopyErr) {
              apiLogger.error('Trades', 'Failed to copy initial offer into trade room', offerCopyErr, {
                roomId,
                tradeOfferId: params.offer.id,
              });
            }

            if (insertedRoomOffer?.id) {
              const {error: vaultCopyErr} = await supabase.rpc(
                'copy_trade_offer_vault_to_room_offer',
                {
                  p_trade_offer_id: params.offer.id,
                  p_room_offer_id: insertedRoomOffer.id,
                },
              );
              if (vaultCopyErr) {
                apiLogger.warn('Trades', 'Optional vault copy skipped for room offer', {
                  roomId,
                  message: vaultCopyErr.message,
                });
              }
            }
          }
        }
      }
    }

    const fallbackTargetTitle =
      params.offer.targetTrack?.title ??
      params.offer.targetBounty?.offering_title ??
      params.offer.targetBounty?.looking_for ??
      'demo';

    await notificationService.createNotification({
      recipientId: params.offer.sender_id,
      recipientProvider: params.offer.sender_provider,
      actorId: params.responderId,
      actorProvider: params.responderProvider,
      type: params.status === 'accepted' ? 'trade_accepted' : 'trade_declined',
      trackId: params.offer.target_track_id ?? null,
      isOwnerActor: params.isOwnerActor,
      dedupKey: `${params.status === 'accepted' ? 'trade_accepted_room' : 'trade_declined'}:${params.offer.id}`,
      metadata: {
        tradeOfferId: params.offer.id,
        tradeRoomId: roomId ?? undefined,
        trackTitle: fallbackTargetTitle,
        mediaType:
          params.offer.targetTrack?.media_type ??
          params.offer.targetBounty?.offering_media_type ??
          'audio',
        offeredTitle: params.offer.offered_title,
        status: params.status === 'accepted' ? 'approved' : 'rejected',
        preview:
          params.status === 'accepted'
            ? `Accepted your trade request for "${fallbackTargetTitle}" and opened the room!`
            : `Declined your trade request for "${fallbackTargetTitle}".`,
      },
    });

    return {
      offer: data as TradeOfferRecord,
      roomId,
    };
  },

  async submitRoomOffer(params: {
    roomId: string;
    senderId: string;
    senderProvider: AuthProviderType;
    ownerId: string;
    ownerProvider: AuthProviderType;
    targetTrackId: string | null;
    targetTrackTitle: string;
    title: string;
    mediaUrl: string;
    cloudinaryPublicId?: string | null;
    fullMediaUrl?: string | null;
    fullCloudinaryPublicId?: string | null;
    fullDurationSeconds?: number | null;
    mediaType: MediaType;
    durationSeconds?: number | null;
    isOwnerActor?: boolean;
  }): Promise<TradeRoomOfferRecord> {
    if (!isSafeHttpUrl(params.mediaUrl)) {
      throw new Error('Upload a valid audio, video, YouTube, or TikTok demo first.');
    }
    if (normalizeTradeMediaType(params.mediaType) === 'spotify') {
      throw new Error('Spotify links cannot be used in trades.');
    }

    const validated = tradeRoomOfferSchema.parse({title: params.title});
    const supabase = getSupabaseClient();

    let {data, error} = await supabase
      .from('trade_room_offers')
      .insert({
        room_id: params.roomId,
        sender_id: params.senderId,
        sender_provider: params.senderProvider,
        attempt_number: 1, // Trigger overwrites atomically with attempts_used + 1
        title: validated.title,
        media_url: params.mediaUrl,
        cloudinary_public_id: params.cloudinaryPublicId ?? null,
        media_type: params.mediaType,
        duration_seconds: params.durationSeconds ?? null,
        status: 'pending',
      })
      .select()
      .single();

    if (
      error &&
      (error.code === '23514' ||
        (error.message ?? '').toLowerCase().includes('trade_room_offers_media_type_check'))
    ) {
      const retry = await supabase
        .from('trade_room_offers')
        .insert({
          room_id: params.roomId,
          sender_id: params.senderId,
          sender_provider: params.senderProvider,
          attempt_number: 1,
          title: validated.title,
          media_url: params.mediaUrl,
          cloudinary_public_id: params.cloudinaryPublicId ?? null,
          media_type: 'audio',
          duration_seconds: params.durationSeconds ?? null,
          status: 'pending',
        })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(error.message || 'Could not submit trade offer.');
    }

    const createdOffer = data as TradeRoomOfferRecord;

    if (params.fullMediaUrl && isSafeHttpUrl(params.fullMediaUrl)) {
      await this.saveMediaVaultEntry({
        ownerId: params.senderId,
        ownerProvider: params.senderProvider,
        entityType: 'trade_room_offer',
        entityId: createdOffer.id,
        fullMediaUrl: params.fullMediaUrl,
        cloudinaryPublicId: params.fullCloudinaryPublicId ?? null,
        mediaType: params.mediaType,
        durationSeconds: params.fullDurationSeconds ?? null,
      });
    }

    await notificationService.createNotification({
      recipientId: params.ownerId,
      recipientProvider: params.ownerProvider,
      actorId: params.senderId,
      actorProvider: params.senderProvider,
      type: 'trade_duel_offer',
      trackId: params.targetTrackId ?? null,
      isOwnerActor: params.isOwnerActor,
      dedupKey: `trade_duel_offer:${params.roomId}:${params.senderId}`,
      metadata: {
        tradeRoomId: params.roomId,
        trackTitle: params.targetTrackTitle,
        offeredTitle: validated.title,
        offeredAudioUrl: params.mediaUrl,
        offeredMediaType: params.mediaType,
        offeredDurationSeconds: params.durationSeconds ?? null,
        mediaType: params.mediaType,
      },
    });

    return createdOffer;
  },

  async reviewRoomOffer(params: {
    roomId: string;
    offerId: string;
    decision: 'accepted' | 'rejected';
    reviewerId: string;
    reviewerProvider: AuthProviderType;
    requesterId: string;
    requesterProvider: AuthProviderType;
    targetTrackId: string | null;
    targetTrackTitle: string;
    offerTitle: string;
    isOwnerActor?: boolean;
  }): Promise<TradeRoomOfferRecord> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_room_offers')
      .update({status: params.decision})
      .eq('id', params.offerId)
      .eq('room_id', params.roomId)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not review trade offer.');
    }

    await notificationService.createNotification({
      recipientId: params.requesterId,
      recipientProvider: params.requesterProvider,
      actorId: params.reviewerId,
      actorProvider: params.reviewerProvider,
      type: params.decision === 'accepted' ? 'trade_accepted' : 'trade_declined',
      trackId: params.targetTrackId ?? null,
      isOwnerActor: params.isOwnerActor,
      metadata: {
        tradeRoomId: params.roomId,
        trackTitle: params.targetTrackTitle,
        offeredTitle: params.offerTitle,
        status: params.decision === 'accepted' ? 'approved' : 'rejected',
      },
    });

    return data as TradeRoomOfferRecord;
  },

  async toggleRoomLockIn(params: {
    room: TradeRoomWithDetails;
    userId: string;
    provider: AuthProviderType;
    lockIn: boolean;
    isOwnerActor?: boolean;
  }): Promise<TradeRoomRecord> {
    const isRequester =
      params.room.requester_id === params.userId &&
      params.room.requester_provider === params.provider;
    const isOwner =
      params.room.owner_id === params.userId &&
      params.room.owner_provider === params.provider;

    if (!isRequester && !isOwner) {
      throw new Error('You are not a participant in this trade.');
    }

    if (params.lockIn && !params.room.accepted_offer_id) {
      throw new Error('Post Owner must accept an offer before locking in.');
    }

    const patch: Record<string, unknown> = isRequester
      ? {requester_lock_in: params.lockIn, requester_cancel: false}
      : {owner_lock_in: params.lockIn, owner_cancel: false};

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_rooms')
      .update(patch)
      .eq('id', params.room.id)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not update demo approval state.');
    }

    const updated = data as TradeRoomRecord;
    if (updated.status === 'completed' || updated.stage === 'revealed') {
      const otherId = isRequester ? params.room.owner_id : params.room.requester_id;
      const otherProvider = isRequester
        ? params.room.owner_provider
        : params.room.requester_provider;

      await notificationService.createNotification({
        recipientId: otherId,
        recipientProvider: otherProvider,
        actorId: params.userId,
        actorProvider: params.provider,
        type: 'trade_duel_completed',
        trackId: params.room.target_track_id ?? null,
        isOwnerActor: params.isOwnerActor,
        dedupKey: `trade_duel_completed:${params.room.id}:${otherId}`,
        metadata: {
          tradeRoomId: params.room.id,
          trackTitle:
            params.room.targetTrack?.title ??
            params.room.targetBounty?.offering_title ??
            params.room.targetBounty?.looking_for ??
            'demo',
        },
      });
    }

    return updated;
  },

  async uploadRoomVaultTrack(params: {
    room: TradeRoomWithDetails;
    userId: string;
    provider: AuthProviderType;
    file: File;
    mediaType: MediaType;
    title: string;
    durationSeconds: number;
    onProgress?: (percent: number) => void;
  }): Promise<TradeRoomRecord> {
    const isRequester =
      params.room.requester_id === params.userId &&
      params.room.requester_provider === params.provider;
    const isOwner =
      params.room.owner_id === params.userId &&
      params.room.owner_provider === params.provider;

    if (!isRequester && !isOwner) {
      throw new Error('You are not a participant in this trade.');
    }

    const currentStage = resolveTradeRoomStage(params.room);
    if (currentStage !== 'vault') {
      throw new Error('This trade is not currently in Step 2 (Full-Track Vault).');
    }

    const cleanDuration = Math.round(params.durationSeconds * 10) / 10;
    if (!Number.isFinite(cleanDuration) || cleanDuration <= 0) {
      throw new Error('Could not detect a valid duration for this file.');
    }

    const acceptedOffer =
      params.room.offers.find((o) => o.id === params.room.accepted_offer_id) ??
      params.room.offers.find((o) => o.status === 'accepted') ??
      null;

    const isDirectTradeOwnerNoDemo =
      isOwner &&
      !params.room.target_track_id &&
      !params.room.targetTrack &&
      !params.room.target_bounty_id;

    const sampleDuration = isOwner
      ? isDirectTradeOwnerNoDemo
        ? 0
        : Number(
            params.room.owner_sample_duration_seconds ??
              params.room.targetTrack?.duration_seconds ??
              0,
          )
      : Number(
          params.room.requester_sample_duration_seconds ??
            acceptedOffer?.duration_seconds ??
            0,
        );

    if (sampleDuration > 0 && cleanDuration <= sampleDuration) {
      throw new Error(
        `Full track (${cleanDuration.toFixed(1)}s) must be strictly longer than your Step 1 demo (${sampleDuration.toFixed(1)}s).`,
      );
    }

    const cleanTitle =
      params.title.trim().slice(0, 120) ||
      (isOwner ? 'Owner Full Track' : 'Partner Full Track');

    const signed = await uploadService.fetchSignedUploadPayload();
    const uploaded = await uploadService.uploadMediaToCloudinary(
      params.file,
      signed,
      params.onProgress,
    );

    const normalizedMediaType = normalizeTradeMediaType(params.mediaType) ?? 'audio';
    const supabase = getSupabaseClient();
    const patch: Record<string, unknown> = isOwner
      ? {
          owner_full_track_url: uploaded.secure_url,
          owner_full_title: cleanTitle,
          owner_full_media_type: normalizedMediaType,
          owner_vault_duration_seconds: cleanDuration,
        }
      : {
          requester_full_track_url: uploaded.secure_url,
          requester_full_title: cleanTitle,
          requester_full_media_type: normalizedMediaType,
          requester_vault_duration_seconds: cleanDuration,
        };

    const {data, error} = await supabase
      .from('trade_rooms')
      .update(patch)
      .eq('id', params.room.id)
      .select()
      .single();

    if (error) {
      if (isMissingColumnError(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to enable Step 2 Full-Track Vault uploads.',
        );
      }
      throw new Error(error.message || 'Could not upload full track to Vault.');
    }

    return data as TradeRoomRecord;
  },

  async confirmVerifyVaultTrack(params: {
    room: TradeRoomWithDetails;
    userId: string;
    provider: AuthProviderType;
    confirm: boolean;
    isOwnerActor?: boolean;
  }): Promise<TradeRoomRecord> {
    const isRequester =
      params.room.requester_id === params.userId &&
      params.room.requester_provider === params.provider;
    const isOwner =
      params.room.owner_id === params.userId &&
      params.room.owner_provider === params.provider;

    if (!isRequester && !isOwner) {
      throw new Error('You are not a participant in this trade.');
    }

    if (resolveTradeRoomStage(params.room) !== 'verify') {
      throw new Error('Verify Vault confirmation is only available in Step 3.');
    }

    if (params.room.disputed_by_id || params.room.verify_reported_by) {
      throw new Error(
        'Downloads and lock-in are paused while a Fake Track Dispute is under Owner review.',
      );
    }

    const patch: Record<string, unknown> = isOwner
      ? {owner_verify_confirm: params.confirm}
      : {requester_verify_confirm: params.confirm};

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_rooms')
      .update(patch)
      .eq('id', params.room.id)
      .select()
      .single();

    if (error) {
      if (isMissingColumnError(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to confirm Verify Vault.',
        );
      }
      throw new Error(error.message || 'Could not confirm full track verification.');
    }

    const updated = data as TradeRoomRecord;
    if (updated.status === 'completed' || updated.stage === 'revealed') {
      const otherId = isRequester ? params.room.owner_id : params.room.requester_id;
      const otherProvider = isRequester
        ? params.room.owner_provider
        : params.room.requester_provider;

      await notificationService.createNotification({
        recipientId: otherId,
        recipientProvider: otherProvider,
        actorId: params.userId,
        actorProvider: params.provider,
        type: 'trade_duel_completed',
        trackId: params.room.target_track_id ?? null,
        isOwnerActor: params.isOwnerActor,
        dedupKey: `trade_duel_completed:${params.room.id}:${otherId}`,
        metadata: {
          tradeRoomId: params.room.id,
          trackTitle:
            params.room.targetTrack?.title ??
            params.room.targetBounty?.offering_title ??
            params.room.targetBounty?.looking_for ??
            'demo',
        },
      });
    }

    return updated;
  },

  async reportFakeVerifyVaultTrack(params: {
    room: TradeRoomWithDetails;
    userId: string;
    provider: AuthProviderType;
    reason?: string | null;
    isOwnerActor?: boolean;
  }): Promise<TradeRoomRecord> {
    const isRequester =
      params.room.requester_id === params.userId &&
      params.room.requester_provider === params.provider;
    const isOwner =
      params.room.owner_id === params.userId &&
      params.room.owner_provider === params.provider;

    if (!isRequester && !isOwner) {
      throw new Error('Only trade participants can report this trade.');
    }

    const cleanReason =
      params.reason?.trim().slice(0, 500) ||
      'Flagged as mismatched or fake during Verify Vault.';

    if (cleanReason.length < 3) {
      throw new Error('Please explain why you are reporting this track (at least 3 characters).');
    }

    const supabase = getSupabaseClient();
    let updated: TradeRoomRecord | null = null;

    const {data: rpcData, error: rpcError} = await supabase.rpc('report_trade_fake', {
      p_room_id: params.room.id,
      p_provider: params.provider,
      p_reason: cleanReason,
    });

    if (rpcError) {
      const msg = (rpcError.message ?? '').toLowerCase();
      const missingRpc =
        rpcError.code === '42883' ||
        rpcError.code === 'PGRST202' ||
        msg.includes('could not find the function');

      if (!missingRpc) {
        throw new Error(rpcError.message || 'Could not submit fake track report.');
      }

      const isInitialDispute = !params.room.disputed_by_id;
      const fallbackPatch = isInitialDispute
        ? {
            disputed_by_id: params.userId,
            disputed_by_provider: params.provider,
            dispute_reason: cleanReason,
            disputed_at: new Date().toISOString(),
            verify_reported_by: params.userId,
            verify_report_reason: cleanReason,
            owner_verify_confirm: false,
            requester_verify_confirm: false,
          }
        : {
            counter_disputed_by_id: params.userId,
            counter_disputed_by_provider: params.provider,
            counter_dispute_reason: cleanReason,
            counter_disputed_at: new Date().toISOString(),
            owner_verify_confirm: false,
            requester_verify_confirm: false,
          };

      const retry = await supabase
        .from('trade_rooms')
        .update(fallbackPatch)
        .eq('id', params.room.id)
        .select()
        .single();

      if (retry.error) {
        if (isMissingColumnError(retry.error)) {
          throw new Error(
            'Run supabase/schema.sql in Supabase SQL Editor to enable fake report disputes.',
          );
        }
        throw new Error(retry.error.message || 'Could not submit fake track report.');
      }
      updated = retry.data as TradeRoomRecord;
    } else {
      updated = rpcData as TradeRoomRecord;
    }

    const trackTitle =
      params.room.targetTrack?.title ??
      params.room.targetBounty?.offering_title ??
      params.room.targetBounty?.looking_for ??
      'Trade Vault';

    const partnerId = isRequester ? params.room.owner_id : params.room.requester_id;
    const partnerProvider = isRequester
      ? params.room.owner_provider
      : params.room.requester_provider;

    // 1) Notify trade partner (shows in partner's user Notifications & opens Trade Room)
    await notificationService.createNotification({
      recipientId: partnerId,
      recipientProvider: partnerProvider,
      actorId: params.userId,
      actorProvider: params.provider,
      type: 'trade_fake_report',
      trackId: params.room.target_track_id ?? null,
      isOwnerActor: params.isOwnerActor,
      dedupKey: `trade_fake_report:partner:${params.room.id}:${params.userId}:${partnerId}`,
      metadata: {
        tradeRoomId: params.room.id,
        trackTitle,
        preview: cleanReason,
        ownerAlert: false,
      },
    });

    // 2) Notify ALL site Owners (routes to Owner Hub Alerts + pending badge)
    try {
      const {data: ownerRows} = await supabase
        .from('profiles')
        .select('id, provider')
        .eq('is_owner', true);

      for (const owner of (ownerRows as Array<{id: string; provider?: string}> | null) ?? []) {
        const ownerProv = (owner.provider ?? 'google') as AuthProviderType;
        await notificationService.createNotification({
          recipientId: owner.id,
          recipientProvider: ownerProv,
          actorId: params.userId,
          actorProvider: params.provider,
          type: 'trade_fake_report',
          trackId: params.room.target_track_id ?? null,
          isOwnerActor: params.isOwnerActor,
          dedupKey: `trade_fake_report:owner:${params.room.id}:${params.userId}:${owner.id}:${ownerProv}`,
          metadata: {
            tradeRoomId: params.room.id,
            trackTitle,
            preview: cleanReason,
            ownerAlert: true,
          },
        });
      }
    } catch {
      // Non-fatal; Owner Hub Trade Disputes queue also queries live disputed rooms directly
    }

    return updated;
  },

  async fetchDisputedTradeRoomsForOwner(): Promise<TradeRoomWithDetails[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_rooms')
      .select('*')
      .eq('status', 'active')
      .or('disputed_by_id.not.is.null,verify_reported_by.not.is.null')
      .order('created_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error) || isMissingColumnError(error)) return [];
      throw new Error(error.message || 'Could not load trade disputes.');
    }

    const rooms = (data as TradeRoomRecord[] | null) ?? [];
    if (rooms.length === 0) return [];

    const roomIds = rooms.map((r) => r.id);
    const [maps, offersRes, msgsRes] = await Promise.all([
      fetchProfilesAndTracksMaps({
        userIds: rooms.flatMap((r) => [r.requester_id, r.owner_id]),
        trackIds: rooms.map((r) => r.target_track_id),
        bountyIds: rooms.map((r) => r.target_bounty_id),
      }),
      supabase
        .from('trade_room_offers')
        .select('*')
        .in('room_id', roomIds)
        .order('attempt_number', {ascending: true}),
      supabase
        .from('trade_room_messages')
        .select('*')
        .in('room_id', roomIds)
        .order('created_at', {ascending: true}),
    ]);

    const offersByRoom = new Map<string, TradeRoomOfferRecord[]>();
    for (const o of (offersRes.data as TradeRoomOfferRecord[] | null) ?? []) {
      const list = offersByRoom.get(o.room_id) ?? [];
      list.push(o);
      offersByRoom.set(o.room_id, list);
    }

    const messagesByRoom = new Map<string, TradeRoomMessageRecord[]>();
    for (const m of (msgsRes.data as TradeRoomMessageRecord[] | null) ?? []) {
      const list = messagesByRoom.get(m.room_id) ?? [];
      list.push({
        ...m,
        senderProfile:
          maps.profileMap.get(profileKey(m.sender_id, m.sender_provider)) ??
          buildFallbackProfile(m.sender_id, m.sender_provider),
      });
      messagesByRoom.set(m.room_id, list);
    }

    return rooms.map((room) => ({
      ...room,
      stage: resolveTradeRoomStage(room),
      owner_vault_ready: Boolean(room.owner_full_track_url),
      requester_vault_ready: Boolean(room.requester_full_track_url),
      requesterProfile:
        maps.profileMap.get(profileKey(room.requester_id, room.requester_provider)) ??
        buildFallbackProfile(room.requester_id, room.requester_provider),
      ownerProfile:
        maps.profileMap.get(profileKey(room.owner_id, room.owner_provider)) ??
        buildFallbackProfile(room.owner_id, room.owner_provider),
      targetTrack: room.target_track_id
        ? maps.trackMap.get(room.target_track_id) ?? null
        : null,
      targetBounty: room.target_bounty_id
        ? maps.bountyMap.get(room.target_bounty_id) ?? null
        : null,
      offers: offersByRoom.get(room.id) ?? [],
      messages: messagesByRoom.get(room.id) ?? [],
    }));
  },

  async ownerResolveTradeDispute(params: {
    room: TradeRoomWithDetails;
    action: 'cancel_refund' | 'clear_dispute' | 'flag_scammer';
    actorId: string;
    actorProvider: AuthProviderType;
  }): Promise<TradeRoomRecord> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase.rpc('owner_resolve_trade_dispute', {
      p_room_id: params.room.id,
      p_action: params.action,
    });

    if (error) {
      const msg = (error.message ?? '').toLowerCase();
      if (
        error.code === '42883' ||
        error.code === 'PGRST202' ||
        msg.includes('could not find the function')
      ) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to resolve disputes.',
        );
      }
      throw new Error(error.message || 'Could not resolve trade dispute.');
    }

    if (params.action === 'clear_dispute') {
      if (!disputeClearedColumnMissing) {
        const {error: clearedErr} = await supabase
          .from('trade_rooms')
          .update({dispute_cleared_at: new Date().toISOString()})
          .eq('id', params.room.id);
        if (clearedErr && isMissingColumnError(clearedErr)) {
          disputeClearedColumnMissing = true;
        }
      }
      try {
        await supabase.from('trade_room_messages').insert({
          room_id: params.room.id,
          sender_id: params.actorId,
          sender_provider: params.actorProvider,
          body: 'Reviewed by Aftloz Admin — Trade cleared & resumed.',
        });
      } catch {
        // Non-fatal fallback notice
      }
    }

    const trackTitle =
      params.room.targetTrack?.title ??
      params.room.targetBounty?.offering_title ??
      params.room.targetBounty?.looking_for ??
      'Trade Vault';

    const preview =
      params.action === 'flag_scammer'
        ? 'Owner flagged a scammer, cancelled the trade, and locked downloads.'
        : params.action === 'cancel_refund'
          ? 'Owner cancelled the disputed trade and locked downloads.'
          : 'Reviewed by Aftloz Admin — Trade cleared & resumed.';

    const participants = [
      {id: params.room.owner_id, prov: params.room.owner_provider},
      {id: params.room.requester_id, prov: params.room.requester_provider},
    ];

    for (const p of participants) {
      await notificationService.createNotification({
        recipientId: p.id,
        recipientProvider: p.prov,
        actorId: params.actorId,
        actorProvider: params.actorProvider,
        type: 'trade_fake_report',
        trackId: params.room.target_track_id ?? null,
        isOwnerActor: true,
        metadata: {
          tradeRoomId: params.room.id,
          trackTitle,
          preview,
          ownerAlert: false,
        },
      });
    }

    return data as TradeRoomRecord;
  },

  async updateRoomName(params: {
    roomId: string;
    roomName: string;
  }): Promise<string | null> {
    const cleaned = params.roomName.trim().slice(0, 80);
    if (roomNameColumnMissing) return cleaned || null;
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('trade_rooms')
      .update({room_name: cleaned || null})
      .eq('id', params.roomId);

    if (error) {
      if (isMissingColumnError(error)) {
        roomNameColumnMissing = true;
        return cleaned || null;
      }
      throw new Error(error.message || 'Could not rename trade room.');
    }
    return cleaned || null;
  },

  async touchRoomLastSeen(params: {
    room: TradeRoomRecord;
    userId: string;
    provider: AuthProviderType;
  }): Promise<void> {
    if (roomPresenceColumnsMissing) return;
    const isOwner =
      params.room.owner_id === params.userId &&
      params.room.owner_provider === params.provider;
    const isRequester =
      params.room.requester_id === params.userId &&
      params.room.requester_provider === params.provider;
    if (!isOwner && !isRequester) return;

    const patch = isOwner
      ? {owner_last_seen_at: new Date().toISOString()}
      : {requester_last_seen_at: new Date().toISOString()};

    try {
      const supabase = getSupabaseClient();
      const {error} = await supabase
        .from('trade_rooms')
        .update(patch)
        .eq('id', params.room.id);
      if (error && isMissingColumnError(error)) {
        roomPresenceColumnsMissing = true;
      }
    } catch {
      // Non-fatal presence heartbeat
    }
  },

  async toggleRoomCancel(params: {
    room: TradeRoomWithDetails;
    userId: string;
    provider: AuthProviderType;
    cancel: boolean;
  }): Promise<TradeRoomRecord> {
    const isRequester =
      params.room.requester_id === params.userId &&
      params.room.requester_provider === params.provider;
    const isOwner =
      params.room.owner_id === params.userId &&
      params.room.owner_provider === params.provider;

    if (!isRequester && !isOwner) {
      throw new Error('You are not a participant in this trade.');
    }

    const patch: Record<string, unknown> = isRequester
      ? {requester_cancel: params.cancel, requester_lock_in: false}
      : {owner_cancel: params.cancel, owner_lock_in: false};

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_rooms')
      .update(patch)
      .eq('id', params.room.id)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not update walk-away state.');
    }

    return data as TradeRoomRecord;
  },

  async endTradeNow(params: {
    room: TradeRoomWithDetails;
    userId: string;
    provider: AuthProviderType;
  }): Promise<TradeRoomRecord> {
    const isRequester =
      params.room.requester_id === params.userId &&
      params.room.requester_provider === params.provider;
    const isOwner =
      params.room.owner_id === params.userId &&
      params.room.owner_provider === params.provider;

    if (!isRequester && !isOwner) {
      throw new Error('Only trade participants can end this trade.');
    }

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_rooms')
      .update({
        status: 'cancelled',
        stage: 'cancelled',
        requester_cancel: true,
        owner_cancel: true,
        requester_lock_in: false,
        owner_lock_in: false,
      })
      .eq('id', params.room.id)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not end trade.');
    }

    return data as TradeRoomRecord;
  },

  async offerTradeForFree(params: {
    room: TradeRoomWithDetails;
    ownerId: string;
    ownerProvider: AuthProviderType;
    file: File;
    mediaType: MediaType | TradeRoomMediaType;
    title: string;
    durationSeconds: number;
    onProgress?: (percent: number) => void;
    isOwnerActor?: boolean;
  }): Promise<TradeRoomRecord> {
    const isOwner =
      params.room.owner_id === params.ownerId &&
      params.room.owner_provider === params.ownerProvider;
    if (!isOwner) {
      throw new Error('Only the Demo Owner can offer a track for free.');
    }

    const normalizedMediaType = normalizeTradeMediaType(params.mediaType) ?? 'audio';
    const cleanTitle =
      params.title.trim().slice(0, 120) ||
      params.room.targetTrack?.title ||
      'Owner Full Track';
    const cleanDuration =
      Number.isFinite(params.durationSeconds) && params.durationSeconds > 0
        ? Math.round(params.durationSeconds * 10) / 10
        : null;

    const signed = await uploadService.fetchSignedUploadPayload();
    const uploaded = await uploadService.uploadMediaToCloudinary(
      params.file,
      signed,
      params.onProgress,
    );

    const supabase = getSupabaseClient();
    const nowIso = new Date().toISOString();
    const basePatch: Record<string, unknown> = {
      owner_full_track_url: uploaded.secure_url,
      owner_full_title: cleanTitle,
      owner_full_media_type: normalizedMediaType,
      owner_vault_duration_seconds: cleanDuration,
      owner_lock_in: true,
      requester_lock_in: true,
      owner_verify_confirm: true,
      requester_verify_confirm: true,
      stage: 'revealed',
      status: 'completed',
      completed_at: nowIso,
    };

    let {data, error} = await supabase
      .from('trade_rooms')
      .update({...basePatch, is_free_gift: true, is_free_offer: true})
      .eq('id', params.room.id)
      .select()
      .single();

    if (error && isMissingColumnError(error)) {
      const retryGiftOnly = await supabase
        .from('trade_rooms')
        .update({...basePatch, is_free_gift: true})
        .eq('id', params.room.id)
        .select()
        .single();
      data = retryGiftOnly.data;
      error = retryGiftOnly.error;
    }

    if (error && isMissingColumnError(error)) {
      const retryOfferOnly = await supabase
        .from('trade_rooms')
        .update({...basePatch, is_free_offer: true})
        .eq('id', params.room.id)
        .select()
        .single();
      data = retryOfferOnly.data;
      error = retryOfferOnly.error;
    }

    if (error && isMissingColumnError(error)) {
      const retryBase = await supabase
        .from('trade_rooms')
        .update(basePatch)
        .eq('id', params.room.id)
        .select()
        .single();
      data = retryBase.data;
      error = retryBase.error;
    }

    if (error) {
      if (/accepted.*offer|offered demo must be accepted/i.test(error.message ?? '')) {
        throw new Error(
          'Your Supabase trade_rooms trigger still requires an accepted offer. Run the latest SQL migration from the assistant reply in Supabase SQL Editor.',
        );
      }
      throw new Error(error.message || 'Could not unlock free track.');
    }

    await notificationService.createNotification({
      recipientId: params.room.requester_id,
      recipientProvider: params.room.requester_provider,
      actorId: params.ownerId,
      actorProvider: params.ownerProvider,
      type: 'trade_duel_completed',
      trackId: params.room.target_track_id ?? null,
      isOwnerActor: params.isOwnerActor,
      dedupKey: `trade_free_offer:${params.room.id}:${params.room.requester_id}`,
      metadata: {
        tradeRoomId: params.room.id,
        trackTitle: cleanTitle,
        preview: 'Offered the full track for free — unlocked to download!',
      },
    });

    return data as TradeRoomRecord;
  },

  async deleteHistoryRoom(
    room: TradeRoomRecord,
    userId: string,
    provider: AuthProviderType,
  ): Promise<void> {
    const isOwner = room.owner_id === userId && room.owner_provider === provider;
    const isReq = room.requester_id === userId && room.requester_provider === provider;
    if (!isOwner && !isReq) {
      throw new Error('Only participants can remove a trade from their history.');
    }

    // Persist locally immediately so UI reflects removal even before optional SQL columns exist
    addLocalDeletedHistoryId(userId, provider, room.id);

    try {
      const supabase = getSupabaseClient();
      const patch = isOwner ? {deleted_by_owner: true} : {deleted_by_requester: true};
      const {error} = await supabase
        .from('trade_rooms')
        .update(patch)
        .eq('id', room.id);
      if (error && !isMissingColumnError(error)) {
        apiLogger.warn('Trades', 'Could not persist history deletion server-side', {
          roomId: room.id,
          message: error.message,
        });
      }
    } catch {
      // Local fallback already saved
    }
  },

  async nudgeAnotherDemo(params: {
    room: TradeRoomWithDetails;
    senderId: string;
    senderProvider: AuthProviderType;
    isOwnerActor?: boolean;
  }): Promise<TradeRoomMessageRecord> {
    const msg = await this.sendRoomMessage({
      roomId: params.room.id,
      senderId: params.senderId,
      senderProvider: params.senderProvider,
      body: 'Need a different demo — drop another snippet to swap!',
    });

    await notificationService.createNotification({
      recipientId: params.room.requester_id,
      recipientProvider: params.room.requester_provider,
      actorId: params.senderId,
      actorProvider: params.senderProvider,
      type: 'trade_declined',
      trackId: params.room.target_track_id ?? null,
      isOwnerActor: params.isOwnerActor,
      metadata: {
        tradeRoomId: params.room.id,
        trackTitle:
          params.room.targetTrack?.title ??
          params.room.targetBounty?.offering_title ??
          params.room.targetBounty?.looking_for ??
          'demo',
        preview: 'Requested another demo in your trade.',
      },
    });

    return msg;
  },

  async sendRoomMessage(params: {
    roomId: string;
    senderId: string;
    senderProvider: AuthProviderType;
    body: string;
    mediaUrl?: string | null;
    mediaType?: KlipyMediaType | null;
  }): Promise<TradeRoomMessageRecord> {
    const validated = tradeRoomMessageSchema.parse({
      body: params.body,
      mediaUrl: params.mediaUrl ?? null,
      mediaType: params.mediaType ?? null,
    });
    const supabase = getSupabaseClient();

    const payload: Record<string, unknown> = {
      room_id: params.roomId,
      sender_id: params.senderId,
      sender_provider: params.senderProvider,
      body: validated.body,
    };

    if (validated.mediaUrl && validated.mediaType) {
      payload.media_url = validated.mediaUrl;
      payload.media_type = validated.mediaType;
    }

    let {data, error} = await supabase
      .from('trade_room_messages')
      .insert(payload)
      .select()
      .single();

    if (error && isMissingColumnError(error) && (validated.mediaUrl || validated.mediaType)) {
      if (!validated.body) {
        throw new Error(
          'Run supabase/schema.sql to send GIFs and Stickers in trade chat.',
        );
      }
      const fallback = await supabase
        .from('trade_room_messages')
        .insert({
          room_id: params.roomId,
          sender_id: params.senderId,
          sender_provider: params.senderProvider,
          body: validated.body,
        })
        .select()
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      throw new Error(error.message || 'Could not send trade chat message.');
    }

    return data as TradeRoomMessageRecord;
  },

  async fetchPublicDuels(limit = 12): Promise<TradeRoomWithDetails[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_rooms')
      .select('*')
      .order('created_at', {ascending: false})
      .limit(limit);

    if (error) {
      if (isMissingTableError(error)) return [];
      return [];
    }

    const rooms = (data as TradeRoomRecord[] | null) ?? [];
    if (rooms.length === 0) return [];

    const roomIds = rooms.map((r) => r.id);
    const [maps, offersRes] = await Promise.all([
      fetchProfilesAndTracksMaps({
        userIds: rooms.flatMap((r) => [r.requester_id, r.owner_id]),
        trackIds: rooms.map((r) => r.target_track_id),
        bountyIds: rooms.map((r) => r.target_bounty_id),
      }),
      supabase
        .from('trade_room_offers')
        .select('*')
        .in('room_id', roomIds)
        .order('attempt_number', {ascending: true}),
    ]);

    const offersByRoom = new Map<string, TradeRoomOfferRecord[]>();
    for (const o of (offersRes.data as TradeRoomOfferRecord[] | null) ?? []) {
      const list = offersByRoom.get(o.room_id) ?? [];
      list.push(o);
      offersByRoom.set(o.room_id, list);
    }

    return rooms.map((room) => {
      const sealed = sealTradeRoomForViewer(room);
      return {
        ...sealed,
        requesterProfile:
          maps.profileMap.get(profileKey(room.requester_id, room.requester_provider)) ??
          buildFallbackProfile(room.requester_id, room.requester_provider),
        ownerProfile:
          maps.profileMap.get(profileKey(room.owner_id, room.owner_provider)) ??
          buildFallbackProfile(room.owner_id, room.owner_provider),
        targetTrack: room.target_track_id
          ? maps.trackMap.get(room.target_track_id) ?? null
          : null,
        targetBounty: room.target_bounty_id
          ? maps.bountyMap.get(room.target_bounty_id) ?? null
          : null,
        offers: offersByRoom.get(room.id) ?? [],
        messages: [],
      };
    });
  },

  async fetchBounties(): Promise<TradeBountyRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('trade_bounties')
      .select('*')
      .order('created_at', {ascending: false})
      .limit(50);

    if (error) {
      if (isMissingTableError(error)) return [];
      throw new Error(error.message || 'Could not load Want List.');
    }

    const rows = (data as TradeBountyRecord[] | null) ?? [];
    if (rows.length === 0) return [];

    const maps = await fetchProfilesAndTracksMaps({
      userIds: rows.map((r) => r.user_id),
      trackIds: rows
        .map((r) => r.offering_track_id)
        .filter((id): id is string => Boolean(id)),
    });

    return rows.map((row) => ({
      ...row,
      profile:
        maps.profileMap.get(profileKey(row.user_id, row.provider)) ??
        buildFallbackProfile(row.user_id, row.provider),
      offeringTrack: row.offering_track_id
        ? maps.trackMap.get(row.offering_track_id) ?? null
        : null,
    }));
  },

  async createBounty(params: {
    userId: string;
    provider: AuthProviderType;
    lookingFor: string;
    lookingForMediaUrl?: string | null;
    lookingForMediaType?: MediaType | null;
    offeringSummary: string;
    offeringTrackId?: string | null;
    offeringMediaUrl?: string | null;
    offeringMediaType?: MediaType | null;
    offeringTitle?: string | null;
    offeringFullMediaUrl?: string | null;
    offeringFullCloudinaryPublicId?: string | null;
    offeringFullDurationSeconds?: number | null;
    genre?: string;
  }): Promise<TradeBountyRecord> {
    const validated = tradeBountySchema.parse({
      lookingFor: params.lookingFor,
      offeringSummary: params.offeringSummary,
      genre: params.genre || UNDETERMINED_GENRE,
    });

    const supabase = getSupabaseClient();
    const basePayload = {
      user_id: params.userId,
      provider: params.provider,
      looking_for: validated.lookingFor,
      offering_summary: validated.offeringSummary,
      offering_track_id: params.offeringTrackId ?? null,
      genre: validated.genre || UNDETERMINED_GENRE,
      status: 'open',
    };

    const extendedPayload: Record<string, unknown> = {
      ...basePayload,
      looking_for_media_url:
        params.lookingForMediaUrl && isSafeHttpUrl(params.lookingForMediaUrl)
          ? params.lookingForMediaUrl
          : null,
      looking_for_media_type: params.lookingForMediaType ?? null,
      offering_media_url:
        params.offeringMediaUrl && isSafeHttpUrl(params.offeringMediaUrl)
          ? params.offeringMediaUrl
          : null,
      offering_media_type: params.offeringMediaType ?? null,
      offering_title: params.offeringTitle?.trim().slice(0, 120) || null,
    };

    let {data, error} = await supabase
      .from('trade_bounties')
      .insert(extendedPayload)
      .select()
      .single();

    if (error && isMissingColumnError(error)) {
      const legacy = await supabase
        .from('trade_bounties')
        .insert(basePayload)
        .select()
        .single();
      data = legacy.data;
      error = legacy.error;
    }

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/schema.sql to enable the Want List.',
        );
      }
      throw new Error(error.message || 'Could not post bounty.');
    }

    const created = data as TradeBountyRecord;

    if (params.offeringFullMediaUrl && isSafeHttpUrl(params.offeringFullMediaUrl)) {
      await this.saveMediaVaultEntry({
        ownerId: params.userId,
        ownerProvider: params.provider,
        entityType: 'bounty_offering',
        entityId: created.id,
        fullMediaUrl: params.offeringFullMediaUrl,
        cloudinaryPublicId: params.offeringFullCloudinaryPublicId ?? null,
        mediaType: params.offeringMediaType ?? 'audio',
        durationSeconds: params.offeringFullDurationSeconds ?? null,
      });
    }

    return created;
  },

  async deleteBounty(bountyId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase.from('trade_bounties').delete().eq('id', bountyId);
    if (error) {
      throw new Error(error.message || 'Could not remove bounty.');
    }
  },

  async deleteTradeOffer(offerId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase.from('trade_offers').delete().eq('id', offerId);
    if (error) {
      throw new Error(error.message || 'Could not delete trade request.');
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
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'trade_rooms'},
          (payload) => {
            const newRow = payload.new as Partial<TradeRoomRecord> | undefined;
            const oldRow = payload.old as Partial<TradeRoomRecord> | undefined;
            const row = newRow?.id ? newRow : oldRow;
            if (!row) {
              onEvent();
              return;
            }
            const touchesMe =
              (row.requester_id === userId && row.requester_provider === provider) ||
              (row.owner_id === userId && row.owner_provider === provider);
            if (touchesMe || (!row.requester_id && !row.owner_id)) {
              onEvent();
            }
          },
        )
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'trade_room_offers'},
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

  subscribeToSingleRoomRealtime(roomId: string, onEvent: () => void): () => void {
    if (!canConnectRealtime()) return () => {};

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel(`trade-room-${roomId}`)
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'trade_rooms', filter: `id=eq.${roomId}`},
          () => onEvent(),
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'trade_room_offers',
            filter: `room_id=eq.${roomId}`,
          },
          () => onEvent(),
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'trade_room_messages',
            filter: `room_id=eq.${roomId}`,
          },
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

  subscribeToTradeDisputesRealtime(onEvent: () => void): () => void {
    if (!canConnectRealtime()) return () => {};
    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel('owner-trade-disputes')
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'trade_rooms'},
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
