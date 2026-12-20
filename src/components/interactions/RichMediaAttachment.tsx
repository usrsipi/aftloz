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
      className={`mt-1.5 inline-block max-w-full overflow-hidden rounded-xl border ${
        isSticker
          ? 'border-white/[0.06] bg-transparent p-1'
          : 'border-zinc-200/75 bg-black/25 dark:border-white/[0.08]'
      }`}
    >
      <img
        src={mediaUrl}
        alt={alt ?? (isSticker ? 'Sticker attachment' : 'GIF attachment')}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        referrerPolicy="no-referrer"
        className={`block h-auto w-auto rounded-lg object-contain ${
          compact
            ? isSticker
              ? 'max-h-24 max-w-[140px]'
              : 'max-h-36 max-w-[220px]'
            : isSticker
              ? 'max-h-32 max-w-[180px]'
              : 'max-h-56 max-w-[280px]'
        }`}
      />
    </div>
  );
}
