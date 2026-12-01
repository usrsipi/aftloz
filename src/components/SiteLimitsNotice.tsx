import {Clock, FileCheck2, Info, Link2, ShieldAlert, Sparkles} from 'lucide-react';
import {UPLOAD_COOLDOWN_CONFIG} from '../config/rateLimits';

interface SiteLimitsNoticeProps {
  compact?: boolean;
}

export function SiteLimitsNotice({compact = false}: SiteLimitsNoticeProps) {
  const items = [
    {
      icon: Clock,
      title: 'Drop Cooldown',
      detail: `${UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES} min wait between posts · max ${UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_PER_WINDOW} per hour.`,
    },
    {
      icon: FileCheck2,
      title: 'File Caps',
      detail: '35 MB max for audio & video clips · 8 MB max for profile banners.',
    },
    {
      icon: Link2,
      title: 'Profile Links',
      detail: 'YouTube, Discord & TikTok links only.',
    },
    {
      icon: ShieldAlert,
      title: 'Separate Logins',
      detail: 'Discord and Google create separate accounts.',
    },
    {
      icon: Sparkles,
      title: 'Early Beta',
      detail: 'Still growing — features and limits may change.',
    },
  ];

  if (compact) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-[#0B0D10]">
        <div className="flex items-center gap-2 font-bold text-zinc-800 dark:text-zinc-200">
          <Info className="h-3.5 w-3.5 text-teal-500" aria-hidden="true" />
          <span>Site Limits</span>
        </div>
        <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          <li>
            {UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES}m cooldown between drops (max{' '}
            {UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_PER_WINDOW}/hr).
          </li>
          <li>35 MB max audio/video · 8 MB max banner.</li>
          <li>Discord &amp; Google stay separate accounts.</li>
        </ul>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="site-limits-heading"
      className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-[#14181F]"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <Info className="h-4 w-4" aria-hidden="true" />
        </div>
        <h2
          id="site-limits-heading"
          className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-white"
        >
          Site Limits
        </h2>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[#0B0D10]"
            >
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4 shrink-0 text-teal-500" aria-hidden="true" />
                <h3 className="font-display text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </h3>
              </div>
              <p className="mt-1 text-xs leading-snug text-zinc-600 dark:text-zinc-400">
                {item.detail}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
