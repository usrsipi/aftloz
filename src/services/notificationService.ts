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

function isMissingColumnError(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  const msg = err.message ?? '';
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('is_owner_actor') ||
    msg.includes('display_name') ||
    msg.includes('discord_accent_color') ||
    msg.includes('dedup_key')
  );
}

function profileKey(id: string, provider: string): string {
  return `${id}:${provider}`;
}

const dispatchedUnreadDedupKeys = new Set<string>();
const inFlightDedupKeys = new Set<string>();
let notificationsDedupColAvailable = true;

function buildDedupCacheKey(
  recipientId: string,
  recipientProvider: string,
  dedupKey: string,
): string {
  return `${recipientId}:${recipientProvider}:${dedupKey}`;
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
  is_owner_actor?: boolean;
  created_at: string;
}

export function isOwnerNotification(n: NotificationRecord): boolean {
  return Boolean(n.is_owner_actor || n.actorProfile?.is_owner);
}

/**
 * Separates incoming Owner management requests (crews, crew edits, genre requests,
 * genre suggestions awaiting review) from standard user notifications.
 * Resolved notifications (with metadata.status === 'approved' | 'rejected') remain
 * standard user notifications for the requester.
 */
export function isOwnerRequestNotification(n: NotificationRecord): boolean {
  if (n.type === 'crew_request') return true;
  if (n.type === 'crew_edit' && !n.metadata?.status) return true;
  if (n.type === 'genre_request' && !n.metadata?.status) return true;
  if (n.type === 'genre_suggestion' && !n.metadata?.status) return true;
  if (n.type === 'site_request' && !n.metadata?.status) return true;
  if (n.type === 'trade_fake_report' && Boolean(n.metadata?.ownerAlert)) return true;
  return false;
}

/**
 * Trade alerts live in the left sidebar Trades tab badge instead of duplicating
 * into the top-right Notification Bell.
 */
export function isSidebarTradeNotification(n: NotificationRecord): boolean {
  return (
    n.type === 'trade_offer' ||
    n.type === 'trade_accepted' ||
    n.type === 'trade_declined' ||
    n.type === 'trade_duel_started' ||
    n.type === 'trade_duel_offer' ||
    n.type === 'trade_duel_completed'
  );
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
    isOwnerActor?: boolean;
    dedupKey?: string | null;
    metadata?: NotificationMetadata;
  }): Promise<void> {
    if (
      params.recipientId === params.actorId &&
      params.recipientProvider === params.actorProvider &&
      params.type !== 'crew_request' &&
      params.type !== 'crew_edit' &&
      params.type !== 'genre_request' &&
      params.type !== 'genre_suggestion' &&
      params.type !== 'site_request'
    ) {
      return;
    }

    const dedupCacheKey = params.dedupKey
      ? buildDedupCacheKey(params.recipientId, params.recipientProvider, params.dedupKey)
      : null;

    if (dedupCacheKey && (dispatchedUnreadDedupKeys.has(dedupCacheKey) || inFlightDedupKeys.has(dedupCacheKey))) {
      return;
    }

    if (dedupCacheKey) {
      inFlightDedupKeys.add(dedupCacheKey);
    }

    try {
      const supabase = getSupabaseClient();

      // When the caller can read the recipient's notifications (same user or owner),
      // pre-check unread dedup_key so PostgREST never logs an HTTP 409 Conflict.
      if (params.dedupKey && notificationsDedupColAvailable && params.recipientId === params.actorId) {
        const existingCheck = await supabase
          .from('notifications')
          .select('id')
          .eq('recipient_id', params.recipientId)
          .eq('recipient_provider', params.recipientProvider)
          .eq('dedup_key', params.dedupKey)
          .eq('is_read', false)
          .limit(1);

        if (existingCheck.error && isMissingColumnError(existingCheck.error)) {
          notificationsDedupColAvailable = false;
        } else if (!existingCheck.error && existingCheck.data && existingCheck.data.length > 0) {
          if (dedupCacheKey) dispatchedUnreadDedupKeys.add(dedupCacheKey);
          return;
        }
      }

      const baseRow = {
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
      };

      const withOptionalCols: Record<string, unknown> = {
        ...baseRow,
        is_owner_actor: Boolean(params.isOwnerActor),
      };
      if (params.dedupKey && notificationsDedupColAvailable) {
        withOptionalCols.dedup_key = params.dedupKey;
      }

      let {error} = await supabase.from('notifications').insert(withOptionalCols);

      if (error && isMissingColumnError(error)) {
        if ((error.message ?? '').includes('dedup_key')) {
          notificationsDedupColAvailable = false;
        }
        const retry = await supabase.from('notifications').insert(baseRow);
        error = retry.error;
      }

      if (!error) {
        if (dedupCacheKey) dispatchedUnreadDedupKeys.add(dedupCacheKey);
      } else if (error.code === '23505') {
        // Unique unread dedup_key violation (23505) is intentional deduplication — cache it so we never retry
        if (dedupCacheKey) dispatchedUnreadDedupKeys.add(dedupCacheKey);
      } else if (!isMissingTableError(error)) {
        apiLogger.warn('Notifications', 'Could not insert notification', {
          message: error.message,
        });
      }
    } catch (err) {
      apiLogger.warn('Notifications', 'Notification dispatch skipped', {
        reason: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (dedupCacheKey) {
        inFlightDedupKeys.delete(dedupCacheKey);
      }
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
      .limit(100);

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
    let {data: profilesData, error: profErr} = await supabase
      .from('profiles')
      .select('id, provider, username, display_name, avatar_url, is_owner, discord_accent_color')
      .in('id', actorIds);

    if (profErr && isMissingColumnError(profErr)) {
      const fallback = await supabase
        .from('profiles')
        .select('id, provider, username, avatar_url, is_owner')
        .in('id', actorIds);
      profilesData = fallback.data as typeof profilesData;
    }

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), p);
    }

    return rows.map((row) => {
      const actorProfile =
        profileMap.get(profileKey(row.actor_id, row.actor_provider)) ?? {
          id: row.actor_id,
          provider: row.actor_provider,
          username: null,
          display_name: null,
          avatar_url: null,
        };
      return {
        ...row,
        metadata: row.metadata ?? {},
        is_owner_actor: Boolean(row.is_owner_actor || actorProfile.is_owner),
        actorProfile,
      };
    });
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
      .eq('recipient_provider', provider);

    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not mark notifications as read.');
    }
  },

  async deleteNotification(notificationId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('notifications')
      .delete()
      .eq('id', notificationId);

    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not delete notification.');
    }
  },

  async deleteManyNotifications(notificationIds: string[]): Promise<void> {
    if (notificationIds.length === 0) return;
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('notifications')
      .delete()
      .in('id', notificationIds);

    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not delete notifications.');
    }
  },

  async deleteAllNotifications(
    userId: string,
    provider: AuthProviderType,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('notifications')
      .delete()
      .eq('recipient_id', userId)
      .eq('recipient_provider', provider);

    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not delete notifications.');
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
            const newRow = payload.new as Partial<RawNotificationRow> | undefined;
            const oldRow = payload.old as Partial<RawNotificationRow> | undefined;
            const row = newRow?.recipient_id ? newRow : oldRow;
            if (!row || !row.recipient_id) {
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
  const activityGroups = new Map<
    string,
    Extract<DisplayNotificationItem, {kind: 'activity_group'}>
  >();

  for (const n of notifications) {
    if (n.type === 'reaction' && n.track_id) {
      const ownerActor = isOwnerNotification(n);
      const existing = reactionGroupsByTrack.get(n.track_id);
      if (existing) {
        existing.items.push(n);
        existing.allIds.push(n.id);
        if (!n.is_read) {
          existing.hasUnread = true;
          existing.unreadIds.push(n.id);
        }
        if (ownerActor) {
          existing.hasOwnerActor = true;
          if (!existing.ownerActorProfile) {
            existing.ownerActorProfile = n.actorProfile;
          }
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
        hasOwnerActor: ownerActor,
        ownerActorProfile: ownerActor ? n.actorProfile : null,
        unreadIds: n.is_read ? [] : [n.id],
        allIds: [n.id],
        latestCreatedAt: n.created_at,
        items: [n],
      };
      reactionGroupsByTrack.set(n.track_id, group);
      result.push(group);
      continue;
    }

    if (
      (n.type === 'comment' && n.track_id) ||
      (n.type === 'reply' && n.track_id) ||
      (n.type === 'trade_duel_offer' && n.metadata?.tradeRoomId)
    ) {
      const targetKey =
        n.type === 'trade_duel_offer'
          ? `trade_duel_offer:${n.metadata.tradeRoomId}`
          : `${n.type}:${n.track_id}`;
      const ownerActor = isOwnerNotification(n);
      const existing = activityGroups.get(targetKey);
      if (existing) {
        existing.items.push(n);
        existing.allIds.push(n.id);
        if (!n.is_read) {
          existing.hasUnread = true;
          existing.unreadIds.push(n.id);
        }
        if (ownerActor) {
          existing.hasOwnerActor = true;
          if (!existing.ownerActorProfile) {
            existing.ownerActorProfile = n.actorProfile;
          }
        }
        continue;
      }

      const group: Extract<DisplayNotificationItem, {kind: 'activity_group'}> = {
        kind: 'activity_group',
        id: `activity-group:${targetKey}`,
        groupType: n.type,
        targetTitle: n.metadata?.trackTitle ?? 'your demo',
        hasUnread: !n.is_read,
        hasOwnerActor: ownerActor,
        ownerActorProfile: ownerActor ? n.actorProfile : null,
        unreadIds: n.is_read ? [] : [n.id],
        allIds: [n.id],
        latestCreatedAt: n.created_at,
        items: [n],
      };
      activityGroups.set(targetKey, group);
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
