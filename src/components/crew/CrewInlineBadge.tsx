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

  const inner = (
    <>
      {safeLogo ? (
        <img
          src={safeLogo}
          alt=""
          width={14}
          height={14}
          loading="lazy"
          decoding="async"
          className="h-3.5 w-3.5 shrink-0 rounded-[3px] object-cover"
        />
      ) : (
        <ShieldCheck className="h-3 w-3 shrink-0 text-zinc-400" aria-hidden="true" />
      )}
      <span className="truncate max-w-[96px]">{crew.crew_name}</span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title={`Crew: ${crew.crew_name}`}
        className={`inline-flex max-w-[120px] items-center gap-1 rounded-md border border-zinc-200/80 bg-zinc-100/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 transition-colors hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white ${className}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <span
      title={`Crew: ${crew.crew_name}`}
      className={`inline-flex max-w-[120px] items-center gap-1 rounded-md border border-zinc-200/80 bg-zinc-100/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300 ${className}`}
    >
      {inner}
    </span>
  );
}
