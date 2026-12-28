import {Camera, Clock, Loader2, LogOut, RefreshCw, Save, Trash2} from 'lucide-react';
import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {
  discordFieldSchema,
  displayNameSchema,
  instagramFieldSchema,
  profileUpdateSchema,
  robloxFieldSchema,
  tiktokFieldSchema,
  usernameSchema,
  youtubeFieldSchema,
} from '../../lib/validation';
import {getHandleCooldownInfo} from '../../services/authService';
import {uploadService} from '../../services/uploadService';
import type {Profile} from '../../types/database';
import {DiscordLogoIcon} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {CountryFlagPicker} from './CountryFlag';

export interface ProfileSavePayload {
  username: string;
  displayName: string | null;
  bio: string | null;
  countryCode: string | null;
  avatarUrl?: string | null;
  youtubeUrl: string | null;
  tiktokUrl: string | null;
  discordHandle: string | null;
  instagramUrl: string | null;
  robloxUrl: string | null;
}

interface SocialLinksEditorProps {
  profile: Profile;
  saving: boolean;
  syncingDiscord?: boolean;
  uploadProgress: number | null;
  formError: string | null;
  onClearFormError: () => void;
  onSave: (payload: ProfileSavePayload) => Promise<void>;
  onSyncDiscord?: () => Promise<void>;
  onSignOut?: () => Promise<void>;
}

type ValidatedField =
  | 'username'
  | 'displayName'
  | 'youtubeUrl'
  | 'tiktokUrl'
  | 'discordHandle'
  | 'instagramUrl'
  | 'robloxUrl';

export function SocialLinksEditor({
  profile,
  saving,
  syncingDiscord = false,
  uploadProgress,
  formError,
  onClearFormError,
  onSave,
  onSyncDiscord,
  onSignOut,
}: SocialLinksEditorProps) {
  const {showError, showSuccess} = useToast();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(profile.display_name ?? '');
  const [username, setUsername] = useState(profile.username ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [countryCode, setCountryCode] = useState<string | null>(profile.country_code ?? null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url ?? null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState(profile.youtube_url ?? '');
  const [tiktokUrl, setTiktokUrl] = useState(profile.tiktok_url ?? '');
  const [discordHandle, setDiscordHandle] = useState(profile.discord_handle ?? '');
  const [instagramUrl, setInstagramUrl] = useState(profile.instagram_url ?? '');
  const [robloxUrl, setRobloxUrl] = useState(profile.roblox_url ?? '');
  const [signingOut, setSigningOut] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<ValidatedField, string>>
  >({});

  const cooldownInfo = getHandleCooldownInfo(profile);

  useEffect(() => {
    setDisplayName(profile.display_name ?? '');
    setUsername(profile.username ?? '');
    setBio(profile.bio ?? '');
    setCountryCode(profile.country_code ?? null);
    setAvatarUrl(profile.avatar_url ?? null);
    setYoutubeUrl(profile.youtube_url ?? '');
    setTiktokUrl(profile.tiktok_url ?? '');
    setDiscordHandle(profile.discord_handle ?? '');
    setInstagramUrl(profile.instagram_url ?? '');
    setRobloxUrl(profile.roblox_url ?? '');
    setFieldErrors({});
  }, [profile]);

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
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
      showSuccess('Profile photo ready', 'Click Save to apply it across Aftloz.');
    } catch (err) {
      showError('Photo upload failed', err);
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const validateField = (field: ValidatedField, value: string) => {
    let error: string | undefined;
    if (field === 'username') {
      const res = usernameSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'displayName') {
      const res = displayNameSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'youtubeUrl') {
      const res = youtubeFieldSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'tiktokUrl') {
      const res = tiktokFieldSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'discordHandle') {
      const res = discordFieldSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'instagramUrl') {
      const res = instagramFieldSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'robloxUrl') {
      const res = robloxFieldSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    }
    setFieldErrors((prev) => ({...prev, [field]: error}));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onClearFormError();

    const parsed = profileUpdateSchema.safeParse({
      username: cooldownInfo.isLocked ? (profile.username ?? username) : username,
      displayName,
      bio,
      countryCode,
      youtubeUrl,
      tiktokUrl,
      discordHandle,
      instagramUrl,
      robloxUrl,
    });

    if (!parsed.success) {
      const nextErrors: Partial<Record<ValidatedField, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (
          (key === 'username' ||
            key === 'displayName' ||
            key === 'youtubeUrl' ||
            key === 'tiktokUrl' ||
            key === 'discordHandle' ||
            key === 'instagramUrl' ||
            key === 'robloxUrl') &&
          !nextErrors[key]
        ) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    await onSave({
      ...parsed.data,
      avatarUrl,
    });
  };

  const handleSignOutClick = async () => {
    if (!onSignOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
    } catch {
      setSigningOut(false);
    }
  };

  const isDirty =
    displayName !== (profile.display_name ?? '') ||
    username !== (profile.username ?? '') ||
    bio !== (profile.bio ?? '') ||
    countryCode !== (profile.country_code ?? null) ||
    avatarUrl !== (profile.avatar_url ?? null) ||
    youtubeUrl !== (profile.youtube_url ?? '') ||
    tiktokUrl !== (profile.tiktok_url ?? '') ||
    discordHandle !== (profile.discord_handle ?? '') ||
    instagramUrl !== (profile.instagram_url ?? '') ||
    robloxUrl !== (profile.roblox_url ?? '');

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-5 mb-5 space-y-4 border-t border-zinc-200 pt-5 sm:mx-6 sm:mb-6 dark:border-zinc-800"
    >
      {/* Profile Photo & Country Flag */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-center gap-3.5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
          <UserAvatar
            username={username || profile.username}
            avatarUrl={avatarUrl}
            size="lg"
            isOwner={profile.is_owner === true}
            className="h-14 w-14 shrink-0 ring-2 ring-zinc-200 dark:ring-white/10"
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              Profile Photo
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={avatarInputRef}
                id="profile-avatar-upload"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
                disabled={saving || avatarUploading}
                onChange={(e) => void handleAvatarFileChange(e)}
                className="sr-only"
              />
              <label
                htmlFor="profile-avatar-upload"
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100 dark:hover:bg-white/[0.08]"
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
                  disabled={saving || avatarUploading}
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
          id="profile-country-picker"
          label="Country / Flag (optional)"
          value={countryCode}
          onChange={setCountryCode}
          disabled={saving}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="profile-display-name"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Display Name <span className="font-normal text-zinc-400">(No cooldown)</span>
            </label>
            <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
              {displayName.length}/40
            </span>
          </div>
          <input
            id="profile-display-name"
            type="text"
            maxLength={40}
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              if (fieldErrors.displayName) validateField('displayName', e.target.value);
              onClearFormError();
            }}
            onBlur={() => validateField('displayName', displayName)}
            placeholder="DJ Pasifika"
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
          />
          {fieldErrors.displayName ? (
            <p className="mt-1 text-xs text-[#B87A70]">{fieldErrors.displayName}</p>
          ) : (
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              Shown on your posts &amp; profile without changing @{profile.username ?? 'handle'}.
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="profile-username"
            className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            Handle
          </label>
          <div
            className={`mt-1.5 flex min-h-[44px] items-center overflow-hidden rounded-xl border bg-zinc-50 dark:bg-[var(--aftloz-bg)] ${
              cooldownInfo.isLocked
                ? 'border-zinc-200 opacity-70 dark:border-zinc-800'
                : 'border-zinc-200 focus-within:border-[var(--aftloz-accent)] dark:border-zinc-800'
            }`}
          >
            <span className="pl-3.5 text-sm font-semibold text-zinc-400">@</span>
            <input
              id="profile-username"
              type="text"
              maxLength={20}
              disabled={cooldownInfo.isLocked}
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (fieldErrors.username) validateField('username', e.target.value);
                onClearFormError();
              }}
              onBlur={() => validateField('username', username)}
              className="h-full w-full bg-transparent px-2 py-2.5 text-sm text-zinc-900 focus:outline-none disabled:cursor-not-allowed dark:text-zinc-100"
            />
          </div>
          {fieldErrors.username ? (
            <p className="mt-1 text-xs text-[#B87A70]">{fieldErrors.username}</p>
          ) : cooldownInfo.isLocked ? (
            <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#7A613E] dark:text-[#DFCFAF]">
              <Clock className="h-3 w-3 shrink-0" />
              <span>Next handle change available in {cooldownInfo.remainingLabel}</span>
            </p>
          ) : profile.is_owner === true ? (
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              3–20 chars · Unlimited changes enabled for Owner.
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              3–20 chars · 7-day cooldown after changing.
            </p>
          )}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="profile-bio" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Bio
          </label>
          <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
            {bio.length}/280
          </span>
        </div>
        <textarea
          id="profile-bio"
          rows={2}
          maxLength={280}
          value={bio}
          onChange={(e) => {
            setBio(e.target.value);
            onClearFormError();
          }}
          placeholder="Your sound, island, or crew..."
          className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="profile-youtube" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            YouTube (optional)
          </label>
          <input
            id="profile-youtube"
            type="text"
            maxLength={160}
            value={youtubeUrl}
            onChange={(e) => {
              setYoutubeUrl(e.target.value);
              if (fieldErrors.youtubeUrl) validateField('youtubeUrl', e.target.value);
              onClearFormError();
            }}
            onBlur={() => validateField('youtubeUrl', youtubeUrl)}
            placeholder="youtube.com/@name or @name"
            className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa] ${
              fieldErrors.youtubeUrl ? 'border-[#B87A70]' : 'border-zinc-200 focus:border-[var(--aftloz-accent)] dark:border-zinc-800'
            }`}
          />
          {fieldErrors.youtubeUrl ? <p className="mt-1 text-xs text-[#B87A70]">{fieldErrors.youtubeUrl}</p> : null}
        </div>

        <div>
          <label htmlFor="profile-tiktok" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            TikTok (optional)
          </label>
          <input
            id="profile-tiktok"
            type="text"
            maxLength={160}
            value={tiktokUrl}
            onChange={(e) => {
              setTiktokUrl(e.target.value);
              if (fieldErrors.tiktokUrl) validateField('tiktokUrl', e.target.value);
              onClearFormError();
            }}
            onBlur={() => validateField('tiktokUrl', tiktokUrl)}
            placeholder="tiktok.com/@name or @name"
            className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa] ${
              fieldErrors.tiktokUrl ? 'border-[#B87A70]' : 'border-zinc-200 focus:border-[var(--aftloz-accent)] dark:border-zinc-800'
            }`}
          />
          {fieldErrors.tiktokUrl ? <p className="mt-1 text-xs text-[#B87A70]">{fieldErrors.tiktokUrl}</p> : null}
        </div>

        <div>
          <label htmlFor="profile-instagram" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Instagram (optional)
          </label>
          <input
            id="profile-instagram"
            type="text"
            maxLength={160}
            value={instagramUrl}
            onChange={(e) => {
              setInstagramUrl(e.target.value);
              if (fieldErrors.instagramUrl) validateField('instagramUrl', e.target.value);
              onClearFormError();
            }}
            onBlur={() => validateField('instagramUrl', instagramUrl)}
            placeholder="instagram.com/name or @name"
            className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa] ${
              fieldErrors.instagramUrl ? 'border-[#B87A70]' : 'border-zinc-200 focus:border-[var(--aftloz-accent)] dark:border-zinc-800'
            }`}
          />
          {fieldErrors.instagramUrl ? <p className="mt-1 text-xs text-[#B87A70]">{fieldErrors.instagramUrl}</p> : null}
        </div>

        <div>
          <label htmlFor="profile-discord" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Discord (optional)
          </label>
          <input
            id="profile-discord"
            type="text"
            maxLength={120}
            value={discordHandle}
            onChange={(e) => {
              setDiscordHandle(e.target.value);
              if (fieldErrors.discordHandle) validateField('discordHandle', e.target.value);
              onClearFormError();
            }}
            onBlur={() => validateField('discordHandle', discordHandle)}
            placeholder="username or discord.gg/..."
            className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa] ${
              fieldErrors.discordHandle ? 'border-[#B87A70]' : 'border-zinc-200 focus:border-[var(--aftloz-accent)] dark:border-zinc-800'
            }`}
          />
          {fieldErrors.discordHandle ? <p className="mt-1 text-xs text-[#B87A70]">{fieldErrors.discordHandle}</p> : null}
        </div>

        <div className="sm:col-span-2 lg:col-span-2">
          <label htmlFor="profile-roblox" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Roblox (optional)
          </label>
          <input
            id="profile-roblox"
            type="text"
            maxLength={160}
            value={robloxUrl}
            onChange={(e) => {
              setRobloxUrl(e.target.value);
              if (fieldErrors.robloxUrl) validateField('robloxUrl', e.target.value);
              onClearFormError();
            }}
            onBlur={() => validateField('robloxUrl', robloxUrl)}
            placeholder="roblox.com/users/123456/profile or username"
            className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa] ${
              fieldErrors.robloxUrl ? 'border-[#B87A70]' : 'border-zinc-200 focus:border-[var(--aftloz-accent)] dark:border-zinc-800'
            }`}
          />
          {fieldErrors.robloxUrl ? <p className="mt-1 text-xs text-[#B87A70]">{fieldErrors.robloxUrl}</p> : null}
        </div>
      </div>

      {uploadProgress !== null ? (
        <div className="rounded-xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] p-3">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-800 dark:text-zinc-200">
            <span>Uploading banner...</span>
            <span className="font-mono tabular-nums">{uploadProgress}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div className="h-full bg-[var(--aftloz-accent)] transition-[width] duration-150" style={{width: `${uploadProgress}%`}} />
          </div>
        </div>
      ) : null}

      {formError ? (
        <p className="rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 px-3.5 py-2.5 text-xs font-medium text-[#8C5249] dark:text-[#D19E95]">
          {formError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          {onSignOut ? (
            <button
              type="button"
              onClick={handleSignOutClick}
              disabled={signingOut}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 px-4 text-xs font-semibold text-[#8C5249] hover:bg-[#B87A70]/20 disabled:opacity-50 dark:text-[#D19E95]"
            >
              <LogOut className="h-4 w-4" />
              <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
            </button>
          ) : null}

          {profile.provider === 'discord' && onSyncDiscord ? (
            <button
              type="button"
              onClick={() => void onSyncDiscord()}
              disabled={syncingDiscord}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#5865F2]/45 bg-[#5865F2]/12 px-3.5 text-xs font-bold text-[#4752C4] hover:bg-[#5865F2]/20 disabled:opacity-50 dark:text-[#9AA4FF]"
            >
              {syncingDiscord ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <DiscordLogoIcon className="h-4 w-4" />
              )}
              <span>{syncingDiscord ? 'Syncing...' : 'Sync from Discord'}</span>
            </button>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={saving || avatarUploading || !isDirty}
          className="aftloz-accent-bg flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-sm font-extrabold transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Save className="h-4 w-4" />
          <span>{saving ? 'Saving...' : isDirty ? 'Save Changes' : 'Saved'}</span>
        </button>
      </div>
    </form>
  );
}
