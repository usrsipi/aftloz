import {ArrowUpRight} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect, useState} from 'react';
import {getDisplayName} from '../../lib/profileDisplay';
import {getSupabaseClient} from '../../lib/supabase';
import type {Profile} from '../../types/database';

interface CreditsViewProps {
  currentProfile?: Profile | null;
  onNavigateToProfile: (username: string) => void;
}

interface OwnerCreditProfile {
  id: string;
  username: string | null;
  display_name?: string | null;
  avatar_url: string | null;
  is_owner?: boolean;
}

export function CreditsView({
  currentProfile,
  onNavigateToProfile,
}: CreditsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [ownerProfile, setOwnerProfile] = useState<OwnerCreditProfile | null>(() =>
    currentProfile?.is_owner === true ? currentProfile : null,
  );

  useEffect(() => {
    if (currentProfile?.is_owner === true) {
      setOwnerProfile(currentProfile);
      return;
    }

    let cancelled = false;
    const loadActiveOwner = async () => {
      try {
        const supabase = getSupabaseClient();
        const {data} = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, is_owner')
          .eq('is_owner', true)
          .order('created_at', {ascending: true})
          .limit(1)
          .maybeSingle();

        if (!cancelled && data) {
          setOwnerProfile(data as OwnerCreditProfile);
        }
      } catch {
        // Keep graceful fallback
      }
    };
    void loadActiveOwner();
    return () => {
      cancelled = true;
    };
  }, [currentProfile]);

  const ownerHandle = ownerProfile?.username?.trim() || null;
  const ownerDisplay = ownerProfile
    ? getDisplayName(ownerProfile, ownerHandle ? `@${ownerHandle}` : 'Platform Owner')
    : 'Platform Owner';

  return (
    <motion.div
      initial={prefersReducedMotion ? false : {opacity: 0, y: 8}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
      className="relative flex min-h-[132px] items-center overflow-hidden rounded-2xl border border-zinc-200/75 bg-[#09090b] p-6 text-white dark:border-white/[0.06]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_18%,rgba(229,169,60,0.12),transparent_52%)]"
      />

      <div className="relative z-10 flex w-full flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
            Platform Creator
          </p>
          <h3 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-white">
            Created by{' '}
            {ownerHandle ? (
              <button
                type="button"
                onClick={() => onNavigateToProfile(ownerHandle)}
                className="inline-flex items-center gap-1 text-[var(--aftloz-accent)] underline decoration-[var(--aftloz-accent)]/50 decoration-2 underline-offset-4 transition-colors hover:brightness-110"
              >
                <span>{ownerDisplay}</span>
                <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : (
              <span className="text-[var(--aftloz-accent)]">{ownerDisplay}</span>
            )}
          </h3>
        </div>

        {ownerHandle ? (
          <button
            type="button"
            onClick={() => onNavigateToProfile(ownerHandle)}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 font-mono text-xs font-bold text-white transition-colors hover:border-[var(--aftloz-accent-border)] hover:text-[var(--aftloz-accent)] sm:self-auto"
          >
            <span>@{ownerHandle}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </motion.div>
  );
}
