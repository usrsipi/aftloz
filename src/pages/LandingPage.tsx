import {Moon, Radio, Sun, Volume2} from 'lucide-react';
import {useState} from 'react';
import {TapaPatternDivider} from '../components/TapaPatternDivider';
import {useTheme} from '../context/ThemeContext';
import {useToast} from '../context/ToastContext';
import {authService, type OAuthProvider} from '../services/authService';

const HERO_IMAGE_SRC = '/src/assets/images/aftloz_hero_rig_1796084495502.jpg';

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

export function LandingPage() {
  const {theme, toggleTheme} = useTheme();
  const {showError} = useToast();
  const [loadingProvider, setLoadingProvider] = useState<OAuthProvider | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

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
      {/* Compact Header */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-5 sm:px-6">
        <span className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 dark:text-white">
          AFTLOZ
        </span>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#14181F] dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6 lg:pt-10">
        <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Brand + Auth Gate */}
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-semibold tracking-wider text-teal-600 dark:text-teal-400">
              Pasifika Siren &amp; Sound-System Hub
            </p>

            <h1 className="mt-3 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-balance text-zinc-900 sm:text-5xl dark:text-white">
              All For The Love Of Zounds
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-zinc-600 dark:text-zinc-300">
              Drop clean horn cuts, swap siren mixes, and connect with crews building
              mobile rigs across the Pacific. Sign in to listen, react, and trade tracks.
            </p>

            {/* Sign-in CTAs */}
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
                  Stream .mp3, .m4a, .aac, .ogg, and .wav up to 35 MB.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                  Rig &amp; Horn Notes
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Share driver wiring, amp specs, and trade requests.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                  Built For Mobile
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Fast metadata-first playback that respects phone memory.
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Editorial Pasifika Sound-System Photography */}
          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-900 sm:min-h-[420px] dark:border-zinc-800">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE_SRC}
                  alt="Custom Polynesian street sound-system trunk rig with chrome horn speakers and amplifiers at dusk"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-[#10191A] to-zinc-950 p-8 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-teal-500/30 bg-teal-500/10 text-teal-400">
                    <Volume2 className="h-8 w-8" />
                  </div>
                  <p className="mt-4 font-display text-lg font-bold text-white">
                    AFTLOZ Sound-System Collective
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Pasifika siren &amp; horn rig audio exchange
                  </p>
                </div>
              )}

              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
                <div className="flex items-center gap-2 text-xs font-medium text-teal-300">
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Community Audio Exchange</span>
                </div>
                <p className="mt-1 font-display text-lg font-bold text-white">
                  Built for the siren &amp; street-zound crews.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
