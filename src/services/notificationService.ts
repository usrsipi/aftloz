import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import type {
  AuthProviderType,
  DisplayNotificationItem,
  NotificationMetadata,
  NotificationRecord,
  NotificationType,
  ProfileSummary,
} from '../types/database';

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

interface RawNotificationRow {
  id: string;
  recipient_id: string;
  recipient_provider: AuthProviderType;
  actor_id: string;
  actor_provider: AuthProviderType;
  type: NotificationType;
  track_id: string | null;
  comment_id: string | null;
  friendship_id: string | null;
  metadata: NotificationMetadata | null;
  is_read: boolean;
  created_at: string;
}

export const notificationService = {
  async createNotification(params: {
    recipientId: string;
    recipientProvider: AuthProviderType;
    actorId: string;
    actorProvider: AuthProviderType;
    type: NotificationType;
    trackId?: string | null;
    commentId?: string | null;
    friendshipId?: string | null;
    metadata?: NotificationMetadata;
  }): Promise<void> {
    if (
      params.recipientId === params.actorId &&
      params.recipientProvider === params.actorProvider &&
      params.type !== 'crew_request'
    ) {
      return;
    }

    try {
      const supabase = getSupabaseClient();
      const {error} = await supabase.from('notifications').insert({
        recipient_id: params.recipientId,
        recipient_provider: params.recipientProvider,
        actor_id: params.actorId,
        actor_provider: params.actorProvider,
        type: params.type,
        track_id: params.trackId ?? null,
        comment_id: params.commentId ?? null,
        friendship_id: params.friendshipId ?? null,
        metadata: params.metadata ?? {},
        is_read: false,
      });

      if (error && !isMissingTableError(error)) {
        apiLogger.warn('Notifications', 'Could not insert notification', {
          message: error.message,
        });
      }
    } catch (err) {
      apiLogger.warn('Notifications', 'Notification dispatch skipped', {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  },

  async fetchNotifications(
    userId: string,
    provider: AuthProviderType,
  ): Promise<NotificationRecord[]> {
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .eq('recipient_provider', provider)
      .order('created_at', {ascending: false})
      .limit(50);

    if (error) {
      if (isMissingTableError(error)) {
        apiLogger.warn('Notifications', 'notifications table missing in Supabase');
        return [];
      }
      throw new Error(error.message || 'Could not load notifications.');
    }

    const rows = (data as RawNotificationRow[] | null) ?? [];
    if (rows.length === 0) return [];

    const actorIds = Array.from(new Set(rows.map((r) => r.actor_id)));
    const {data: profilesData} = await supabase
      .from('profiles')
      .select('id, provider, username, avatar_url, is_owner')
      .in('id', actorIds);

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), p);
    }

    return rows.map((row) => ({
      ...row,
      metadata: row.metadata ?? {},
      actorProfile: profileMap.get(profileKey(row.actor_id, row.actor_provider)) ?? {
        id: row.actor_id,
        provider: row.actor_provider,
        username: null,
        avatar_url: null,
      },
    }));
  },

  async markAsRead(notificationId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('notifications')
      .update({is_read: true})
      .eq('id', notificationId);

    if (error && !isMissingTableError(error)) {
      apiLogger.warn('Notifications', 'Failed to mark notification read', {
        message: error.message,
      });
    }
  },

  async markManyAsRead(notificationIds: string[]): Promise<void> {
    if (notificationIds.length === 0) return;
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('notifications')
      .update({is_read: true})
      .in('id', notificationIds);

    if (error && !isMissingTableError(error)) {
      apiLogger.warn('Notifications', 'Failed to mark grouped notifications read', {
        message: error.message,
      });
    }
  },

  async markAllAsRead(
    userId: string,
    provider: AuthProviderType,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('notifications')
      .update({is_read: true})
      .eq('recipient_id', userId)
      .eq('recipient_provider', provider)
      .eq('is_read', false);

    if (error && !isMissingTableError(error)) {
      apiLogger.warn('Notifications', 'Failed to mark all read', {
        message: error.message,
      });
    }
  },

  async clearReadNotifications(
    userId: string,
    provider: AuthProviderType,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('notifications')
      .delete()
      .eq('recipient_id', userId)
      .eq('recipient_provider', provider)
      .eq('is_read', true);

    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not clear read notifications.');
    }
  },

  subscribeToNotifications(
    userId: string,
    provider: AuthProviderType,
    onEvent: () => void,
  ): () => void {
    if (!canConnectRealtime()) {
      return () => {};
    }

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel(`notif-${userId}-${provider}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
          },
          (payload) => {
            const row = payload.new as Partial<RawNotificationRow> | undefined;
            if (!row) {
              onEvent();
              return;
            }
            if (
              row.recipient_id === userId &&
              (!row.recipient_provider || row.recipient_provider === provider)
            ) {
              onEvent();
            }
          },
        )
        .subscribe();

      return () => {
        try {
          void supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch (err) {
      apiLogger.warn('Notifications', 'Could not start notification Realtime subscription', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return () => {};
    }
  },
};

export function groupNotifications(
  notifications: NotificationRecord[],
): DisplayNotificationItem[] {
  const result: DisplayNotificationItem[] = [];
  const reactionGroupsByTrack = new Map<
    string,
    Extract<DisplayNotificationItem, {kind: 'reaction_group'}>
  >();

  for (const n of notifications) {
    if (n.type === 'reaction' && n.track_id) {
      const existing = reactionGroupsByTrack.get(n.track_id);
      if (existing) {
        existing.items.push(n);
        existing.allIds.push(n.id);
        if (!n.is_read) {
          existing.hasUnread = true;
          existing.unreadIds.push(n.id);
        }
        continue;
      }

      const group: Extract<DisplayNotificationItem, {kind: 'reaction_group'}> = {
        kind: 'reaction_group',
        id: `reaction-group:${n.track_id}`,
        trackId: n.track_id,
        trackTitle: n.metadata?.trackTitle ?? 'your drop',
        mediaType: n.metadata?.mediaType === 'video' ? 'video' : 'audio',
        hasUnread: !n.is_read,
        unreadIds: n.is_read ? [] : [n.id],
        allIds: [n.id],
        latestCreatedAt: n.created_at,
        items: [n],
      };
      reactionGroupsByTrack.set(n.track_id, group);
      result.push(group);
      continue;
    }

    result.push({
      kind: 'single',
      id: n.id,
      hasUnread: !n.is_read,
      latestCreatedAt: n.created_at,
      notification: n,
    });
  }

  return result;
}

export function countUnreadGroupedNotifications(
  notifications: NotificationRecord[],
): number {
  return groupNotifications(notifications).filter((item) => item.hasUnread).length;
}
