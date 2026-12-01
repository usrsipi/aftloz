import {
  ArrowUpRight,
  AudioWaveform,
  ChevronRight,
  Cloud,
  Database,
  Globe,
  Sparkles,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useState} from 'react';
import {SiteLimitsNotice} from './SiteLimitsNotice';

interface CreditsViewProps {
  onNavigateToProfile: (username: string) => void;
}

interface BuiltWithTool {
  id: string;
  name: string;
  role: string;
  explanation: string;
  icon: typeof Sparkles;
  accentClass: string;
}

const BUILT_WITH_TOOLS: BuiltWithTool[] = [
  {
    id: 'gemini',
    name: 'Google AI Studio & Gemini',
    role: 'App Co-Builder',
    explanation:
      'Helped architect, write, and refine the React, TypeScript, waveform, and responsive UI components powering AFTLOZ.',
    icon: Sparkles,
    accentClass: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers',
    role: 'Global Hosting',
    explanation:
      'Serves the fast static AFTLOZ web app worldwide at aftloz.usrsipi.workers.dev with SPA route fallback for profile links.',
    icon: Globe,
    accentClass: 'text-orange-400 bg-orange-500/15 border-orange-500/30',
  },
  {
    id: 'supabase',
    name: 'Supabase',
    role: 'Auth, Database & Edge Functions',
    explanation:
      'Powers separate Discord and Google logins, stores profiles, posts, reactions, and threaded comments, and signs uploads securely.',
    icon: Database,
    accentClass: 'text-teal-400 bg-teal-500/15 border-teal-500/30',
  },
  {
    id: 'cloudinary',
    name: 'Cloudinary',
    role: 'Audio, Video & Banner CDN',
    explanation:
      'Hosts and streams uploaded audio demo tracks, short video snippets, and custom creator profile banners.',
    icon: Cloud,
    accentClass: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
  },
  {
    id: 'media-ui',
    name: 'WaveSurfer.js & Emoji Picker',
    role: 'Interactive Media & Chat',
    explanation:
      'Draws real interactive audio waveforms from uploaded tracks and powers the full Google-style emoji picker inside comments.',
    icon: AudioWaveform,
    accentClass: 'text-rose-400 bg-rose-500/15 border-rose-500/30',
  },
];

export function CreditsView({onNavigateToProfile}: CreditsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedToolId, setSelectedToolId] = useState<string>(BUILT_WITH_TOOLS[0].id);

  const selectedTool =
    BUILT_WITH_TOOLS.find((t) => t.id === selectedToolId) ?? BUILT_WITH_TOOLS[0];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Cinematic Tongan-Inspired Creator Spotlight */}
      <motion.section
        initial={prefersReducedMotion ? false : {opacity: 0, y: 14}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.4, ease: [0.16, 1, 0.3, 1]}}
        className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-[#0D0E12] p-6 text-white shadow-2xl sm:p-10"
      >
        {/* Atmospheric Tongan crimson + warm ngatu gold + obsidian gradient backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(220,38,38,0.26),transparent_50%),radial-gradient(circle_at_15%_85%,rgba(245,158,11,0.2),transparent_50%),linear-gradient(145deg,#171115_0%,#0B0D10_58%,#131010_100%)]"
        />

        {/* Kupesi / Ngatu geometric diamond & manulua-inspired SVG line art */}
        <svg
          viewBox="0 0 800 220"
          fill="none"
          aria-hidden="true"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
        >
          <path
            d="M0 110H800M0 30H800M0 190H800"
            stroke="#F59E0B"
            strokeOpacity="0.35"
            strokeWidth="1"
          />
          <g stroke="#DC2626" strokeWidth="1.2">
            <path d="M60 110L110 60L160 110L110 160Z" />
            <path d="M220 110L270 60L320 110L270 160Z" />
            <path d="M380 110L430 60L480 110L430 160Z" />
            <path d="M540 110L590 60L640 110L590 160Z" />
            <path d="M700 110L750 60L800 110L750 160Z" />
          </g>
          <g stroke="#F59E0B" strokeWidth="1" strokeOpacity="0.65">
            <path d="M110 78L142 110L110 142L78 110Z" />
            <path d="M270 78L302 110L270 142L238 110Z" />
            <path d="M430 78L462 110L430 142L398 110Z" />
            <path d="M590 78L622 110L590 142L558 110Z" />
            <path d="M750 78L782 110L750 142L718 110Z" />
          </g>
        </svg>

        <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl">
            <p className="text-xs font-semibold tracking-wider text-amber-400">
              Malo e lelei · Stylah Tongan Craft
            </p>

            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-balance text-white sm:text-5xl">
              Made by{' '}
              <button
                type="button"
                onClick={() => onNavigateToProfile('usrsipi')}
                className="inline-flex items-center gap-1.5 text-rose-400 underline decoration-amber-400/60 decoration-2 underline-offset-4 transition-colors hover:text-amber-300"
              >
                <span>@usrsipi</span>
                <ArrowUpRight className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
              </button>
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-zinc-300 sm:text-base">
              Built for the Pasifika &amp; Tongan sound community—giving creators a
              fast, free space to drop audio demos, share video previews, and trade
              clean tracks with zero clutter.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToProfile('usrsipi')}
            className="flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-2xl border border-amber-400/40 bg-gradient-to-r from-rose-600 to-amber-600 px-5 text-xs font-bold text-white shadow-lg shadow-rose-950/40 transition-transform hover:scale-[1.02] active:scale-[0.98]"
          >
            <span>Visit @usrsipi Profile</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </motion.section>

      {/* Interactive "How This Site Was Built" Showcase */}
      <section
        aria-labelledby="how-built-heading"
        className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-[#14181F]"
      >
        <div>
          <h2
            id="how-built-heading"
            className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-white"
          >
            How This Site Was Built
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            AFTLOZ was not hand-coded 100% solo from scratch—it was designed, guided,
            and assembled with AI development tools and modern free-tier cloud services.
            Tap any tool below to see what it does:
          </p>
        </div>

        <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {BUILT_WITH_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isSelected = tool.id === selectedTool.id;
            return (
              <motion.button
                key={tool.id}
                type="button"
                onClick={() => setSelectedToolId(tool.id)}
                whileTap={prefersReducedMotion ? undefined : {scale: 0.98}}
                aria-pressed={isSelected}
                className={`flex min-h-[72px] items-center gap-3 rounded-xl border p-3.5 text-left transition-all duration-150 ${
                  isSelected
                    ? 'border-teal-500/70 bg-teal-500/10 shadow-sm'
                    : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0B0D10] dark:hover:border-zinc-700 dark:hover:bg-zinc-800/60'
                }`}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tool.accentClass}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-sm font-bold text-zinc-900 dark:text-white">
                    {tool.name}
                  </span>
                  <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                    {tool.role}
                  </span>
                </span>
              </motion.button>
            );
          })}
        </div>

        {/* Active tool 1-sentence plain-English explanation */}
        <motion.div
          key={selectedTool.id}
          initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.18}}
          className="mt-4 rounded-xl border border-teal-500/30 bg-teal-500/[0.06] p-4"
        >
          <p className="text-xs font-bold text-teal-700 dark:text-teal-300">
            {selectedTool.name} · {selectedTool.role}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
            {selectedTool.explanation}
          </p>
        </motion.div>
      </section>

      {/* Site Limits & Info */}
      <SiteLimitsNotice />
    </div>
  );
}
