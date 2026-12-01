import {AlertCircle, Moon, Radio, Sun, X} from 'lucide-react';
import {useState} from 'react';
import {TapaPatternDivider} from '../components/TapaPatternDivider';
import {useTheme} from '../context/ThemeContext';
import {useToast} from '../context/ToastContext';
import {authService, type OAuthProvider} from '../services/authService';

interface LandingPageProps {
  authError?: string | null;
  onDismissAuthError?: () => void;
  onOpenCredits?: () => void;
}

function DiscordMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0 fill-current"
      aria-hidden="true"
    >
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 5.04c1.62 0 3.07.56 4.21 1.65l3.15-3.15C17.45 1.77 14.97 1 12 1 7.36 1 3.36 3.66 1.43 7.53l3.67 2.85C5.98 7.21 8.75 5.04 12 5.04Z"
      />
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.21-2.27H12v4.51h6.44a5.51 5.51 0 0 1-2.39 3.62l3.68 2.86c2.15-1.98 3.76-4.9 3.76-8.72Z"
      />
      <path
        fill="#FBBC05"
        d="M5.1 14.62a6.99 6.99 0 0 1 0-4.24L1.43 7.53a11.01 11.01 0 0 0 0 9.94l3.67-2.85Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.68-2.86c-.98.66-2.23 1.06-3.6 1.06-3.25 0-6.02-2.17-6.9-5.34L1.43 16.05C3.36 19.92 7.36 23 12 23Z"
      />
    </svg>
  );
}

function SoundSystemArtwork() {
  return (
    <div className="relative flex h-full min-h-[320px] flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200 bg-[#0D1015] p-6 text-white sm:min-h-[420px] sm:p-8 dark:border-zinc-800">
      {/* Pure CSS multi-layered Pasifika twilight & sound-system glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,rgba(20,184,166,0.22),transparent_52%),radial-gradient(circle_at_20%_80%,rgba(245,158,11,0.16),transparent_48%),linear-gradient(160deg,#141922_0%,#0B0D10_60%,#090B0E_100%)]"
      />

      {/* Crisp inline SVG acoustic horn & dispersion rings */}
      <svg
        viewBox="0 0 420 260"
        fill="none"
        aria-hidden="true"
        className="relative z-10 mx-auto my-auto w-full max-w-[360px]"
      >
        <path
          d="M24 20H396M24 240H396"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1"
        />

        <path
          d="M268 78C294 98 294 162 268 182"
          stroke="#14B8A6"
          strokeOpacity="0.35"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M294 58C330 88 330 172 294 202"
          stroke="#14B8A6"
          strokeOpacity="0.22"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M320 38C366 78 366 182 320 222"
          stroke="#F59E0B"
          strokeOpacity="0.22"
          strokeWidth="2"
          strokeLinecap="round"
        />

        <g>
          <rect
            x="48"
            y="62"
            width="54"
            height="136"
            rx="10"
            fill="#14181F"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1.5"
          />
          <path
            d="M102 92L224 52V208L102 168V92Z"
            fill="url(#hornMetal)"
            stroke="rgba(20,184,166,0.55)"
            strokeWidth="1.5"
          />
          <ellipse
            cx="224"
            cy="130"
            rx="16"
            ry="78"
            fill="#0B0D10"
            stroke="rgba(245,158,11,0.55)"
            strokeWidth="1.5"
          />
          <ellipse
            cx="224"
            cy="130"
            rx="7"
            ry="28"
            fill="#14B8A6"
            fillOpacity="0.25"
            stroke="#14B8A6"
            strokeWidth="1.2"
          />
        </g>

        {/* Tapa notched accent ticks along the speaker frame */}
        <path
          d="M64 84L75 76L86 84L75 92L64 84Z"
          stroke="#F59E0B"
          strokeOpacity="0.7"
          strokeWidth="1.3"
        />
        <path
          d="M64 130L75 122L86 130L75 138L64 130Z"
          stroke="#14B8A6"
          strokeOpacity="0.85"
          strokeWidth="1.3"
        />
        <path
          d="M64 176L75 168L86 176L75 184L64 176Z"
          stroke="#F59E0B"
          strokeOpacity="0.7"
          strokeWidth="1.3"
        />

        <defs>
          <linearGradient
            id="hornMetal"
            x1="102"
            y1="52"
            x2="224"
            y2="208"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#262E3A" />
            <stop offset="50%" stopColor="#161B23" />
            <stop offset="100%" stopColor="#0E1218" />
          </linearGradient>
        </defs>
      </svg>

      <div className="relative z-10 mt-6">
        <div className="flex items-center gap-2 text-xs font-medium text-teal-400">
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Community Audio &amp; Demo Exchange</span>
        </div>
        <p className="mt-1 font-display text-lg font-bold text-white">
          Built for Pasifika music creators &amp; sound crews.
        </p>
      </div>
    </div>
  );
}

export function LandingPage({
  authError,
  onDismissAuthError,
  onOpenCredits,
}: LandingPageProps) {
  const {theme, toggleTheme} = useTheme();
  const {showError} = useToast();
  const [loadingProvider, setLoadingProvider] = useState<OAuthProvider | null>(null);

  const handleOAuth = async (provider: OAuthProvider) => {
    setLoadingProvider(provider);
    try {
      await authService.signInWithOAuth(provider);
    } catch (err) {
      showError(
        `Could not sign in with ${provider === 'discord' ? 'Discord' : 'Google'}`,
        err,
      );
      setLoadingProvider(null);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#0B0D10] dark:text-zinc-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-4 py-5 sm:px-6">
        <span className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 dark:text-white">
          AFTLOZ
        </span>

        <div className="flex items-center gap-3 shrink-0">
          {onOpenCredits ? (
            <button
              type="button"
              onClick={onOpenCredits}
              className="min-h-[44px] rounded-xl px-3 text-xs font-semibold text-zinc-600 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 whitespace-nowrap shrink-0 sm:text-sm dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              Credits &amp; Limits
            </button>
          ) : null}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#14181F] dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6 lg:pt-10">
        <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-semibold tracking-wider text-teal-600 dark:text-teal-400">
              Pasifika Music &amp; Sound-System Hub
            </p>

            <h1 className="mt-3 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-balance text-zinc-900 sm:text-5xl dark:text-white">
              All For The Love Of Zounds
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-zinc-600 dark:text-zinc-300">
              Drop clean audio cuts, share video demo snippets, and connect with crews
              crafting music across the Pacific. Sign in to listen, react, and trade tracks.
            </p>

            {authError ? (
              <div
                role="alert"
                className="mt-6 flex max-w-md items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-rose-700 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold">Sign-in could not be completed</p>
                  <p className="mt-0.5 break-words text-xs leading-relaxed opacity-90">
                    {authError}
                  </p>
                </div>
                {onDismissAuthError ? (
                  <button
                    type="button"
                    onClick={onDismissAuthError}
                    aria-label="Dismiss sign-in error"
                    className="-m-1 flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-500/15 dark:text-rose-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="mt-8 flex max-w-sm flex-col gap-3">
              <button
                type="button"
                onClick={() => handleOAuth('discord')}
                disabled={loadingProvider !== null}
                className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl bg-[#5865F2] px-5 text-sm font-bold text-white shadow-sm transition-all duration-150 hover:bg-[#4752C4] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <DiscordMark />
                <span>
                  {loadingProvider === 'discord'
                    ? 'Connecting Discord...'
                    : 'Continue with Discord'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleOAuth('google')}
                disabled={loadingProvider !== null}
                className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-zinc-300 bg-white px-5 text-sm font-bold text-zinc-900 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-[#14181F] dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                <GoogleMark />
                <span>
                  {loadingProvider === 'google'
                    ? 'Connecting Google...'
                    : 'Continue with Google'}
                </span>
              </button>
            </div>

            <TapaPatternDivider className="mt-10 max-w-md" />

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                  Direct Audio Tradez
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Interactive waveforms for .mp3, .m4a, .aac, .ogg, and .wav.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                  Video Demo Snippets
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Share quick mix previews, live sessions, and work-in-progress clips.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                  Built For Mobile
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Smooth playback and responsive controls on any phone or Chromebook.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <SoundSystemArtwork />
          </div>
        </div>
      </main>
    </div>
  );
}
