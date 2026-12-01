import {ArrowRight, FileAudio, Film, LogIn, ShieldCheck} from 'lucide-react';
import type {AppRoute} from '../../lib/routing';

interface HomeViewProps {
  isSignedIn: boolean;
  audioCount: number;
  videoCount: number;
  onNavigate: (route: AppRoute) => void;
  onOpenSignIn: (reason?: string) => void;
}

export function HomeView({
  isSignedIn,
  audioCount,
  videoCount,
  onNavigate,
  onOpenSignIn,
}: HomeViewProps) {
  return (
    <section
      aria-label="AFTLOZ Home"
      className="relative flex min-h-[calc(100vh-9rem)] flex-col items-center justify-center py-8 sm:py-12"
    >
      {/* Subtle sound-system ambient glow behind centered logo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(0,240,255,0.16)_0%,rgba(255,184,0,0.06)_45%,transparent_72%)] blur-2xl sm:h-[460px] sm:w-[460px]"
      />

      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center">
        {/* Centered AFTLOZ Swoosh Logo Showcase */}
        <div className="relative flex flex-col items-center">
          <div className="flex h-28 w-28 items-center justify-center rounded-3xl border border-zinc-200/80 bg-white/80 text-zinc-900 shadow-xl shadow-cyan-500/5 backdrop-blur-md sm:h-32 sm:w-32 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]/85 dark:text-white dark:shadow-[0_0_50px_rgba(0,240,255,0.12)]">
            <svg
              viewBox="0 0 64 64"
              fill="none"
              aria-hidden="true"
              className="h-20 w-20 sm:h-24 sm:w-24"
            >
              <path
                d="M34.5 7L12.5 54H22.2L26.9 43.2H40.8L44.2 54H53.8L38.8 7H34.5ZM30.1 35.8L35.1 23.6L38.7 35.8H30.1Z"
                fill="currentColor"
              />
              <path
                d="M6 39.5C18.5 31.8 35.5 29.2 58.5 32.8C44.8 34.4 28.5 37.8 11.2 46.4C8.9 47.5 6.8 44.3 6 39.5Z"
                fill="#00F0FF"
              />
            </svg>
          </div>

          <span className="mt-5 font-display text-xs font-extrabold uppercase tracking-[0.28em] text-cyan-700 dark:text-[#00F0FF]">
            AFTLOZ
          </span>

          <h1
            className="mt-2 font-display font-extrabold tracking-tight text-zinc-900 dark:text-white"
            style={{
              fontSize: 'clamp(2rem, 4.5vw, 3.25rem)',
              lineHeight: 1.08,
              textWrap: 'balance',
            }}
          >
            All For The Love Of Zounds
          </h1>

          <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-600 sm:text-base dark:text-zinc-400">
            Trade siren and bass demos, watch rig snippets, and connect with verified Pasifika sound crews.
          </p>
        </div>

        {/* Sleek Quick-Action Navigation */}
        <div className="mt-8 flex w-full max-w-xl flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez', mediaTab: 'audio'})}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#00F0FF] px-5 text-sm font-extrabold text-[#05080d] shadow-lg shadow-[#00F0FF]/20 transition-all hover:brightness-110 active:scale-[0.98] whitespace-nowrap"
          >
            <FileAudio className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Explore Audio Trades</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez', mediaTab: 'video'})}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-bold text-zinc-800 transition-colors hover:border-[#00F0FF]/50 hover:text-cyan-700 whitespace-nowrap dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100 dark:hover:text-[#00F0FF]"
          >
            <Film className="h-4 w-4 shrink-0 text-[#00F0FF]" aria-hidden="true" />
            <span>Video Snippets</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'crews'})}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-bold text-zinc-800 transition-colors hover:border-[#FFB800]/55 hover:text-amber-700 whitespace-nowrap dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100 dark:hover:text-[#FFB800]"
          >
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFB800]" aria-hidden="true" />
            <span>Crews</span>
          </button>

          {!isSignedIn ? (
            <button
              type="button"
              onClick={() => onOpenSignIn()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-sm font-bold text-zinc-700 transition-colors hover:bg-zinc-100 whitespace-nowrap dark:border-zinc-700 dark:bg-transparent dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          ) : null}
        </div>

        {/* Minimalist Directory Links */}
        <div className="mt-10 grid w-full max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez', mediaTab: 'audio'})}
            className="group flex items-center justify-between rounded-xl border border-zinc-200/90 bg-white/75 px-4 py-3 text-left transition-colors hover:border-[#00F0FF]/45 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]/70"
          >
            <div>
              <span className="block text-xs font-bold text-zinc-900 group-hover:text-cyan-700 dark:text-white dark:group-hover:text-[#00F0FF]">
                Audio Trades
              </span>
              <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                Waveforms &amp; drops
              </span>
            </div>
            <span className="font-mono text-sm font-extrabold tabular-nums text-zinc-700 dark:text-zinc-300">
              {audioCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez', mediaTab: 'video'})}
            className="group flex items-center justify-between rounded-xl border border-zinc-200/90 bg-white/75 px-4 py-3 text-left transition-colors hover:border-[#00F0FF]/45 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]/70"
          >
            <div>
              <span className="block text-xs font-bold text-zinc-900 group-hover:text-cyan-700 dark:text-white dark:group-hover:text-[#00F0FF]">
                Video Snippets
              </span>
              <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                Rig clips &amp; tests
              </span>
            </div>
            <span className="font-mono text-sm font-extrabold tabular-nums text-zinc-700 dark:text-zinc-300">
              {videoCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'crews'})}
            className="group flex items-center justify-between rounded-xl border border-zinc-200/90 bg-white/75 px-4 py-3 text-left transition-colors hover:border-[#FFB800]/50 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]/70"
          >
            <div>
              <span className="block text-xs font-bold text-zinc-900 group-hover:text-amber-700 dark:text-white dark:group-hover:text-[#FFB800]">
                Crews
              </span>
              <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                Verified roster
              </span>
            </div>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#FFB800]"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </section>
  );
}
