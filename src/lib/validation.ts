import {z} from 'zod';
import {ALLOWED_REACTION_EMOJIS} from '../types/database';

export const MAX_MEDIA_SIZE_BYTES = 35 * 1024 * 1024; // 35 MB
export const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB

export const ALLOWED_AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.aac', '.ogg', '.wav'] as const;
export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm', '.m4v'] as const;
export const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'] as const;

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/x-aac',
  'audio/ogg',
  'application/ogg',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/vnd.wave',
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

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Handle must be at least 3 characters.')
  .max(20, 'Handle cannot exceed 20 characters.')
  .regex(
    /^[a-zA-Z0-9_]+$/,
    'Use only letters, numbers, and underscores (no spaces or symbols).',
  );

export const profileUpdateSchema = z.object({
  username: usernameSchema,
  bio: z
    .string()
    .trim()
    .max(280, 'Bio cannot exceed 280 characters.')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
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
  mediaType: z.enum(['audio', 'video']),
  rightsConfirmed: z.literal(true, {
    message: 'Confirm that you have rights to share this demo.',
  }),
});

export const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write a message before posting.')
    .max(500, 'Comment cannot exceed 500 characters.'),
});

export const reactionEmojiSchema = z.enum(ALLOWED_REACTION_EMOJIS);

export const signedUploadPayloadSchema = z.object({
  signature: z.string().min(1),
  timestamp: z.coerce.number().int().positive(),
  apiKey: z.string().min(1),
  cloudName: z.string().min(1),
  folder: z.string().min(1),
});

export const cloudinaryResponseSchema = z.object({
  secure_url: z.string().url(),
  public_id: z.string().min(1),
  duration: z.number().optional(),
  bytes: z.number().optional(),
});

export function validateAudioFile(
  file: File,
): {valid: true} | {valid: false; error: string} {
  const lowerName = file.name.toLowerCase();
  const hasAllowedExtension = ALLOWED_AUDIO_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  );

  if (!hasAllowedExtension) {
    return {
      valid: false,
      error: 'Unsupported format. Choose an .mp3, .m4a, .aac, .ogg, or .wav file.',
    };
  }

  if (file.type && !ALLOWED_AUDIO_MIME_TYPES.has(file.type.toLowerCase())) {
    return {
      valid: false,
      error: `Invalid audio MIME type (${file.type}). Upload a valid audio file.`,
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
  const lowerName = file.name.toLowerCase();
  const hasAllowedExtension = ALLOWED_VIDEO_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext),
  );

  if (!hasAllowedExtension) {
    return {
      valid: false,
      error: 'Unsupported video format. Choose an .mp4, .mov, .webm, or .m4v file.',
    };
  }

  if (file.type && !ALLOWED_VIDEO_MIME_TYPES.has(file.type.toLowerCase())) {
    return {
      valid: false,
      error: `Invalid video MIME type (${file.type}). Upload a valid video snippet.`,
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
