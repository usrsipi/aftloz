export type MediaType = 'audio' | 'video';
export type AuthProviderType = 'discord' | 'google';

export interface Profile {
  id: string;
  provider?: AuthProviderType | string;
  username: string | null;
  avatar_url: string | null;
  banner_url?: string | null;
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
  profile: Pick<Profile, 'id' | 'provider' | 'username' | 'avatar_url'> | null;
}

export interface ReactionCount {
  emoji: ReactionEmoji;
  count: number;
  reactedByMe: boolean;
}

export interface TrackWithDetails extends Track {
  media_type: MediaType;
  profile: Pick<Profile, 'id' | 'provider' | 'username' | 'avatar_url' | 'bio'> | null;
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
  duration?: number;
  bytes?: number;
}
