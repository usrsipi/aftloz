import {
  Award,
  Check,
  Flame,
  Loader2,
  Lock,
  LogIn,
  MessageSquareHeart,
  Music2,
  Sparkles,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {useToast} from '../../context/ToastContext';
import {
  OG_FOUNDING_CAP,
  OG_REQUIRED_ACTIONS,
  OG_REQUIRED_DEMOS,
  OG_REQUIRED_STREAK,
  OG_REQUIRED_TRADES,
  ogService,
  type OgSpotsStatus,
  type OgUserProgress,
} from '../../services/ogService';
import type {AuthProviderType, Profile} from '../../types/database';
import {OgFoundingBadge} from './OgFoundingBadge';

interface OgFoundingModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: OgSpotsStatus | null;
  isSignedIn: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  onOpenSignIn?: (reason?: string) => void;
  onClaimed?: (ogNumber: number) => void;
}

export function OgFoundingModal({
  isOpen,
  onClose,
  status,
  isSignedIn,
  userId,
  provider,
  profile,
  onOpenSignIn,
  onClaimed,
}: OgFoundingModalProps) {
  const {showError, showSuccess} = useToast();
  const [progress, setProgress] = useState<OgUserProgress | null>(null);
  const [loading, setLoading] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimedNumber, setClaimedNumber] = useState<number | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    setClaimError(null);
    setClaimedNumber(
      typeof profile?.og_number === 'number' && profile.og_number > 0
        ? profile.og_number
        : null,
    );

    if (!isSignedIn || !userId || !provider) {
      setProgress(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    void ogService
      .fetchUserOgProgress(userId, provider, profile)
      .then((res) => {
        if (cancelled) return;
        setProgress(res);
        if (res.ogNumber) {
          setClaimedNumber(res.ogNumber);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, isSignedIn, userId, provider, profile]);

  const handleClaim = async () => {
    if (!provider || claiming) return;
    setClaiming(true);
    setClaimError(null);
    try {
      const res = await ogService.claimOgBadge(provider);
      if (res.success && res.ogNumber) {
        setClaimedNumber(res.ogNumber);
        showSuccess('Founding 100 Claimed!', `Welcome, OG #${res.ogNumber}`);
        onClaimed?.(res.ogNumber);
      } else {
        const msg = res.message || 'Could not claim OG badge right now.';
        setClaimError(msg);
        showError('Claim unavailable', msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not claim OG badge.';
      setClaimError(msg);
      showError('Claim failed', msg);
    } finally {
      setClaiming(false);
    }
  };

  if (typeof document === 'undefined') return null;

  const totalCap = status?.totalCap ?? OG_FOUNDING_CAP;
  const remaining = status?.remainingCount ?? OG_FOUNDING_CAP;
  const claimed = status?.claimedCount ?? 0;
  const isClosed = status?.isClosed ?? false;
  const pctUsed = Math.min(100, Math.max(0, Math.round((claimed / totalCap) * 100)));

  const effectiveOgNumber = claimedNumber ?? progress?.ogNumber ?? null;

  const steps = [
    {
      id: 'demo',
      label: 'Drop at least 1 Demo',
      hint: 'Audio, video, YouTube, Spotify, or TikTok',
      current: `${Math.min(progress?.demosCount ?? 0, OG_REQUIRED_DEMOS)} / ${OG_REQUIRED_DEMOS}`,
      done: Boolean(progress?.hasDemo),
      icon: Music2,
    },
    {
      id: 'actions',
      label: '5 Community Actions',
      hint: 'Combined likes/reactions + comments',
      current: `${Math.min(progress?.communityActionsCount ?? 0, OG_REQUIRED_ACTIONS)} / ${OG_REQUIRED_ACTIONS}`,
      done: Boolean(progress?.hasActions),
      icon: MessageSquareHeart,
    },
    {
      id: 'trade_streak',
      label: '1 Completed Trade or 3-Day Streak',
      hint: `${progress?.tradesCount ?? profile?.successful_trades_count ?? 0}/${OG_REQUIRED_TRADES} Trade · ${progress?.streakDays ?? profile?.streak_days ?? 0}/${OG_REQUIRED_STREAK}d streak`,
      current: progress?.hasTradeOrStreak ? 'Done' : 'In progress',
      done: Boolean(progress?.hasTradeOrStreak),
      icon: Flame,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="og-founding-title"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[3px]"
          onClick={onClose}
        >
          <motion.div
            initial={{opacity: 0, scale: 0.96, y: 10}}
            animate={{opacity: 1, scale: 1, y: 0}}
            exit={{opacity: 0, scale: 0.97, y: 8}}
            transition={{duration: 0.18, ease: [0.22, 1, 0.36, 1]}}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-2xl dark:border-white/[0.09] dark:bg-[#14161B]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200/75 px-5 py-4 dark:border-white/[0.07]">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5B44C]/35 bg-[#E5B44C]/12 text-[#9E731A] dark:text-[#F0CA73]">
                  <Award className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="og-founding-title"
                    className="font-display text-base font-extrabold text-zinc-900 dark:text-white"
                  >
                    Founding 100 (OG)
                  </h2>
                  <p className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                    {isClosed ? 'Founding 100 Closed' : `${remaining} / ${totalCap} spots left`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Founding 100 dialog"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {/* Progress Meter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span>{claimed} founding badges earned</span>
                  <span className="font-mono tabular-nums">{pctUsed}% full</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-[#E5B44C] transition-all duration-300"
                    style={{width: `${pctUsed}%`}}
                  />
                </div>
              </div>

              {effectiveOgNumber ? (
                <div className="aftloz-unlock-pop rounded-xl border border-[#E5B44C]/40 bg-[#E5B44C]/10 p-4 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#E5B44C]" aria-hidden="true" />
                    <OgFoundingBadge ogNumber={effectiveOgNumber} size="sm" />
                    <Sparkles className="h-4 w-4 text-[#E5B44C]" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-display text-sm font-bold text-zinc-900 dark:text-white">
                    You earned Founding Spot #{effectiveOgNumber}
                  </p>
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                    Your permanent OG badge now appears next to your name across profiles, feeds, comments, and the member roster.
                  </p>
                </div>
              ) : (
                <>
                  {/* Checklist */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                        Earned Checklist (Anti-Ghost)
                      </p>
                      {isSignedIn && !loading ? (
                        <span className="font-mono text-[10px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                          {completedCount} / 3 complete
                        </span>
                      ) : null}
                    </div>

                    {loading ? (
                      <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-200/70 py-6 text-xs text-zinc-500 dark:border-white/[0.06] dark:text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-[#E5B44C]" />
                        <span>Checking your progress...</span>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {steps.map((step) => {
                          const Icon = step.icon;
                          return (
                            <div
                              key={step.id}
                              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                                step.done
                                  ? 'border-[#2EC28A]/30 bg-[#2EC28A]/[0.07]'
                                  : 'border-zinc-200/80 bg-zinc-50/70 dark:border-white/[0.06] dark:bg-white/[0.02]'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                    step.done
                                      ? 'bg-[#2EC28A]/20 text-[#1B8A5F] dark:text-[#5BE0AA]'
                                      : 'bg-zinc-200/70 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                                  }`}
                                >
                                  {step.done ? (
                                    <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                                  ) : (
                                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                    {step.label}
                                  </p>
                                  <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                    {step.hint}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`shrink-0 font-mono text-[10px] font-bold tabular-nums ${
                                  step.done
                                    ? 'text-[#1B8A5F] dark:text-[#5BE0AA]'
                                    : 'text-zinc-500 dark:text-zinc-400'
                                }`}
                              >
                                {step.current}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {claimError ? (
                    <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                      {claimError}
                    </p>
                  ) : null}

                  {/* Action CTA */}
                  {isClosed ? (
                    <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-4 py-3 text-xs font-semibold text-zinc-500 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-400">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>All 100 Founding Spots Are Closed</span>
                    </div>
                  ) : !isSignedIn ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSignIn?.('Sign in to track and claim a Founding 100 OG spot.');
                      }}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#E5B44C] px-4 text-xs font-extrabold text-[#0B0C0E] transition-all hover:brightness-105"
                    >
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                      <span>Sign In to Earn OG</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!progress?.isEligible || claiming || loading}
                      onClick={() => void handleClaim()}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#E5B44C] px-4 text-xs font-extrabold text-[#0B0C0E] transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {claiming ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Claiming Spot...</span>
                        </>
                      ) : (
                        <>
                          <Award className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {progress?.isEligible
                              ? 'Claim OG Badge'
                              : `Complete ${3 - completedCount} more requirement${3 - completedCount === 1 ? '' : 's'}`}
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
