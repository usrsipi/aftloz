import {AlertCircle, CheckCircle2, Info, Loader2, X} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';
import {Toaster, toast as sonnerToast} from 'sonner';
import {useTheme} from './ThemeContext';

export type ToastVariant = 'error' | 'success' | 'info' | 'loading';

interface ToastPayload {
  title: string;
  message?: string;
  variant: ToastVariant;
  progress?: number;
  persistent?: boolean;
}

interface ToastContextValue {
  showToast: (toast: ToastPayload) => string;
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

function ToastCard({
  id,
  item,
  onDismiss,
}: {
  id: string | number;
  item: ToastPayload;
  onDismiss: () => void;
}) {
  const isError = item.variant === 'error';
  const isSuccess = item.variant === 'success';
  const isLoading = item.variant === 'loading';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border p-3.5 shadow-xl backdrop-blur-md transition-all ${
        isError
          ? 'border-[#B87A70]/40 bg-rose-50/95 text-rose-950 dark:border-[#B87A70]/35 dark:bg-[#191114]/95 dark:text-rose-100'
          : isSuccess
            ? 'border-zinc-200 bg-white/95 text-zinc-900 dark:border-white/[0.09] dark:bg-[#111114]/95 dark:text-zinc-100'
            : isLoading
              ? 'border-[#C9B086]/35 bg-white/95 text-zinc-900 dark:border-[#C9B086]/30 dark:bg-[#111114]/95 dark:text-zinc-100'
              : 'border-zinc-200 bg-white/95 text-zinc-900 dark:border-white/[0.09] dark:bg-[#111114]/95 dark:text-zinc-100'
      }`}
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">
        {isError ? (
          <AlertCircle className="h-5 w-5 text-[#B87A70]" />
        ) : isSuccess ? (
          <CheckCircle2 className="h-5 w-5 text-[#8BA695]" />
        ) : isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-[var(--aftloz-accent)]" />
        ) : (
          <Info className="h-5 w-5 text-[var(--aftloz-accent)]" />
        )}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold leading-snug">{item.title}</p>
          {typeof item.progress === 'number' ? (
            <span className="font-mono text-xs font-bold tabular-nums text-[var(--aftloz-accent)]">
              {item.progress}%
            </span>
          ) : null}
        </div>
        {item.message ? (
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            {item.message}
          </p>
        ) : null}
        {typeof item.progress === 'number' ? (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="aftloz-accent-bg h-full transition-[width] duration-150"
              style={{width: `${Math.min(100, Math.max(0, item.progress))}%`}}
            />
          </div>
        ) : null}
      </div>

      {!item.persistent ? (
        <button
          type="button"
          onClick={() => {
            sonnerToast.dismiss(id);
            onDismiss();
          }}
          aria-label="Dismiss notification"
          className="-m-1.5 flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

export function ToastProvider({children}: {children: ReactNode}) {
  const {isDarkSurface} = useTheme();

  const dismissToast = useCallback((id: string) => {
    sonnerToast.dismiss(id);
  }, []);

  const showToast = useCallback((payload: ToastPayload) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    sonnerToast.custom(
      (t) => (
        <ToastCard
          id={t}
          item={payload}
          onDismiss={() => sonnerToast.dismiss(t)}
        />
      ),
      {
        id,
        duration: payload.persistent ? Infinity : 4800,
      },
    );
    return id;
  }, []);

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
      const payload: ToastPayload = {
        title,
        message,
        progress,
        variant: 'loading',
        persistent: true,
      };
      sonnerToast.custom(
        (t) => (
          <ToastCard
            id={t}
            item={payload}
            onDismiss={() => sonnerToast.dismiss(t)}
          />
        ),
        {
          id,
          duration: Infinity,
        },
      );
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
      <Toaster
        position="top-right"
        offset={{top: 68, right: 16}}
        mobileOffset={{top: 64, left: 12, right: 12}}
        theme={isDarkSurface ? 'dark' : 'light'}
        visibleToasts={4}
        gap={8}
        toastOptions={{
          unstyled: true,
        }}
      />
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
