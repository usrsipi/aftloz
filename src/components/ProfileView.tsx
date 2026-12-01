import type {User} from '@supabase/supabase-js';
import {Camera, LogOut, Moon, Save, Sun, Trash2} from 'lucide-react';
import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {useTheme} from '../context/ThemeContext';
import {useToast} from '../context/ToastContext';
import {isSafeHttpUrl, profileUpdateSchema} from '../lib/validation';
import {authService} from '../services/authService';
import {uploadService} from '../services/uploadService';
import type {Profile} from '../types/database';
import {UserAvatar} from './UserAvatar';

interface ProfileViewProps {
  user: User;
  profile: Profile;
  userTrackCount: number;
  userReactionTotal: number;
  onProfileUpdated: (profile: Profile) => void;
  onSignOut: () => Promise<void>;
}

export function ProfileView({
  user,
  profile,
  userTrackCount,
  userReactionTotal,
  onProfileUpdated,
  onSignOut,
}: ProfileViewProps) {
  const {theme, toggleTheme} = useTheme();
  const {showError, showSuccess} = useToast();
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const [username, setUsername] = useState(profile.username ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [removeBanner, setRemoveBanner] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    return () => {
      if (bannerPreviewUrl) {
        URL.revokeObjectURL(bannerPreviewUrl);
      }
    };
  }, [bannerPreviewUrl]);

  const savedBannerUrl = isSafeHttpUrl(profile.banner_url)
    ? profile.banner_url
    : null;
  const displayedBannerUrl = removeBanner
    ? null
    : bannerPreviewUrl ?? (!bannerImgFailed ? savedBannerUrl : null);

  const handleBannerSelect = (e: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      setFormError(validation.error);
      showError('Invalid banner image', validation.error);
      return;
    }

    if (bannerPreviewUrl) {
      URL.revokeObjectURL(bannerPreviewUrl);
    }

    setBannerFile(file);
    setBannerPreviewUrl(URL.createObjectURL(file));
    setRemoveBanner(false);
    setBannerImgFailed(false);
  };

  const handleRemoveBanner = () => {
    if (bannerPreviewUrl) {
      URL.revokeObjectURL(bannerPreviewUrl);
      setBannerPreviewUrl(null);
    }
    setBannerFile(null);
    setRemoveBanner(true);
    if (bannerInputRef.current) {
      bannerInputRef.current.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = profileUpdateSchema.safeParse({username, bio});
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Invalid profile values.';
      setFormError(msg);
      return;
    }

    setSaving(true);
    try {
      let nextBannerUrl: string | null | undefined = undefined;

      if (bannerFile) {
        setUploadProgress(5);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          bannerFile,
          signed,
          (pct) => setUploadProgress(pct),
        );
        nextBannerUrl = uploaded.secure_url;
      } else if (removeBanner) {
        nextBannerUrl = null;
      }

      const updated = await authService.upsertProfile(user, {
        username: parsed.data.username,
        bio: parsed.data.bio,
        bannerUrl: nextBannerUrl,
      });

      if (bannerPreviewUrl) {
        URL.revokeObjectURL(bannerPreviewUrl);
        setBannerPreviewUrl(null);
      }
      setBannerFile(null);
      setRemoveBanner(false);
      setUploadProgress(null);

      onProfileUpdated(updated);
      showSuccess('Profile updated', `Saved changes for @${updated.username}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save profile.';
      setFormError(msg);
      showError('Update failed', msg);
      setUploadProgress(null);
    } finally {
      setSaving(false);
    }
  };

  const handleSignOutClick = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } catch (err) {
      showError('Sign out failed', err);
      setSigningOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#14181F]">
        {/* Profile Banner */}
        <div className="relative h-36 w-full overflow-hidden bg-zinc-900 sm:h-44">
          {displayedBannerUrl ? (
            <img
              src={displayedBannerUrl}
              alt={`@${profile.username ?? 'member'} profile banner`}
              referrerPolicy="no-referrer"
              onError={() => setBannerImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="relative h-full w-full bg-[radial-gradient(circle_at_80%_20%,rgba(20,184,166,0.28),transparent_55%),radial-gradient(circle_at_15%_85%,rgba(245,158,11,0.2),transparent_50%),linear-gradient(135deg,#121922_0%,#0B0D10_65%,#141A21_100%)]">
              <svg
                viewBox="0 0 600 160"
                fill="none"
                aria-hidden="true"
                className="h-full w-full opacity-25"
                preserveAspectRatio="xMidYMid slice"
              >
                <path
                  d="M0 80L40 40L80 80L40 120L0 80ZM120 80L160 40L200 80L160 120L120 80ZM240 80L280 40L320 80L280 120L240 80ZM360 80L400 40L440 80L400 120L360 80ZM480 80L520 40L560 80L520 120L480 80Z"
                  stroke="#14B8A6"
                  strokeWidth="1.2"
                />
              </svg>
            </div>
          )}

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />

          <input
            ref={bannerInputRef}
            id="profile-banner-input"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
            disabled={saving}
            onChange={handleBannerSelect}
            className="sr-only"
          />

          <div className="absolute right-3 top-3 flex items-center gap-2">
            {(displayedBannerUrl || bannerFile) && (
              <button
                type="button"
                onClick={handleRemoveBanner}
                disabled={saving}
                aria-label="Remove profile banner"
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-black/60 px-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/80 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Remove</span>
              </button>
            )}

            <label
              htmlFor="profile-banner-input"
              className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-black/60 px-3.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/80"
            >
              <Camera className="h-3.5 w-3.5 text-teal-400" />
              <span>{displayedBannerUrl ? 'Change Banner' : 'Upload Banner'}</span>
            </label>
          </div>

          {bannerFile ? (
            <span className="absolute bottom-3 left-3 rounded-lg bg-black/70 px-2.5 py-1 text-[11px] font-medium text-teal-300 backdrop-blur-md">
              Preview — click Save Changes to apply
            </span>
          ) : null}
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="lg"
                className="-mt-10 ring-4 ring-white dark:ring-[#14181F]"
              />
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                  @{profile.username ?? 'member'}
                </h1>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-mono tabular-nums">{userTrackCount}</span>{' '}
                  {userTrackCount === 1 ? 'demo dropped' : 'demos dropped'}
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">{userReactionTotal}</span>{' '}
                  reactions received
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-4 w-4 text-amber-400" />
                  <span>Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-teal-600" />
                  <span>Dark Mode</span>
                </>
              )}
            </button>
          </div>

          <form
            onSubmit={handleSave}
            className="mt-6 space-y-4 border-t border-zinc-200 pt-5 dark:border-zinc-800"
          >
            <div>
              <label
                htmlFor="profile-username"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Handle
              </label>
              <div className="mt-1.5 flex min-h-[44px] items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 focus-within:border-teal-500 dark:border-zinc-800 dark:bg-[#0B0D10]">
                <span className="pl-3.5 text-sm font-semibold text-zinc-400">@</span>
                <input
                  id="profile-username"
                  type="text"
                  maxLength={20}
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="h-full w-full bg-transparent px-2 py-2.5 text-sm text-zinc-900 focus:outline-none dark:text-zinc-100"
                />
              </div>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                3–20 chars, letters, numbers, and underscores.
              </p>
            </div>

            <div>
              <label
                htmlFor="profile-bio"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Music &amp; Crew Bio
              </label>
              <textarea
                id="profile-bio"
                rows={3}
                maxLength={280}
                value={bio}
                onChange={(e) => {
                  setBio(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Share your sound style, island crew, or favorite mixes..."
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
                {bio.length}/280
              </p>
            </div>

            {uploadProgress !== null ? (
              <div className="rounded-xl border border-teal-500/30 bg-teal-500/5 p-3">
                <div className="flex items-center justify-between text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  <span>Uploading banner image...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full bg-teal-500 transition-[width] duration-150"
                    style={{width: `${uploadProgress}%`}}
                  />
                </div>
              </div>
            ) : null}

            {formError ? (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                {formError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleSignOutClick}
                disabled={signingOut}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
                <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-500 px-5 text-sm font-bold text-zinc-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
