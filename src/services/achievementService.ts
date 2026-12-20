import {
  evaluateAchievements,
  normalizeAchievementStats,
  type AchievementDefinition,
  type AchievementStats,
} from '../lib/achievements';
import {isSupabaseConfigured, supabase} from '../lib/supabase';
import type {AuthProviderType} from '../types/database';

const SEEN_STORAGE_PREFIX = 'aftloz_seen_achievements';

function getSeenStorageKey(userId: string, provider: AuthProviderType): string {
  return `${SEEN_STORAGE_PREFIX}:${userId}:${provider}`;
}

function readSeenIds(key: string): string[] | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return null;
  }
}

function writeSeenIds(key: string, ids: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

const ACHIEVEMENT_CACHE_TTL_MS = 15_000;
const achievementStatsCache = new Map<string, {stats: AchievementStats; ts: number}>();
const achievementStatsInFlight = new Map<string, Promise<AchievementStats>>();

export const achievementService = {
  async fetchProfileAchievementStats(
    userId: string,
    provider: AuthProviderType,
    fallback?: Partial<AchievementStats> | null,
  ): Promise<AchievementStats> {
    const base = normalizeAchievementStats(fallback);
    if (!isSupabaseConfigured || !supabase) {
      return base;
    }

    const cacheKey = `${userId}:${provider}`;
    const mergeWithBase = (remote: AchievementStats): AchievementStats => ({
      successful_trades_count: Math.max(
        remote.successful_trades_count,
        base.successful_trades_count,
      ),
      demos_count: Math.max(remote.demos_count, base.demos_count),
      reactions_received_count: Math.max(
        remote.reactions_received_count,
        base.reactions_received_count,
      ),
      reactions_given_count: Math.max(
        remote.reactions_given_count,
        base.reactions_given_count,
      ),
      has_crew: remote.has_crew || base.has_crew,
      has_social_links: remote.has_social_links || base.has_social_links,
      has_founder_cosign: remote.has_founder_cosign || base.has_founder_cosign,
    });

    const cached = achievementStatsCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < ACHIEVEMENT_CACHE_TTL_MS) {
      return mergeWithBase(cached.stats);
    }

    const existing = achievementStatsInFlight.get(cacheKey);
    if (existing) {
      return existing.then(mergeWithBase);
    }

    const promise = (async (): Promise<AchievementStats> => {
      try {
        const {data, error} = await supabase.rpc('get_profile_achievement_stats', {
          p_user_id: userId,
          p_provider: provider,
        });

        if (error || !data || typeof data !== 'object') {
          return base;
        }

        const remote = normalizeAchievementStats(data as Partial<AchievementStats>);
        achievementStatsCache.set(cacheKey, {stats: remote, ts: Date.now()});
        return mergeWithBase(remote);
      } catch {
        return base;
      } finally {
        achievementStatsInFlight.delete(cacheKey);
      }
    })();

    achievementStatsInFlight.set(cacheKey, promise);
    return promise;
  },

  syncUnlockToasts(
    userId: string,
    provider: AuthProviderType,
    stats: AchievementStats,
    onUnlock: (achievement: AchievementDefinition) => void,
  ): AchievementDefinition[] {
    if (typeof window === 'undefined') return [];
    const key = getSeenStorageKey(userId, provider);
    const {unlocked} = evaluateAchievements(stats);
    const unlockedIds = unlocked.map((item) => item.def.id);
    const existingSeen = readSeenIds(key);

    // Seed silently on first device visit so existing members aren't flooded on login
    if (existingSeen === null) {
      writeSeenIds(key, unlockedIds);
      return [];
    }

    const seenSet = new Set(existingSeen);
    const newlyUnlocked = unlocked
      .filter((item) => !seenSet.has(item.def.id))
      .map((item) => item.def);

    if (newlyUnlocked.length > 0) {
      const merged = Array.from(new Set([...existingSeen, ...unlockedIds]));
      writeSeenIds(key, merged);
      for (const ach of newlyUnlocked.slice(0, 3)) {
        onUnlock(ach);
      }
    }

    return newlyUnlocked;
  },
};
