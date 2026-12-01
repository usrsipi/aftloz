import {AlertCircle, CheckCircle2, Info, X} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type ToastVariant = 'error' | 'success' | 'info';

interface ToastItem {
  id: string;
  title: string;
  message?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, 'id'>) => void;
  showError: (title: string, error?: unknown) => void;
  showSuccess: (title: string, message?: string) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({children}: {children: ReactNode}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), {id, ...toast}]);

      window.setTimeout(() => {
        dismissToast(id);
      }, 5200);
    },
    [dismissToast],
  );

  const showError = useCallback(
    (title: string, error?: unknown) => {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'string'
            ? error
            : undefined;
      showToast({
        title,
        message,
        variant: 'error',
      });
    },
    [showToast],
  );

  const showSuccess = useCallback(
    (title: string, message?: string) => {
      showToast({
        title,
        message,
        variant: 'success',
      });
    },
    [showToast],
  );

  const value = useMemo(
    () => ({showToast, showError, showSuccess, dismissToast}),
    [showToast, showError, showSuccess, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-4 top-4 z-50 flex flex-col items-end gap-2 sm:left-auto sm:right-6 sm:top-6 sm:w-full sm:max-w-sm"
      >
        {toasts.map((toast) => {
          const isError = toast.variant === 'error';
          const isSuccess = toast.variant === 'success';
          return (
            <div
              key={toast.id}
              role={isError ? 'alert' : 'status'}
              className={`pointer-events-auto flex w-full items-start gap-3 rounded-xl border p-3.5 shadow-xl backdrop-blur-md transition-all duration-200 ${
                isError
                  ? 'border-rose-500/40 bg-white/95 text-zinc-900 dark:bg-[#171216]/95 dark:text-zinc-100'
                  : isSuccess
                    ? 'border-teal-500/40 bg-white/95 text-zinc-900 dark:bg-[#101919]/95 dark:text-zinc-100'
                    : 'border-amber-500/40 bg-white/95 text-zinc-900 dark:bg-[#181611]/95 dark:text-zinc-100'
              }`}
            >
              <span className="mt-0.5 shrink-0" aria-hidden="true">
                {isError ? (
                  <AlertCircle className="h-5 w-5 text-rose-500" />
                ) : isSuccess ? (
                  <CheckCircle2 className="h-5 w-5 text-teal-500" />
                ) : (
                  <Info className="h-5 w-5 text-amber-500" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-snug">{toast.title}</p>
                {toast.message ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {toast.message}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="-m-1.5 flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
