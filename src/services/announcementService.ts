import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {siteAnnouncementSchema} from '../lib/validation';
import type {
  AnnouncementTone,
  AuthProviderType,
  SiteAnnouncement,
} from '../types/database';

const OWNER_TYPING_CHANNEL = 'site-announcements-typing';

export interface OwnerTypingState {
  isTyping: boolean;
  ownerName?: string;
}

function isMissingAnnouncementInfra(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    err.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the function')
  );
}

export const announcementService = {
  async fetchActiveAnnouncement(): Promise<SiteAnnouncement | null> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('site_announcements')
      .select('*')
      .eq('is_active', true)
      .order('created_at', {ascending: false})
      .limit(1)
      .maybeSingle();

    if (error) {
      if (isMissingAnnouncementInfra(error)) return null;
      return null;
    }

    return (data as SiteAnnouncement | null) ?? null;
  },

  async publishAnnouncement(params: {
    message: string;
    tone: AnnouncementTone;
    provider: AuthProviderType;
  }): Promise<SiteAnnouncement> {
    const validated = siteAnnouncementSchema.parse({
      message: params.message,
      tone: params.tone,
    });
    const supabase = getSupabaseClient();
    const {data, error} = await supabase.rpc('owner_publish_announcement', {
      p_message: validated.message,
      p_tone: validated.tone,
      p_provider: params.provider,
    });

    if (error) {
      if (isMissingAnnouncementInfra(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to broadcast live announcements.',
        );
      }
      throw new Error(error.message || 'Could not broadcast announcement.');
    }

    return data as SiteAnnouncement;
  },

  async clearAnnouncements(): Promise<void> {
    const supabase = getSupabaseClient();
    const {error} = await supabase.rpc('owner_clear_announcements');
    if (error) {
      if (isMissingAnnouncementInfra(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor first.',
        );
      }
      throw new Error(error.message || 'Could not clear announcements.');
    }
  },

  subscribeToAnnouncementRealtime(onEvent: () => void): () => void {
    if (!canConnectRealtime()) return () => {};
    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel('site-announcements-live')
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'site_announcements'},
          () => onEvent(),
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

  /**
   * Zero-DB-write Supabase Realtime Broadcast broadcaster for the Owner Hub announcement input.
   */
  createOwnerTypingBroadcaster(): {
    sendTyping: (isTyping: boolean, ownerName?: string) => void;
    destroy: () => void;
  } {
    if (!canConnectRealtime()) {
      return {sendTyping: () => undefined, destroy: () => undefined};
    }

    const supabase = getSupabaseClient();
    let subscribed = false;
    let lastSentTyping = false;
    let lastTrueSentAt = 0;

    const channel = supabase.channel(OWNER_TYPING_CHANNEL, {
      config: {broadcast: {self: false}},
    });

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        subscribed = true;
      }
    });

    const sendTyping = (isTyping: boolean, ownerName?: string) => {
      if (!subscribed) return;
      const now = Date.now();
      if (isTyping) {
        if (lastSentTyping && now - lastTrueSentAt < 900) return;
        lastTrueSentAt = now;
      } else if (!lastSentTyping) {
        return;
      }
      lastSentTyping = isTyping;
      void channel
        .send({
          type: 'broadcast',
          event: 'owner_typing',
          payload: {
            isTyping,
            ownerName: ownerName ?? 'Owner',
            ts: now,
          },
        })
        .catch(() => undefined);
    };

    const destroy = () => {
      if (subscribed && lastSentTyping) {
        void channel
          .send({
            type: 'broadcast',
            event: 'owner_typing',
            payload: {isTyping: false, ts: Date.now()},
          })
          .catch(() => undefined);
      }
      subscribed = false;
      try {
        void supabase.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    };

    return {sendTyping, destroy};
  },

  subscribeToOwnerTyping(
    onTypingChange: (state: OwnerTypingState) => void,
  ): () => void {
    if (!canConnectRealtime()) return () => {};

    try {
      const supabase = getSupabaseClient();
      let expireTimer: number | null = null;

      const clearExpire = () => {
        if (expireTimer !== null) {
          window.clearTimeout(expireTimer);
          expireTimer = null;
        }
      };

      const channel = supabase
        .channel(`${OWNER_TYPING_CHANNEL}-listener`)
        .on('broadcast', {event: 'owner_typing'}, ({payload}) => {
          const data = payload as {isTyping?: boolean; ownerName?: string} | null;
          const isTyping = Boolean(data?.isTyping);
          clearExpire();
          onTypingChange({
            isTyping,
            ownerName: typeof data?.ownerName === 'string' ? data.ownerName : undefined,
          });
          if (isTyping) {
            expireTimer = window.setTimeout(() => {
              onTypingChange({isTyping: false});
            }, 5000);
          }
        })
        .subscribe();

      return () => {
        clearExpire();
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
};
