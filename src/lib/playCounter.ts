import {getSupabaseClient, isSupabaseConfigured} from './supabase';

const PLAYED_STORAGE_KEY = 'aftloz:played-tracks';
const PLAY_EVENT_NAME = 'aftloz:track-play-incremented';

const inMemoryPlayed = new Set<string>();
let storageHydrated = false;

function hydratePlayedSet(): void {
  if (storageHydrated || typeof window === 'undefined') return;
  storageHydrated = true;
  try {
    const raw = window.sessionStorage.getItem(PLAYED_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const id of parsed) {
        if (typeof id === 'string' && id) {
          inMemoryPlayed.add(id);
        }
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

function persistPlayedSet(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      PLAYED_STORAGE_KEY,
      JSON.stringify(Array.from(inMemoryPlayed).slice(-200)),
    );
  } catch {
    // Ignore quota/storage errors
  }
}

export function hasCountedPlayThisSession(trackId: string): boolean {
  hydratePlayedSet();
  return inMemoryPlayed.has(trackId);
}

export interface TrackPlayIncrementDetail {
  trackId: string;
  playsCount?: number;
}

export function subscribeTrackPlayIncrement(
  handler: (detail: TrackPlayIncrementDetail) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event) => {
    const custom = event as CustomEvent<TrackPlayIncrementDetail>;
    if (custom.detail?.trackId) {
      handler(custom.detail);
    }
  };
  window.addEventListener(PLAY_EVENT_NAME, listener);
  return () => window.removeEventListener(PLAY_EVENT_NAME, listener);
}

/**
 * Records at most ONE play per browser session per track using the
 * `increment_track_plays(p_track_id)` Supabase RPC, and notifies UI
 * listeners to update counts immediately without refetching.
 */
export async function recordTrackPlayOncePerSession(
  trackId: string | null | undefined,
): Promise<void> {
  const cleanId = (trackId ?? '').trim();
  if (!cleanId) return;

  hydratePlayedSet();
  if (inMemoryPlayed.has(cleanId)) return;

  inMemoryPlayed.add(cleanId);
  persistPlayedSet();

  let serverCount: number | undefined;
  if (isSupabaseConfigured) {
    try {
      const supabase = getSupabaseClient();
      const {data, error} = await supabase.rpc('increment_track_plays', {
        p_track_id: cleanId,
      });
      if (!error && typeof data === 'number' && Number.isFinite(data)) {
        serverCount = data;
      }
    } catch {
      // Non-blocking: UI still optimistically reflects the play
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<TrackPlayIncrementDetail>(PLAY_EVENT_NAME, {
        detail: {trackId: cleanId, playsCount: serverCount},
      }),
    );
  }
}
