import {
  ArrowUpRight,
  AudioWaveform,
  Cloud,
  Database,
  Globe,
  Sparkles,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {useEffect, useState} from 'react';
import {getDisplayName} from '../../lib/profileDisplay';
import {getSupabaseClient} from '../../lib/supabase';
import {SiteLimitsBanner} from './SiteLimitsBanner';

interface CreditsViewProps {
  onNavigateToProfile: (username: string) => void;
}

interface BuiltWithTool {
  id: string;
  name: string;
  tag: string;
  oneLiner: string;
  icon: typeof Sparkles;
  accentClass: string;
}

interface OwnerCreditProfile {
  id: string;
  username: string | null;
  display_name?: string | null;
  avatar_url: string | null;
  is_owner?: boolean;
}

const FALLBACK_OWNER_USERNAME = 'User_Sipi';

const BUILT_WITH_TOOLS: BuiltWithTool[] = [
  {
    id: 'gemini',
    name: 'Google AI Studio & Gemini',
    tag: 'AI Builder',
    oneLiner: 'AI helped design the layout and build the site code.',
    icon: Sparkles,
    accentClass: 'text-[#FFB800] bg-[#FFB800]/15 border-[#FFB800]/30',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    tag: 'Hosting',
    oneLiner: 'Keeps AFTLOZ fast and online worldwide.',
    icon: Globe,
    accentClass: 'text-orange-400 bg-orange-500/15 border-orange-500/30',
  },
  {
    id: 'supabase',
    name: 'Supabase',
    tag: 'Accounts & Data',
    oneLiner: 'Runs Discord & Google logins, posts, reactions, and comments.',
    icon: Database,
    accentClass: 'text-[#00F0FF] bg-[#00F0FF]/15 border-[#00F0FF]/30',
  },
  {
    id: 'cloudinary',
    name: 'Cloudinary',
    tag: 'Media',
    oneLiner: 'Stores and plays every track, video clip, and profile banner.',
    icon: Cloud,
    accentClass: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
  },
  {
    id: 'wavesurfer',
    name: 'WaveSurfer & KLIPY',
    tag: 'Player & Media',
    oneLiner: 'Draws interactive audio waveforms and powers live GIFs and stickers.',
    icon: AudioWaveform,
    accentClass: 'text-[#FF4D5A] bg-[#FF4D5A]/15 border-[#FF4D5A]/30',
  },
];

export function CreditsView({onNavigateToProfile}: CreditsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedToolId, setSelectedToolId] = useState<string>(BUILT_WITH_TOOLS[0].id);
  const [ownerProfile, setOwnerProfile] = useState<OwnerCreditProfile | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadActiveOwner = async () => {
      try {
        const supabase = getSupabaseClient();
        const {data} = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, is_owner')
          .eq('is_owner', true)
          .order('created_at', {ascending: true})
          .limit(1)
          .maybeSingle();

        if (!cancelled && data) {
          setOwnerProfile(data as OwnerCreditProfile);
        }
      } catch {
        // Keep graceful fallback
      }
    };
    void loadActiveOwner();
    return () => {
      cancelled = true;
    };
  }, []);

  const ownerHandle = ownerProfile?.username?.trim() || FALLBACK_OWNER_USERNAME;
  const ownerDisplay = ownerProfile
    ? getDisplayName(ownerProfile, `@${ownerHandle}`)
    : `@${ownerHandle}`;

  const selectedTool =
    BUILT_WITH_TOOLS.find((t) => t.id === selectedToolId) ?? BUILT_WITH_TOOLS[0];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Proud Tongan Ngatu / Kupesi Showcase — Dynamically links to active Owner profile */}
      <motion.section
        initial={prefersReducedMotion ? false : {opacity: 0, y: 12}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.35, ease: [0.16, 1, 0.3, 1]}}
        className="relative flex min-h-[210px] items-center overflow-hidden rounded-3xl border border-zinc-800 bg-[#090a0f] p-7 text-white shadow-2xl sm:min-h-[240px] sm:p-11"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_18%,rgba(220,38,38,0.34),transparent_52%),radial-gradient(circle_at_15%_85%,rgba(255,184,0,0.24),transparent_50%),linear-gradient(145deg,#181014_0%,#090a0f_60%,#130F0F_100%)]"
        />

        <svg
          viewBox="0 0 800 240"
          fill="none"
          aria-hidden="true"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
        >
          <path
            d="M0 120H800M0 32H800M0 208H800"
            stroke="#FFB800"
            strokeOpacity="0.4"
            strokeWidth="1"
          />
          <g stroke="#DC2626" strokeWidth="1.25">
            <path d="M60 120L110 70L160 120L110 170Z" />
            <path d="M220 120L270 70L320 120L270 170Z" />
            <path d="M380 120L430 70L480 120L430 170Z" />
            <path d="M540 120L590 70L640 120L590 170Z" />
            <path d="M700 120L750 70L800 120L750 170Z" />
          </g>
          <g stroke="#FFB800" strokeWidth="1" strokeOpacity="0.7">
            <path d="M110 86L144 120L110 154L76 120Z" />
            <path d="M270 86L304 120L270 154L236 120Z" />
            <path d="M430 86L464 120L430 154L396 120Z" />
            <path d="M590 86L624 120L590 154L556 120Z" />
            <path d="M750 86L784 120L750 154L716 120Z" />
          </g>
        </svg>

        <div className="relative z-10 flex w-full flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Made by{' '}
            <button
              type="button"
              onClick={() => onNavigateToProfile(ownerHandle)}
              className="inline-flex items-center gap-1.5 text-[#FF4D5A] underline decoration-[#FFB800]/75 decoration-2 underline-offset-4 transition-colors hover:text-[#FFB800]"
            >
              <span>{ownerDisplay}</span>
              <ArrowUpRight className="h-6 w-6 sm:h-8 sm:w-8" aria-hidden="true" />
            </button>
          </h1>

          <button
            type="button"
            onClick={() => onNavigateToProfile(ownerHandle)}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 self-start rounded-2xl border border-[#FFB800]/40 bg-gradient-to-r from-[#FF4D5A] to-[#FFB800] px-5 text-xs font-extrabold text-[#05080d] shadow-lg shadow-rose-950/40 transition-transform hover:scale-[1.02] active:scale-[0.98] sm:self-auto"
          >
            <span>@{ownerHandle}</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </motion.section>

      <section
        aria-labelledby="how-built-heading"
        className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-[#1f2432] dark:bg-[#11141c]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="how-built-heading"
            className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-white"
          >
            How AFTLOZ Was Built
          </h2>
          <span className="text-xs font-medium text-zinc-400 dark:text-zinc-500">
            Tap a card
          </span>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {BUILT_WITH_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isSelected = tool.id === selectedTool.id;
            return (
              <motion.button
                key={tool.id}
                type="button"
                onClick={() => setSelectedToolId(tool.id)}
                whileTap={prefersReducedMotion ? undefined : {scale: 0.97}}
                aria-pressed={isSelected}
                className={`flex min-h-[68px] items-center gap-3 rounded-xl border p-3.5 text-left transition-all duration-150 ${
                  isSelected
                    ? 'border-[#00F0FF]/70 bg-[#00F0FF]/10 shadow-sm'
                    : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:hover:border-zinc-700 dark:hover:bg-zinc-800/60'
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
                    {tool.tag}
                  </span>
                </span>
              </motion.button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={selectedTool.id}
            initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
            animate={{opacity: 1, y: 0}}
            exit={prefersReducedMotion ? undefined : {opacity: 0, y: -4}}
            transition={{duration: 0.16}}
            className="mt-4 flex items-center gap-3 rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/[0.06] px-4 py-3.5"
          >
            <selectedTool.icon
              className="h-4 w-4 shrink-0 text-cyan-600 dark:text-[#00F0FF]"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {selectedTool.oneLiner}
            </p>
          </motion.div>
        </AnimatePresence>
      </section>

      <SiteLimitsBanner />
    </div>
  );
}
