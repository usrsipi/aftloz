import {Disc3, Headphones, Radio, Speaker, Waves} from 'lucide-react';
import {useState} from 'react';
import {isSafeHttpUrl} from '../../lib/validation';

interface UserAvatarProps {
  username?: string | null;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isOwner?: boolean;
  rankRingClass?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-6 w-6',
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-14 w-14',
};

const ICON_SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-3.5 w-3.5',
  sm: 'h-4 w-4',
  md: 'h-4.5 w-4.5',
  lg: 'h-7 w-7',
};

const FALLBACK_ICONS = [Speaker, Radio, Disc3, Headphones, Waves];

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function UserAvatar({
  username,
  avatarUrl,
  size = 'md',
  isOwner = false,
  rankRingClass = '',
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const safeUrl = !imgFailed && isSafeHttpUrl(avatarUrl) ? avatarUrl : null;
  const seed = hashSeed(username?.trim().toLowerCase() || 'aftloz');
  const FallbackIcon = FALLBACK_ICONS[seed % FALLBACK_ICONS.length];
  const handleLabel = username ? `@${username}` : '@member';
  const sizeClass = SIZE_CLASSES[size];
  const iconClass = ICON_SIZE_CLASSES[size];

  const inner = safeUrl ? (
    <img
      src={safeUrl}
      alt={`${handleLabel} avatar`}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${
        isOwner ? 'h-full w-full' : sizeClass
      } shrink-0 rounded-full border border-zinc-200 object-cover dark:border-white/10 ${
        isOwner ? '' : `${rankRingClass} ${className}`
      }`}
    />
  ) : (
    <div
      aria-label={`${handleLabel} avatar`}
      className={`${
        isOwner ? 'h-full w-full' : sizeClass
      } flex shrink-0 items-center justify-center rounded-full border ${
        isOwner
          ? 'border-amber-400/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'aftloz-accent-soft'
      } ${isOwner ? '' : `${rankRingClass} ${className}`}`}
    >
      <FallbackIcon className={iconClass} aria-hidden="true" />
    </div>
  );

  if (isOwner) {
    return (
      <span
        className={`aftloz-owner-aura inline-flex shrink-0 items-center justify-center ${sizeClass} ${className}`}
      >
        <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white dark:bg-[#0A090B]">
          {inner}
        </span>
      </span>
    );
  }

  return inner;
}
