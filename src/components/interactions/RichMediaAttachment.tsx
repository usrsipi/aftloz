import {isSafeHttpUrl} from '../../lib/validation';
import type {KlipyMediaType} from '../../types/database';

interface RichMediaAttachmentProps {
  mediaUrl?: string | null;
  mediaType?: KlipyMediaType | null;
  compact?: boolean;
  alt?: string;
}

export function RichMediaAttachment({
  mediaUrl,
  mediaType,
  compact = false,
  alt,
}: RichMediaAttachmentProps) {
  if (!mediaUrl || !isSafeHttpUrl(mediaUrl)) {
    return null;
  }

  const isSticker = mediaType === 'sticker';

  return (
    <div
      className={`mt-1.5 inline-block overflow-hidden rounded-xl border ${
        isSticker
          ? 'border-white/[0.06] bg-transparent p-1'
          : 'border-zinc-200/75 bg-black/40 dark:border-white/[0.08]'
      }`}
    >
      <img
        src={mediaUrl}
        alt={alt ?? (isSticker ? 'Sticker attachment' : 'GIF attachment')}
        loading="lazy"
        referrerPolicy="no-referrer"
        className={`block rounded-lg ${
          compact
            ? isSticker
              ? 'max-h-24 w-auto object-contain'
              : 'max-h-32 max-w-[220px] object-cover'
            : isSticker
              ? 'max-h-32 w-auto object-contain'
              : 'max-h-48 max-w-[280px] object-cover'
        }`}
      />
    </div>
  );
}
