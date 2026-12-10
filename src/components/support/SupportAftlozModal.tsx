import {ArrowUpRight, Heart, ShieldCheck, Smartphone, Sparkles, X} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect} from 'react';
import {isSafeHttpUrl} from '../../lib/validation';

interface SupportAftlozModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DISCORD_INVITE_URL = 'https://discord.gg/3djsa4egSN';

export function SupportAftlozModal({isOpen, onClose}: SupportAftlozModalProps) {
  const prefersReducedMotion = useReducedMotion();

  const rawDonationUrl =
    typeof import.meta.env.VITE_DONATION_URL === 'string'
      ? import.meta.env.VITE_DONATION_URL.trim()
      : '';
  const donationUrl = isSafeHttpUrl(rawDonationUrl) ? rawDonationUrl : null;

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-aftloz-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <motion.div
        initial={prefersReducedMotion ? false : {opacity: 0, y: 12, scale: 0.985}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
        onClick={(e) => e.stopPropagation()}
        className="aftloz-card w-full rounded-t-3xl border border-zinc-200/80 p-5 shadow-2xl sm:max-w-md sm:rounded-2xl sm:p-6 dark:border-white/[0.08]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="aftloz-accent-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border">
              <Heart className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="support-aftloz-title"
                className="font-display text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white"
              >
                Support Aftloz
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Keep independent audio drops &amp; trading online
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close support modal"
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3 border-t border-zinc-200/70 pt-4 text-xs leading-relaxed text-zinc-600 dark:border-white/[0.07] dark:text-zinc-300">
          <p>
            Aftloz is built for producers and sound designers to preview demos, trade tracks
            through Verify Vault escrow, and battle live without paywalls.
          </p>

          <ul className="space-y-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
            <li className="flex items-center gap-2.5">
              <Sparkles className="aftloz-accent-text h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Media streaming bandwidth &amp; storage hosting</span>
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck className="aftloz-accent-text h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Escrow trade rooms &amp; real-time Siren Battle servers</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Smartphone className="aftloz-accent-text h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Dedicated Android app development</span>
            </li>
          </ul>
        </div>

        <div className="mt-5">
          {donationUrl ? (
            <div className="space-y-2.5">
              <a
                href={donationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="aftloz-accent-bg flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110"
              >
                <Heart className="h-4 w-4" aria-hidden="true" />
                <span>Support Aftloz</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <p className="text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                Opens the official Aftloz support page in a new tab.
              </p>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
              <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Direct donation link is not configured yet.
              </p>
              <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                You can still support Aftloz right now by sharing your demos, inviting producers,
                and joining the official Discord community.
              </p>
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3.5 text-xs font-bold text-zinc-800 transition-colors hover:border-[var(--aftloz-accent-border)] hover:text-[var(--aftloz-accent)] dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100"
              >
                <span>Join Aftloz Discord</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
