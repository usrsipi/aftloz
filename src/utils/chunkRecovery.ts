const CHUNK_RELOAD_KEY = 'aftloz:chunk-reload-attempted';
const CHUNK_RELOAD_CLEAR_DELAY_MS = 10_000;

const STALE_CHUNK_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'unable to preload css',
  'loading chunk',
  'loading css chunk',
];

export function isStaleChunkError(error: unknown): boolean {
  if (!error) return false;
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name} ${error.message}`
        : typeof (error as {message?: unknown}).message === 'string'
          ? String((error as {message?: unknown}).message)
          : '';
  const lower = message.toLowerCase();
  return STALE_CHUNK_PATTERNS.some((pattern) => lower.includes(pattern));
}

export function clearChunkReloadGuard(): void {
  try {
    window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
  } catch {
    // Ignore storage access errors (e.g., restricted privacy mode).
  }
}

export function tryAutoReloadForStaleChunk(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.sessionStorage.getItem(CHUNK_RELOAD_KEY) === '1') {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
  } catch {
    // If sessionStorage is unavailable, avoid triggering an unguarded reload loop.
    return false;
  }

  window.location.reload();
  return true;
}

export function registerChunkRecoveryHandlers(): void {
  if (typeof window === 'undefined') return;

  window.addEventListener('vite:preloadError', (event) => {
    const didReload = tryAutoReloadForStaleChunk();
    if (didReload) {
      event.preventDefault();
    }
  });

  // Clear the one-time guard only after the page stays healthy for a short window,
  // so future deployments in the same tab can also auto-recover once.
  window.setTimeout(() => {
    clearChunkReloadGuard();
  }, CHUNK_RELOAD_CLEAR_DELAY_MS);
}
