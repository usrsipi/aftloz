import {Clock, LogOut, ShieldAlert} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {Profile} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';

interface SuspendedScreenProps {
  profile: Profile;
  permanent: boolean;
  until: string | null;
  reason: string | null;
  onSignOut: () => Promise<void>;
}

function formatRemaining(untilIso: string): string {
  const diffMs = new Date(untilIso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Ending soon';
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function SuspendedScreen({
  profile,
  permanent,
  until,
  reason,
  onSignOut,
}: SuspendedScreenProps) {
  const [signingOut, setSigningOut] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (permanent || !until) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [permanent, until]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } catch {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-[#090a0f]">
      <div className="w-full max-w-md rounded-2xl border border-[#FF4D5A]/45 bg-white p-6 text-center shadow-2xl dark:bg-[#11141c] dark:shadow-[0_0_50px_-15px_rgba(255,77,90,0.3)]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FF4D5A]/40 bg-[#FF4D5A]/12 text-[#FF4D5A]">
          <ShieldAlert className="h-7 w-7" aria-hidden="true" />
        </div>

        <h1 className="mt-4 font-display text-2xl font-extrabold text-zinc-900 dark:text-white">
          {permanent ? 'Account Banned' : 'Account Timed Out'}
        </h1>

        <div className="mt-2 flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          {profile.username ? (
            <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-200">
              @{profile.username}
            </span>
          ) : null}
          <ProviderBadge provider={profile.provider} compact />
        </div>

        <div className="mt-5 rounded-xl border border-[#FF4D5A]/30 bg-[#FF4D5A]/8 p-4 text-left">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
            Reason
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-zinc-800 dark:text-zinc-100">
            {reason?.trim() || 'This account was moderated by the AFTLOZ team.'}
          </p>
        </div>

        {!permanent && until ? (
          <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:text-[#FFB800]">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {formatRemaining(until)} · Ends{' '}
              {new Date(until).toLocaleString()}
            </span>
          </div>
        ) : (
          <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
            This ban is permanent.
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="mt-6 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-100 px-4 text-sm font-bold text-zinc-800 hover:bg-zinc-200 disabled:opacity-50 dark:border-zinc-700 dark:bg-[#090a0f] dark:text-zinc-100 dark:hover:bg-zinc-800"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
        </button>
      </div>
    </div>
  );
}
