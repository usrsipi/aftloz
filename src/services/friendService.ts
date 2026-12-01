import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import type {
  AuthProviderType,
  FriendshipRecord,
  ProfileSummary,
} from '../types/database';
import {notificationService} from './notificationService';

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

export interface PairFriendshipState {
  status: 'none' | 'pending_outgoing' | 'pending_incoming' | 'accepted';
  friendshipId: string | null;
}

export const friendService = {
  async getFriendships(
    userId: string,
    provider: AuthProviderType,
  ): Promise<FriendshipRecord[]> {
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('friendships')
      .select('*')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      .neq('status', 'declined')
      .order('updated_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error)) {
        apiLogger.warn('Friends', 'friendships table missing in Supabase');
        return [];
      }
      throw new Error(error.message || 'Could not load friends.');
    }

    const rows = ((data as FriendshipRecord[] | null) ?? []).filter(
      (row) =>
        (row.requester_id === userId && row.requester_provider === provider) ||
        (row.addressee_id === userId && row.addressee_provider === provider),
    );

    if (rows.length === 0) return [];

    const otherIds = Array.from(
      new Set(
        rows.map((r) =>
          r.requester_id === userId && r.requester_provider === provider
            ? r.addressee_id
            : r.requester_id,
        ),
      ),
    );

    let {data: profilesData, error: profErr} = await supabase
      .from('profiles')
      .select('id, provider, username, display_name, avatar_url, is_owner, discord_accent_color')
      .in('id', otherIds);

    if (profErr && (profErr.code === '42703' || profErr.code === 'PGRST204')) {
      const fallback = await supabase
        .from('profiles')
        .select('id, provider, username, avatar_url, is_owner')
        .in('id', otherIds);
      profilesData = fallback.data as typeof profilesData;
    }

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), p);
    }

    return rows.map((row) => {
      const isOutgoing =
        row.requester_id === userId && row.requester_provider === provider;
      const otherId = isOutgoing ? row.addressee_id : row.requester_id;
      const otherProvider = isOutgoing
        ? row.addressee_provider
        : row.requester_provider;

      return {
        ...row,
        direction: isOutgoing ? 'outgoing' : 'incoming',
        otherProfile: profileMap.get(profileKey(otherId, otherProvider)) ?? {
          id: otherId,
          provider: otherProvider,
          username: null,
          avatar_url: null,
        },
      };
    });
  },

  async getFriendshipStatus(
    myId: string,
    myProvider: AuthProviderType,
    targetId: string,
    targetProvider: AuthProviderType,
  ): Promise<PairFriendshipState> {
    if (myId === targetId && myProvider === targetProvider) {
      return {status: 'none', friendshipId: null};
    }

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('friendships')
      .select('*')
      .or(
        `and(requester_id.eq.${myId},requester_provider.eq.${myProvider},addressee_id.eq.${targetId},addressee_provider.eq.${targetProvider}),and(requester_id.eq.${targetId},requester_provider.eq.${targetProvider},addressee_id.eq.${myId},addressee_provider.eq.${myProvider})`,
      )
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) return {status: 'none', friendshipId: null};
      throw new Error(error.message || 'Could not check friend status.');
    }

    const row = data as FriendshipRecord | null;
    if (!row || row.status === 'declined') {
      return {status: 'none', friendshipId: null};
    }

    if (row.status === 'accepted') {
      return {status: 'accepted', friendshipId: row.id};
    }

    const isOutgoing =
      row.requester_id === myId && row.requester_provider === myProvider;
    return {
      status: isOutgoing ? 'pending_outgoing' : 'pending_incoming',
      friendshipId: row.id,
    };
  },

  async sendFriendRequest(
    myId: string,
    myProvider: AuthProviderType,
    targetId: string,
    targetProvider: AuthProviderType,
  ): Promise<FriendshipRecord> {
    if (myId === targetId && myProvider === targetProvider) {
      throw new Error('You cannot add yourself as a friend.');
    }

    const supabase = getSupabaseClient();

    // Remove any previously declined row between the pair so a fresh request succeeds cleanly
    const {data: existing} = await supabase
      .from('friendships')
      .select('id, status')
      .or(
        `and(requester_id.eq.${myId},requester_provider.eq.${myProvider},addressee_id.eq.${targetId},addressee_provider.eq.${targetProvider}),and(requester_id.eq.${targetId},requester_provider.eq.${targetProvider},addressee_id.eq.${myId},addressee_provider.eq.${myProvider})`,
      )
      .maybeSingle();

    if (existing?.status === 'accepted') {
      throw new Error('You are already friends.');
    }
    if (existing?.status === 'pending') {
      throw new Error('A friend request is already pending.');
    }
    if (existing?.id && existing.status === 'declined') {
      await supabase.from('friendships').delete().eq('id', existing.id);
    }

    const {data, error} = await supabase
      .from('friendships')
      .insert({
        requester_id: myId,
        requester_provider: myProvider,
        addressee_id: targetId,
        addressee_provider: targetProvider,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error('Run supabase/schema_updates.sql to enable Friends.');
      }
      throw new Error(error.message || 'Could not send friend request.');
    }

    const created = data as FriendshipRecord;

    await notificationService.createNotification({
      recipientId: targetId,
      recipientProvider: targetProvider,
      actorId: myId,
      actorProvider: myProvider,
      type: 'friend_request',
      friendshipId: created.id,
      metadata: {},
    });

    return created;
  },

  async acceptFriendRequest(
    friendshipId: string,
    myId: string,
    myProvider: AuthProviderType,
    requesterId?: string,
    requesterProvider?: AuthProviderType,
  ): Promise<void> {
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('friendships')
      .update({status: 'accepted', updated_at: new Date().toISOString()})
      .eq('id', friendshipId)
      .eq('addressee_id', myId)
      .eq('addressee_provider', myProvider)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not accept friend request.');
    }

    const updated = data as FriendshipRecord;
    const notifyId = requesterId ?? updated.requester_id;
    const notifyProvider =
      requesterProvider ?? (updated.requester_provider as AuthProviderType);

    await notificationService.createNotification({
      recipientId: notifyId,
      recipientProvider: notifyProvider,
      actorId: myId,
      actorProvider: myProvider,
      type: 'friend_accepted',
      friendshipId: updated.id,
      metadata: {},
    });
  },

  async removeOrDeclineFriendship(friendshipId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('friendships')
      .delete()
      .eq('id', friendshipId);

    if (error) {
      throw new Error(error.message || 'Could not update friend request.');
    }
  },
};
