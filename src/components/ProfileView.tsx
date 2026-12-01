import type {User} from '@supabase/supabase-js';
import {LogOut, Moon, Save, Sun} from 'lucide-react';
import {useState, type FormEvent} from 'react';
import {useTheme} from '../context/ThemeContext';
import {useToast} from '../context/ToastContext';
import {isSafeHttpUrl, profileUpdateSchema} from '../lib/validation';
import {authService} from '../services/authService';
import type {Profile} from '../types/database';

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

  const [username, setUsername] = useState(profile.username ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const safeAvatarUrl = isSafeHttpUrl(profile.avatar_url)
    ? profile.avatar_url
    : null;
  const avatarInitial = (profile.username?.[0] ?? 'A').toUpperCase();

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
      const updated = await authService.upsertProfile(user, {
        username: parsed.data.username,
        bio: parsed.data.bio,
      });
      onProfileUpdated(updated);
      showSuccess('Profile updated', `Saved changes for @${updated.username}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save profile.';
      setFormError(msg);
      showError('Update failed', msg);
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
      <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-[#14181F]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {safeAvatarUrl ? (
              <img
                src={safeAvatarUrl}
                alt={`@${profile.username ?? 'member'} avatar`}
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-full border border-zinc-200 object-cover dark:border-zinc-700"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-teal-500/40 bg-teal-500/15 font-display text-xl font-bold text-teal-700 dark:text-teal-300">
                {avatarInitial}
              </div>
            )}
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                @{profile.username ?? 'member'}
              </h1>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="font-mono tabular-nums">{userTrackCount}</span>{' '}
                {userTrackCount === 1 ? 'track dropped' : 'tracks dropped'}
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

        <form onSubmit={handleSave} className="mt-6 space-y-4 border-t border-zinc-200 pt-5 dark:border-zinc-800">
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
              Rig &amp; Crew Bio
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
              placeholder="Share your speaker setup, island crew, or favorite siren cuts..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {bio.length}/280
            </p>
          </div>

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
      </section>
    </div>
  );
}
