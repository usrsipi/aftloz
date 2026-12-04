import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {siteAnnouncementSchema} from '../lib/validation';
import type {
  AnnouncementTone,
  AuthProviderType,
  SiteAnnouncement,
} from '../types/database';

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
          'Run supabase/migrations/014_reactions_disputes_announcements_mod.sql in Supabase SQL Editor to broadcast live announcements.',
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
          'Run supabase/migrations/014_reactions_disputes_announcements_mod.sql in Supabase SQL Editor first.',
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
};
