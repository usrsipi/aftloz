import {useState} from 'react';
import {isSafeHttpUrl} from '../../lib/validation';

interface UserAvatarProps {
  username?: string | null;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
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
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const safeUrl = !imgFailed && isSafeHttpUrl(avatarUrl) ? avatarUrl : null;
  const initial = (username?.trim()?.[0] ?? 'A').toUpperCase();
  const handleLabel = username ? `@${username}` : '@member';
  const sizeClass = SIZE_CLASSES[size];

  if (safeUrl) {
    return (
      <img
        src={safeUrl}
        alt={`${handleLabel} avatar`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-700 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={`${handleLabel} avatar`}
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full border border-[#00F0FF]/40 bg-[#00F0FF]/12 font-display font-bold text-cyan-700 dark:text-[#00F0FF] ${className}`}
    >
      {initial}
    </div>
  );
}
