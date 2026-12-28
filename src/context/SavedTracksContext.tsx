import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

const SAVED_TRACKS_STORAGE_KEY = 'aftloz_saved_tracks_v1';

interface SavedTracksContextValue {
  savedIds: string[];
  savedCount: number;
  isSaved: (trackId: string) => boolean;
  toggleSaved: (trackId: string) => boolean;
  pruneMissingIds: (validIds: Set<string>) => void;
  clearSaved: () => void;
}

const SavedTracksContext = createContext<SavedTracksContextValue | null>(null);

function readStoredIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_TRACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

export function SavedTracksProvider({children}: {children: ReactNode}) {
  const [savedIds, setSavedIds] = useState<string[]>(() => readStoredIds());

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_TRACKS_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // Storage quota or private browsing; keep in-memory state working
    }
  }, [savedIds]);

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const isSaved = useCallback((trackId: string) => savedSet.has(trackId), [savedSet]);

  const toggleSaved = useCallback((trackId: string) => {
    let added = false;
    setSavedIds((prev) => {
      if (prev.includes(trackId)) {
        added = false;
        return prev.filter((id) => id !== trackId);
      }
      added = true;
      return [trackId, ...prev];
    });
    return added;
  }, []);

  const pruneMissingIds = useCallback((validIds: Set<string>) => {
    setSavedIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, []);

  const clearSaved = useCallback(() => {
    setSavedIds([]);
  }, []);

  const value = useMemo<SavedTracksContextValue>(
    () => ({
      savedIds,
      savedCount: savedIds.length,
      isSaved,
      toggleSaved,
      pruneMissingIds,
      clearSaved,
    }),
    [savedIds, isSaved, toggleSaved, pruneMissingIds, clearSaved],
  );

  return (
    <SavedTracksContext.Provider value={value}>
      {children}
    </SavedTracksContext.Provider>
  );
}

export function useSavedTracks(): SavedTracksContextValue {
  const ctx = useContext(SavedTracksContext);
  if (!ctx) {
    return {
      savedIds: [],
      savedCount: 0,
      isSaved: () => false,
      toggleSaved: () => false,
      pruneMissingIds: () => undefined,
      clearSaved: () => undefined,
    };
  }
  return ctx;
}

export function buildShareableTrackUrl(trackId: string): string {
  if (typeof window === 'undefined') return `/tradez?track=${encodeURIComponent(trackId)}`;
  return `${window.location.origin}/tradez?track=${encodeURIComponent(trackId)}`;
}

export async function shareOrCopyTrackLink(
  trackId: string,
  title?: string,
): Promise<'shared' | 'copied' | 'failed'> {
  const url = buildShareableTrackUrl(trackId);
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches
    ) {
      await navigator.share({
        title: title ? `${title} · Aftloz` : 'Aftloz Demo',
        url,
      });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'failed';
    }
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return 'copied';
    }
  } catch {
    // Fall back to execCommand below
  }

  try {
    const input = document.createElement('textarea');
    input.value = url;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(input);
    return ok ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}
