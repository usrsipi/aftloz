import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import type {MemberProfile} from '../types/database';

export function buildMemberKey(id: string, provider?: string | null): string {
  return `${id}:${provider ?? 'google'}`;
}

export const memberService = {
  async fetchAllMembers(): Promise<MemberProfile[]> {
    const supabase = getSupabaseClient();

    let {data, error} = await supabase
      .from('profiles')
      .select('id, provider, username, avatar_url, banner_url, banner_position_y, bio, is_owner, created_at')
      .not('username', 'is', null)
      .order('created_at', {ascending: false});

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const fallback = await supabase
        .from('profiles')
        .select('id, provider, username, avatar_url, banner_url, bio, created_at')
        .not('username', 'is', null)
        .order('created_at', {ascending: false});
      data = fallback.data as typeof data;
      error = fallback.error;
    }

    if (error) {
      apiLogger.warn('Members', 'Could not fetch members directory', {
        message: error.message,
      });
      return [];
    }

    return ((data as MemberProfile[] | null) ?? []).filter((m) =>
      Boolean(m.username && m.username.trim().length > 0),
    );
  },

  subscribeToOnlinePresence(
    myMemberKey: string | null,
    onOnlineKeysChange: (onlineKeys: Set<string>) => void,
  ): () => void {
    if (!canConnectRealtime()) {
      apiLogger.warn('Members', 'Skipping Realtime presence: WebSocket unavailable on current protocol.');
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

      channel
        .on('presence', {event: 'sync'}, syncOnlineKeys)
        .on('presence', {event: 'join'}, syncOnlineKeys)
        .on('presence', {event: 'leave'}, syncOnlineKeys)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && myMemberKey) {
            void channel
              .track({
                memberKey: myMemberKey,
                online_at: new Date().toISOString(),
              })
              .catch(() => undefined);
          }
        });

      return () => {
        try {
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
