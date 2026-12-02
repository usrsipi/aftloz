import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import type {MemberProfile} from '../types/database';
import {crewService} from './crewService';

export function buildMemberKey(id: string, provider?: string | null): string {
  return `${id}:${provider ?? 'google'}`;
}

export const memberService = {
  async fetchAllMembers(): Promise<MemberProfile[]> {
    const supabase = getSupabaseClient();

    let {data, error} = await supabase
      .from('profiles')
      .select(
        'id, provider, username, display_name, avatar_url, banner_url, banner_position_y, discord_accent_color, bio, is_owner, is_vip, successful_trades_count, crew_id, banned_until, is_banned_permanently, ban_reason, created_at',
      )
      .not('username', 'is', null)
      .order('created_at', {ascending: false});

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const v1 = await supabase
        .from('profiles')
        .select(
          'id, provider, username, display_name, avatar_url, banner_url, banner_position_y, discord_accent_color, bio, is_owner, crew_id, banned_until, is_banned_permanently, ban_reason, created_at',
        )
        .not('username', 'is', null)
        .order('created_at', {ascending: false});
      data = v1.data as typeof data;
      error = v1.error;
    }

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const v0 = await supabase
        .from('profiles')
        .select(
          'id, provider, username, display_name, avatar_url, banner_url, banner_position_y, discord_accent_color, bio, is_owner, created_at',
        )
        .not('username', 'is', null)
        .order('created_at', {ascending: false});
      data = v0.data as typeof data;
      error = v0.error;
    }

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const fallback = await supabase
        .from('profiles')
        .select('id, provider, username, avatar_url, banner_url, banner_position_y, bio, is_owner, created_at')
        .not('username', 'is', null)
        .order('created_at', {ascending: false});
      data = fallback.data as typeof data;
      error = fallback.error;
    }

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const legacy = await supabase
        .from('profiles')
        .select('id, provider, username, avatar_url, banner_url, bio, created_at')
        .not('username', 'is', null)
        .order('created_at', {ascending: false});
      data = legacy.data as typeof data;
      error = legacy.error;
    }

    if (error) {
      apiLogger.warn('Members', 'Could not fetch members directory', {
        message: error.message,
      });
      return [];
    }

    const filtered = ((data as MemberProfile[] | null) ?? []).filter((m) =>
      Boolean(m.username && m.username.trim().length > 0),
    );

    const hasCrewIds = filtered.some((m) => Boolean(m.crew_id));
    if (!hasCrewIds) return filtered;

    try {
      const crewMap = await crewService.fetchApprovedCrewsSummaryMap();
      return filtered.map((m) => ({
        ...m,
        crew: m.crew_id ? crewMap.get(m.crew_id) ?? null : null,
      }));
    } catch {
      return filtered;
    }
  },

  subscribeToOnlinePresence(
    myMemberKey: string | null,
    onOnlineKeysChange: (onlineKeys: Set<string>) => void,
  ): () => void {
    if (!canConnectRealtime()) {
      apiLogger.warn(
        'Members',
        'Skipping Realtime presence: WebSocket unavailable on current protocol.',
      );
      return () => {};
    }

    try {
      const supabase = getSupabaseClient();
      const channel = supabase.channel('online-users', {
        config: {
          presence: {
            key: myMemberKey ?? `guest-${Math.random().toString(36).slice(2, 10)}`,
          },
        },
      });

      let isSubscribed = false;
      let isDestroyed = false;

      const syncOnlineKeys = () => {
        try {
          const state = channel.presenceState<{memberKey?: string}>();
          const next = new Set<string>();
          for (const entries of Object.values(state)) {
            for (const entry of entries) {
              if (typeof entry.memberKey === 'string' && entry.memberKey.length > 0) {
                next.add(entry.memberKey);
              }
            }
          }
          onOnlineKeysChange(next);
        } catch {
          // Ignore transient presence state read errors
        }
      };

      const trackOnline = () => {
        if (isDestroyed || !isSubscribed || !myMemberKey) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          return;
        }
        void channel
          .track({
            memberKey: myMemberKey,
            online_at: new Date().toISOString(),
          })
          .catch(() => undefined);
      };

      const untrackOffline = () => {
        if (!isSubscribed || !myMemberKey) return;
        void channel.untrack().catch(() => undefined);
      };

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
          untrackOffline();
        } else {
          trackOnline();
        }
      };

      const handlePageHide = () => {
        untrackOffline();
      };

      const handlePageShow = () => {
        trackOnline();
      };

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('pagehide', handlePageHide);
        window.addEventListener('beforeunload', handlePageHide);
        window.addEventListener('pageshow', handlePageShow);
      }

      channel
        .on('presence', {event: 'sync'}, syncOnlineKeys)
        .on('presence', {event: 'join'}, syncOnlineKeys)
        .on('presence', {event: 'leave'}, syncOnlineKeys)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            isSubscribed = true;
            if (myMemberKey && document.visibilityState !== 'hidden') {
              trackOnline();
            }
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
            isSubscribed = false;
          }
        });

      return () => {
        isDestroyed = true;
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('pagehide', handlePageHide);
          window.removeEventListener('beforeunload', handlePageHide);
          window.removeEventListener('pageshow', handlePageShow);
        }
        try {
          if (isSubscribed && myMemberKey) {
            void channel.untrack().catch(() => undefined);
          }
          void supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch (err) {
      apiLogger.warn('Members', 'Could not start Realtime presence subscription', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return () => {};
    }
  },
};
