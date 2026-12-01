import type {User} from '@supabase/supabase-js';
import {
  AlertTriangle,
  Check,
  Disc3,
  LogIn,
  Moon,
  Palette,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useState, type FormEvent} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {useTheme, type ThemeMode} from '../../context/ThemeContext';
import {useToast} from '../../context/ToastContext';
import {authService} from '../../services/authService';
import type {AuthProviderType, Profile} from '../../types/database';

interface SettingsViewProps {
  user: User | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  onAccountDeleted: () => void;
  onOpenSignIn: (reason?: string) => void;
}

const THEME_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  subtitle: string;
  swatchClass: string;
  icon: typeof Moon;
}> = [
  {
    id: 'dark',
    label: 'Dark',
    subtitle: 'Studio slate & cyan',
    swatchClass: 'bg-[#090a0f] border-[#1f2432]',
    icon: Moon,
  },
  {
    id: 'light',
    label: 'Light',
    subtitle: 'Daylight studio white',
    swatchClass: 'bg-zinc-100 border-zinc-300',
    icon: Sun,
  },
  {
    id: 'obsidian',
    label: 'Sound-System Obsidian',
    subtitle: 'Pitch-black subwoofer glow',
    swatchClass: 'bg-[#030407] border-[#00F0FF]/40',
    icon: Sparkles,
  },
];

export function SettingsView({
  user,
  profile,
  provider,
  onAccountDeleted,
  onOpenSignIn,
}: SettingsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const {theme, setTheme} = useTheme();
  const {defaultVolume, autoPlayNext, setDefaultVolume, setAutoPlayNext} =
    useAudioPlayer();
  const {showError, showSuccess} = useToast();

  const [confirmInput, setConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const expectedHandle = profile?.username ? `@${profile.username}` : '';
  const isConfirmed =
    Boolean(expectedHandle) && confirmInput.trim() === expectedHandle;

  const volumePercent = Math.round(defaultVolume * 100);

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isConfirmed || deleting) return;

    setDeleteError(null);
    setDeleting(true);
    try {
      await authService.deleteAccount(user);
      showSuccess('Account deleted', 'Your AFTLOZ data has been removed.');
      onAccountDeleted();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not delete your account.';
      setDeleteError(msg);
      showError('Delete failed', msg);
      setDeleting(false);
    }
  };

  return (
    <motion.div
      initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
      className="mx-auto max-w-3xl space-y-6"
    >
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          Settings
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          Customize your AFTLOZ theme, audio playback, and account controls.
        </p>
      </div>

      {/* Appearance */}
      <section
        aria-labelledby="settings-appearance-heading"
        className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#00F0FF]/12 text-cyan-600 dark:text-[#00F0FF]">
            <Palette className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="settings-appearance-heading"
              className="font-display text-base font-bold text-zinc-900 dark:text-white"
            >
              Appearance
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Switch between Dark, Light, and Sound-System Obsidian surfaces.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                aria-pressed={active}
                className={`flex min-h-[76px] flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-[#00F0FF] bg-[#00F0FF]/10 shadow-[0_0_20px_-10px_rgba(0,240,255,0.55)]'
                    : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:hover:border-zinc-700'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-4 w-4 rounded-full border ${opt.swatchClass}`}
                      aria-hidden="true"
                    />
                    <Icon
                      className={`h-4 w-4 ${
                        active
                          ? 'text-cyan-700 dark:text-[#00F0FF]'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  {active ? (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#00F0FF] text-[#05080d]">
                      <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                    </span>
                  ) : null}
                </div>

                <div className="mt-2.5">
                  <p className="text-xs font-extrabold text-zinc-900 dark:text-white">
                    {opt.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {opt.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Audio Preferences */}
      <section
        aria-labelledby="settings-audio-heading"
        className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFB800]/15 text-amber-600 dark:text-[#FFB800]">
            <Sliders className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="settings-audio-heading"
              className="font-display text-base font-bold text-zinc-900 dark:text-white"
            >
              Audio Preferences
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Saved locally for your Tradez playback sessions.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-5">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="settings-default-volume"
                className="flex items-center gap-2 text-xs font-bold text-zinc-800 dark:text-zinc-200"
              >
                <Volume2 className="h-4 w-4 text-[#00F0FF]" aria-hidden="true" />
                <span>Default Volume</span>
              </label>
              <span className="font-mono text-xs font-bold tabular-nums text-cyan-700 dark:text-[#00F0FF]">
                {volumePercent}%
              </span>
            </div>

            <div className="relative mt-3 flex h-7 items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full bg-[#00F0FF]"
                  style={{width: `${volumePercent}%`}}
                />
              </div>
              <input
                id="settings-default-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={volumePercent}
                onChange={(e) => setDefaultVolume(Number(e.target.value) / 100)}
                className="aftloz-scrub relative z-10 h-6 w-full"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
            <div className="flex items-start gap-2.5">
              <Disc3 className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB800]" aria-hidden="true" />
              <div>
                <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  Auto-Play Next Track
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Automatically play the next demo in the active feed when one finishes.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoPlayNext}
              aria-label="Toggle auto-play next track"
              onClick={() => setAutoPlayNext(!autoPlayNext)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00F0FF] ${
                autoPlayNext
                  ? 'border-[#00F0FF] bg-[#00F0FF]'
                  : 'border-zinc-300 bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  autoPlayNext ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Danger Zone */}
      <section
        aria-labelledby="settings-danger-heading"
        className="rounded-2xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/[0.06] p-5 sm:p-6 dark:border-[#FF4D5A]/40 dark:bg-[#FF4D5A]/[0.07]"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF4D5A]/20 text-[#FF4D5A]">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="settings-danger-heading"
              className="font-display text-base font-extrabold text-rose-700 dark:text-[#FF4D5A]"
            >
              Danger Zone
            </h2>
            <p className="text-xs text-rose-700/80 dark:text-rose-200/80">
              Permanent account deletion cannot be undone.
            </p>
          </div>
        </div>

        {user && profile ? (
          <form onSubmit={handleDeleteAccount} className="mt-4 space-y-4">
            <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              Deleting your{' '}
              <span className="font-bold capitalize">
                {provider ?? 'AFTLOZ'}
              </span>{' '}
              account will permanently delete{' '}
              <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                {expectedHandle}
              </span>
              , all of your Tradez demos, comments, and reactions.
            </p>

            <div>
              <label
                htmlFor="confirm-delete-handle"
                className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
              >
                Type{' '}
                <span className="rounded bg-[#FF4D5A]/15 px-1.5 py-0.5 font-mono font-bold text-rose-700 dark:text-rose-300">
                  {expectedHandle}
                </span>{' '}
                to confirm
              </label>
              <input
                id="confirm-delete-handle"
                type="text"
                value={confirmInput}
                onChange={(e) => {
                  setConfirmInput(e.target.value);
                  setDeleteError(null);
                }}
                placeholder={expectedHandle}
                disabled={deleting}
                autoComplete="off"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#FF4D5A]/40 bg-white px-3.5 font-mono text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#FF4D5A] focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-600"
              />
            </div>

            {deleteError ? (
              <p className="rounded-xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/15 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200">
                {deleteError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={!isConfirmed || deleting}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FF4D5A] px-5 text-xs font-extrabold text-white shadow-lg shadow-[#FF4D5A]/25 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{deleting ? 'Deleting Account...' : 'Delete My Account'}</span>
            </button>
          </form>
        ) : (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              Sign in with Discord or Google to manage or delete an account.
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenSignIn('Sign in with Discord or Google to manage account settings.')
              }
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#00F0FF] px-4 text-xs font-extrabold text-[#05080d] hover:brightness-110 whitespace-nowrap shrink-0"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          </div>
        )}
      </section>
    </motion.div>
  );
}
