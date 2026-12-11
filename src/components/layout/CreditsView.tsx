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
import type {Profile} from '../../types/database';
import {SiteLimitsBanner} from './SiteLimitsBanner';

interface CreditsViewProps {
  currentProfile?: Profile | null;
  onNavigateToProfile: (username: string) => void;
}

interface BuiltWithTool {
  id: string;
  name: string;
  tag: string;
  oneLiner: string;
  icon: typeof Sparkles;
}

interface OwnerCreditProfile {
  id: string;
  username: string | null;
  display_name?: string | null;
  avatar_url: string | null;
  is_owner?: boolean;
}

const BUILT_WITH_TOOLS: BuiltWithTool[] = [
  {
    id: 'gemini',
    name: 'Google AI Studio & Gemini',
    tag: 'Studio Engineering',
    oneLiner: 'Powers rapid interface prototyping and studio engineering workflows.',
    icon: Sparkles,
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    tag: 'Edge Hosting',
    oneLiner: 'Keeps AFTLOZ low-latency and online globally.',
    icon: Globe,
  },
  {
    id: 'supabase',
    name: 'Supabase',
    tag: 'Auth & Realtime',
    oneLiner: 'Runs Discord & Google OAuth, Verify Vault, Siren rooms, and live broadcasts.',
    icon: Database,
  },
  {
    id: 'cloudinary',
    name: 'Cloudinary',
    tag: 'Media CDN',
    oneLiner: 'Streams audio demos, video clips, and profile media.',
    icon: Cloud,
  },
  {
    id: 'wavesurfer',
    name: 'WaveSurfer & KLIPY',
    tag: 'Waveforms & GIFs',
    oneLiner: 'Renders studio audio waveforms and live GIF/sticker reactions.',
    icon: AudioWaveform,
  },
];

export function CreditsView({
  currentProfile,
  onNavigateToProfile,
}: CreditsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedToolId, setSelectedToolId] = useState<string>(BUILT_WITH_TOOLS[0].id);
  const [ownerProfile, setOwnerProfile] = useState<OwnerCreditProfile | null>(() =>
    currentProfile?.is_owner === true ? currentProfile : null,
  );

  useEffect(() => {
    if (currentProfile?.is_owner === true) {
      setOwnerProfile(currentProfile);
      return;
    }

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
  }, [currentProfile]);

  const ownerHandle = ownerProfile?.username?.trim() || null;
  const ownerDisplay = ownerProfile
    ? getDisplayName(ownerProfile, ownerHandle ? `@${ownerHandle}` : 'Platform Owner')
    : 'Platform Owner';

  const selectedTool =
    BUILT_WITH_TOOLS.find((t) => t.id === selectedToolId) ?? BUILT_WITH_TOOLS[0];

  return (
    <div className="space-y-5">
      {/* Creator Attribution Showcase */}
      <motion.div
        initial={prefersReducedMotion ? false : {opacity: 0, y: 8}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
        className="relative flex min-h-[156px] items-center overflow-hidden rounded-2xl border border-zinc-200/80 bg-[#0b0b0f] p-6 text-white dark:border-white/[0.08]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_18%,rgba(229,169,60,0.16),transparent_52%),radial-gradient(circle_at_12%_88%,rgba(255,255,255,0.06),transparent_48%)]"
        />

        <svg
          viewBox="0 0 800 200"
          fill="none"
          aria-hidden="true"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
        >
          <path d="M0 100H800" stroke="#e5a93c" strokeOpacity="0.45" strokeWidth="1" />
          <g stroke="#e5a93c" strokeWidth="1">
            <path d="M70 100L110 60L150 100L110 140Z" />
            <path d="M230 100L270 60L310 100L270 140Z" />
            <path d="M390 100L430 60L470 100L430 140Z" />
            <path d="M550 100L590 60L630 100L590 140Z" />
            <path d="M710 100L750 60L790 100L750 140Z" />
          </g>
        </svg>

        <div className="relative z-10 flex w-full flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
              Platform Creator
            </p>
            <h3 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Created by{' '}
              {ownerHandle ? (
                <button
                  type="button"
                  onClick={() => onNavigateToProfile(ownerHandle)}
                  className="inline-flex items-center gap-1 text-[var(--aftloz-accent)] underline decoration-[var(--aftloz-accent)]/50 decoration-2 underline-offset-4 transition-colors hover:brightness-110"
                >
                  <span>{ownerDisplay}</span>
                  <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                </button>
              ) : (
                <span className="text-[var(--aftloz-accent)]">{ownerDisplay}</span>
              )}
            </h3>
          </div>

          {ownerHandle ? (
            <button
              type="button"
              onClick={() => onNavigateToProfile(ownerHandle)}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-white/15 bg-white/[0.06] px-4 font-mono text-xs font-bold text-white transition-colors hover:border-[var(--aftloz-accent-border)] hover:text-[var(--aftloz-accent)] sm:self-auto"
            >
              <span>@{ownerHandle}</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </motion.div>

      {/* Platform Stack */}
      <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold tracking-tight text-zinc-900 dark:text-white">
            Platform Architecture
          </h3>
          <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            Select to inspect
          </span>
        </div>

        <div className="mt-3.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {BUILT_WITH_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isSelected = tool.id === selectedTool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setSelectedToolId(tool.id)}
                aria-pressed={isSelected}
                className={`flex min-h-[58px] items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
                    : 'border-zinc-200/80 bg-zinc-50/70 hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:hover:border-white/[0.15]'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                    isSelected
                      ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent)] text-[var(--aftloz-accent-contrast)]'
                      : 'border-zinc-200 bg-white text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-400'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-zinc-900 dark:text-white">
                    {tool.name}
                  </span>
                  <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {tool.tag}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={selectedTool.id}
            initial={prefersReducedMotion ? false : {opacity: 0, y: 4}}
            animate={{opacity: 1, y: 0}}
            exit={prefersReducedMotion ? undefined : {opacity: 0, y: -3}}
            transition={{duration: 0.14}}
            className="mt-3.5 flex items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/80 px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
          >
            <selectedTool.icon
              className="aftloz-accent-text h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {selectedTool.oneLiner}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      <SiteLimitsBanner />
    </div>
  );
}
