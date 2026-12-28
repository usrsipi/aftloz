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

  const handleOpen = () => setModalOpen(true);

  if (variant === 'compact') {
    return (
      <>
        <button
          type="button"
          onClick={handleOpen}
          className="group inline-flex w-full items-center justify-between gap-3 rounded-xl border border-[#EAB64A]/30 bg-[#EAB64A]/[0.08] px-3.5 py-2.5 text-left transition-colors hover:border-[#EAB64A]/55 hover:bg-[#EAB64A]/[0.12] dark:border-[#EAB64A]/25 dark:bg-[#EAB64A]/[0.07] dark:hover:border-[#EAB64A]/45"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EAB64A]/20 text-[#9E731A] dark:text-[#F5CC70]">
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
              <span className="mt-1 block h-1 w-32 max-w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.1]">
                <span
                  className="block h-full rounded-full bg-[#EAB64A] transition-all duration-300"
                  style={{width: `${pctUsed}%`}}
                />
              </span>
            </span>
          </span>

          <ChevronRight
            className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#EAB64A]"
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
          onSiteShared={() => {
            if (profile && onProfileUpdated) {
              onProfileUpdated({
                ...profile,
                og_site_shared_at: new Date().toISOString(),
              });
            }
          }}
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
        className="group flex h-full w-full flex-col justify-between gap-2.5 rounded-2xl border border-[#EAB64A]/28 bg-white p-3.5 text-left transition-colors hover:border-[#EAB64A]/55 dark:border-[#EAB64A]/24 dark:bg-[var(--aftloz-surface)] dark:hover:border-[#EAB64A]/45"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EAB64A]/15 text-[#9E731A] dark:text-[#F5CC70]">
              {myOgNumber ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : isClosed ? (
                <Lock className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Award className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-[13px] font-bold text-zinc-900 dark:text-white">
                {myOgNumber
                  ? `Founding Member · OG #${myOgNumber}`
                  : isClosed
                    ? 'Founding 100 Closed'
                    : `OG Spots · ${remaining} / ${totalCap} left`}
              </p>
              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                {myOgNumber
                  ? 'Permanent badge active across Aftloz'
                  : isClosed
                    ? 'All 100 founding spots claimed'
                    : '1 demo · Share link · 1 trade or 3d streak'}
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-[#9E731A] transition-transform group-hover:translate-x-0.5 dark:text-[#F5CC70]">
            <span>{myOgNumber ? 'View' : isClosed ? 'Info' : 'Claim'}</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>

        <div className="space-y-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.09]">
            <div
              className="h-full rounded-full bg-[#EAB64A] transition-all duration-300"
              style={{width: `${pctUsed}%`}}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
            <span>{claimed} claimed</span>
            <span>{totalCap} max</span>
          </div>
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
        onSiteShared={() => {
          if (profile && onProfileUpdated) {
            onProfileUpdated({
              ...profile,
              og_site_shared_at: new Date().toISOString(),
            });
          }
        }}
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
