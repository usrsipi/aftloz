import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {isSafeHttpUrl} from '../lib/validation';
import type {
  AuthProviderType,
  SirenBattleRoomRecord,
  SirenBattleRound,
  SirenBattleStatus,
  SirenBattleVoteRecord,
  SirenDeckSide,
} from '../types/database';

export interface SirenTransportEvent {
  senderKey: string;
  action: 'play' | 'pause' | 'seek' | 'drown_out' | 'boost';
  side?: SirenDeckSide;
  timeSec?: number;
  boostOn?: boolean;
  ts: number;
}

function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function isMissingSirenInfra(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('siren_battle')
  );
}

export const sirenBattleService = {
  async listRooms(): Promise<SirenBattleRoomRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('siren_battle_rooms')
      .select('*')
      .order('updated_at', {ascending: false})
      .limit(30);

    if (error) {
      if (isMissingSirenInfra(error)) return [];
      throw new Error(error.message || 'Could not load battle rooms.');
    }

    return (data ?? []) as SirenBattleRoomRecord[];
  },

  async fetchRoomByCode(rawCode: string): Promise<SirenBattleRoomRecord | null> {
    const clean = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!clean) return null;
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('siren_battle_rooms')
      .select('*')
      .eq('room_code', clean)
      .maybeSingle();

    if (error) {
      if (isMissingSirenInfra(error)) {
        throw new Error(
          'Run supabase/migration_siren_battles.sql in Supabase SQL Editor to enable Live Battle Rooms.',
        );
      }
      throw new Error(error.message || 'Could not find that battle room.');
    }

    return (data as SirenBattleRoomRecord | null) ?? null;
  },

  async fetchRoomById(roomId: string): Promise<SirenBattleRoomRecord | null> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('siren_battle_rooms')
      .select('*')
      .eq('id', roomId)
      .maybeSingle();

    if (error) return null;
    return (data as SirenBattleRoomRecord | null) ?? null;
  },

  async createRoom(params: {
    hostId: string;
    hostProvider: AuthProviderType;
    hostName: string;
    title?: string;
    requireReferee?: boolean;
    votingEnabled?: boolean;
    allowAudience?: boolean;
    structuredRounds?: boolean;
    claimDeckA?: boolean;
  }): Promise<SirenBattleRoomRecord> {
    const supabase = getSupabaseClient();
    const roomCode = generateRoomCode();
    const cleanTitle = (params.title ?? '').trim().slice(0, 70) || 'Siren Battle Arena';
    const claimA = params.claimDeckA !== false;
    const structured = params.structuredRounds !== false;

    const payload = {
      room_code: roomCode,
      title: cleanTitle,
      host_id: params.hostId,
      host_provider: params.hostProvider,
      host_name: params.hostName,
      player_a_id: claimA ? params.hostId : null,
      player_a_provider: claimA ? params.hostProvider : null,
      player_a_name: claimA ? params.hostName : null,
      require_referee: Boolean(params.requireReferee),
      voting_enabled: params.votingEnabled !== false,
      allow_audience: params.allowAudience !== false,
      structured_rounds: structured,
      current_round: structured ? ('clearest' as const) : ('freestyle' as const),
      status: 'open' as const,
      updated_at: new Date().toISOString(),
    };

    const {data, error} = await supabase
      .from('siren_battle_rooms')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (isMissingSirenInfra(error)) {
        throw new Error(
          'Run supabase/migration_siren_battles.sql in Supabase SQL Editor to create Live Battle Rooms.',
        );
      }
      throw new Error(error.message || 'Could not create battle room.');
    }

    return data as SirenBattleRoomRecord;
  },

  async updateRoom(
    roomId: string,
    patch: Partial<{
      title: string;
      player_a_id: string | null;
      player_a_provider: AuthProviderType | null;
      player_a_name: string | null;
      player_a_track_url: string | null;
      player_a_track_title: string | null;
      player_b_id: string | null;
      player_b_provider: AuthProviderType | null;
      player_b_name: string | null;
      player_b_track_url: string | null;
      player_b_track_title: string | null;
      referee_id: string | null;
      referee_provider: AuthProviderType | null;
      referee_name: string | null;
      require_referee: boolean;
      voting_enabled: boolean;
      allow_audience: boolean;
      structured_rounds: boolean;
      current_round: SirenBattleRound;
      round_winners: Partial<Record<SirenBattleRound, SirenDeckSide>>;
      winner_side: SirenDeckSide | null;
      status: SirenBattleStatus;
    }>,
  ): Promise<SirenBattleRoomRecord> {
    if (patch.player_a_track_url && !isSafeHttpUrl(patch.player_a_track_url)) {
      throw new Error('Invalid audio URL for Deck A.');
    }
    if (patch.player_b_track_url && !isSafeHttpUrl(patch.player_b_track_url)) {
      throw new Error('Invalid audio URL for Deck B.');
    }

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('siren_battle_rooms')
      .update({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .eq('id', roomId)
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message || 'Could not update battle room.');
    }

    return data as SirenBattleRoomRecord;
  },

  async deleteRoom(roomId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('siren_battle_rooms')
      .delete()
      .eq('id', roomId);

    if (error) {
      throw new Error(error.message || 'Could not close battle room.');
    }
  },

  async fetchVotes(roomId: string): Promise<SirenBattleVoteRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('siren_battle_votes')
      .select('*')
      .eq('room_id', roomId);

    if (error) {
      if (isMissingSirenInfra(error)) return [];
      return [];
    }

    return (data ?? []) as SirenBattleVoteRecord[];
  },

  async castVote(params: {
    roomId: string;
    roundKey: SirenBattleRound;
    voterId: string;
    voterProvider: AuthProviderType;
    side: SirenDeckSide;
    existingVote?: SirenBattleVoteRecord | null;
  }): Promise<void> {
    const supabase = getSupabaseClient();
    if (params.existingVote && params.existingVote.side === params.side) {
      const {error} = await supabase
        .from('siren_battle_votes')
        .delete()
        .eq('id', params.existingVote.id);
      if (error) throw new Error(error.message || 'Could not remove vote.');
      return;
    }

    const {error} = await supabase.from('siren_battle_votes').upsert(
      {
        room_id: params.roomId,
        round_key: params.roundKey,
        voter_id: params.voterId,
        voter_provider: params.voterProvider,
        side: params.side,
      },
      {onConflict: 'room_id,round_key,voter_id,voter_provider'},
    );

    if (error) {
      throw new Error(error.message || 'Could not submit vote.');
    }
  },

  subscribeToRoomsLobby(onChange: () => void): () => void {
    if (!canConnectRealtime()) return () => {};
    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel('siren-battles-lobby')
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'siren_battle_rooms'},
          () => onChange(),
        )
        .subscribe();

      return () => {
        try {
          void supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      return () => {};
    }
  },

  subscribeToRoom(
    roomId: string,
    participantKey: string,
    callbacks: {
      onRoomUpdated: () => void;
      onVotesUpdated: () => void;
      onTransportEvent: (evt: SirenTransportEvent) => void;
      onPresenceCountChange: (count: number) => void;
    },
  ): {
    sendTransport: (evt: Omit<SirenTransportEvent, 'senderKey' | 'ts'>) => void;
    destroy: () => void;
  } {
    if (!canConnectRealtime()) {
      return {sendTransport: () => undefined, destroy: () => undefined};
    }

    const supabase = getSupabaseClient();
    let subscribed = false;

    const channel = supabase.channel(`siren-room:${roomId}`, {
      config: {
        presence: {key: participantKey},
        broadcast: {self: false},
      },
    });

    channel
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'siren_battle_rooms',
          filter: `id=eq.${roomId}`,
        },
        () => callbacks.onRoomUpdated(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'siren_battle_votes',
          filter: `room_id=eq.${roomId}`,
        },
        () => callbacks.onVotesUpdated(),
      )
      .on('broadcast', {event: 'siren_transport'}, ({payload}) => {
        if (payload && typeof payload === 'object') {
          callbacks.onTransportEvent(payload as SirenTransportEvent);
        }
      })
      .on('presence', {event: 'sync'}, () => {
        const state = channel.presenceState();
        callbacks.onPresenceCountChange(Object.keys(state).length);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          subscribed = true;
          void channel.track({online_at: new Date().toISOString()});
        }
      });

    return {
      sendTransport: (evt) => {
        if (!subscribed) return;
        void channel
          .send({
            type: 'broadcast',
            event: 'siren_transport',
            payload: {
              ...evt,
              senderKey: participantKey,
              ts: Date.now(),
            } satisfies SirenTransportEvent,
          })
          .catch(() => undefined);
      },
      destroy: () => {
        subscribed = false;
        try {
          void supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      },
    };
  },
};
