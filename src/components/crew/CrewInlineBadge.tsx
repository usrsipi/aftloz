import {ShieldCheck} from 'lucide-react';
import {isSafeHttpUrl} from '../../lib/validation';
import type {CrewSummary} from '../../types/database';

interface CrewInlineBadgeProps {
  crew?: CrewSummary | null;
  onClick?: () => void;
  className?: string;
}

export function CrewInlineBadge({
  crew,
  onClick,
  className = '',
}: CrewInlineBadgeProps) {
  if (!crew?.crew_name) return null;
  const safeLogo = isSafeHttpUrl(crew.logo_url) ? crew.logo_url! : null;
  const shortTag = crew.crew_tag?.trim().toUpperCase() || null;

  const inner = shortTag ? (
    <>
      {safeLogo ? (
        <img
          src={safeLogo}
          alt=""
          width={14}
          height={14}
          loading="lazy"
          decoding="async"
          className="h-3.5 w-3.5 shrink-0 rounded-[3px] border border-white/[0.1] object-cover"
        />
      ) : null}
      <span className="font-mono text-[10px] font-bold tracking-wider">[{shortTag}]</span>
    </>
  ) : (
    <>
      {safeLogo ? (
        <img
          src={safeLogo}
          alt=""
          width={14}
          height={14}
          loading="lazy"
          decoding="async"
          className="h-3.5 w-3.5 shrink-0 rounded-[3px] border border-white/[0.1] object-cover"
        />
      ) : (
        <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-200">
          <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
        </span>
      )}
      <span className="max-w-[92px] truncate font-semibold tracking-tight">{crew.crew_name}</span>
    </>
  );

  const badgeClass =
    'inline-flex max-w-[132px] shrink-0 items-center gap-1 rounded-md border border-zinc-200/90 bg-zinc-100/85 py-0.5 pl-1 pr-1.5 text-[10px] leading-none text-zinc-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:border-white/[0.11] dark:bg-white/[0.055] dark:text-zinc-200 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title={`Crew: ${crew.crew_name}`}
        className={`${badgeClass} transition-colors hover:border-zinc-300 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:border-white/[0.22] dark:hover:bg-white/[0.09] dark:hover:text-white ${className}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <span
      title={`Crew: ${crew.crew_name}`}
      className={`${badgeClass} ${className}`}
    >
      {inner}
    </span>
  );
}
