import {AlertCircle, Radio, X} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect, useState} from 'react';
import {useToast} from '../../context/ToastContext';
import {authService, type OAuthProvider} from '../../services/authService';

interface SignInModalProps {
  isOpen: boolean;
  reason?: string | null;
  authError?: string | null;
  onDismissAuthError?: () => void;
  onClose: () => void;
}

function DiscordMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 fill-current" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path fill="#EA4335" d="M12 5.04c1.62 0 3.07.56 4.21 1.65l3.15-3.15C17.45 1.77 14.97 1 12 1 7.36 1 3.36 3.66 1.43 7.53l3.67 2.85C5.98 7.21 8.75 5.04 12 5.04Z" />
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.21-2.27H12v4.51h6.44a5.51 5.51 0 0 1-2.39 3.62l3.68 2.86c2.15-1.98 3.76-4.9 3.76-8.72Z" />
      <path fill="#FBBC05" d="M5.1 14.62a6.99 6.99 0 0 1 0-4.24L1.43 7.53a11.01 11.01 0 0 0 0 9.94l3.67-2.85Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.68-2.86c-.98.66-2.23 1.06-3.6 1.06-3.25 0-6.02-2.17-6.9-5.34L1.43 16.05C3.36 19.92 7.36 23 12 23Z" />
    </svg>
  );
}

export function SignInModal({
  isOpen,
  reason,
  authError,
  onDismissAuthError,
  onClose,
}: SignInModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const {showError} = useToast();
  const [loadingProvider, setLoadingProvider] = useState<OAuthProvider | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loadingProvider) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loadingProvider, onClose]);

  if (!isOpen) return null;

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
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-modal-title"
      onClick={() => {
        if (!loadingProvider) onClose();
      }}
    >
      <motion.div
        initial={prefersReducedMotion ? false : {opacity: 0, y: 18, scale: 0.97}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
        className="w-full rounded-t-3xl border border-zinc-200 bg-white p-6 shadow-2xl sm:max-w-md sm:rounded-2xl dark:border-[#1f2432] dark:bg-[#11141c] dark:shadow-[0_0_50px_-15px_rgba(0,240,255,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-zinc-300 sm:hidden dark:bg-zinc-700" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 text-cyan-600 dark:text-[#00F0FF]">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="signin-modal-title"
                className="font-display text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white"
              >
                {reason ? 'Sign In Required' : 'Sign In'}
              </h2>
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                AFTLOZ · All For The Love Of Zounds
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={loadingProvider !== null}
            aria-label="Close sign in dialog"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-300">
          {reason || 'Pick an account to drop demos, react, and comment.'}
        </p>

        {authError ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FF4D5A]/40 bg-[#FF4D5A]/10 p-3 text-rose-700 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D5A]" />
            <p className="min-w-0 flex-1 break-words text-xs leading-relaxed">
              {authError}
            </p>
            {onDismissAuthError ? (
              <button
                type="button"
                onClick={onDismissAuthError}
                aria-label="Dismiss error"
                className="-m-1 flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg hover:bg-rose-500/15"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-3">
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : {scale: 0.98}}
            onClick={() => handleOAuth('discord')}
            disabled={loadingProvider !== null}
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl bg-[#5865F2] px-5 text-sm font-bold text-white shadow-lg shadow-[#5865F2]/20 transition-colors hover:bg-[#4752C4] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <DiscordMark />
            <span>
              {loadingProvider === 'discord'
                ? 'Opening Discord...'
                : 'Continue with Discord'}
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : {scale: 0.98}}
            onClick={() => handleOAuth('google')}
            disabled={loadingProvider !== null}
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-zinc-300 bg-white px-5 text-sm font-bold text-zinc-900 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-[#090a0f] dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <GoogleMark />
            <span>
              {loadingProvider === 'google'
                ? 'Opening Google...'
                : 'Continue with Google'}
            </span>
          </motion.button>
        </div>

        <p className="mt-4 text-center text-[11px] text-zinc-400 dark:text-zinc-500">
          Discord and Google logins stay separate profiles.
        </p>
      </motion.div>
    </div>
  );
}
