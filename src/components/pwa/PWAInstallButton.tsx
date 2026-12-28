import {Check, Download, Share, X} from 'lucide-react';
import {useState} from 'react';
import {createPortal} from 'react-dom';
import {usePWAInstall} from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'footer' | 'card';
  className?: string;
}

export function PWAInstallButton({variant = 'footer', className = ''}: PWAInstallButtonProps) {
  const {canInstall, hasNativePrompt, isInstalled, isIOS, promptInstall} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled && variant === 'footer') {
    return null;
  }

  if (!canInstall && variant === 'footer') {
    return null;
  }

  const handleClick = async () => {
    if (hasNativePrompt) {
      await promptInstall();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (variant === 'card') {
    return (
      <>
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4 dark:border-white/[0.07] dark:bg-white/[0.02] ${className}`}
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Add Aftloz to Home Screen
            </p>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Create a 1-tap fullscreen web shortcut—no app store download needed.
            </p>
            {!isInstalled && !hasNativePrompt ? (
              <p className="mt-2 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                {isIOS
                  ? 'Tap Share → Add to Home Screen.'
                  : 'Open your browser menu and select Add to Home Screen.'}
              </p>
            ) : null}
          </div>

          {isInstalled ? (
            <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Running from Home Screen
            </span>
          ) : hasNativePrompt ? (
            <button
              type="button"
              onClick={handleClick}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-zinc-900 px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-zinc-950"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Add Shortcut
            </button>
          ) : isIOS ? (
            <button
              type="button"
              onClick={handleClick}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-zinc-100 dark:hover:bg-white/[0.08]"
            >
              <Share className="h-3.5 w-3.5" aria-hidden="true" />
              Show Steps
            </button>
          ) : null}
        </div>
        {showIOSGuide ? <IOSInstallModal onClose={() => setShowIOSGuide(false)} /> : null}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-100 ${className}`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">Add Shortcut</span>
      </button>
      {showIOSGuide ? <IOSInstallModal onClose={() => setShowIOSGuide(false)} /> : null}
    </>
  );
}

function IOSInstallModal({onClose}: {onClose: () => void}) {
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Add Aftloz to Home Screen on iPhone or iPad"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-white/[0.09] dark:bg-[#111114]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-base font-bold text-zinc-900 dark:text-white">
            Add Aftloz to Home Screen
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcut instructions"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/[0.06]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="mt-4 space-y-2.5 text-sm text-zinc-600 dark:text-zinc-300">
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[11px] font-bold text-zinc-900 dark:bg-white/[0.08] dark:text-zinc-100">
              1
            </span>
            <span>
              Tap the{' '}
              <Share className="inline h-3.5 w-3.5 align-text-bottom text-zinc-900 dark:text-white" />{' '}
              <strong>Share</strong> button in Safari.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[11px] font-bold text-zinc-900 dark:bg-white/[0.08] dark:text-zinc-100">
              2
            </span>
            <span>
              Scroll down and choose <strong>Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[11px] font-bold text-zinc-900 dark:bg-white/[0.08] dark:text-zinc-100">
              3
            </span>
            <span>Tap <strong>Add</strong> to launch Aftloz fullscreen from your home screen.</span>
          </li>
        </ol>
      </div>
    </div>,
    document.body,
  );
}
