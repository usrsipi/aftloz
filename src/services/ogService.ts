import {supabase} from '../lib/supabase';
import type {AuthProviderType, Profile} from '../types/database';

export const OG_FOUNDING_CAP = 100;
export const OG_REQUIRED_DEMOS = 1;
export const OG_REQUIRED_TRADES = 1;
export const OG_REQUIRED_STREAK = 3;
export const AFTLOZ_SHARE_URL = 'https://aftloz.usrsipi.workers.dev';

const LOCAL_SHARE_KEY_PREFIX = 'aftloz_og_site_shared_v1';

type OgShareColumnMode = 'og_site_shared_at' | 'og_shared_site' | 'none';
let ogShareColumnMode: OgShareColumnMode = 'og_site_shared_at';
let markOgShareRpcAvailable = true;

function isMissingColumnErr(err: {code?: string; message?: string} | null, colName: string): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes(colName.toLowerCase()) ||
    msg.includes('does not exist')
  );
}

function isMissingRpcErr(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.code === 'PGRST202' ||
    err.code === '42883' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  );
}

export interface OgSpotsStatus {
  totalCap: number;
  claimedCount: number;
  remainingCount: number;
  isClosed: boolean;
}

export interface OgUserProgress {
  demosCount: number;
  hasSharedSite: boolean;
  tradesCount: number;
  streakDays: number;
  hasDemo: boolean;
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

function getLocalShareFlag(userId: string, provider: AuthProviderType): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${LOCAL_SHARE_KEY_PREFIX}:${userId}:${provider}`) === '1';
  } catch {
    return false;
  }
}

function setLocalShareFlag(userId: string, provider: AuthProviderType): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LOCAL_SHARE_KEY_PREFIX}:${userId}:${provider}`, '1');
  } catch {
    // Ignore storage errors
  }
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
    profile?: Pick<
      Profile,
      'og_number' | 'og_site_shared_at' | 'og_shared_site' | 'successful_trades_count' | 'streak_days'
    > | null,
  ): Promise<OgUserProgress> {
    const localShared = getLocalShareFlag(userId, provider);
    const profileShared = Boolean(profile?.og_site_shared_at || profile?.og_shared_site);
    const client = supabase;

    if (!client) {
      const tradesCount = Math.max(0, Number(profile?.successful_trades_count ?? 0));
      const streakDays = Math.max(0, Number(profile?.streak_days ?? 0));
      const rawOg = profile?.og_number ?? null;
      const ogNumber = typeof rawOg === 'number' && rawOg > 0 ? rawOg : null;
      const hasSharedSite = profileShared || localShared;
      const hasTradeOrStreak =
        tradesCount >= OG_REQUIRED_TRADES || streakDays >= OG_REQUIRED_STREAK;
      return {
        demosCount: 0,
        hasSharedSite,
        tradesCount,
        streakDays,
        hasDemo: false,
        hasTradeOrStreak,
        isEligible: false,
        alreadyClaimed: ogNumber !== null,
        ogNumber,
      };
    }

    type FreshOgProfile = {
      successful_trades_count?: number | null;
      streak_days?: number | null;
      og_number?: number | null;
      og_site_shared_at?: string | null;
      og_shared_site?: boolean | null;
    };

    const loadProfileRow = async (): Promise<FreshOgProfile | null> => {
      const baseCols = 'successful_trades_count, streak_days, og_number';

      if (ogShareColumnMode === 'og_site_shared_at') {
        const res = await client
          .from('profiles')
          .select(`${baseCols}, og_site_shared_at`)
          .eq('id', userId)
          .eq('provider', provider)
          .maybeSingle();
        if (!res.error) {
          return (res.data ?? null) as FreshOgProfile | null;
        }
        if (isMissingColumnErr(res.error, 'og_site_shared_at')) {
          ogShareColumnMode = 'og_shared_site';
        } else {
          return null;
        }
      }

      if (ogShareColumnMode === 'og_shared_site') {
        const res = await client
          .from('profiles')
          .select(`${baseCols}, og_shared_site`)
          .eq('id', userId)
          .eq('provider', provider)
          .maybeSingle();
        if (!res.error) {
          return (res.data ?? null) as FreshOgProfile | null;
        }
        if (isMissingColumnErr(res.error, 'og_shared_site')) {
          ogShareColumnMode = 'none';
        } else {
          return null;
        }
      }

      const fallbackRes = await client
        .from('profiles')
        .select(baseCols)
        .eq('id', userId)
        .eq('provider', provider)
        .maybeSingle();
      if (!fallbackRes.error) {
        return (fallbackRes.data ?? null) as FreshOgProfile | null;
      }
      return null;
    };

    const [tracksRes, profileRes, completedTradesRes] = await Promise.allSettled([
      client
        .from('tracks')
        .select('id', {count: 'exact', head: true})
        .eq('user_id', userId)
        .eq('provider', provider),
      loadProfileRow(),
      client
        .from('trade_rooms')
        .select('id', {count: 'exact', head: true})
        .eq('status', 'completed')
        .or(`and(requester_id.eq.${userId},requester_provider.eq.${provider}),and(owner_id.eq.${userId},owner_provider.eq.${provider})`),
    ]);

    const demosCount =
      tracksRes.status === 'fulfilled' && typeof tracksRes.value.count === 'number'
        ? tracksRes.value.count
        : 0;

    const fp: FreshOgProfile | null =
      profileRes.status === 'fulfilled' ? profileRes.value : null;
    const completedRoomsCount =
      completedTradesRes.status === 'fulfilled' &&
      !completedTradesRes.value.error &&
      typeof completedTradesRes.value.count === 'number'
        ? completedTradesRes.value.count
        : 0;

    const profileTradesCount = Math.max(
      0,
      Number(fp?.successful_trades_count ?? profile?.successful_trades_count ?? 0),
    );
    const tradesCount = Math.max(profileTradesCount, completedRoomsCount);
    const streakDays = Math.max(
      0,
      Number(fp?.streak_days ?? profile?.streak_days ?? 0),
    );
    const rawOg = fp?.og_number ?? profile?.og_number ?? null;
    const ogNumber = typeof rawOg === 'number' && rawOg > 0 ? rawOg : null;
    const hasSharedSite =
      Boolean(fp?.og_site_shared_at) ||
      Boolean(fp?.og_shared_site) ||
      profileShared ||
      localShared;

    const hasDemo = demosCount >= OG_REQUIRED_DEMOS;
    const hasTradeOrStreak =
      tradesCount >= OG_REQUIRED_TRADES || streakDays >= OG_REQUIRED_STREAK;

    return {
      demosCount,
      hasSharedSite,
      tradesCount,
      streakDays,
      hasDemo,
      hasTradeOrStreak,
      isEligible: hasDemo && hasSharedSite && hasTradeOrStreak,
      alreadyClaimed: ogNumber !== null,
      ogNumber,
    };
  },

  async markSiteShared(
    userId: string,
    provider: AuthProviderType,
  ): Promise<{ok: boolean; persisted: boolean; message?: string}> {
    setLocalShareFlag(userId, provider);
    const client = supabase;
    if (!client) {
      return {ok: true, persisted: false};
    }

    if (markOgShareRpcAvailable) {
      try {
        const {error} = await client.rpc('mark_og_site_shared', {
          p_provider: provider,
        });
        if (!error) {
          return {ok: true, persisted: true};
        }
        if (isMissingRpcErr(error)) {
          markOgShareRpcAvailable = false;
        }
      } catch {
        markOgShareRpcAvailable = false;
      }
    }

    // Fallback: write directly to whichever OG share column exists on profiles
    try {
      if (ogShareColumnMode === 'og_site_shared_at') {
        const {error} = await client
          .from('profiles')
          .update({og_site_shared_at: new Date().toISOString()})
          .eq('id', userId)
          .eq('provider', provider);
        if (!error) return {ok: true, persisted: true};
        if (isMissingColumnErr(error, 'og_site_shared_at')) {
          ogShareColumnMode = 'og_shared_site';
        }
      }
      if (ogShareColumnMode === 'og_shared_site') {
        const {error} = await client
          .from('profiles')
          .update({og_shared_site: true})
          .eq('id', userId)
          .eq('provider', provider);
        if (!error) return {ok: true, persisted: true};
        if (isMissingColumnErr(error, 'og_shared_site')) {
          ogShareColumnMode = 'none';
        }
      }
    } catch {
      // Handled by localStorage flag above
    }

    return {ok: true, persisted: false};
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
