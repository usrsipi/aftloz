import type {Session, User} from '@supabase/supabase-js';
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  Check,
  Clock,
  Crown,
  FileText,
  Heart,
  Loader2,
  LogIn,
  Mail,
  Moon,
  RefreshCw,
  Save,
  Sun,
  Trash2,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {AFTLOZ_THEMES, useTheme} from '../../context/ThemeContext';
import {useToast} from '../../context/ToastContext';
import {displayNameSchema, usernameSchema} from '../../lib/validation';
import {authService, getHandleCooldownInfo} from '../../services/authService';
import {uploadService} from '../../services/uploadService';
import type {AuthProviderType, Profile} from '../../types/database';
import {CreditsView} from '../layout/CreditsView';
import {
  DiscordLogoIcon,
  InstagramLogoIcon,
  ProviderBadge,
  TikTokLogoIcon,
} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {CountryFlagPicker} from '../profile/CountryFlag';

interface SettingsViewProps {
  user: User | null;
  session?: Session | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  onProfileUpdated?: (profile: Profile) => void;
  onAccountDeleted: () => void;
  onOpenSignIn: (reason?: string) => void;
  onNavigateToProfile?: (username: string) => void;
  onOpenSupportModal?: () => void;
  onOpenTerms?: (section?: 'terms' | 'privacy' | 'dmca') => void;
}

const OFFICIAL_SOCIALS = [
  {
    id: 'discord',
    label: 'Discord',
    handle: 'discord.gg/3djsa4egSN',
    href: 'https://discord.gg/3djsa4egSN',
    description: 'Community lobby, live siren battles & trade support',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@aftloz.official',
    href: 'https://www.instagram.com/aftloz.official/',
    description: 'Clips, showcases & community highlights',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    handle: '@aftloz.official',
    href: 'https://www.tiktok.com/@aftloz.official',
    description: 'Short drops, battle highlights & sound checks',
  },
] as const;

export function SettingsView({
  user,
  session,
  profile,
  provider,
  onProfileUpdated,
  onAccountDeleted,
  onOpenSignIn,
  onNavigateToProfile,
  onOpenSupportModal,
  onOpenTerms,
}: SettingsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const {theme, setTheme} = useTheme();
  const {showError, showSuccess} = useToast();

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [handleInput, setHandleInput] = useState(profile?.username ?? '');
  const [countryCode, setCountryCode] = useState<string | null>(profile?.country_code ?? null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatar_url ?? null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [syncingDiscord, setSyncingDiscord] = useState(false);

  const [confirmInput, setConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile?.display_name ?? '');
    setHandleInput(profile?.username ?? '');
    setCountryCode(profile?.country_code ?? null);
    setAvatarUrl(profile?.avatar_url ?? null);
    setAccountError(null);
  }, [profile]);

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = uploadService.validateImageFile(file);
    if (!check.valid) {
      showError('Invalid photo', check.error);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      return;
    }
    setAvatarUploading(true);
    try {
      const signed = await uploadService.fetchSignedUploadPayload();
      const uploaded = await uploadService.uploadMediaToCloudinary(file, signed);
      setAvatarUrl(uploaded.secure_url);
      showSuccess('Profile photo ready', 'Click Save Changes to apply it.');
    } catch (err) {
      showError('Photo upload failed', err);
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const isOwnerUser = profile?.is_owner === true;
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
      if (!isOwnerUser && cooldownInfo.isLocked) {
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
        avatarUrl,
        countryCode,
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
      initial={prefersReducedMotion ? false : {opacity: 0, y: 8}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
      className="mx-auto max-w-3xl divide-y divide-zinc-200/75 dark:divide-white/[0.06]"
    >
      <header className="pb-5">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          Settings
        </h1>
      </header>

      {/* Theme Studio */}
      <section aria-labelledby="settings-appearance-heading" className="py-7">
        <div>
          <h2
            id="settings-appearance-heading"
            className="font-display text-base font-bold text-zinc-900 dark:text-white"
          >
            Theme Studio
          </h2>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {AFTLOZ_THEMES.map((opt) => {
            const active = theme === opt.id;
            const ModeIcon = opt.isDark ? Moon : Sun;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTheme(opt.id);
                  showSuccess('Theme updated', opt.label);
                }}
                aria-pressed={active}
                style={active ? {borderColor: opt.accentHex} : undefined}
                className={`group flex min-h-[96px] flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${
                  active
                    ? 'bg-white dark:bg-[var(--aftloz-surface)]'
                    : 'border-zinc-200/80 bg-zinc-50/70 hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]/50 dark:hover:border-white/[0.15]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div
                    className="flex items-center gap-1.5 rounded-md border border-black/10 px-2 py-1 dark:border-white/10"
                    style={{backgroundColor: opt.bgHex}}
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-white/20"
                      style={{backgroundColor: opt.surfaceHex}}
                      aria-hidden="true"
                    />
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{backgroundColor: opt.accentHex}}
                      aria-hidden="true"
                    />
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{backgroundColor: opt.secondaryHex}}
                      aria-hidden="true"
                    />
                  </div>

                  {active ? (
                    <span
                      className="flex h-5 w-5 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: opt.accentHex,
                        color: opt.accentContrastHex,
                      }}
                    >
                      <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                    </span>
                  ) : (
                    <ModeIcon
                      className="h-3.5 w-3.5 text-zinc-400 dark:text-[#a1a1aa]"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="mt-2.5">
                  <p className="text-xs font-bold text-zinc-900 dark:text-white">
                    {opt.label}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                    {opt.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 02 · Account & Identity */}
      <section aria-labelledby="settings-account-heading" className="py-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="settings-account-heading"
                className="font-display text-base font-bold text-zinc-900 dark:text-white"
              >
                Account &amp; Identity
              </h2>
              {isOwnerUser ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--aftloz-accent)]">
                  <Crown className="h-3 w-3" aria-hidden="true" />
                  <span>Owner Unlimited</span>
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {isOwnerUser
                ? 'Display Name and @handle can be changed anytime with zero cooldown.'
                : 'Display Name updates anytime; @handle changes once every 7 days.'}
            </p>
          </div>

          {provider ? <ProviderBadge provider={provider} /> : null}
        </div>

        {user && profile ? (
          <form onSubmit={handleSaveAccount} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-3.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]/50">
                <UserAvatar
                  username={profile.username}
                  avatarUrl={avatarUrl}
                  size="lg"
                  isOwner={isOwnerUser}
                  className="h-14 w-14 shrink-0 ring-2 ring-zinc-200 dark:ring-white/10"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Profile Photo
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={avatarInputRef}
                      id="settings-avatar-upload"
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
                      disabled={savingAccount || avatarUploading}
                      onChange={(e) => void handleAvatarUpload(e)}
                      className="sr-only"
                    />
                    <label
                      htmlFor="settings-avatar-upload"
                      className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/[0.1] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:hover:bg-white/[0.06]"
                    >
                      {avatarUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Camera className="h-3.5 w-3.5" />
                      )}
                      <span>{avatarUploading ? 'Uploading...' : 'Upload Photo'}</span>
                    </label>
                    {avatarUrl ? (
                      <button
                        type="button"
                        disabled={savingAccount || avatarUploading}
                        onClick={() => setAvatarUrl(null)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-zinc-500 transition-colors hover:text-[#B87A70] dark:text-zinc-400 dark:hover:text-[#D19E95]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              <CountryFlagPicker
                id="settings-country-picker"
                label="Country / Flag (optional)"
                value={countryCode}
                onChange={setCountryCode}
                disabled={savingAccount}
              />
            </div>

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
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-white px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                />
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Shown alongside @{profile.username ?? 'handle'} across the feed.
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
                  className={`mt-1.5 flex min-h-[42px] items-center overflow-hidden rounded-xl border bg-white dark:bg-[var(--aftloz-surface)] ${
                    !isOwnerUser && cooldownInfo.isLocked
                      ? 'border-zinc-200 opacity-65 dark:border-white/[0.07]'
                      : 'border-zinc-200/80 focus-within:border-[var(--aftloz-accent)] dark:border-white/[0.08]'
                  }`}
                >
                  <span className="pl-3.5 text-sm font-bold text-zinc-400">@</span>
                  <input
                    id="settings-handle"
                    type="text"
                    maxLength={20}
                    disabled={!isOwnerUser && cooldownInfo.isLocked}
                    value={handleInput}
                    onChange={(e) => {
                      setHandleInput(e.target.value);
                      setAccountError(null);
                    }}
                    className="h-full w-full bg-transparent px-2 py-2.5 text-sm text-zinc-900 focus:outline-none disabled:cursor-not-allowed dark:text-zinc-100"
                  />
                </div>
                {!isOwnerUser && cooldownInfo.isLocked ? (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#7A613E] dark:text-[#DFCFAF]">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>
                      Next change available in {cooldownInfo.remainingLabel}
                    </span>
                  </p>
                ) : isOwnerUser ? (
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    3–20 chars · Owner bypass active (no cooldown).
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    3–20 chars · 7-day cooldown after changing.
                  </p>
                )}
              </div>
            </div>

            {accountError ? (
              <p className="rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 px-3.5 py-2.5 text-xs font-medium text-[#8C5249] dark:text-[#D19E95]">
                {accountError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {provider === 'discord' ? (
                <button
                  type="button"
                  onClick={() => void handleSyncDiscord()}
                  disabled={syncingDiscord}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#5865F2]/35 bg-[#5865F2]/10 px-4 text-xs font-bold text-[#4752C4] transition-colors hover:bg-[#5865F2]/20 disabled:opacity-50 dark:text-[#9AA4FF]"
                >
                  {syncingDiscord ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <DiscordLogoIcon className="h-3.5 w-3.5" />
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
                disabled={savingAccount || avatarUploading}
                className="aftloz-accent-bg inline-flex min-h-[40px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingAccount ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]/60">
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              Sign in with Discord or Google to customize your Display Name or @handle.
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenSignIn('Sign in with Discord or Google to manage your account.')
              }
              className="aftloz-accent-bg inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          </div>
        )}
      </section>

      {/* Community & Credits */}
      <section aria-labelledby="settings-credits-heading" className="space-y-6 py-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="settings-credits-heading"
              className="font-display text-base font-bold text-zinc-900 dark:text-white"
            >
              Community &amp; Credits
            </h2>
          </div>

          {onOpenSupportModal ? (
            <button
              type="button"
              onClick={onOpenSupportModal}
              className="aftloz-accent-soft inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors hover:brightness-110"
            >
              <Heart className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Support Aftloz</span>
            </button>
          ) : null}
        </div>

        {/* Official Socials */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          {OFFICIAL_SOCIALS.map((social) => (
            <a
              key={social.id}
              href={social.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-xl border border-zinc-200/80 bg-white p-3.5 transition-colors hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]/80"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
                  {social.id === 'discord' ? (
                    <DiscordLogoIcon className="h-4 w-4 text-[#5865F2] dark:text-[#8E9BFF]" />
                  ) : social.id === 'instagram' ? (
                    <InstagramLogoIcon className="h-4 w-4 text-pink-500 dark:text-pink-400" />
                  ) : social.id === 'tiktok' ? (
                    <TikTokLogoIcon className="h-4 w-4 text-zinc-900 dark:text-white" />
                  ) : null}
                  <span>{social.label}</span>
                </span>
                <ArrowUpRight
                  className="h-3.5 w-3.5 text-zinc-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--aftloz-accent)]"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-2.5">
                <p className="truncate font-mono text-[11px] font-semibold text-[var(--aftloz-accent)]">
                  {social.handle}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                  {social.description}
                </p>
              </div>
            </a>
          ))}
        </div>

        {/* Support Email & Legal / DMCA */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-4 py-3 text-xs dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]/70">
          <a
            href="mailto:aftloz-support@googlegroups.com"
            className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold text-zinc-700 transition-colors hover:text-[var(--aftloz-accent)] dark:text-zinc-300"
          >
            <Mail className="aftloz-accent-text h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>aftloz-support@googlegroups.com</span>
          </a>

          {onOpenTerms ? (
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => onOpenTerms('terms')}
                className="inline-flex items-center gap-1 text-zinc-600 transition-colors hover:text-[var(--aftloz-accent)] dark:text-zinc-400"
              >
                <FileText className="h-3 w-3" aria-hidden="true" />
                <span>Terms</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTerms('privacy')}
                className="inline-flex items-center gap-1 text-zinc-600 transition-colors hover:text-[var(--aftloz-accent)] dark:text-zinc-400"
              >
                <span>Privacy</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTerms('dmca')}
                className="inline-flex items-center gap-1 text-zinc-600 transition-colors hover:text-[var(--aftloz-accent)] dark:text-zinc-400"
              >
                <span>DMCA</span>
              </button>
            </div>
          ) : null}
        </div>

        <CreditsView
          currentProfile={profile}
          onNavigateToProfile={onNavigateToProfile ?? (() => undefined)}
        />
      </section>

      {/* 04 · Danger Zone */}
      <section aria-labelledby="settings-danger-heading" className="py-7">
        <div className="rounded-xl border border-[#B87A70]/30 bg-[#B87A70]/[0.04] p-5">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#B87A70]" aria-hidden="true" />
            <div>
              <h2
                id="settings-danger-heading"
                className="font-display text-sm font-bold text-[#8C5249] dark:text-[#D19E95]"
              >
                Danger Zone
              </h2>
              <p className="text-xs text-[#8C5249]/80 dark:text-[#D19E95]/75">
                Permanent account deletion cannot be undone.
              </p>
            </div>
          </div>

          {user && profile ? (
            <form onSubmit={handleDeleteAccount} className="mt-4 space-y-4">
              <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                Deleting your{' '}
                <span className="font-bold capitalize">{provider ?? 'AFTLOZ'}</span>{' '}
                account permanently removes{' '}
                <span className="font-mono font-bold text-[#8C5249] dark:text-[#D19E95]">
                  {expectedHandle}
                </span>
                , your demos, comments, and reactions.
              </p>

              <div>
                <label
                  htmlFor="confirm-delete-handle"
                  className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  Type{' '}
                  <span className="rounded bg-[#B87A70]/12 px-1.5 py-0.5 font-mono font-bold text-[#8C5249] dark:text-[#D19E95]">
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
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#B87A70]/35 bg-white px-3.5 font-mono text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#B87A70] focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-600"
                />
              </div>

              {deleteError ? (
                <p className="rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/12 px-3.5 py-2.5 text-xs font-medium text-[#8C5249] dark:text-[#D19E95]">
                  {deleteError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={!isConfirmed || deleting}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#8C5249] px-4 text-xs font-bold text-white transition-all hover:bg-[#B87A70] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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
                className="aftloz-accent-bg inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            </div>
          )}
        </div>
      </section>
    </motion.div>
  );
}
