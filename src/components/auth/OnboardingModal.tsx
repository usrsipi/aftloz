import type {User} from '@supabase/supabase-js';
import {Radio} from 'lucide-react';
import {useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {usernameSchema} from '../../lib/validation';
import {authService} from '../../services/authService';
import type {Profile} from '../../types/database';

interface OnboardingModalProps {
  user: User;
  onComplete: (profile: Profile) => void;
  onSignOut: () => Promise<void>;
}

export function OnboardingModal({
  user,
  onComplete,
  onSignOut,
}: OnboardingModalProps) {
  const {showError, showSuccess} = useToast();
  const [username, setUsername] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const identity = authService.getAuthIdentity(user);
  const providerLabel = identity.provider === 'discord' ? 'Discord' : 'Google';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = usernameSchema.safeParse(username);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid handle.');
      return;
    }

    setSaving(true);
    try {
      const saved = await authService.saveOnboardingUsername(user, parsed.data);
      showSuccess('Locked in', `@${saved.username}`);
      onComplete(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save handle.';
      setErrorMsg(msg);
      showError('Handle unavailable', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-8 dark:bg-[#090a0f]">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl sm:p-8 dark:border-[#1f2432] dark:bg-[#11141c] dark:shadow-[0_0_50px_-15px_rgba(0,240,255,0.2)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 text-cyan-600 dark:text-[#00F0FF]">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
                Pick your @handle
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                AFTLOZ · {providerLabel} account
              </p>
            </div>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          Claim a unique handle for your {providerLabel} login so everyone knows who
          dropped the sound.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="onboarding-username"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Handle
            </label>
            <div className="mt-1.5 flex min-h-[44px] items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 focus-within:border-[#00F0FF] dark:border-zinc-800 dark:bg-[#090a0f]">
              <span className="pl-3.5 text-sm font-bold text-zinc-400">@</span>
              <input
                id="onboarding-username"
                type="text"
                autoFocus
                maxLength={20}
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="pasifika_bass"
                className="h-full w-full bg-transparent px-2 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>
            <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              3–20 chars: letters, numbers, _, ., or - (creates your /handle link).
            </p>
          </div>

          {errorMsg ? (
            <p className="rounded-xl border border-[#FF4D5A]/35 bg-[#FF4D5A]/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
              {errorMsg}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={saving}
            className="min-h-[48px] w-full rounded-xl bg-[#00F0FF] px-4 text-sm font-extrabold text-[#05080d] shadow-lg shadow-[#00F0FF]/20 transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Claiming...' : 'Enter Tradez'}
          </button>
        </form>

        <div className="mt-5 border-t border-zinc-200 pt-4 text-center dark:border-zinc-800">
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-3 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            Switch account
          </button>
        </div>
      </div>
    </div>
  );
}
