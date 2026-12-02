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
        className="pointer-events-none absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,var(--aftloz-accent-soft)_0%,rgba(239,68,68,0.06)_48%,transparent_72%)] blur-2xl sm:h-[480px] sm:w-[480px]"
      />

      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center">
        {/* Centered AFTLOZ Swoosh Logo Showcase */}
        <div className="relative flex flex-col items-center">
          <div className="flex h-28 w-28 items-center justify-center rounded-3xl border border-zinc-200/80 bg-white/85 text-zinc-900 shadow-xl backdrop-blur-md sm:h-32 sm:w-32 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]/90 dark:text-white dark:shadow-[0_0_55px_-12px_var(--aftloz-glow)]">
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
                fill="var(--aftloz-accent)"
              />
            </svg>
          </div>

          <span className="aftloz-accent-text mt-5 font-display text-xs font-extrabold uppercase tracking-[0.28em]">
            AFTLOZ
          </span>

          <h1
            className="mt-2 font-display font-extrabold tracking-tight text-zinc-900 dark:text-white"
            style={{
              fontSize: 'clamp(2rem, 4.5vw, 3.35rem)',
              lineHeight: 1.06,
              textWrap: 'balance',
            }}
          >
            All For The Love Of Zounds
          </h1>

          <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-600 sm:text-base dark:text-zinc-400">
            Drop siren &amp; bass demos, trade full tracks 1v1, watch rig clips, and rep your crew.
          </p>
        </div>

        {/* Sleek Quick-Action Navigation */}
        <div className="mt-8 flex w-full max-w-xl flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez', mediaTab: 'audio'})}
            className="aftloz-accent-bg inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold shadow-lg transition-all hover:brightness-110 active:scale-[0.98] whitespace-nowrap"
          >
            <FileAudio className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Explore Audio Demos</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez', mediaTab: 'video'})}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-white px-4 text-sm font-bold text-zinc-800 transition-colors hover:border-[var(--aftloz-accent-border)] whitespace-nowrap dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100"
          >
            <Film className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Video Demos</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'crews'})}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-white px-4 text-sm font-bold text-zinc-800 transition-colors hover:border-amber-500/50 whitespace-nowrap dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100"
          >
            <ShieldCheck className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <span>Community Crew</span>
          </button>

          {!isSignedIn ? (
            <button
              type="button"
              onClick={() => onOpenSignIn()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-4 text-sm font-bold text-zinc-700 transition-colors hover:bg-zinc-100 whitespace-nowrap dark:border-white/[0.1] dark:bg-transparent dark:text-zinc-200 dark:hover:bg-white/[0.05]"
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
            className="group flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white/75 px-4 py-3 text-left transition-colors hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]/75"
          >
            <div>
              <span className="block text-xs font-bold text-zinc-900 group-hover:text-[var(--aftloz-accent)] dark:text-white">
                Audio Demos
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
            className="group flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white/75 px-4 py-3 text-left transition-colors hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]/75"
          >
            <div>
              <span className="block text-xs font-bold text-zinc-900 group-hover:text-[var(--aftloz-accent)] dark:text-white">
                Video Demos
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
            className="group flex items-center justify-between rounded-xl border border-zinc-200/80 bg-white/75 px-4 py-3 text-left transition-colors hover:border-amber-500/45 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]/75"
          >
            <div>
              <span className="block text-xs font-bold text-zinc-900 group-hover:text-amber-500 dark:text-white">
                Community Crew
              </span>
              <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                Join or request
              </span>
            </div>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-amber-500"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </section>
  );
}
