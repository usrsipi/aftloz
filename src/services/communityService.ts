import {calculateMemberPoints} from '../lib/ranks';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {shoutboxMessageSchema} from '../lib/validation';
import type {
  AuthProviderType,
  CrewLeaderboardEntry,
  CrewType,
  ProfileSummary,
  ShoutboxMessage,
} from '../types/database';
import {crewService} from './crewService';

export interface LiveTickerEvent {
  id: string;
  kind: 'drop' | 'trade' | 'crew';
  text: string;
  createdAt: string;
  trackId?: string;
  roomId?: string;
}

function isMissingTableError(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (err.message ?? '').toLowerCase().includes('does not exist')
  );
}

function profileKey(id: string, provider: string): string {
  return `${id}:${provider}`;
}

export function getDailyChatWindowStart(now = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
  );
}

export function getDailyChatDayKey(now = new Date()): string {
  return getDailyChatWindowStart(now).toISOString().slice(0, 10);
}

export function getDailyChatResetCountdown(now = new Date()): {
  hours: number;
  minutes: number;
  msRemaining: number;
  label: string;
} {
  const start = getDailyChatWindowStart(now);
  const nextReset = start.getTime() + 86_400_000;
  const msRemaining = Math.max(0, nextReset - now.getTime());
  const totalMinutes = Math.max(1, Math.ceil(msRemaining / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const label =
    hours > 0 ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`;
  return {hours, minutes, msRemaining, label};
}

let lastPurgedDayKey: string | null = null;

export const communityService = {
  async purgeStaleShoutboxMessages(force = false): Promise<void> {
    const todayKey = getDailyChatDayKey();
    if (!force && lastPurgedDayKey === todayKey) return;
    lastPurgedDayKey = todayKey;
    try {
      const supabase = getSupabaseClient();
      await supabase.rpc('purge_stale_shoutbox_messages');
    } catch {
      // Non-fatal if migration 011 has not run yet; client query filter still hides prior-day messages.
    }
  },

  async fetchShoutboxMessages(limit = 50): Promise<ShoutboxMessage[]> {
    const supabase = getSupabaseClient();
    const windowStartIso = getDailyChatWindowStart().toISOString();
    void this.purgeStaleShoutboxMessages(false);

    const {data, error} = await supabase
      .from('shoutbox_messages')
      .select('*')
      .gte('created_at', windowStartIso)
      .order('created_at', {ascending: false})
      .limit(limit);

    if (error) {
      if (isMissingTableError(error)) return [];
      throw new Error(error.message || 'Could not load lobby chat.');
    }

    const rows = ((data as ShoutboxMessage[] | null) ?? []).reverse();
    if (rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const [{data: profilesData}, crewMap] = await Promise.all([
      supabase
        .from('profiles')
        .select(
          'id, provider, username, display_name, avatar_url, is_owner, is_vip, discord_accent_color, crew_id',
        )
        .in('id', userIds),
      crewService.fetchApprovedCrewsSummaryMap(),
    ]);

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as Array<ProfileSummary & {crew_id?: string | null}> | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), {
        ...p,
        crew: p.crew_id ? crewMap.get(p.crew_id) ?? null : null,
      });
    }

    return rows.map((row) => ({
      ...row,
      profile: profileMap.get(profileKey(row.user_id, row.provider)) ?? {
        id: row.user_id,
        provider: row.provider,
        username: null,
        display_name: null,
        avatar_url: null,
      },
    }));
  },

  async sendShoutboxMessage(params: {
    userId: string;
    provider: AuthProviderType;
    body: string;
  }): Promise<ShoutboxMessage> {
    const validated = shoutboxMessageSchema.parse({body: params.body});
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('shoutbox_messages')
      .insert({
        user_id: params.userId,
        provider: params.provider,
        body: validated.body,
      })
      .select()
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/migrations/010_timeouts_instant_end_trade_and_genre_crud.sql to enable Lobby Shoutbox.',
        );
      }
      throw new Error(error.message || 'Could not send shoutbox message.');
    }

    return data as ShoutboxMessage;
  },

  async deleteShoutboxMessage(messageId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('shoutbox_messages')
      .delete()
      .eq('id', messageId);
    if (error) {
      throw new Error(error.message || 'Could not delete shoutbox message.');
    }
  },

  subscribeToShoutboxRealtime(onEvent: () => void): () => void {
    if (!canConnectRealtime()) return () => {};
    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel('shoutbox-live')
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'shoutbox_messages'},
          () => onEvent(),
        )
        .subscribe();

      return () => {
        try {
          void supabase.removeChannel(channel);
        } catch {
          // Ignore
        }
      };
    } catch {
      return () => {};
    }
  },

  async fetchCrewLeaderboard(limit = 5): Promise<CrewLeaderboardEntry[]> {
    const supabase = getSupabaseClient();
    const [crewsRes, profilesRes, tracksRes, reactionsRes] = await Promise.all([
      supabase
        .from('crew_requests')
        .select('id, crew_name, crew_type, logo_url')
        .eq('status', 'approved'),
      supabase
        .from('profiles')
        .select('id, provider, crew_id, successful_trades_count, streak_days'),
      supabase
        .from('tracks')
        .select('id, user_id, provider, is_hidden')
        .eq('is_hidden', false),
      supabase.from('reactions').select('track_id, emoji').eq('emoji', '🔥'),
    ]);

    const crews =
      (crewsRes.data as Array<{
        id: string;
        crew_name: string;
        crew_type?: CrewType;
        logo_url?: string | null;
      }> | null) ?? [];

    if (crews.length === 0) return [];

    const profiles =
      (profilesRes.data as Array<{
        id: string;
        provider?: string | null;
        crew_id?: string | null;
        successful_trades_count?: number | null;
        streak_days?: number | null;
      }> | null) ?? [];

    const profileCrewMap = new Map<string, string>();
    const memberCountMap = new Map<string, number>();
    const tradeWinsMap = new Map<string, number>();

    for (const p of profiles) {
      if (!p.crew_id) continue;
      profileCrewMap.set(profileKey(p.id, p.provider ?? 'google'), p.crew_id);
      memberCountMap.set(p.crew_id, (memberCountMap.get(p.crew_id) ?? 0) + 1);
      tradeWinsMap.set(
        p.crew_id,
        (tradeWinsMap.get(p.crew_id) ?? 0) + (p.successful_trades_count ?? 0),
      );
    }

    const trackCrewMap = new Map<string, string>();
    const dropsMap = new Map<string, number>();
    for (const t of (tracksRes.data as Array<{
      id: string;
      user_id: string;
      provider?: string | null;
    }> | null) ?? []) {
      const crewId = profileCrewMap.get(profileKey(t.user_id, t.provider ?? 'google'));
      if (!crewId) continue;
      trackCrewMap.set(t.id, crewId);
      dropsMap.set(crewId, (dropsMap.get(crewId) ?? 0) + 1);
    }

    const fireMap = new Map<string, number>();
    for (const r of (reactionsRes.data as Array<{track_id: string}> | null) ?? []) {
      const crewId = trackCrewMap.get(r.track_id);
      if (!crewId) continue;
      fireMap.set(crewId, (fireMap.get(crewId) ?? 0) + 1);
    }

    return crews
      .map((crew) => {
        const dropsCount = dropsMap.get(crew.id) ?? 0;
        const tradeWinsCount = tradeWinsMap.get(crew.id) ?? 0;
        const fireCount = fireMap.get(crew.id) ?? 0;
        const points = calculateMemberPoints({
          dropsCount,
          tradeWinsCount,
          fireCount,
        });

        return {
          crewId: crew.id,
          crewName: crew.crew_name,
          crewType: crew.crew_type ?? 'both',
          logoUrl: crew.logo_url ?? null,
          memberCount: memberCountMap.get(crew.id) ?? 0,
          points,
          dropsCount,
          tradeWinsCount,
          fireCount,
        };
      })
      .sort((a, b) => b.points - a.points || b.memberCount - a.memberCount)
      .slice(0, limit);
  },

  async fetchLiveTickerEvents(): Promise<LiveTickerEvent[]> {
    const supabase = getSupabaseClient();
    const [tracksRes, roomsRes, crewsRes] = await Promise.all([
      supabase
        .from('tracks')
        .select('id, title, media_type, genre, created_at, profiles(username, display_name)')
        .eq('is_hidden', false)
        .order('created_at', {ascending: false})
        .limit(8),
      supabase
        .from('trade_rooms')
        .select('id, status, stage, created_at, completed_at')
        .order('created_at', {ascending: false})
        .limit(5),
      supabase
        .from('crew_requests')
        .select('id, crew_name, crew_type, reviewed_at, created_at')
        .eq('status', 'approved')
        .order('created_at', {ascending: false})
        .limit(4),
    ]);

    const events: LiveTickerEvent[] = [];

    for (const t of (tracksRes.data as Array<{
      id: string;
      title: string;
      media_type?: string | null;
      genre?: string | null;
      created_at: string;
      profiles?: {username?: string | null; display_name?: string | null} | Array<{username?: string | null; display_name?: string | null}> | null;
    }> | null) ?? []) {
      const prof = Array.isArray(t.profiles) ? t.profiles[0] : t.profiles;
      const who = prof?.display_name || (prof?.username ? `@${prof.username}` : 'Producer');
      events.push({
        id: `drop-${t.id}`,
        kind: 'drop',
        text: `${who} dropped "${t.title}" (${t.media_type === 'video' ? 'Rig Clip' : t.genre || 'Demo'})`,
        createdAt: t.created_at,
        trackId: t.id,
      });
    }

    for (const r of (roomsRes.data as Array<{
      id: string;
      status: string;
      stage?: string | null;
      created_at: string;
      completed_at?: string | null;
    }> | null) ?? []) {
      events.push({
        id: `trade-${r.id}`,
        kind: 'trade',
        text:
          r.status === 'completed' || r.stage === 'revealed'
            ? 'Track trade completed & unlocked'
            : 'Live track trade in progress',
        createdAt: r.completed_at || r.created_at,
        roomId: r.id,
      });
    }

    for (const c of (crewsRes.data as Array<{
      id: string;
      crew_name: string;
      reviewed_at?: string | null;
      created_at: string;
    }> | null) ?? []) {
      events.push({
        id: `crew-${c.id}`,
        kind: 'crew',
        text: `${c.crew_name} Crew active on AFTLOZ`,
        createdAt: c.reviewed_at || c.created_at,
      });
    }

    return events
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 12);
  },
};
