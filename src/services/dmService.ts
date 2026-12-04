import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {dmMessageSchema} from '../lib/validation';
import type {
  AuthProviderType,
  ConversationThread,
  DirectMessageRecord,
  KlipyMediaType,
  ProfileSummary,
} from '../types/database';
import {friendService} from './friendService';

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
  return err.code === '42703' || err.code === 'PGRST204';
}

function isMissingFunctionError(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    (err.message ?? '').toLowerCase().includes('could not find the function')
  );
}

function partnerKey(id: string, provider: string): string {
  return `${id}:${provider}`;
}

export function isMessageVisibleToUser(
  msg: DirectMessageRecord,
  userId: string,
  provider: AuthProviderType,
): boolean {
  const iSent = msg.sender_id === userId && msg.sender_provider === provider;
  const iReceived =
    msg.recipient_id === userId && msg.recipient_provider === provider;
  if (!iSent && !iReceived) return false;
  if (iSent && msg.deleted_by_sender) return false;
  if (iReceived && msg.deleted_by_recipient) return false;
  return true;
}

export interface DmRealtimeHandlers {
  onInsert?: (message: DirectMessageRecord) => void;
  onUpdate?: (message: DirectMessageRecord) => void;
  onDelete?: (deleted: Partial<DirectMessageRecord> & {id: string}) => void;
}

export const dmService = {
  async fetchUnreadCount(
    userId: string,
    provider: AuthProviderType,
  ): Promise<number> {
    const supabase = getSupabaseClient();
    let {count, error} = await supabase
      .from('direct_messages')
      .select('id', {count: 'exact', head: true})
      .eq('recipient_id', userId)
      .eq('recipient_provider', provider)
      .eq('is_read', false)
      .eq('deleted_by_recipient', false);

    if (error && isMissingColumnError(error)) {
      const legacy = await supabase
        .from('direct_messages')
        .select('id', {count: 'exact', head: true})
        .eq('recipient_id', userId)
        .eq('recipient_provider', provider)
        .eq('is_read', false);
      count = legacy.count;
      error = legacy.error;
    }

    if (error) {
      if (isMissingTableError(error)) return 0;
      apiLogger.warn('DMs', 'Unread count failed', {message: error.message});
      return 0;
    }

    return count ?? 0;
  },

  async fetchConversations(
    userId: string,
    provider: AuthProviderType,
  ): Promise<ConversationThread[]> {
    const supabase = getSupabaseClient();

    const [{data: msgData, error: msgError}, friendships] = await Promise.all([
      supabase
        .from('direct_messages')
        .select('*')
        .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
        .order('created_at', {ascending: false})
        .limit(400),
      friendService.getFriendships(userId, provider),
    ]);

    if (msgError) {
      if (isMissingTableError(msgError)) {
        apiLogger.warn('DMs', 'direct_messages table missing in Supabase');
        return [];
      }
      throw new Error(msgError.message || 'Could not load conversations.');
    }

    const messages = ((msgData as DirectMessageRecord[] | null) ?? []).filter((m) =>
      isMessageVisibleToUser(m, userId, provider),
    );

    const partnerIds = new Set<string>();
    const threadSeed = new Map<
      string,
      {
        partnerId: string;
        partnerProvider: AuthProviderType;
        lastMessage: DirectMessageRecord | null;
        unreadCount: number;
      }
    >();

    for (const msg of messages) {
      const iSent = msg.sender_id === userId && msg.sender_provider === provider;
      const pId = iSent ? msg.recipient_id : msg.sender_id;
      const pProvider = (iSent
        ? msg.recipient_provider
        : msg.sender_provider) as AuthProviderType;
      const key = partnerKey(pId, pProvider);
      partnerIds.add(pId);

      const existing = threadSeed.get(key);
      const isUnreadIncoming = !iSent && !msg.is_read;

      if (!existing) {
        threadSeed.set(key, {
          partnerId: pId,
          partnerProvider: pProvider,
          lastMessage: msg,
          unreadCount: isUnreadIncoming ? 1 : 0,
        });
      } else if (isUnreadIncoming) {
        existing.unreadCount += 1;
      }
    }

    // Include accepted friends who don't have messages yet for quick-start chat
    const friendProfileCache = new Map<string, ProfileSummary>();
    for (const f of friendships) {
      if (f.status !== 'accepted' || !f.otherProfile) continue;
      const pProvider = (f.otherProfile.provider ?? 'google') as AuthProviderType;
      const key = partnerKey(f.otherProfile.id, pProvider);
      friendProfileCache.set(key, f.otherProfile);
      if (!threadSeed.has(key)) {
        threadSeed.set(key, {
          partnerId: f.otherProfile.id,
          partnerProvider: pProvider,
          lastMessage: null,
          unreadCount: 0,
        });
      }
    }

    if (threadSeed.size === 0) return [];

    const missingIds = Array.from(partnerIds).filter((id) =>
      Array.from(threadSeed.values()).some(
        (t) =>
          t.partnerId === id &&
          !friendProfileCache.has(partnerKey(id, t.partnerProvider)),
      ),
    );

    if (missingIds.length > 0) {
      let {data: profData, error: profErr} = await supabase
        .from('profiles')
        .select('id, provider, username, display_name, avatar_url, is_owner, discord_accent_color')
        .in('id', missingIds);

      if (profErr && isMissingColumnError(profErr)) {
        const fallback = await supabase
          .from('profiles')
          .select('id, provider, username, avatar_url, is_owner')
          .in('id', missingIds);
        profData = fallback.data as typeof profData;
      }

      for (const p of (profData as ProfileSummary[] | null) ?? []) {
        friendProfileCache.set(partnerKey(p.id, p.provider ?? 'google'), p);
      }
    }

    const threads: ConversationThread[] = [];
    for (const [key, item] of threadSeed.entries()) {
      const prof = friendProfileCache.get(key) ?? {
        id: item.partnerId,
        provider: item.partnerProvider,
        username: null,
        avatar_url: null,
      };
      threads.push({
        partnerKey: key,
        partnerId: item.partnerId,
        partnerProvider: item.partnerProvider,
        partnerProfile: prof,
        lastMessage: item.lastMessage,
        unreadCount: item.unreadCount,
      });
    }

    threads.sort((a, b) => {
      if (!a.lastMessage && !b.lastMessage) return 0;
      if (!a.lastMessage) return 1;
      if (!b.lastMessage) return -1;
      return (
        new Date(b.lastMessage.created_at).getTime() -
        new Date(a.lastMessage.created_at).getTime()
      );
    });

    return threads;
  },

  async fetchThreadMessages(
    userId: string,
    provider: AuthProviderType,
    partnerId: string,
    partnerProvider: AuthProviderType,
  ): Promise<DirectMessageRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('direct_messages')
      .select('*')
      .or(
        `and(sender_id.eq.${userId},sender_provider.eq.${provider},recipient_id.eq.${partnerId},recipient_provider.eq.${partnerProvider}),and(sender_id.eq.${partnerId},sender_provider.eq.${partnerProvider},recipient_id.eq.${userId},recipient_provider.eq.${provider})`,
      )
      .order('created_at', {ascending: true})
      .limit(200);

    if (error) {
      if (isMissingTableError(error)) return [];
      throw new Error(error.message || 'Could not load messages.');
    }

    return ((data as DirectMessageRecord[] | null) ?? []).filter((m) =>
      isMessageVisibleToUser(m, userId, provider),
    );
  },

  async sendMessage(
    senderId: string,
    senderProvider: AuthProviderType,
    recipientId: string,
    recipientProvider: AuthProviderType,
    rawBody: string,
    media?: {
      url: string;
      type: KlipyMediaType;
    } | null,
  ): Promise<DirectMessageRecord> {
    const validated = dmMessageSchema.parse({
      body: rawBody,
      mediaUrl: media?.url ?? null,
      mediaType: media?.type ?? null,
    });
    const supabase = getSupabaseClient();

    const payload: {
      sender_id: string;
      sender_provider: AuthProviderType;
      recipient_id: string;
      recipient_provider: AuthProviderType;
      body: string;
      is_read: boolean;
      media_url?: string;
      media_type?: KlipyMediaType;
    } = {
      sender_id: senderId,
      sender_provider: senderProvider,
      recipient_id: recipientId,
      recipient_provider: recipientProvider,
      body: validated.body,
      is_read: false,
      ...(media?.url ? {media_url: media.url, media_type: media.type} : {}),
    };

    let {data, error} = await supabase
      .from('direct_messages')
      .insert(payload)
      .select()
      .single();

    if (error && isMissingColumnError(error)) {
      if (media?.url && !validated.body) {
        throw new Error(
          'Run supabase/migrations/013_verify_vault_and_klipy_media.sql to enable GIFs & stickers in DMs.',
        );
      }
      const fallback = await supabase
        .from('direct_messages')
        .insert({
          sender_id: senderId,
          sender_provider: senderProvider,
          recipient_id: recipientId,
          recipient_provider: recipientProvider,
          body: validated.body,
          is_read: false,
        })
        .select()
        .single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error('Run supabase/schema_updates.sql to enable DMs.');
      }
      throw new Error(error.message || 'Could not send message.');
    }

    return data as DirectMessageRecord;
  },

  async deleteMessage(
    messageId: string,
    userId: string,
    provider: AuthProviderType,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('direct_messages')
      .delete()
      .eq('id', messageId)
      .eq('sender_id', userId)
      .eq('sender_provider', provider);

    if (error) {
      throw new Error(error.message || 'Could not delete message.');
    }
  },

  async deleteConversation(
    userId: string,
    provider: AuthProviderType,
    partnerId: string,
    partnerProvider: AuthProviderType,
  ): Promise<void> {
    const supabase = getSupabaseClient();

    const {error: rpcError} = await supabase.rpc('delete_dm_conversation', {
      p_partner_id: partnerId,
      p_partner_provider: partnerProvider,
      p_my_provider: provider,
    });

    if (!rpcError) return;

    if (!isMissingFunctionError(rpcError)) {
      throw new Error(rpcError.message || 'Could not delete conversation.');
    }

    // Fallback when RPC isn't deployed yet
    const [sentRes, recvRes] = await Promise.all([
      supabase
        .from('direct_messages')
        .update({deleted_by_sender: true})
        .eq('sender_id', userId)
        .eq('sender_provider', provider)
        .eq('recipient_id', partnerId)
        .eq('recipient_provider', partnerProvider),
      supabase
        .from('direct_messages')
        .update({deleted_by_recipient: true, is_read: true})
        .eq('recipient_id', userId)
        .eq('recipient_provider', provider)
        .eq('sender_id', partnerId)
        .eq('sender_provider', partnerProvider),
    ]);

    if (sentRes.error || recvRes.error) {
      throw new Error(
        sentRes.error?.message ||
          recvRes.error?.message ||
          'Run supabase/schema_updates.sql to enable deleting conversations.',
      );
    }
  },

  async markThreadAsRead(
    userId: string,
    provider: AuthProviderType,
    partnerId: string,
    partnerProvider: AuthProviderType,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('direct_messages')
      .update({is_read: true})
      .eq('recipient_id', userId)
      .eq('recipient_provider', provider)
      .eq('sender_id', partnerId)
      .eq('sender_provider', partnerProvider)
      .eq('is_read', false);

    if (error && !isMissingTableError(error)) {
      apiLogger.warn('DMs', 'Failed to mark thread read', {
        message: error.message,
      });
    }
  },

  subscribeToMessages(
    userId: string,
    handlersOrOnNew: DmRealtimeHandlers | ((message: DirectMessageRecord) => void),
  ): () => void {
    if (!canConnectRealtime()) {
      return () => {};
    }

    const handlers: DmRealtimeHandlers =
      typeof handlersOrOnNew === 'function'
        ? {onInsert: handlersOrOnNew}
        : handlersOrOnNew;

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel(`dm-${userId}-${Math.random().toString(36).slice(2, 7)}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'direct_messages',
          },
          (payload) => {
            const msg = payload.new as DirectMessageRecord | undefined;
            if (!msg) return;
            if (msg.sender_id === userId || msg.recipient_id === userId) {
              handlers.onInsert?.(msg);
            }
          },
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'direct_messages',
          },
          (payload) => {
            const msg = payload.new as DirectMessageRecord | undefined;
            if (!msg) return;
            if (msg.sender_id === userId || msg.recipient_id === userId) {
              handlers.onUpdate?.(msg);
            }
          },
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'direct_messages',
          },
          (payload) => {
            const oldRow = payload.old as
              | (Partial<DirectMessageRecord> & {id?: string})
              | undefined;
            if (oldRow?.id) {
              handlers.onDelete?.(oldRow as Partial<DirectMessageRecord> & {id: string});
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
      apiLogger.warn('DMs', 'Could not start DM Realtime subscription', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return () => {};
    }
  },

  subscribeToTyping(
    myId: string,
    myProvider: AuthProviderType,
    partnerId: string,
    partnerProvider: AuthProviderType,
    onPartnerTyping: (username: string) => void,
  ): {sendTyping: (username: string) => void; unsubscribe: () => void} {
    if (!canConnectRealtime()) {
      return {
        sendTyping: () => {},
        unsubscribe: () => {},
      };
    }

    const myKey = partnerKey(myId, myProvider);
    const partnerFullKey = partnerKey(partnerId, partnerProvider);
    const roomName = `dm-typing:${[myKey, partnerFullKey].sort().join('--')}`;

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel(roomName)
        .on('broadcast', {event: 'typing'}, (msg) => {
          const payload = msg.payload as
            | {senderKey?: string; username?: string}
            | undefined;
          if (!payload || payload.senderKey === myKey) return;
          onPartnerTyping(payload.username || 'member');
        })
        .subscribe();

      return {
        sendTyping: (username: string) => {
          try {
            void channel.send({
              type: 'broadcast',
              event: 'typing',
              payload: {senderKey: myKey, username},
            });
          } catch {
            // Ignore transient broadcast send failures
          }
        },
        unsubscribe: () => {
          try {
            void supabase.removeChannel(channel);
          } catch {
            // Ignore cleanup errors
          }
        },
      };
    } catch (err) {
      apiLogger.warn('DMs', 'Could not start typing Realtime channel', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return {
        sendTyping: () => {},
        unsubscribe: () => {},
      };
    }
  },
};
