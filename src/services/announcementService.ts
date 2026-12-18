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

export function sanitizeAnnouncementMessage(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/^\s*live\s*\([^)]*\)\s*::?\s*/i, '')
    .trim();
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

    const record = (data as SiteAnnouncement | null) ?? null;
    if (!record) return null;
    return {
      ...record,
      message: sanitizeAnnouncementMessage(record.message),
    };
  },

  async publishAnnouncement(params: {
    message: string;
    tone: AnnouncementTone;
    provider: AuthProviderType;
  }): Promise<SiteAnnouncement> {
    const cleanedMessage = sanitizeAnnouncementMessage(params.message);
    const validated = siteAnnouncementSchema.parse({
      message: cleanedMessage,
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

    const created = data as SiteAnnouncement;
    return {
      ...created,
      message: sanitizeAnnouncementMessage(created.message),
    };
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

    const release = acquireTypingChannel();
    let lastSentTyping = false;
    let lastTrueSentAt = 0;

    const sendTyping = (isTyping: boolean, ownerName?: string) => {
      const now = Date.now();
      if (isTyping) {
        if (lastSentTyping && now - lastTrueSentAt < 1000) return;
        lastTrueSentAt = now;
      } else if (!lastSentTyping) {
        return;
      }
      lastSentTyping = isTyping;
      broadcastOwnerTyping({
        isTyping,
        ownerName: ownerName ?? 'Owner',
        ts: now,
      });
    };

    const destroy = () => {
      if (lastSentTyping) {
        lastSentTyping = false;
        broadcastOwnerTyping({isTyping: false, ts: Date.now()});
      }
      release();
    };

    return {sendTyping, destroy};
  },

  subscribeToOwnerTyping(
    onTypingChange: (state: OwnerTypingState) => void,
  ): () => void {
    if (!canConnectRealtime()) return () => {};

    try {
      const release = acquireTypingChannel();
      let expireTimer: number | null = null;

      const clearExpire = () => {
        if (expireTimer !== null) {
          window.clearTimeout(expireTimer);
          expireTimer = null;
        }
      };

      const listener: TypingListener = (payload) => {
        clearExpire();
        onTypingChange(payload);
        if (payload.isTyping) {
          expireTimer = window.setTimeout(() => {
            onTypingChange({isTyping: false});
          }, 5500);
        }
      };

      typingListeners.add(listener);

      return () => {
        clearExpire();
        typingListeners.delete(listener);
        release();
      };
    } catch {
      return () => {};
    }
  },
};

type TypingListener = (state: OwnerTypingState) => void;

let sharedTypingChannel: ReturnType<ReturnType<typeof getSupabaseClient>['channel']> | null =
  null;
let sharedTypingSubscribed = false;
let sharedTypingRefs = 0;
let pendingTypingPayload: {isTyping: boolean; ownerName?: string; ts: number} | null = null;
const typingListeners = new Set<TypingListener>();

function broadcastOwnerTyping(payload: {
  isTyping: boolean;
  ownerName?: string;
  ts: number;
}) {
  if (!sharedTypingChannel || !sharedTypingSubscribed) {
    pendingTypingPayload = payload;
    return;
  }
  pendingTypingPayload = null;
  void sharedTypingChannel
    .send({
      type: 'broadcast',
      event: 'owner_typing',
      payload,
    })
    .catch(() => undefined);
}

function acquireTypingChannel(): () => void {
  const supabase = getSupabaseClient();
  sharedTypingRefs += 1;

  if (!sharedTypingChannel) {
    sharedTypingSubscribed = false;
    const channel = supabase.channel(OWNER_TYPING_CHANNEL, {
      config: {broadcast: {self: false}},
    });
    channel
      .on('broadcast', {event: 'owner_typing'}, ({payload}) => {
        const data = payload as {isTyping?: boolean; ownerName?: string} | null;
        const nextState: OwnerTypingState = {
          isTyping: Boolean(data?.isTyping),
          ownerName: typeof data?.ownerName === 'string' ? data.ownerName : undefined,
        };
        typingListeners.forEach((cb) => cb(nextState));
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          sharedTypingSubscribed = true;
          if (pendingTypingPayload) {
            const flush = pendingTypingPayload;
            pendingTypingPayload = null;
            broadcastOwnerTyping(flush);
          }
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          sharedTypingSubscribed = false;
        }
      });

    sharedTypingChannel = channel;
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    sharedTypingRefs = Math.max(0, sharedTypingRefs - 1);
    if (sharedTypingRefs === 0 && sharedTypingChannel) {
      const ch = sharedTypingChannel;
      sharedTypingChannel = null;
      sharedTypingSubscribed = false;
      pendingTypingPayload = null;
      try {
        void supabase.removeChannel(ch);
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
