import {Award, CheckCircle2, ChevronRight, Lock} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {ogService, type OgSpotsStatus} from '../../services/ogService';
import type {AuthProviderType, Profile} from '../../types/database';
import {OgFoundingModal} from './OgFoundingModal';

interface OgSpotsBannerProps {
  isSignedIn: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  variant?: 'banner' | 'compact';
  onOpenSignIn?: (reason?: string) => void;
  onProfileUpdated?: (profile: Profile) => void;
}

export function OgSpotsBanner({
  isSignedIn,
  userId,
  provider,
  profile,
  variant = 'banner',
  onOpenSignIn,
  onProfileUpdated,
}: OgSpotsBannerProps) {
  const [status, setStatus] = useState<OgSpotsStatus | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const loadStatus = useCallback(async () => {
    const res = await ogService.getOgSpotsStatus();
    setStatus(res);
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus, profile?.og_number]);

  const totalCap = status?.totalCap ?? 100;
  const remaining = status?.remainingCount ?? 100;
  const claimed = status?.claimedCount ?? 0;
  const isClosed = status?.isClosed ?? false;
  const pctUsed = Math.min(100, Math.max(0, Math.round((claimed / totalCap) * 100)));
  const myOgNumber =
    typeof profile?.og_number === 'number' && profile.og_number > 0
      ? profile.og_number
      : null;

  const handleOpen = () => {
    setModalOpen(true);
  };

  if (variant === 'compact') {
    return (
      <>
        <button
          type="button"
          onClick={handleOpen}
          className="group inline-flex w-full items-center justify-between gap-3 rounded-xl border border-[#E5B44C]/30 bg-[#E5B44C]/[0.07] px-3.5 py-2.5 text-left transition-colors hover:border-[#E5B44C]/55 hover:bg-[#E5B44C]/[0.11] dark:border-[#E5B44C]/25 dark:bg-[#E5B44C]/[0.06] dark:hover:border-[#E5B44C]/45"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E5B44C]/18 text-[#9E731A] dark:text-[#F0CA73]">
              {myOgNumber ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : isClosed ? (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {myOgNumber
                  ? `Founding 100 · OG #${myOgNumber}`
                  : isClosed
                    ? 'Founding 100 Closed'
                    : `OG Founding Spots · ${remaining} / ${totalCap} left`}
              </span>
              <span className="mt-1 block h-1 w-32 max-w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.08]">
                <span
                  className="block h-full rounded-full bg-[#E5B44C] transition-all duration-300"
                  style={{width: `${pctUsed}%`}}
                />
              </span>
            </span>
          </span>

          <ChevronRight
            className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#E5B44C]"
            aria-hidden="true"
          />
        </button>

        <OgFoundingModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          status={status}
          isSignedIn={isSignedIn}
          userId={userId}
          provider={provider}
          profile={profile}
          onOpenSignIn={onOpenSignIn}
          onClaimed={(ogNum) => {
            void loadStatus();
            if (profile && onProfileUpdated) {
              onProfileUpdated({...profile, og_number: ogNum});
            }
          }}
        />
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="group flex w-full flex-col gap-3 rounded-2xl border border-[#E5B44C]/30 bg-white p-4 text-left transition-colors hover:border-[#E5B44C]/55 sm:flex-row sm:items-center sm:justify-between dark:border-[#E5B44C]/22 dark:bg-[var(--aftloz-surface)] dark:hover:border-[#E5B44C]/45"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5B44C]/30 bg-[#E5B44C]/12 text-[#9E731A] dark:text-[#F0CA73]">
            {myOgNumber ? (
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            ) : isClosed ? (
              <Lock className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Award className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                {myOgNumber
                  ? `You're Founding Member OG #${myOgNumber}`
                  : isClosed
                    ? 'Founding 100 Closed'
                    : `OG Founding Spots · ${remaining} / ${totalCap} left`}
              </p>
              {!myOgNumber && !isClosed ? (
                <span className="rounded-md border border-[#E5B44C]/35 bg-[#E5B44C]/12 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#9E731A] dark:text-[#F0CA73]">
                  Earnable
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {myOgNumber
                ? 'Your numbered OG badge is permanently displayed across Aftloz.'
                : isClosed
                  ? 'All 100 founding producer spots have been earned.'
                  : 'Drop 1 demo, make 5 community actions & complete 1 trade or a 3-day streak.'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          <div className="w-28 space-y-1">
            <div className="flex justify-between font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
              <span>{claimed} claimed</span>
              <span>{totalCap}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#E5B44C] transition-all duration-300"
                style={{width: `${pctUsed}%`}}
              />
            </div>
          </div>

          <span className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800 transition-colors group-hover:border-[#E5B44C]/45 group-hover:bg-[#E5B44C]/12 group-hover:text-[#9E731A] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-100 dark:group-hover:border-[#E5B44C]/40 dark:group-hover:text-[#F0CA73]">
            <span>{myOgNumber ? 'View' : isClosed ? 'Details' : 'Check Progress'}</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      </button>

      <OgFoundingModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        status={status}
        isSignedIn={isSignedIn}
        userId={userId}
        provider={provider}
        profile={profile}
        onOpenSignIn={onOpenSignIn}
        onClaimed={(ogNum) => {
          void loadStatus();
          if (profile && onProfileUpdated) {
            onProfileUpdated({...profile, og_number: ogNum});
          }
        }}
      />
    </>
  );
}
