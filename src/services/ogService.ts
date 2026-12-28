import {supabase} from '../lib/supabase';
import type {AuthProviderType, Profile} from '../types/database';

export const OG_FOUNDING_CAP = 100;
export const OG_REQUIRED_DEMOS = 1;
export const OG_REQUIRED_ACTIONS = 5;
export const OG_REQUIRED_TRADES = 1;
export const OG_REQUIRED_STREAK = 3;

export interface OgSpotsStatus {
  totalCap: number;
  claimedCount: number;
  remainingCount: number;
  isClosed: boolean;
}

export interface OgUserProgress {
  demosCount: number;
  reactionsCount: number;
  commentsCount: number;
  communityActionsCount: number;
  tradesCount: number;
  streakDays: number;
  hasDemo: boolean;
  hasActions: boolean;
  hasTradeOrStreak: boolean;
  isEligible: boolean;
  alreadyClaimed: boolean;
  ogNumber: number | null;
}

export interface OgClaimResult {
  success: boolean;
  ogNumber: number | null;
  remainingCount?: number;
  message?: string;
}

function normalizeStatusPayload(raw: unknown): OgSpotsStatus {
  const fallback: OgSpotsStatus = {
    totalCap: OG_FOUNDING_CAP,
    claimedCount: 0,
    remainingCount: OG_FOUNDING_CAP,
    isClosed: false,
  };
  if (!raw) return fallback;

  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row || typeof row !== 'object') return fallback;

  const record = row as Record<string, unknown>;
  const capRaw = Number(record.total_cap ?? record.cap ?? OG_FOUNDING_CAP);
  const totalCap = Number.isFinite(capRaw) && capRaw > 0 ? capRaw : OG_FOUNDING_CAP;

  const claimedRaw = Number(record.claimed_count ?? record.claimed ?? record.used ?? 0);
  const remainingRaw = Number(record.remaining_count ?? record.remaining ?? NaN);

  const claimedCount = Number.isFinite(claimedRaw)
    ? Math.max(0, Math.min(totalCap, Math.floor(claimedRaw)))
    : Number.isFinite(remainingRaw)
      ? Math.max(0, Math.min(totalCap, totalCap - Math.floor(remainingRaw)))
      : 0;

  const remainingCount = Number.isFinite(remainingRaw)
    ? Math.max(0, Math.min(totalCap, Math.floor(remainingRaw)))
    : Math.max(0, totalCap - claimedCount);

  return {
    totalCap,
    claimedCount,
    remainingCount,
    isClosed: remainingCount <= 0,
  };
}

export const ogService = {
  async getOgSpotsStatus(): Promise<OgSpotsStatus> {
    const client = supabase;
    if (!client) {
      return {
        totalCap: OG_FOUNDING_CAP,
        claimedCount: 0,
        remainingCount: OG_FOUNDING_CAP,
        isClosed: false,
      };
    }

    try {
      const {data, error} = await client.rpc('get_og_spots_status');
      if (!error && data !== null && data !== undefined) {
        return normalizeStatusPayload(data);
      }
    } catch {
      // Fallback cleanly below
    }

    // Fallback when RPC isn't yet deployed: count profiles with non-null og_number
    try {
      const {count, error} = await client
        .from('profiles')
        .select('id', {count: 'exact', head: true})
        .not('og_number', 'is', null);
      if (!error && typeof count === 'number') {
        const claimed = Math.max(0, Math.min(OG_FOUNDING_CAP, count));
        const remaining = Math.max(0, OG_FOUNDING_CAP - claimed);
        return {
          totalCap: OG_FOUNDING_CAP,
          claimedCount: claimed,
          remainingCount: remaining,
          isClosed: remaining <= 0,
        };
      }
    } catch {
      // Ignore gracefully if column not yet migrated
    }

    return {
      totalCap: OG_FOUNDING_CAP,
      claimedCount: 0,
      remainingCount: OG_FOUNDING_CAP,
      isClosed: false,
    };
  },

  async fetchUserOgProgress(
    userId: string,
    provider: AuthProviderType,
    profile?: Pick<Profile, 'og_number' | 'successful_trades_count' | 'streak_days'> | null,
  ): Promise<OgUserProgress> {
    const client = supabase;
    if (!client) {
      const tradesCount = Math.max(0, Number(profile?.successful_trades_count ?? 0));
      const streakDays = Math.max(0, Number(profile?.streak_days ?? 0));
      const rawOg = profile?.og_number ?? null;
      const ogNumber = typeof rawOg === 'number' && rawOg > 0 ? rawOg : null;
      return {
        demosCount: 0,
        reactionsCount: 0,
        commentsCount: 0,
        communityActionsCount: 0,
        tradesCount,
        streakDays,
        hasDemo: false,
        hasActions: false,
        hasTradeOrStreak:
          tradesCount >= OG_REQUIRED_TRADES || streakDays >= OG_REQUIRED_STREAK,
        isEligible: false,
        alreadyClaimed: ogNumber !== null,
        ogNumber,
      };
    }

    const [tracksRes, reactionsRes, commentsRes, profileRes] = await Promise.allSettled([
      client
        .from('tracks')
        .select('id', {count: 'exact', head: true})
        .eq('user_id', userId)
        .eq('provider', provider),
      client
        .from('track_reactions')
        .select('id', {count: 'exact', head: true})
        .eq('user_id', userId)
        .eq('provider', provider),
      client
        .from('track_comments')
        .select('id', {count: 'exact', head: true})
        .eq('user_id', userId)
        .eq('provider', provider),
      client
        .from('profiles')
        .select('successful_trades_count, streak_days, og_number')
        .eq('id', userId)
        .eq('provider', provider)
        .maybeSingle(),
    ]);

    const demosCount =
      tracksRes.status === 'fulfilled' && typeof tracksRes.value.count === 'number'
        ? tracksRes.value.count
        : 0;
    const reactionsCount =
      reactionsRes.status === 'fulfilled' && typeof reactionsRes.value.count === 'number'
        ? reactionsRes.value.count
        : 0;
    const commentsCount =
      commentsRes.status === 'fulfilled' && typeof commentsRes.value.count === 'number'
        ? commentsRes.value.count
        : 0;

    const freshProfile =
      profileRes.status === 'fulfilled' && !profileRes.value.error
        ? (profileRes.value.data as {
            successful_trades_count?: number | null;
            streak_days?: number | null;
            og_number?: number | null;
          } | null)
        : null;

    const tradesCount = Math.max(
      0,
      Number(freshProfile?.successful_trades_count ?? profile?.successful_trades_count ?? 0),
    );
    const streakDays = Math.max(
      0,
      Number(freshProfile?.streak_days ?? profile?.streak_days ?? 0),
    );
    const rawOg = freshProfile?.og_number ?? profile?.og_number ?? null;
    const ogNumber = typeof rawOg === 'number' && rawOg > 0 ? rawOg : null;

    const communityActionsCount = reactionsCount + commentsCount;
    const hasDemo = demosCount >= OG_REQUIRED_DEMOS;
    const hasActions = communityActionsCount >= OG_REQUIRED_ACTIONS;
    const hasTradeOrStreak =
      tradesCount >= OG_REQUIRED_TRADES || streakDays >= OG_REQUIRED_STREAK;

    return {
      demosCount,
      reactionsCount,
      commentsCount,
      communityActionsCount,
      tradesCount,
      streakDays,
      hasDemo,
      hasActions,
      hasTradeOrStreak,
      isEligible: hasDemo && hasActions && hasTradeOrStreak,
      alreadyClaimed: ogNumber !== null,
      ogNumber,
    };
  },

  async claimOgBadge(provider: AuthProviderType): Promise<OgClaimResult> {
    const client = supabase;
    if (!client) {
      return {
        success: false,
        ogNumber: null,
        message: 'Supabase connection unavailable.',
      };
    }

    const {data, error} = await client.rpc('claim_og_badge', {
      p_provider: provider,
    });

    if (error) {
      return {
        success: false,
        ogNumber: null,
        message: error.message || 'Could not claim OG badge yet.',
      };
    }

    if (typeof data === 'number' && data > 0) {
      return {
        success: true,
        ogNumber: data,
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (row && typeof row === 'object') {
      const rec = row as Record<string, unknown>;
      const num = Number(rec.og_number ?? rec.badge_number ?? rec.number ?? NaN);
      const rem = Number(rec.remaining_count ?? rec.remaining ?? NaN);
      if (Number.isFinite(num) && num > 0) {
        return {
          success: true,
          ogNumber: num,
          remainingCount: Number.isFinite(rem) ? Math.max(0, rem) : undefined,
        };
      }
      if (rec.success === false && typeof rec.message === 'string') {
        return {
          success: false,
          ogNumber: null,
          message: rec.message,
        };
      }
    }

    return {
      success: false,
      ogNumber: null,
      message: 'All Founding 100 spots may be closed or requirements are incomplete.',
    };
  },
};
