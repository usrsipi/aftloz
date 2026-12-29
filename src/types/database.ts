export type MediaType = 'audio' | 'video' | 'youtube' | 'spotify' | 'tiktok';
export type AuthProviderType = 'discord' | 'google';
export type FeedViewMode = 'grid' | 'compact';
export type FeedSortOption =
  | 'newest'
  | 'most_liked'
  | 'most_plays'
  | 'most_commented'
  | 'most_disliked'
  | 'oldest';

export const DEFAULT_GENRES = [
  'Deck',
  'Drownouts',
  'Lagu Acara',
  'Reggae',
  'Rap',
  'Futez',
  'Chill',
] as const;

export const UNDETERMINED_GENRE = 'Undetermined' as const;

export interface CrewSummary {
  id: string;
  crew_name: string;
  crew_tag?: string | null;
  logo_url?: string | null;
  crew_type?: CrewType;
}

export interface Profile {
  id: string;
  provider?: AuthProviderType | string;
  username: string | null;
  display_name?: string | null;
  handle_changed_at?: string | null;
  discord_accent_color?: string | null;
  avatar_url: string | null;
  banner_url?: string | null;
  banner_position_y?: number | null;
  is_owner?: boolean;
  is_vip?: boolean;
  og_number?: number | null;
  og_site_shared_at?: string | null;
  og_shared_site?: boolean | null;
  successful_trades_count?: number;
  crew_id?: string | null;
  crew?: CrewSummary | null;
  banned_until?: string | null;
  is_banned_permanently?: boolean;
  ban_reason?: string | null;
  timeout_until?: string | null;
  timeout_reason?: string | null;
  streak_days?: number;
  last_active_date?: string | null;
  country_code?: string | null;
  bio: string | null;
  youtube_url?: string | null;
  tiktok_url?: string | null;
  discord_handle?: string | null;
  instagram_url?: string | null;
  roblox_url?: string | null;
  auth_provider?: string | null;
  provider_user_id?: string | null;
  created_at: string;
}

export type TradeRoomMediaType =
  | 'audio'
  | 'video'
  | 'youtube'
  | 'youtube_music'
  | 'spotify'
  | 'tiktok'
  | 'link';

export type ProfileSummary = Pick<
  Profile,
  | 'id'
  | 'provider'
  | 'username'
  | 'display_name'
  | 'avatar_url'
  | 'is_owner'
  | 'is_vip'
  | 'og_number'
  | 'successful_trades_count'
  | 'discord_accent_color'
  | 'crew_id'
  | 'crew'
  | 'youtube_url'
  | 'tiktok_url'
  | 'instagram_url'
  | 'discord_handle'
  | 'roblox_url'
  | 'country_code'
>;

export type MemberProfile = Pick<
  Profile,
  | 'id'
  | 'provider'
  | 'username'
  | 'display_name'
  | 'avatar_url'
  | 'banner_url'
  | 'banner_position_y'
  | 'discord_accent_color'
  | 'bio'
  | 'is_owner'
  | 'is_vip'
  | 'og_number'
  | 'successful_trades_count'
  | 'crew_id'
  | 'crew'
  | 'banned_until'
  | 'is_banned_permanently'
  | 'ban_reason'
  | 'timeout_until'
  | 'timeout_reason'
  | 'streak_days'
  | 'country_code'
  | 'created_at'
>;

export interface Track {
  id: string;
  user_id: string;
  provider?: AuthProviderType | string;
  title: string;
  description: string | null;
  genre?: string | null;
  audio_url: string;
  cloudinary_public_id: string;
  duration_seconds: number | null;
  file_size_bytes: number | null;
  media_type?: MediaType;
  cover_url?: string | null;
  cover_theme?: string | null;
  waveform_peaks?: number[] | null;
  plays_count?: number;
  is_hidden: boolean;
  created_at: string;
}

export interface Reaction {
  id: string;
  track_id: string;
  user_id: string;
  provider?: AuthProviderType | string;
  emoji: string;
  created_at: string;
}

export type KlipyMediaType = 'gif' | 'sticker';

export interface KlipyMediaItem {
  kind: 'media' | 'ad';
  slug: string;
  id: string | number;
  title: string;
  mediaType: KlipyMediaType;
  previewUrl: string;
  shareUrl: string;
  adHtml?: string;
  adWidth?: number;
  adHeight?: number;
}

export interface Comment {
  id: string;
  track_id: string;
  user_id: string;
  provider?: AuthProviderType | string;
  parent_id?: string | null;
  body: string;
  media_url?: string | null;
  media_type?: KlipyMediaType | null;
  created_at: string;
}

export interface CommentWithProfile extends Comment {
  reply_to_username?: string | null;
  profile: ProfileSummary | null;
  likeCount?: number;
  likedByMe?: boolean;
}

export interface ReactionCount {
  emoji: ReactionEmoji;
  count: number;
  reactedByMe: boolean;
}

export interface TrackWithDetails extends Track {
  media_type: MediaType;
  genre: string;
  profile: Pick<
    Profile,
    | 'id'
    | 'provider'
    | 'username'
    | 'display_name'
    | 'avatar_url'
    | 'bio'
    | 'is_owner'
    | 'is_vip'
    | 'og_number'
    | 'successful_trades_count'
    | 'streak_days'
    | 'discord_accent_color'
    | 'crew_id'
    | 'crew'
    | 'youtube_url'
    | 'tiktok_url'
    | 'instagram_url'
    | 'discord_handle'
    | 'roblox_url'
    | 'country_code'
  > | null;
  reactions: ReactionCount[];
  comments: CommentWithProfile[];
}

export interface CooldownStatus {
  isBlocked: boolean;
  remainingSeconds: number;
  retryAtIso: string | null;
  reason: string | null;
}

export const ALLOWED_REACTION_EMOJIS = ['like', 'dislike'] as const;
export type ReactionEmoji = (typeof ALLOWED_REACTION_EMOJIS)[number];

export interface SignedUploadPayload {
  signature: string;
  timestamp: number;
  apiKey: string;
  cloudName: string;
  folder: string;
}

export interface CloudinaryUploadResult {
  secure_url: string;
  public_id: string;
  duration?: number | null;
  bytes?: number | null;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'declined';

export interface FriendshipRecord {
  id: string;
  requester_id: string;
  requester_provider: AuthProviderType;
  addressee_id: string;
  addressee_provider: AuthProviderType;
  status: FriendshipStatus;
  created_at: string;
  updated_at: string;
  otherProfile?: ProfileSummary | null;
  direction?: 'incoming' | 'outgoing';
}

export interface DirectMessageRecord {
  id: string;
  sender_id: string;
  sender_provider: AuthProviderType;
  recipient_id: string;
  recipient_provider: AuthProviderType;
  body: string;
  media_url?: string | null;
  media_type?: KlipyMediaType | null;
  is_read: boolean;
  deleted_by_sender?: boolean;
  deleted_by_recipient?: boolean;
  created_at: string;
}

export interface ConversationThread {
  partnerKey: string;
  partnerId: string;
  partnerProvider: AuthProviderType;
  partnerProfile: ProfileSummary;
  lastMessage: DirectMessageRecord | null;
  unreadCount: number;
}

export type NotificationType =
  | 'reaction'
  | 'comment'
  | 'reply'
  | 'comment_like'
  | 'friend_request'
  | 'friend_accepted'
  | 'friend_accept'
  | 'crew_request'
  | 'crew_approved'
  | 'crew_rejected'
  | 'crew_status'
  | 'crew_edit'
  | 'genre_request'
  | 'genre_suggestion'
  | 'trade_offer'
  | 'trade_accepted'
  | 'trade_declined'
  | 'trade_duel_started'
  | 'trade_duel_offer'
  | 'trade_duel_completed'
  | 'trade_fake_report'
  | 'site_request'
  | 'announcement'
  | 'dm';

export type CrewType = 'bass' | 'siren' | 'both';

export type CrewEditField =
  | 'crew_name'
  | 'crew_tag'
  | 'crew_logo'
  | 'crew_type'
  | 'crew_location'
  | 'description'
  | 'other';

export type SiteRequestCategory = 'idea' | 'bug' | 'edit' | 'change' | 'remove';
export type SiteRequestStatus = 'pending' | 'reviewed' | 'resolved';
export type SiteRequestMediaType = 'image' | 'video';

export interface NotificationMetadata {
  emoji?: string;
  trackTitle?: string;
  mediaType?: MediaType;
  preview?: string;
  crewName?: string;
  crewLocation?: string;
  crewId?: string;
  crewEditField?: CrewEditField;
  genreName?: string;
  genreRequestId?: string;
  genreSuggestionId?: string;
  tradeOfferId?: string;
  tradeRoomId?: string;
  offeredTitle?: string;
  offeredAudioUrl?: string;
  offeredMediaType?: MediaType;
  offeredDurationSeconds?: number | null;
  siteRequestId?: string;
  siteRequestCategory?: SiteRequestCategory;
  status?: 'approved' | 'rejected';
  ownerAlert?: boolean;
}

export interface NotificationRecord {
  id: string;
  recipient_id: string;
  recipient_provider: AuthProviderType;
  actor_id: string;
  actor_provider: AuthProviderType;
  type: NotificationType;
  track_id: string | null;
  comment_id: string | null;
  friendship_id: string | null;
  metadata: NotificationMetadata;
  is_read: boolean;
  is_owner_actor?: boolean;
  created_at: string;
  actorProfile: ProfileSummary | null;
}

export interface CrewRequestRecord {
  id: string;
  requester_id: string;
  requester_provider: AuthProviderType;
  crew_name: string;
  crew_tag?: string | null;
  crew_location: string | null;
  crew_type?: CrewType;
  description: string;
  logo_url?: string | null;
  logo_public_id?: string | null;
  proof_video_url?: string | null;
  proof_video_public_id?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_at?: string | null;
  created_at: string;
  requesterProfile?: ProfileSummary | null;
}

export interface CrewMembershipRecord {
  id: string;
  crew_id: string;
  user_id: string;
  provider: AuthProviderType;
  created_at: string;
}

export interface CrewEditRequestRecord {
  id: string;
  crew_id: string;
  crew_name: string;
  requester_id: string;
  requester_provider: AuthProviderType;
  edit_field: CrewEditField;
  proposed_value: string;
  proposed_logo_url?: string | null;
  proposed_logo_public_id?: string | null;
  reason_note: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_at?: string | null;
  created_at: string;
  requesterProfile?: ProfileSummary | null;
}

export interface CrewNameStatus {
  hasPending: boolean;
  hasApproved: boolean;
}

export interface GenreRecord {
  id: string;
  name: string;
  created_at: string;
}

export interface GenreRequestRecord {
  id: string;
  track_id: string | null;
  requester_id: string;
  requester_provider: AuthProviderType;
  requested_genre: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_at?: string | null;
  created_at: string;
  requesterProfile?: ProfileSummary | null;
  trackTitle?: string | null;
}

export interface GenreSuggestionRecord {
  id: string;
  track_id: string;
  suggester_id: string;
  suggester_provider: AuthProviderType;
  suggested_genre: string;
  is_new_genre: boolean;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_at?: string | null;
  created_at: string;
  suggesterProfile?: ProfileSummary | null;
  trackTitle?: string | null;
  trackMediaType?: MediaType | null;
}

export type TradeOfferStatus = 'pending' | 'accepted' | 'declined';

export interface TradeOfferRecord {
  id: string;
  sender_id: string;
  sender_provider: AuthProviderType;
  recipient_id: string;
  recipient_provider: AuthProviderType;
  target_track_id: string | null;
  target_bounty_id?: string | null;
  offered_track_id: string | null;
  offered_audio_url: string | null;
  offered_title: string;
  offered_media_type?: TradeRoomMediaType | null;
  duration_seconds?: number | null;
  message: string | null;
  status: TradeOfferStatus;
  reviewed_at: string | null;
  created_at: string;
}

export interface TradeOfferWithDetails extends TradeOfferRecord {
  senderProfile: ProfileSummary | null;
  recipientProfile: ProfileSummary | null;
  roomId?: string | null;
  targetBounty?: TradeBountyRecord | null;
  targetTrack: {
    id: string;
    title: string;
    audio_url: string;
    media_type: MediaType;
    genre: string;
    duration_seconds: number | null;
    cover_url?: string | null;
    cover_theme?: string | null;
  } | null;
}

export type TradeRoomStatus = 'active' | 'completed' | 'cancelled';
export type TradeRoomStage = 'sampling' | 'vault' | 'verify' | 'revealed' | 'cancelled';
export type TradeRoomOfferStatus = 'pending' | 'accepted' | 'rejected';

export interface TradeRoomRecord {
  id: string;
  trade_offer_id: string | null;
  target_track_id: string | null;
  target_bounty_id?: string | null;
  requester_id: string;
  requester_provider: AuthProviderType;
  owner_id: string;
  owner_provider: AuthProviderType;
  status: TradeRoomStatus;
  stage?: TradeRoomStage;
  attempts_used: number;
  accepted_offer_id: string | null;
  requester_lock_in: boolean;
  owner_lock_in: boolean;
  requester_cancel: boolean;
  owner_cancel: boolean;
  owner_full_track_url?: string | null;
  owner_full_title?: string | null;
  owner_full_media_type?: TradeRoomMediaType | null;
  requester_full_track_url?: string | null;
  requester_full_title?: string | null;
  requester_full_media_type?: TradeRoomMediaType | null;
  owner_sample_duration_seconds?: number | null;
  requester_sample_duration_seconds?: number | null;
  owner_vault_duration_seconds?: number | null;
  requester_vault_duration_seconds?: number | null;
  owner_verify_confirm?: boolean;
  requester_verify_confirm?: boolean;
  verify_report_reason?: string | null;
  verify_reported_by?: string | null;
  disputed_by_id?: string | null;
  disputed_by_provider?: AuthProviderType | null;
  dispute_reason?: string | null;
  disputed_at?: string | null;
  counter_disputed_by_id?: string | null;
  counter_disputed_by_provider?: AuthProviderType | null;
  counter_dispute_reason?: string | null;
  counter_disputed_at?: string | null;
  dispute_cleared_at?: string | null;
  room_name?: string | null;
  owner_last_seen_at?: string | null;
  requester_last_seen_at?: string | null;
  is_free_offer?: boolean;
  is_free_gift?: boolean;
  deleted_by_owner?: boolean;
  deleted_by_requester?: boolean;
  completed_at: string | null;
  expires_at: string | null;
  created_at: string;
}

export type MediaVaultEntityType =
  | 'track'
  | 'trade_offer'
  | 'trade_room_offer'
  | 'bounty_offering';

export interface MediaVaultRecord {
  id: string;
  owner_id: string;
  owner_provider: AuthProviderType;
  entity_type: MediaVaultEntityType;
  entity_id: string;
  full_media_url: string;
  cloudinary_public_id?: string | null;
  media_type: MediaType;
  duration_seconds?: number | null;
  created_at: string;
}

export interface TradeRoomOfferRecord {
  id: string;
  room_id: string;
  sender_id: string;
  sender_provider: AuthProviderType;
  attempt_number: number;
  title: string;
  media_url: string;
  cloudinary_public_id: string | null;
  media_type: MediaType;
  duration_seconds: number | null;
  status: TradeRoomOfferStatus;
  created_at: string;
}

export interface TradeRoomMessageRecord {
  id: string;
  room_id: string;
  sender_id: string;
  sender_provider: AuthProviderType;
  body: string;
  media_url?: string | null;
  media_type?: KlipyMediaType | null;
  created_at: string;
  senderProfile?: ProfileSummary | null;
}

export interface TradeRoomWithDetails extends TradeRoomRecord {
  stage: TradeRoomStage;
  owner_vault_ready: boolean;
  requester_vault_ready: boolean;
  requesterProfile: ProfileSummary | null;
  ownerProfile: ProfileSummary | null;
  targetBounty?: TradeBountyRecord | null;
  targetTrack: {
    id: string;
    title: string;
    audio_url: string;
    media_type: MediaType;
    genre: string;
    duration_seconds: number | null;
  } | null;
  offers: TradeRoomOfferRecord[];
  messages: TradeRoomMessageRecord[];
}

export interface SiteRequestRecord {
  id: string;
  user_id: string;
  provider: AuthProviderType;
  category: SiteRequestCategory;
  description: string;
  media_url?: string | null;
  media_type?: SiteRequestMediaType | null;
  status: SiteRequestStatus;
  created_at: string;
  requesterProfile?: ProfileSummary | null;
}

export type ModerationDurationUnit =
  | 'seconds'
  | 'minutes'
  | 'hours'
  | 'days'
  | 'months'
  | 'years';

export type AnnouncementTone = 'gold' | 'cyan' | 'rose' | 'emerald';

export interface SiteAnnouncement {
  id: string;
  message: string;
  tone: AnnouncementTone;
  created_by_id: string;
  created_by_provider: AuthProviderType;
  is_active: boolean;
  created_at: string;
}

export interface ShoutboxMessage {
  id: string;
  user_id: string;
  provider: AuthProviderType;
  body: string;
  media_url?: string | null;
  media_type?: KlipyMediaType | null;
  created_at: string;
  profile?: ProfileSummary | null;
}

export interface TradeBountyRecord {
  id: string;
  user_id: string;
  provider: AuthProviderType;
  looking_for: string;
  looking_for_media_url?: string | null;
  looking_for_media_type?: MediaType | null;
  offering_summary: string;
  offering_track_id: string | null;
  offering_media_url?: string | null;
  offering_media_type?: MediaType | null;
  offering_title?: string | null;
  genre: string;
  status: 'open' | 'fulfilled';
  created_at: string;
  profile?: ProfileSummary | null;
  offeringTrack?: {
    id: string;
    title: string;
    audio_url: string;
    media_type: MediaType;
  } | null;
}

export interface CrewLeaderboardEntry {
  crewId: string;
  crewName: string;
  crewType: CrewType;
  logoUrl: string | null;
  memberCount: number;
  points: number;
  dropsCount: number;
  tradeWinsCount: number;
  fireCount: number;
}

export type DisplayNotificationItem =
  | {
      kind: 'single';
      id: string;
      hasUnread: boolean;
      latestCreatedAt: string;
      notification: NotificationRecord;
    }
  | {
      kind: 'reaction_group';
      id: string;
      trackId: string;
      trackTitle: string;
      mediaType: MediaType;
      hasUnread: boolean;
      hasOwnerActor: boolean;
      ownerActorProfile: ProfileSummary | null;
      unreadIds: string[];
      allIds: string[];
      latestCreatedAt: string;
      items: NotificationRecord[];
    }
  | {
      kind: 'activity_group';
      id: string;
      groupType: 'comment' | 'reply' | 'trade_duel_offer';
      targetTitle: string;
      hasUnread: boolean;
      hasOwnerActor: boolean;
      ownerActorProfile: ProfileSummary | null;
      unreadIds: string[];
      allIds: string[];
      latestCreatedAt: string;
      items: NotificationRecord[];
    };

export type SirenDeckSide = 'A' | 'B';

export type SirenBattleRound =
  | 'clearest'
  | 'best_song'
  | 'best_bass'
  | 'drown_out'
  | 'freestyle';

export type SirenBattleStatus = 'open' | 'live' | 'finished';

export interface SirenBattleRoomRecord {
  id: string;
  room_code: string;
  title: string;
  host_id: string;
  host_provider: AuthProviderType;
  host_name: string | null;
  player_a_id: string | null;
  player_a_provider: AuthProviderType | null;
  player_a_name: string | null;
  player_a_track_url: string | null;
  player_a_track_title: string | null;
  player_b_id: string | null;
  player_b_provider: AuthProviderType | null;
  player_b_name: string | null;
  player_b_track_url: string | null;
  player_b_track_title: string | null;
  referee_id: string | null;
  referee_provider: AuthProviderType | null;
  referee_name: string | null;
  require_referee: boolean;
  voting_enabled: boolean;
  allow_audience: boolean;
  structured_rounds: boolean;
  current_round: SirenBattleRound;
  round_winners: Partial<Record<SirenBattleRound, SirenDeckSide>>;
  winner_side: SirenDeckSide | null;
  status: SirenBattleStatus;
  created_at: string;
  updated_at: string;
}

export interface SirenBattleVoteRecord {
  id: string;
  room_id: string;
  round_key: string;
  voter_id: string;
  voter_provider: AuthProviderType;
  side: SirenDeckSide;
  created_at: string;
}

