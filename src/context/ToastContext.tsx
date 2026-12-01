import {AlertCircle, CheckCircle2, Info, Loader2, X} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastVariant = 'error' | 'success' | 'info' | 'loading';

interface ToastItem {
  id: string;
  title: string;
  message?: string;
  variant: ToastVariant;
  progress?: number;
  persistent?: boolean;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, 'id'>) => string;
  upsertProgressToast: (
    id: string | null,
    title: string,
    message?: string,
    progress?: number,
  ) => string;
  showError: (title: string, error?: unknown) => string;
  showSuccess: (title: string, message?: string) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({children}: {children: ReactNode}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const scheduleAutoDismiss = useCallback(
    (id: string, delayMs = 5200) => {
      const existingTimer = timersRef.current.get(id);
      if (existingTimer) window.clearTimeout(existingTimer);
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, delayMs);
      timersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  const showToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), {id, ...toast}]);
      if (!toast.persistent) {
        scheduleAutoDismiss(id);
      }
      return id;
    },
    [scheduleAutoDismiss],
  );

  const upsertProgressToast = useCallback(
    (
      existingId: string | null,
      title: string,
      message?: string,
      progress?: number,
    ) => {
      const id =
        existingId ??
        `upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const existingTimer = timersRef.current.get(id);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        timersRef.current.delete(id);
      }
      setToasts((prev) => {
        const found = prev.some((item) => item.id === id);
        if (found) {
          return prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  title,
                  message,
                  progress,
                  variant: 'loading',
                  persistent: true,
                }
              : item,
          );
        }
        return [
          ...prev.slice(-3),
          {
            id,
            title,
            message,
            progress,
            variant: 'loading',
            persistent: true,
          },
        ];
      });
      return id;
    },
    [],
  );

  const showError = useCallback(
    (title: string, error?: unknown) => {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'string'
            ? error
            : undefined;
      return showToast({
        title,
        message,
        variant: 'error',
      });
    },
    [showToast],
  );

  const showSuccess = useCallback(
    (title: string, message?: string) => {
      return showToast({
        title,
        message,
        variant: 'success',
      });
    },
    [showToast],
  );

  const value = useMemo(
    () => ({
      showToast,
      upsertProgressToast,
      showError,
      showSuccess,
      dismissToast,
    }),
    [showToast, upsertProgressToast, showError, showSuccess, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-4 top-4 z-[70] flex flex-col items-end gap-2 sm:left-auto sm:right-6 sm:top-6 sm:w-full sm:max-w-sm"
      >
        {toasts.map((toast) => {
          const isError = toast.variant === 'error';
          const isSuccess = toast.variant === 'success';
          const isLoading = toast.variant === 'loading';
          return (
            <div
              key={toast.id}
              role={isError ? 'alert' : 'status'}
              className={`pointer-events-auto flex w-full items-start gap-3 rounded-xl border p-3.5 shadow-xl backdrop-blur-md transition-all duration-200 ${
                isError
                  ? 'border-[#FF4D5A]/60 bg-rose-50/95 text-rose-950 dark:border-[#FF4D5A]/55 dark:bg-[#230e13]/95 dark:text-rose-100'
                  : isSuccess
                    ? 'border-teal-500/45 bg-white/95 text-zinc-900 dark:bg-[#101919]/95 dark:text-zinc-100'
                    : isLoading
                      ? 'border-[#00F0FF]/55 bg-white/95 text-zinc-900 dark:bg-[#0d141d]/95 dark:text-zinc-100'
                      : 'border-amber-500/40 bg-white/95 text-zinc-900 dark:bg-[#181611]/95 dark:text-zinc-100'
              }`}
            >
              <span className="mt-0.5 shrink-0" aria-hidden="true">
                {isError ? (
                  <AlertCircle className="h-5 w-5 text-[#FF4D5A]" />
                ) : isSuccess ? (
                  <CheckCircle2 className="h-5 w-5 text-teal-500" />
                ) : isLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#00F0FF]" />
                ) : (
                  <Info className="h-5 w-5 text-amber-500" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold leading-snug">{toast.title}</p>
                  {typeof toast.progress === 'number' ? (
                    <span className="font-mono text-xs font-bold tabular-nums text-cyan-700 dark:text-[#00F0FF]">
                      {toast.progress}%
                    </span>
                  ) : null}
                </div>
                {toast.message ? (
                  <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                    {toast.message}
                  </p>
                ) : null}
                {typeof toast.progress === 'number' ? (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div
                      className="h-full bg-[#00F0FF] transition-[width] duration-150"
                      style={{width: `${Math.min(100, Math.max(0, toast.progress))}%`}}
                    />
                  </div>
                ) : null}
              </div>
              {!toast.persistent ? (
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="-m-1.5 flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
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
