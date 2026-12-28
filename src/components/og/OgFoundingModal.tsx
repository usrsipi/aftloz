import {
  Award,
  Check,
  Copy,
  Flame,
  Loader2,
  Lock,
  LogIn,
  Music2,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {useToast} from '../../context/ToastContext';
import {
  AFTLOZ_SHARE_URL,
  OG_FOUNDING_CAP,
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
  onSiteShared?: () => void;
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
  onSiteShared,
}: OgFoundingModalProps) {
  const {showError, showSuccess} = useToast();
  const [progress, setProgress] = useState<OgUserProgress | null>(null);
  const [loading, setLoading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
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
    setCopiedLink(false);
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

  const handleShareSite = async (preferCopy = false) => {
    if (sharing) return;
    setSharing(true);
    setClaimError(null);
    try {
      let sharedOrCopied = false;
      if (!preferCopy && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'Aftloz — All For The Love Of Zounds',
            text: 'Check out Aftloz, a community demo sharing and private trade hub.',
            url: AFTLOZ_SHARE_URL,
          });
          sharedOrCopied = true;
        } catch (err) {
          // User cancelled native share sheet; don't mark as shared if aborted
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
        }
      }

      if (!sharedOrCopied) {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(AFTLOZ_SHARE_URL);
        } else {
          const input = document.createElement('input');
          input.value = AFTLOZ_SHARE_URL;
          document.body.appendChild(input);
          input.select();
          document.execCommand('copy');
          document.body.removeChild(input);
        }
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
        showSuccess('Link copied', AFTLOZ_SHARE_URL);
      } else {
        showSuccess('Thanks for sharing Aftloz!');
      }

      if (isSignedIn && userId && provider) {
        await ogService.markSiteShared(userId, provider);
        setProgress((prev) => {
          if (!prev) return prev;
          const next = {...prev, hasSharedSite: true};
          next.isEligible = next.hasDemo && next.hasSharedSite && next.hasTradeOrStreak;
          return next;
        });
        onSiteShared?.();
      }
    } catch {
      showError('Could not share link', 'Copy https://aftloz.usrsipi.workers.dev manually.');
    } finally {
      setSharing(false);
    }
  };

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

  const hasDemo = Boolean(progress?.hasDemo);
  const hasSharedSite = Boolean(progress?.hasSharedSite);
  const hasTradeOrStreak = Boolean(progress?.hasTradeOrStreak);
  const completedCount = [hasDemo, hasSharedSite, hasTradeOrStreak].filter(Boolean).length;

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="og-founding-title"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-[3px]"
          onClick={onClose}
        >
          <motion.div
            initial={{opacity: 0, scale: 0.96, y: 10}}
            animate={{opacity: 1, scale: 1, y: 0}}
            exit={{opacity: 0, scale: 0.97, y: 8}}
            transition={{duration: 0.18, ease: [0.22, 1, 0.36, 1]}}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#14161D]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200/75 px-5 py-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#EAB64A]/35 bg-[#EAB64A]/15 text-[#9E731A] dark:text-[#F5CC70]">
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
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span>{claimed} founding badges earned</span>
                  <span className="font-mono tabular-nums">{pctUsed}% full</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.09]">
                  <div
                    className="h-full rounded-full bg-[#EAB64A] transition-all duration-300"
                    style={{width: `${pctUsed}%`}}
                  />
                </div>
              </div>

              {effectiveOgNumber ? (
                <div className="aftloz-unlock-pop rounded-xl border border-[#EAB64A]/40 bg-[#EAB64A]/12 p-4 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#EAB64A]" aria-hidden="true" />
                    <OgFoundingBadge ogNumber={effectiveOgNumber} size="sm" />
                    <Sparkles className="h-4 w-4 text-[#EAB64A]" aria-hidden="true" />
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
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                        Complete 3 tasks to earn your badge
                      </p>
                      {isSignedIn && !loading ? (
                        <span className="font-mono text-[11px] font-semibold tabular-nums text-zinc-600 dark:text-zinc-300">
                          {completedCount} / 3 done
                        </span>
                      ) : null}
                    </div>

                    {loading ? (
                      <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-200/70 py-6 text-xs text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400">
                        <Loader2 className="h-4 w-4 animate-spin text-[#EAB64A]" />
                        <span>Checking your progress...</span>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {/* Task 1: Drop 1 Demo */}
                        <div
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                            hasDemo
                              ? 'border-[#30C98E]/35 bg-[#30C98E]/[0.08]'
                              : 'border-zinc-200/80 bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                hasDemo
                                  ? 'bg-[#30C98E]/20 text-[#1B8A5F] dark:text-[#65E5B4]'
                                  : 'bg-zinc-200/70 text-zinc-500 dark:bg-white/[0.08] dark:text-zinc-300'
                              }`}
                            >
                              {hasDemo ? (
                                <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                              ) : (
                                <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                Drop at least 1 Demo
                              </p>
                              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                Audio, video, YouTube, Spotify, or TikTok
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                              hasDemo
                                ? 'text-[#1B8A5F] dark:text-[#65E5B4]'
                                : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {Math.min(progress?.demosCount ?? 0, OG_REQUIRED_DEMOS)} / {OG_REQUIRED_DEMOS}
                          </span>
                        </div>

                        {/* Task 2: Share Aftloz Link */}
                        <div
                          className={`rounded-xl border px-3.5 py-2.5 ${
                            hasSharedSite
                              ? 'border-[#30C98E]/35 bg-[#30C98E]/[0.08]'
                              : 'border-zinc-200/80 bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                  hasSharedSite
                                    ? 'bg-[#30C98E]/20 text-[#1B8A5F] dark:text-[#65E5B4]'
                                    : 'bg-zinc-200/70 text-zinc-500 dark:bg-white/[0.08] dark:text-zinc-300'
                                }`}
                              >
                                {hasSharedSite ? (
                                  <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                                ) : (
                                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  Share Aftloz Link
                                </p>
                                <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                  aftloz.usrsipi.workers.dev
                                </p>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                                hasSharedSite
                                  ? 'text-[#1B8A5F] dark:text-[#65E5B4]'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {hasSharedSite ? 'Done' : '0 / 1'}
                            </span>
                          </div>
                          {!hasSharedSite ? (
                            <div className="mt-2.5 flex items-center gap-2 pl-9">
                              <button
                                type="button"
                                disabled={sharing}
                                onClick={() => void handleShareSite(false)}
                                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-[#EAB64A] px-3 text-[11px] font-bold text-[#0E0F12] transition-all hover:brightness-105 disabled:opacity-60"
                              >
                                <Share2 className="h-3 w-3" aria-hidden="true" />
                                <span>{sharing ? 'Sharing...' : 'Share Aftloz'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={sharing}
                                onClick={() => void handleShareSite(true)}
                                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[11px] font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-zinc-200 dark:hover:bg-white/[0.1]"
                              >
                                {copiedLink ? (
                                  <Check className="h-3 w-3 text-[#30C98E]" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                )}
                                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                              </button>
                            </div>
                          ) : null}
                        </div>

                        {/* Task 3: 1 Trade or 3-Day Streak */}
                        <div
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                            hasTradeOrStreak
                              ? 'border-[#30C98E]/35 bg-[#30C98E]/[0.08]'
                              : 'border-zinc-200/80 bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                hasTradeOrStreak
                                  ? 'bg-[#30C98E]/20 text-[#1B8A5F] dark:text-[#65E5B4]'
                                  : 'bg-zinc-200/70 text-zinc-500 dark:bg-white/[0.08] dark:text-zinc-300'
                              }`}
                            >
                              {hasTradeOrStreak ? (
                                <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                              ) : (
                                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                Complete 1 Trade OR 3-Day Streak
                              </p>
                              <p className="truncate text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                                {progress?.tradesCount ?? profile?.successful_trades_count ?? 0}/{OG_REQUIRED_TRADES} Trade · {progress?.streakDays ?? profile?.streak_days ?? 0}/{OG_REQUIRED_STREAK}d streak
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                              hasTradeOrStreak
                                ? 'text-[#1B8A5F] dark:text-[#65E5B4]'
                                : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {hasTradeOrStreak ? 'Done' : 'In progress'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {claimError ? (
                    <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                      {claimError}
                    </p>
                  ) : null}

                  {isClosed ? (
                    <div className="flex items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-4 py-3 text-xs font-semibold text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400">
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
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#EAB64A] px-4 text-xs font-extrabold text-[#0E0F12] transition-all hover:brightness-105"
                    >
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                      <span>Sign In to Earn OG</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!progress?.isEligible || claiming || loading}
                      onClick={() => void handleClaim()}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#EAB64A] px-4 text-xs font-extrabold text-[#0E0F12] transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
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
                              : `Complete ${3 - completedCount} more task${3 - completedCount === 1 ? '' : 's'}`}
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
