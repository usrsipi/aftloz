type LogLevel = 'info' | 'warn' | 'error' | 'debug';

interface LogMeta {
  [key: string]: unknown;
}

const SENSITIVE_KEYS = new Set([
  'signature',
  'apikey',
  'api_key',
  'access_token',
  'refresh_token',
  'token',
  'authorization',
  'password',
  'secret',
]);

function sanitizeMeta(meta?: LogMeta): LogMeta | undefined {
  if (!meta) return undefined;
  const sanitized: LogMeta = {};
  for (const [key, value] of Object.entries(meta)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      sanitized[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeMeta(value as LogMeta);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

function formatPrefix(scope: string, level: LogLevel): string {
  const ts = new Date().toISOString();
  return `[AFTLOZ:${scope}][${level.toUpperCase()}][${ts}]`;
}

export const apiLogger = {
  info(scope: string, message: string, meta?: LogMeta): void {
    if (!import.meta.env.DEV) return;
    const clean = sanitizeMeta(meta);
    if (clean) {
      console.info(formatPrefix(scope, 'info'), message, clean);
    } else {
      console.info(formatPrefix(scope, 'info'), message);
    }
  },

  warn(scope: string, message: string, meta?: LogMeta): void {
    const clean = sanitizeMeta(meta);
    if (clean) {
      console.warn(formatPrefix(scope, 'warn'), message, clean);
    } else {
      console.warn(formatPrefix(scope, 'warn'), message);
    }
  },

  error(scope: string, message: string, error?: unknown, meta?: LogMeta): void {
    const clean = sanitizeMeta(meta);
    console.error(formatPrefix(scope, 'error'), message, {
      error:
        error instanceof Error
          ? {name: error.name, message: error.message}
          : error,
      ...(clean ?? {}),
    });
  },

  startTimer(scope: string, action: string, meta?: LogMeta): () => void {
    const start = performance.now();
    this.info(scope, `Starting: ${action}`, meta);
    return () => {
      const elapsedMs = Math.round(performance.now() - start);
      this.info(scope, `Completed: ${action}`, {durationMs: elapsedMs});
    };
  },
};
