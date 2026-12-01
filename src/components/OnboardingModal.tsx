import type {User} from '@supabase/supabase-js';
import {Radio} from 'lucide-react';
import {useState, type FormEvent} from 'react';
import {useToast} from '../context/ToastContext';
import {usernameSchema} from '../lib/validation';
import {authService} from '../services/authService';
import type {Profile} from '../types/database';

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = usernameSchema.safeParse(username);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Invalid handle.';
      setErrorMsg(msg);
      return;
    }

    setSaving(true);
    try {
      const saved = await authService.saveOnboardingUsername(user, parsed.data);
      showSuccess('Welcome to AFTLOZ', `You are now @${saved.username}`);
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
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-8 dark:bg-[#0B0D10]">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl sm:p-8 dark:border-zinc-800 dark:bg-[#14181F]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Claim your AFTLOZ handle
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              All For The Love Of Zounds
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          Pick a unique handle so other siren builders and sound-system crews know
          who dropped the cut.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="onboarding-username"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Username
            </label>
            <div className="mt-1.5 flex min-h-[44px] items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 focus-within:border-teal-500 dark:border-zinc-800 dark:bg-[#0B0D10]">
              <span className="pl-3.5 text-sm font-semibold text-zinc-400">@</span>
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
                placeholder="pasifika_horns"
                className="h-full w-full bg-transparent px-2 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>
            <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              3–20 characters. Letters, numbers, _, ., or - (creates your /handle link).
            </p>
          </div>

          {errorMsg ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
              {errorMsg}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={saving}
            className="min-h-[48px] w-full rounded-xl bg-teal-500 px-4 text-sm font-bold text-zinc-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Claiming handle...' : 'Enter Tradez'}
          </button>
        </form>

        <div className="mt-5 border-t border-zinc-200 pt-4 text-center dark:border-zinc-800">
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-3 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            Use a different account
          </button>
        </div>
      </div>
    </div>
  );
}
