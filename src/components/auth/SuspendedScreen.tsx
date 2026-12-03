import {Clock, LogOut, ShieldAlert} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {Profile} from '../../types/database';

interface SuspendedScreenProps {
  profile: Profile;
  until: string | null;
  reason: string | null;
  onSignOut: () => Promise<void>;
}

function formatRemaining(untilIso: string): string {
  const diffMs = new Date(untilIso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Ending now';

  const totalSec = Math.ceil(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days > 0) return `${days}d ${hours}h ${mins}m left`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s left`;
  return `${mins}m ${String(secs).padStart(2, '0')}s left`;
}

export function SuspendedScreen({
  profile,
  until,
  reason,
  onSignOut,
}: SuspendedScreenProps) {
  const [signingOut, setSigningOut] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!until) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(timer);
  }, [until]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } catch {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-[var(--aftloz-bg)]">
      <div className="w-full max-w-md rounded-2xl border border-[#FF4D5A]/45 bg-white p-6 text-center shadow-2xl dark:bg-[var(--aftloz-surface)] dark:shadow-[0_0_50px_-15px_rgba(255,77,90,0.3)]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FF4D5A]/40 bg-[#FF4D5A]/12 text-[#FF4D5A]">
          <ShieldAlert className="h-7 w-7" aria-hidden="true" />
        </div>

        <h1 className="mt-4 font-display text-2xl font-extrabold text-zinc-900 dark:text-white">
          Account Temporarily Suspended
        </h1>

        {profile.username ? (
          <p className="mt-2 font-mono text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            @{profile.username}
          </p>
        ) : null}

        {reason?.trim() ? (
          <div className="mt-5 rounded-xl border border-[#FF4D5A]/30 bg-[#FF4D5A]/8 p-4 text-left">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
              Note
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-zinc-800 dark:text-zinc-100">
              {reason.trim()}
            </p>
          </div>
        ) : null}

        {until ? (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 font-mono text-xs font-semibold tabular-nums text-amber-800 dark:text-[#FFB800]">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {formatRemaining(until)} · Ends {new Date(until).toLocaleString()}
            </span>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="mt-6 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-100 px-4 text-sm font-bold text-zinc-800 hover:bg-zinc-200 disabled:opacity-50 dark:border-zinc-700 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:hover:bg-zinc-800"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
        </button>
      </div>
    </div>
  );
}
