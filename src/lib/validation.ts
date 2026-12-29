import {z} from 'zod';
import {normalizeCountryCode} from './countries';
import {ALLOWED_REACTION_EMOJIS} from '../types/database';

export const MAX_MEDIA_SIZE_BYTES = 35 * 1024 * 1024; // 35 MB
export const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MIN_FULL_MEDIA_SECONDS = 30; // 0:30 minimum for full-length tracks
export const MIN_SNIPPET_SECONDS = 15;
export const MAX_SNIPPET_SECONDS = 20;
export const DEFAULT_SNIPPET_SECONDS = 20;

const CONVERTER_TAG_PATTERN =
  /(?:\s*[\[(]\s*(?:[^\]()]*\.(?:net|com|org|cc|io|co|tools|pro|app|xyz|me)|mp3cut|y2mate|ytmp3|yt1s|savefrom|cobalt|convertio|clideo|kapwing|ssyoutube|ezmp3|getmp3|audio[-_ ]?extractor|online[-_ ]?audio[-_ ]?converter)\s*[\])]|\s+-\s*(?:[^/\\]*\.(?:net|com|org|cc|io|co|tools|pro)|mp3cut(?:\.net)?|y2mate(?:\.com)?))\s*$/i;

export function buildAutoTitleFromFilename(fileName: string): string {
  let base = fileName.trim().replace(/\.[^/.]+$/, '');
  for (let i = 0; i < 3; i += 1) {
    const stripped = base.replace(CONVERTER_TAG_PATTERN, '').trim();
    if (stripped === base) break;
    base = stripped;
  }
  base = base.replace(/(?:[_-\s]+cut(?:\s*\d*)?)+$/i, '').trim();
  const screenRecMatch = base.match(/^Screen[_\s-]*Recording[_\s-]*(\d{4}-\d{2}-\d{2})/i);
  if (screenRecMatch) {
    return `Screen Recording ${screenRecMatch[1]}`.slice(0, 80);
  }
  const spaced = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced.slice(0, 80);
}

export const ALLOWED_AUDIO_EXTENSIONS = [
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
  '.opus',
] as const;
export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm', '.m4v'] as const;
export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'] as const;

export const AUDIO_EXTENSION_REGEX = /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i;
export const VIDEO_EXTENSION_REGEX = /\.(mp4|mov|webm|m4v)$/i;

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mpeg3',
  'audio/x-mpeg-3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/x-aac',
  'audio/ogg',
  'audio/opus',
  'application/ogg',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/vnd.wave',
  'audio/flac',
  'audio/x-flac',
]);

export const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
]);

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const RESERVED_USERNAMES = new Set([
  'tradez',
  'trades',
  'trade',
  'credits',
  'profile',
  'profiles',
  'login',
  'logout',
  'signin',
  'signup',
  'auth',
  'oauth',
  'callback',
  'api',
  'assets',
  'static',
  'public',
  'src',
  'settings',
  'admin',
  'owner',
  'owner-hub',
  'notifications',
  'notification',
  'root',
  'system',
  'support',
  'help',
  'about',
  'terms',
  'tos',
  'legal',
  'dmca',
  'copyright',
  'privacy',
  'favicon',
  'index',
  'app',
  'aftloz',
  'home',
  'upload',
  'drop',
  'audio',
  'audio-demos',
  'video',
  'videos',
  'video-demos',
  'demo',
  'demos',
  'crews',
  'crew',
  'community-crew',
  'messages',
  'message',
  'dm',
  'dms',
  'sirens',
  'siren-battles',
  'members',
  'null',
  'undefined',
]);

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(username.trim().toLowerCase());
}

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Handle must be at least 3 characters.')
  .max(20, 'Handle cannot exceed 20 characters.')
  .regex(
    /^[a-zA-Z0-9_.-]+$/,
    'Use only letters, numbers, underscores (_), dots (.), or hyphens (-).',
  )
  .refine(
    (val) => !val.startsWith('.') && !val.endsWith('.') && !val.includes('..'),
    'Handle cannot start, end, or repeat dots.',
  )
  .refine(
    (val) => !isReservedUsername(val),
    'That handle is reserved by the system. Choose another.',
  );

export const displayNameSchema = z
  .string()
  .trim()
  .max(40, 'Display name cannot exceed 40 characters.')
  .optional()
  .transform((val) => (val && val.length > 0 ? val : null));

export const genreNameSchema = z
  .string()
  .trim()
  .min(2, 'Genre must be at least 2 characters.')
  .max(40, 'Genre cannot exceed 40 characters.');

export function normalizeYouTubeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('@') && /^@[a-zA-Z0-9_.-]{2,40}$/.test(trimmed)) {
    return `https://youtube.com/${trimmed}`;
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    const validHost =
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be';
    if (!validHost || !parsed.pathname || parsed.pathname === '/') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeTikTokUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('@') && /^@[a-zA-Z0-9_.]{2,32}$/.test(trimmed)) {
    return `https://tiktok.com/${trimmed}`;
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    const validHost =
      host === 'tiktok.com' ||
      host === 'www.tiktok.com' ||
      host === 'm.tiktok.com' ||
      host === 'vm.tiktok.com';
    if (!validHost || !parsed.pathname || parsed.pathname === '/') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeDiscordInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/') || trimmed.includes('://')) {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      const host = parsed.hostname.toLowerCase();
      if (host === 'discord.gg' || host === 'www.discord.gg') {
        const code = parsed.pathname.replace(/^\/+|\/+$/g, '');
        return /^[a-zA-Z0-9-]{2,40}$/.test(code) ? parsed.toString() : null;
      }
      if (host === 'discord.com' || host === 'www.discord.com') {
        const match = parsed.pathname.match(/^\/invite\/([a-zA-Z0-9-]{2,40})\/?$/);
        return match ? parsed.toString() : null;
      }
      return null;
    } catch {
      return null;
    }
  }

  const handleBody = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  if (/\.(com|net|org|io|gg|tv|co|dev|app|xyz|me|info|edu|gov)$/i.test(handleBody)) {
    return null;
  }

  if (/^[a-zA-Z0-9_.-]{2,32}(#[0-9]{4})?$/.test(handleBody)) {
    return handleBody;
  }

  return null;
}

export function normalizeInstagramUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('@') && /^@[a-zA-Z0-9_.]{1,30}$/.test(trimmed)) {
    return `https://instagram.com/${trimmed.slice(1)}`;
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    const validHost =
      host === 'instagram.com' ||
      host === 'www.instagram.com' ||
      host === 'm.instagram.com' ||
      host === 'instagr.am';
    if (!validHost || !parsed.pathname || parsed.pathname === '/') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeRobloxInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/') || trimmed.includes('://')) {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      const host = parsed.hostname.toLowerCase();
      if (host !== 'roblox.com' && host !== 'www.roblox.com') return null;
      if (!/^\/users\/\d+\/profile\/?$/i.test(parsed.pathname)) return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }

  const handleBody = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  if (/\.(com|net|org|io|gg|tv|co|dev|app|xyz|me|info|edu|gov)$/i.test(handleBody)) {
    return null;
  }

  // Roblox usernames: 3-20 chars, alphanumeric + underscore, max 1 underscore not at start/end
  if (/^[a-zA-Z0-9][a-zA-Z0-9_]{1,18}[a-zA-Z0-9]$/.test(handleBody)) {
    return handleBody;
  }

  return null;
}

export const youtubeFieldSchema = z
  .string()
  .trim()
  .max(160, 'YouTube link is too long.')
  .optional()
  .transform((val) => val ?? '')
  .refine((val) => val === '' || normalizeYouTubeUrl(val) !== null, {
    message: 'YouTube only — paste a youtube.com / youtu.be link or @handle.',
  })
  .transform((val) => (val === '' ? null : normalizeYouTubeUrl(val)));

export const tiktokFieldSchema = z
  .string()
  .trim()
  .max(160, 'TikTok link is too long.')
  .optional()
  .transform((val) => val ?? '')
  .refine((val) => val === '' || normalizeTikTokUrl(val) !== null, {
    message: 'TikTok only — paste a tiktok.com link or @handle.',
  })
  .transform((val) => (val === '' ? null : normalizeTikTokUrl(val)));

export const discordFieldSchema = z
  .string()
  .trim()
  .max(120, 'Discord handle or invite is too long.')
  .optional()
  .transform((val) => val ?? '')
  .refine((val) => val === '' || normalizeDiscordInput(val) !== null, {
    message: 'Discord only — enter a username (@name) or a discord.gg invite link.',
  })
  .transform((val) => (val === '' ? null : normalizeDiscordInput(val)));

export const instagramFieldSchema = z
  .string()
  .trim()
  .max(160, 'Instagram link is too long.')
  .optional()
  .transform((val) => val ?? '')
  .refine((val) => val === '' || normalizeInstagramUrl(val) !== null, {
    message: 'Instagram only — paste an instagram.com link or @handle.',
  })
  .transform((val) => (val === '' ? null : normalizeInstagramUrl(val)));

export const robloxFieldSchema = z
  .string()
  .trim()
  .max(160, 'Roblox link or username is too long.')
  .optional()
  .transform((val) => val ?? '')
  .refine((val) => val === '' || normalizeRobloxInput(val) !== null, {
    message: 'Roblox only — paste roblox.com/users/.../profile or your username.',
  })
  .transform((val) => (val === '' ? null : normalizeRobloxInput(val)));

export const countryCodeSchema = z
  .string()
  .trim()
  .max(4)
  .nullable()
  .optional()
  .transform((val) => normalizeCountryCode(val));

export const profileUpdateSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  bio: z
    .string()
    .trim()
    .max(280, 'Bio cannot exceed 280 characters.')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  countryCode: countryCodeSchema,
  youtubeUrl: youtubeFieldSchema,
  tiktokUrl: tiktokFieldSchema,
  discordHandle: discordFieldSchema,
  instagramUrl: instagramFieldSchema,
  robloxUrl: robloxFieldSchema,
});

export const trackFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required.')
    .max(80, 'Title cannot exceed 80 characters.'),
  description: z
    .string()
    .trim()
    .max(400, 'Track or trade note cannot exceed 400 characters.')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  genre: z
    .string()
    .trim()
    .min(1, 'Select a genre or choose Skip (Undetermined).')
    .max(40, 'Genre cannot exceed 40 characters.'),
  mediaType: z.enum(['audio', 'video', 'youtube', 'spotify', 'tiktok']),
  rightsConfirmed: z.literal(true, {
    message: 'Confirm that you have rights to share this demo.',
  }),
});

function createBodyOrMediaSchema(maxLen: number, emptyMessage: string, tooLongMessage: string) {
  return z
    .object({
      body: z.string().trim().max(maxLen, tooLongMessage).optional().default(''),
      mediaUrl: z.string().trim().max(1000).nullable().optional(),
      mediaType: z.enum(['gif', 'sticker']).nullable().optional(),
    })
    .superRefine((val, ctx) => {
      const hasBody = val.body.length >= 1;
      const hasMedia = Boolean(val.mediaUrl && isSafeHttpUrl(val.mediaUrl) && val.mediaType);
      if (!hasBody && !hasMedia) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: emptyMessage,
          path: ['body'],
        });
      }
      if (val.mediaUrl && !isSafeHttpUrl(val.mediaUrl)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Invalid media attachment URL.',
          path: ['mediaUrl'],
        });
      }
    });
}

export const commentSchema = createBodyOrMediaSchema(
  500,
  'Write a message or attach a GIF/sticker before posting.',
  'Comment cannot exceed 500 characters.',
);

export const dmMessageSchema = createBodyOrMediaSchema(
  1000,
  'Write a message or attach a GIF/sticker before sending.',
  'Message cannot exceed 1000 characters.',
);

export const crewTagSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .refine(
    (val) => val.length === 0 || (val.length >= 2 && val.length <= 5),
    'Crew tag must be 2–5 letters or numbers.',
  );

export const crewRequestSchema = z.object({
  crewName: z
    .string()
    .trim()
    .min(2, 'Crew name must be at least 2 characters.')
    .max(80, 'Crew name cannot exceed 80 characters.'),
  crewTag: crewTagSchema
    .optional()
    .transform((val) => (val && val.length > 0 ? val : '')),
  crewLocation: z
    .string()
    .trim()
    .max(80, 'Location cannot exceed 80 characters.')
    .optional()
    .transform((val) => val ?? ''),
  crewType: z.enum(['bass', 'siren', 'both']).default('both'),
  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters.')
    .optional()
    .transform((val) => val ?? ''),
});

export const crewEditRequestSchema = z.object({
  editField: z.enum([
    'crew_name',
    'crew_tag',
    'crew_logo',
    'crew_type',
    'crew_location',
    'description',
    'other',
  ]),
  proposedValue: z
    .string()
    .trim()
    .max(500, 'Proposed change cannot exceed 500 characters.')
    .optional()
    .transform((val) => val ?? ''),
  reasonNote: z
    .string()
    .trim()
    .min(3, 'Explain why this crew needs editing (at least 3 characters).')
    .max(500, 'Reason note cannot exceed 500 characters.'),
});

export const reactionEmojiSchema = z.enum(ALLOWED_REACTION_EMOJIS);

export const tradeOfferSchema = z.object({
  offeredTitle: z
    .string()
    .trim()
    .max(120, 'Track title cannot exceed 120 characters.')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : '')),
  message: z
    .string()
    .trim()
    .max(400, 'Trade note cannot exceed 400 characters.')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const tradeRoomOfferSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Demo title is required.')
    .max(120, 'Demo title cannot exceed 120 characters.'),
});

export const tradeRoomMessageSchema = createBodyOrMediaSchema(
  1000,
  'Write a message or attach a GIF/sticker before sending.',
  'Message cannot exceed 1000 characters.',
);

export const siteRequestSchema = z.object({
  category: z.enum(['idea', 'bug']),
  description: z
    .string()
    .trim()
    .min(5, 'Describe your request (at least 5 characters).')
    .max(800, 'Request cannot exceed 800 characters.'),
});

export const moderationActionSchema = z.object({
  mode: z.enum(['warning', 'timeout', 'temp_ban', 'perm_ban']),
  amount: z.coerce.number().int().min(1, 'Enter a positive duration.').max(9999).default(1),
  unit: z.enum(['seconds', 'minutes', 'hours', 'days', 'months', 'years']).default('days'),
  reason: z
    .string()
    .trim()
    .max(400, 'Note cannot exceed 400 characters.')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const deleteAccountCommentSchema = z.object({
  comment: z
    .string()
    .trim()
    .max(500, 'Deletion comment cannot exceed 500 characters.')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const siteAnnouncementSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, 'Announcement must be at least 2 characters.')
    .max(320, 'Announcement cannot exceed 320 characters.'),
  tone: z.enum(['gold', 'cyan', 'rose', 'emerald']).default('gold'),
});

export const shoutboxMessageSchema = createBodyOrMediaSchema(
  300,
  'Write a message or attach a GIF/sticker first.',
  'Shoutbox message cannot exceed 300 characters.',
);

export const tradeBountySchema = z.object({
  lookingFor: z
    .string()
    .trim()
    .min(2, 'Describe the sound or track you want.')
    .max(160, 'Request cannot exceed 160 characters.'),
  offeringSummary: z
    .string()
    .trim()
    .min(2, 'Describe what you are offering in return.')
    .max(160, 'Offer cannot exceed 160 characters.'),
  genre: z.string().trim().max(40).default('Undetermined'),
});

export const signedUploadPayloadSchema = z.object({
  signature: z.string().min(1),
  timestamp: z.coerce.number().int().positive(),
  apiKey: z.string().min(1),
  cloudName: z.string().min(1),
  folder: z.string().min(1),
});

export const cloudinaryResponseSchema = z
  .object({
    secure_url: z.string().url(),
    public_id: z.string().min(1),
    duration: z.number().nullable().optional(),
    bytes: z.number().nullable().optional(),
  })
  .passthrough();

export function validateAudioFile(
  file: File,
): {valid: true} | {valid: false; error: string} {
  const fileName = (file.name ?? '').trim();
  const mime = (file.type ?? '').trim().toLowerCase();
  const hasAllowedExtension = AUDIO_EXTENSION_REGEX.test(fileName);
  const isAudioMime =
    mime.startsWith('audio/') ||
    ALLOWED_AUDIO_MIME_TYPES.has(mime) ||
    (/\.m4a$/i.test(fileName) && mime === 'video/mp4');
  const isAndroidGenericMime =
    mime === '' || mime === 'application/octet-stream' || mime === 'binary/octet-stream';

  // Accept any file ending in .mp3/.m4a/.wav/.aac/.ogg/.flac/.opus (including Android empty/octet-stream MIME)
  // OR any file with an audio/* MIME type (even if Android content URI drops extension)
  if (!hasAllowedExtension && !isAudioMime) {
    return {
      valid: false,
      error:
        'Unsupported format. Choose an .mp3, .m4a, .wav, .aac, .ogg, .flac, or .opus file.',
    };
  }

  if (!isAudioMime && !isAndroidGenericMime && !hasAllowedExtension) {
    return {
      valid: false,
      error:
        'Unsupported format. Choose an .mp3, .m4a, .wav, .aac, .ogg, .flac, or .opus file.',
    };
  }

  if (file.size === 0) {
    return {valid: false, error: 'The selected audio file is empty.'};
  }

  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File is ${sizeMb} MB. Maximum allowed size is 35 MB.`,
    };
  }

  return {valid: true};
}

export function validateVideoFile(
  file: File,
): {valid: true} | {valid: false; error: string} {
  const fileName = (file.name ?? '').trim();
  const mime = (file.type ?? '').trim().toLowerCase();
  const hasAllowedExtension = VIDEO_EXTENSION_REGEX.test(fileName);
  const isVideoMime =
    mime.startsWith('video/') || ALLOWED_VIDEO_MIME_TYPES.has(mime);

  // Accept any file ending in .mp4/.mov/.webm/.m4v regardless of browser-reported MIME
  if (!hasAllowedExtension && !isVideoMime) {
    return {
      valid: false,
      error:
        'Unsupported video format. Choose an .mp4, .mov, .webm, or .m4v file.',
    };
  }

  if (file.size === 0) {
    return {valid: false, error: 'The selected video file is empty.'};
  }

  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Video is ${sizeMb} MB. Maximum allowed size is 35 MB.`,
    };
  }

  return {valid: true};
}

export function validateImageFile(
  file: File,
): {valid: true} | {valid: false; error: string} {
  const lowerName = file.name.toLowerCase();
  const hasAllowedExtension = ALLOWED_IMAGE_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  );

  if (!hasAllowedExtension) {
    return {
      valid: false,
      error: 'Unsupported image format. Choose a .jpg, .png, .webp, or .gif file.',
    };
  }

  if (file.type && !ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    return {
      valid: false,
      error: `Invalid image MIME type (${file.type}). Upload a valid image.`,
    };
  }

  if (file.size === 0) {
    return {valid: false, error: 'The selected image file is empty.'};
  }

  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Image is ${sizeMb} MB. Maximum banner size is 8 MB.`,
    };
  }

  return {valid: true};
}

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
