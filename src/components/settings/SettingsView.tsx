import type {Session, User} from '@supabase/supabase-js';
import {
  AlertTriangle,
  Check,
  Clock,
  LogIn,
  Moon,
  Palette,
  RefreshCw,
  Save,
  Sun,
  Trash2,
  UserCog,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect, useState, type FormEvent} from 'react';
import {AFTLOZ_THEMES, useTheme} from '../../context/ThemeContext';
import {useToast} from '../../context/ToastContext';
import {displayNameSchema, usernameSchema} from '../../lib/validation';
import {authService, getHandleCooldownInfo} from '../../services/authService';
import type {AuthProviderType, Profile} from '../../types/database';
import {DiscordLogoIcon, ProviderBadge} from '../layout/ProviderBadge';
import {CreditsView} from '../layout/CreditsView';

interface SettingsViewProps {
  user: User | null;
  session?: Session | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  onProfileUpdated?: (profile: Profile) => void;
  onAccountDeleted: () => void;
  onOpenSignIn: (reason?: string) => void;
  onNavigateToProfile?: (username: string) => void;
}

export function SettingsView({
  user,
  session,
  profile,
  provider,
  onProfileUpdated,
  onAccountDeleted,
  onOpenSignIn,
  onNavigateToProfile,
}: SettingsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const {theme, setTheme} = useTheme();
  const {showError, showSuccess} = useToast();

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [handleInput, setHandleInput] = useState(profile?.username ?? '');
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [syncingDiscord, setSyncingDiscord] = useState(false);

  const [confirmInput, setConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.display_name ?? '');
    setHandleInput(profile?.username ?? '');
    setAccountError(null);
  }, [profile]);

  const cooldownInfo = getHandleCooldownInfo(profile);
  const expectedHandle = profile?.username ? `@${profile.username}` : '';
  const isConfirmed =
    Boolean(expectedHandle) && confirmInput.trim() === expectedHandle;

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !profile || savingAccount) return;
    setAccountError(null);

    const parsedDisplay = displayNameSchema.safeParse(displayName);
    if (!parsedDisplay.success) {
      setAccountError(
        parsedDisplay.error.issues[0]?.message ?? 'Invalid display name.',
      );
      return;
    }

    const trimmedHandle = handleInput.trim();
    const handleChanged =
      trimmedHandle.toLowerCase() !== (profile.username ?? '').toLowerCase();

    if (handleChanged) {
      if (cooldownInfo.isLocked) {
        setAccountError(
          `@handle can only be changed once every 7 days. Next change available in ${cooldownInfo.remainingLabel}.`,
        );
        return;
      }
      const parsedHandle = usernameSchema.safeParse(trimmedHandle);
      if (!parsedHandle.success) {
        setAccountError(
          parsedHandle.error.issues[0]?.message ?? 'Invalid @handle.',
        );
        return;
      }
    }

    setSavingAccount(true);
    try {
      const updated = await authService.updateAccountNames(user, profile, {
        displayName: parsedDisplay.data,
        username: handleChanged ? trimmedHandle : profile.username ?? undefined,
      });
      onProfileUpdated?.(updated);
      showSuccess(
        'Account updated',
        updated.display_name ? updated.display_name : `@${updated.username}`,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not update account.';
      setAccountError(msg);
      showError('Update failed', msg);
    } finally {
      setSavingAccount(false);
    }
  };

  const handleSyncDiscord = async () => {
    if (!user || provider !== 'discord' || syncingDiscord) return;
    setSyncingDiscord(true);
    try {
      const res = await authService.syncProfileFromDiscord(user, session ?? null, {
        force: true,
        currentProfile: profile,
      });
      if (res.needsReauth) {
        await authService.signInWithOAuth('discord');
        return;
      }
      if (res.profile) {
        onProfileUpdated?.(res.profile);
      }
      showSuccess('Discord synced', 'Avatar, banner & accent updated from Discord.');
    } catch (err) {
      showError('Discord sync failed', err);
    } finally {
      setSyncingDiscord(false);
    }
  };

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
          Theme Studio, display name, @handle, and account controls.
        </p>
      </div>

      {/* Theme Studio (5 Themes) */}
      <section
        aria-labelledby="settings-appearance-heading"
        className="aftloz-card rounded-2xl border border-zinc-200/80 p-5 sm:p-6 dark:border-white/[0.08]"
      >
        <div className="flex items-center gap-2.5">
          <div className="aftloz-accent-soft flex h-9 w-9 items-center justify-center rounded-xl border">
            <Palette className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="settings-appearance-heading"
              className="font-display text-base font-bold text-zinc-900 dark:text-white"
            >
              Theme Studio
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              5 sound-system palettes — switches instantly across surfaces &amp; players.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {AFTLOZ_THEMES.map((opt) => {
            const active = theme === opt.id;
            const ModeIcon = opt.isDark ? Moon : Sun;
            return (
              <motion.button
                key={opt.id}
                type="button"
                whileHover={prefersReducedMotion ? undefined : {y: -2}}
                whileTap={prefersReducedMotion ? undefined : {scale: 0.98}}
                onClick={() => {
                  setTheme(opt.id);
                  showSuccess('Theme updated', opt.label);
                }}
                aria-pressed={active}
                style={
                  active
                    ? {
                        borderColor: opt.accentHex,
                        boxShadow: `0 0 26px -12px ${opt.accentHex}`,
                      }
                    : undefined
                }
                className={`group flex min-h-[106px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                  active
                    ? 'bg-zinc-50 dark:bg-[var(--aftloz-bg)]'
                    : 'border-zinc-200/80 bg-zinc-50/70 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]/60 dark:hover:border-white/[0.16]'
                }`}
              >
                {/* Live Mini Preview Bar */}
                <div className="flex w-full items-center justify-between gap-2">
                  <div
                    className="flex items-center gap-1.5 rounded-lg border border-black/10 px-2 py-1 dark:border-white/10"
                    style={{backgroundColor: opt.bgHex}}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/20"
                      style={{backgroundColor: opt.surfaceHex}}
                      aria-hidden="true"
                    />
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{backgroundColor: opt.accentHex}}
                      aria-hidden="true"
                    />
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{backgroundColor: opt.secondaryHex}}
                      aria-hidden="true"
                    />
                  </div>

                  {active ? (
                    <motion.span
                      layoutId="settings-theme-check"
                      transition={{type: 'spring', stiffness: 450, damping: 28}}
                      className="flex h-5 w-5 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: opt.accentHex,
                        color: opt.accentContrastHex,
                      }}
                    >
                      <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                    </motion.span>
                  ) : (
                    <ModeIcon
                      className="h-4 w-4 text-zinc-400 dark:text-zinc-500"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="mt-3">
                  <p className="text-xs font-extrabold text-zinc-900 dark:text-white">
                    {opt.label}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                    {opt.subtitle}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Account Identity */}
      <section
        aria-labelledby="settings-account-heading"
        className="aftloz-card rounded-2xl border border-zinc-200/80 p-5 sm:p-6 dark:border-white/[0.08]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFB800]/15 text-amber-600 dark:text-[#FFB800]">
              <UserCog className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="settings-account-heading"
                className="font-display text-base font-bold text-zinc-900 dark:text-white"
              >
                Account & Identity
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Display Name has 0 cooldown; @handle changes once every 7 days.
              </p>
            </div>
          </div>

          {provider ? <ProviderBadge provider={provider} /> : null}
        </div>

        {user && profile ? (
          <form onSubmit={handleSaveAccount} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-display-name"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  Display Name
                </label>
                <input
                  id="settings-display-name"
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setAccountError(null);
                  }}
                  placeholder="Optional public name"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Shown on posts &amp; profile without changing @{profile.username ?? 'handle'}.
                </p>
              </div>

              <div>
                <label
                  htmlFor="settings-handle"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  Unique @handle
                </label>
                <div
                  className={`mt-1.5 flex min-h-[44px] items-center overflow-hidden rounded-xl border bg-zinc-50 dark:bg-[var(--aftloz-bg)] ${
                    cooldownInfo.isLocked
                      ? 'border-zinc-200 opacity-70 dark:border-white/[0.08]'
                      : 'border-zinc-200/80 focus-within:border-[var(--aftloz-accent)] dark:border-white/[0.08]'
                  }`}
                >
                  <span className="pl-3.5 text-sm font-bold text-zinc-400">@</span>
                  <input
                    id="settings-handle"
                    type="text"
                    maxLength={20}
                    disabled={cooldownInfo.isLocked}
                    value={handleInput}
                    onChange={(e) => {
                      setHandleInput(e.target.value);
                      setAccountError(null);
                    }}
                    className="h-full w-full bg-transparent px-2 py-2.5 text-sm text-zinc-900 focus:outline-none disabled:cursor-not-allowed dark:text-zinc-100"
                  />
                </div>
                {cooldownInfo.isLocked ? (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-[#FFB800]">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>
                      Next handle change available in {cooldownInfo.remainingLabel}
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    3–20 chars · 7-day cooldown after changing.
                  </p>
                )}
              </div>
            </div>

            {accountError ? (
              <p className="rounded-xl border border-[#FF4D5A]/35 bg-[#FF4D5A]/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                {accountError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {provider === 'discord' ? (
                <button
                  type="button"
                  onClick={() => void handleSyncDiscord()}
                  disabled={syncingDiscord}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#5865F2]/45 bg-[#5865F2]/15 px-4 text-xs font-bold text-[#4752C4] transition-colors hover:bg-[#5865F2]/25 disabled:opacity-50 dark:text-[#9AA4FF]"
                >
                  {syncingDiscord ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <DiscordLogoIcon className="h-4 w-4" />
                  )}
                  <span>
                    {syncingDiscord ? 'Syncing Discord...' : 'Sync from Discord'}
                  </span>
                </button>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={savingAccount}
                className="aftloz-accent-bg inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{savingAccount ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              Sign in with Discord or Google to customize your Display Name or @handle.
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenSignIn('Sign in with Discord or Google to manage your account.')
              }
              className="aftloz-accent-bg inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          </div>
        )}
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
              , all of your demos, comments, and reactions.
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
                onOpenSignIn(
                  'Sign in with Discord or Google to manage account settings.',
                )
              }
              className="aftloz-accent-bg inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          </div>
        )}
      </section>

      {/* Credits & Platform Stack (moved from main sidebar) */}
      <section aria-labelledby="settings-credits-heading" className="space-y-3 pt-2">
        <h2
          id="settings-credits-heading"
          className="font-display text-base font-bold text-zinc-900 dark:text-white"
        >
          Credits &amp; Platform
        </h2>
        <CreditsView onNavigateToProfile={onNavigateToProfile ?? (() => undefined)} />
      </section>
    </motion.div>
  );
}
