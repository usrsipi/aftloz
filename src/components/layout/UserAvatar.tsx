import {useState} from 'react';
import {isSafeHttpUrl} from '../../lib/validation';

interface UserAvatarProps {
  username?: string | null;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isOwner?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[11px]',
  sm: 'h-7 w-7 text-xs',
  md: 'h-9 w-9 text-sm',
  lg: 'h-14 w-14 text-xl',
};

export function UserAvatar({
  username,
  avatarUrl,
  size = 'md',
  isOwner = false,
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const safeUrl = !imgFailed && isSafeHttpUrl(avatarUrl) ? avatarUrl : null;
  const initial = (username?.trim()?.[0] ?? 'A').toUpperCase();
  const handleLabel = username ? `@${username}` : '@member';
  const sizeClass = SIZE_CLASSES[size];

  const inner = safeUrl ? (
    <img
      src={safeUrl}
      alt={`${handleLabel} avatar`}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${
        isOwner ? 'h-full w-full' : sizeClass
      } shrink-0 rounded-full border border-zinc-200 object-cover dark:border-white/10 ${
        isOwner ? '' : className
      }`}
    />
  ) : (
    <div
      aria-label={`${handleLabel} avatar`}
      className={`${
        isOwner ? 'h-full w-full' : sizeClass
      } flex shrink-0 items-center justify-center rounded-full border font-display font-bold ${
        isOwner
          ? 'border-amber-400/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'aftloz-accent-soft'
      } ${isOwner ? '' : className}`}
    >
      {initial}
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
