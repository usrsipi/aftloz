export interface Profile {
  id: string;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  created_at: string;
}

export interface Track {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  audio_url: string;
  cloudinary_public_id: string;
  duration_seconds: number | null;
  file_size_bytes: number | null;
  is_hidden: boolean;
  created_at: string;
}

export interface Reaction {
  id: string;
  track_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface Comment {
  id: string;
  track_id: string;
  user_id: string;
  body: string;
  created_at: string;
}

export interface CommentWithProfile extends Comment {
  profile: Pick<Profile, 'id' | 'username' | 'avatar_url'> | null;
}

export interface ReactionCount {
  emoji: ReactionEmoji;
  count: number;
  reactedByMe: boolean;
}

export interface TrackWithDetails extends Track {
  profile: Pick<Profile, 'id' | 'username' | 'avatar_url' | 'bio'> | null;
  reactions: ReactionCount[];
  comments: CommentWithProfile[];
}

export const ALLOWED_REACTION_EMOJIS = ['🔥', '🔊', '💯', '⚡', '🤝'] as const;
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
