import {Award} from 'lucide-react';

interface OgFoundingBadgeProps {
  ogNumber?: number | null;
  size?: 'xs' | 'sm';
  className?: string;
}

export function OgFoundingBadge({
  ogNumber,
  size = 'xs',
  className = '',
}: OgFoundingBadgeProps) {
  if (typeof ogNumber !== 'number' || !Number.isFinite(ogNumber) || ogNumber <= 0) {
    return null;
  }

  return (
    <span
      title={`Founding 100 Member #${ogNumber}`}
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[#E5B44C]/35 bg-[#E5B44C]/12 font-mono font-bold tabular-nums tracking-tight text-[#A57A1F] dark:border-[#E5B44C]/35 dark:bg-[#E5B44C]/12 dark:text-[#F0CA73] ${
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-[1px] text-[9.5px] leading-tight'
      } ${className}`}
    >
      <Award className={size === 'sm' ? 'h-3 w-3 shrink-0' : 'h-2.5 w-2.5 shrink-0'} aria-hidden="true" />
      <span>OG #{ogNumber}</span>
    </span>
  );
}
