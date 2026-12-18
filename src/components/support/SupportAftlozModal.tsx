import {ArrowUpRight, FileText, Heart, Mail, X} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect} from 'react';
import {isSafeHttpUrl} from '../../lib/validation';
import {
  DiscordLogoIcon,
  InstagramLogoIcon,
  TikTokLogoIcon,
} from '../layout/ProviderBadge';

interface SupportAftlozModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenTerms?: (section?: 'terms' | 'privacy' | 'dmca') => void;
}

const COMMUNITY_LINKS = [
  {
    id: 'discord',
    label: 'Discord',
    handle: 'discord.gg/3djsa4egSN',
    href: 'https://discord.gg/3djsa4egSN',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@aftloz.official',
    href: 'https://www.instagram.com/aftloz.official/',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    handle: '@aftloz.official',
    href: 'https://www.tiktok.com/@aftloz.official',
  },
  {
    id: 'email',
    label: 'Support Email',
    handle: 'aftloz-support@googlegroups.com',
    href: 'mailto:aftloz-support@googlegroups.com',
  },
] as const;

export function SupportAftlozModal({
  isOpen,
  onClose,
  onOpenTerms,
}: SupportAftlozModalProps) {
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
                Independent studio built for producers &amp; audio traders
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

        <p className="mt-4 border-t border-zinc-200/70 pt-4 text-xs leading-relaxed text-zinc-600 dark:border-white/[0.07] dark:text-zinc-300">
          Every demo you drop, share with a friend, or follow across our channels keeps Aftloz
          free and growing. Reach out or hang out with us below.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {COMMUNITY_LINKS.map((item) => {
            const isEmail = item.id === 'email';
            return (
              <a
                key={item.id}
                href={item.href}
                target={isEmail ? undefined : '_blank'}
                rel={isEmail ? undefined : 'noopener noreferrer'}
                className="group flex items-center justify-between gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 transition-colors hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                    {item.id === 'discord' ? (
                      <DiscordLogoIcon className="h-4 w-4 text-[#5865F2] dark:text-[#8E9BFF]" />
                    ) : item.id === 'instagram' ? (
                      <InstagramLogoIcon className="h-4 w-4 text-pink-500 dark:text-pink-400" />
                    ) : item.id === 'tiktok' ? (
                      <TikTokLogoIcon className="h-4 w-4 text-zinc-900 dark:text-white" />
                    ) : (
                      <Mail className="aftloz-accent-text h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-white">
                      {item.label}
                    </p>
                    <p className="truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                      {item.handle}
                    </p>
                  </div>
                </div>
                <ArrowUpRight
                  className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--aftloz-accent)]"
                  aria-hidden="true"
                />
              </a>
            );
          })}
        </div>

        {donationUrl ? (
          <a
            href={donationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="aftloz-accent-bg mt-4 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110"
          >
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Donate / Support Development</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : null}

        {onOpenTerms ? (
          <div className="mt-4 flex items-center justify-between border-t border-zinc-200/70 pt-3 text-[11px] text-zinc-500 dark:border-white/[0.07] dark:text-zinc-400">
            <span>Copyright or legal questions?</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTerms('dmca');
              }}
              className="inline-flex items-center gap-1 font-semibold text-[var(--aftloz-accent)] hover:underline"
            >
              <FileText className="h-3 w-3" aria-hidden="true" />
              <span>Terms &amp; DMCA</span>
            </button>
          </div>
        ) : null}
      </motion.div>
    </div>
  );
}
