export type MediaType = 'audio' | 'video';
export type AuthProviderType = 'discord' | 'google';

export interface Profile {
  id: string;
  provider?: AuthProviderType | string;
  username: string | null;
  avatar_url: string | null;
  banner_url?: string | null;
  banner_position_y?: number | null;
  is_owner?: boolean;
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

export type ProfileSummary = Pick<
  Profile,
  'id' | 'provider' | 'username' | 'avatar_url' | 'is_owner'
>;

export type MemberProfile = Pick<
  Profile,
  | 'id'
  | 'provider'
  | 'username'
  | 'avatar_url'
  | 'banner_url'
  | 'banner_position_y'
  | 'bio'
  | 'is_owner'
  | 'created_at'
>;

export interface Track {
  id: string;
  user_id: string;
  provider?: AuthProviderType | string;
  title: string;
  description: string | null;
  audio_url: string;
  cloudinary_public_id: string;
  duration_seconds: number | null;
  file_size_bytes: number | null;
  media_type?: MediaType;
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

export interface Comment {
  id: string;
  track_id: string;
  user_id: string;
  provider?: AuthProviderType | string;
  parent_id?: string | null;
  body: string;
  created_at: string;
}

export interface CommentWithProfile extends Comment {
  reply_to_username?: string | null;
  profile: ProfileSummary | null;
}

export interface ReactionCount {
  emoji: ReactionEmoji;
  count: number;
  reactedByMe: boolean;
}

export interface TrackWithDetails extends Track {
  media_type: MediaType;
  profile: Pick<
    Profile,
    'id' | 'provider' | 'username' | 'avatar_url' | 'bio' | 'is_owner'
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

export const ALLOWED_REACTION_EMOJIS = ['🔥', '😐', '💀', '🤡'] as const;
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
  | 'friend_request'
  | 'friend_accepted'
  | 'friend_accept'
  | 'crew_request'
  | 'crew_approved'
  | 'crew_rejected'
  | 'crew_status'
  | 'crew_edit'
  | 'dm';

export type CrewType = 'bass' | 'siren' | 'both';

export type CrewEditField =
  | 'crew_name'
  | 'crew_logo'
  | 'crew_type'
  | 'crew_location'
  | 'description'
  | 'other';

export interface NotificationMetadata {
  emoji?: string;
  trackTitle?: string;
  mediaType?: MediaType;
  preview?: string;
  crewName?: string;
  crewLocation?: string;
  crewId?: string;
  crewEditField?: CrewEditField;
  status?: 'approved' | 'rejected';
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
    };
