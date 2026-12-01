import {Clock, FileCheck2, Info, Link2, ShieldAlert, Sparkles} from 'lucide-react';
import {UPLOAD_COOLDOWN_CONFIG} from '../config/rateLimits';

interface SiteLimitsNoticeProps {
  compact?: boolean;
}

export function SiteLimitsNotice({compact = false}: SiteLimitsNoticeProps) {
  const items = [
    {
      icon: Clock,
      title: 'Upload Cooldown Timer',
      detail: `To protect free-tier bandwidth, users wait ${UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES} minutes between drops (max ${UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_PER_WINDOW} posts per ${UPLOAD_COOLDOWN_CONFIG.WINDOW_MINUTES} minutes).`,
    },
    {
      icon: FileCheck2,
      title: 'File Size & Format Caps',
      detail:
        'Audio demos (.mp3, .m4a, .aac, .ogg, .wav) and video snippets (.mp4, .mov, .webm, .m4v) are capped at 35 MB. Profile banners are capped at 8 MB.',
    },
    {
      icon: Link2,
      title: 'YouTube & Discord Links Only',
      detail:
        'Creator profiles currently support YouTube channels and Discord handles/invites only.',
    },
    {
      icon: ShieldAlert,
      title: 'Separate Login Accounts',
      detail:
        'Discord Sign-In and Google Sign-In create separate AFTLOZ accounts and are not merged.',
    },
    {
      icon: Sparkles,
      title: 'Early Beta Version',
      detail:
        'AFTLOZ is an early community release—features, limits, or stored data may evolve or reset if needed.',
    },
  ];

  if (compact) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-[#0B0D10]">
        <div className="flex items-center gap-2 font-semibold text-zinc-800 dark:text-zinc-200">
          <Info className="h-3.5 w-3.5 text-teal-500" aria-hidden="true" />
          <span>Site Limits &amp; Beta Info</span>
        </div>
        <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          <li>
            Cooldown: {UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES}m between drops (max{' '}
            {UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_PER_WINDOW}/{UPLOAD_COOLDOWN_CONFIG.WINDOW_MINUTES}m) to protect monthly free-tier caps.
          </li>
          <li>Max size: 35 MB for audio/video demos · 8 MB for profile banners.</li>
          <li>Early beta: Discord &amp; Google stay separate; features may evolve.</li>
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
        <div>
          <h2
            id="site-limits-heading"
            className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-white"
          >
            Site Limits &amp; Current Info
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            How AFTLOZ stays free, fast, and fair for everyone
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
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
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                {item.detail}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
