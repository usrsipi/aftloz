import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {dmMessageSchema} from '../lib/validation';
import type {
  AuthProviderType,
  ConversationThread,
  DirectMessageRecord,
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

function partnerKey(id: string, provider: string): string {
  return `${id}:${provider}`;
}

export const dmService = {
  async fetchUnreadCount(
    userId: string,
    provider: AuthProviderType,
  ): Promise<number> {
    const supabase = getSupabaseClient();
    const {count, error} = await supabase
      .from('direct_messages')
      .select('id', {count: 'exact', head: true})
      .eq('recipient_id', userId)
      .eq('recipient_provider', provider)
      .eq('is_read', false);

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
        .limit(300),
      friendService.getFriendships(userId, provider),
    ]);

    if (msgError) {
      if (isMissingTableError(msgError)) {
        apiLogger.warn('DMs', 'direct_messages table missing in Supabase');
        return [];
      }
      throw new Error(msgError.message || 'Could not load conversations.');
    }

    const messages = ((msgData as DirectMessageRecord[] | null) ?? []).filter(
      (m) =>
        (m.sender_id === userId && m.sender_provider === provider) ||
        (m.recipient_id === userId && m.recipient_provider === provider),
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
      } else {
        if (isUnreadIncoming) existing.unreadCount += 1;
      }
    }

    // Also include accepted friends who don't have messages yet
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
        (t) => t.partnerId === id && !friendProfileCache.has(partnerKey(id, t.partnerProvider)),
      ),
    );

    if (missingIds.length > 0) {
      const {data: profData} = await supabase
        .from('profiles')
        .select('id, provider, username, avatar_url')
        .in('id', missingIds);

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

    return (data as DirectMessageRecord[] | null) ?? [];
  },

  async sendMessage(
    senderId: string,
    senderProvider: AuthProviderType,
    recipientId: string,
    recipientProvider: AuthProviderType,
    rawBody: string,
  ): Promise<DirectMessageRecord> {
    const validated = dmMessageSchema.parse({body: rawBody});
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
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

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error('Run supabase/schema_updates.sql to enable DMs.');
      }
      throw new Error(error.message || 'Could not send message.');
    }

    return data as DirectMessageRecord;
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
    onNewMessage: (message: DirectMessageRecord) => void,
  ): () => void {
    if (!canConnectRealtime()) {
      return () => {};
    }

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel(`dm-${userId}`)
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
              onNewMessage(msg);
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
};
