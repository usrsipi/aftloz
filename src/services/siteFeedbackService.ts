import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {siteRequestSchema} from '../lib/validation';
import type {
  AuthProviderType,
  ProfileSummary,
  SiteRequestRecord,
  SiteRequestStatus,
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

async function sendFeedbackEmailViaWeb3Forms(params: {
  requestId: string;
  category: 'idea' | 'bug';
  username?: string | null;
  provider: AuthProviderType;
  description: string;
  mediaUrl?: string | null;
  mediaType?: 'image' | 'video' | null;
}): Promise<void> {
  const accessKey =
    typeof import.meta.env.VITE_WEB3FORMS_KEY === 'string'
      ? import.meta.env.VITE_WEB3FORMS_KEY.trim()
      : '';
  if (!accessKey) return;

  const cleanHandle = (params.username ?? '').trim().replace(/^@+/, '') || 'member';
  const categoryLabel = params.category === 'bug' ? 'Bug Report' : 'Suggestion';
  const subject = `[Aftloz Request] ${categoryLabel} from @${cleanHandle}`;
  const attachmentLine = params.mediaUrl
    ? `${params.mediaType === 'video' ? 'Video' : 'Image'}: ${params.mediaUrl}`
    : 'None';

  const message = [
    `Category: ${categoryLabel}`,
    `Submitter: @${cleanHandle} (${params.provider})`,
    `Request ID: ${params.requestId}`,
    '',
    'Description:',
    params.description,
    '',
    `Attached Media: ${attachmentLine}`,
  ].join('\n');

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? window.setTimeout(() => controller.abort(), 6000)
    : null;

  try {
    const response = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        access_key: accessKey,
        subject,
        from_name: `Aftloz (@${cleanHandle})`,
        category: categoryLabel,
        submitter: `@${cleanHandle} (${params.provider})`,
        request_id: params.requestId,
        attachment_url: params.mediaUrl ?? '',
        message,
      }),
      signal: controller?.signal,
    });

    if (!response.ok) {
      apiLogger.warn('SiteFeedback', 'Web3Forms email delivery returned non-OK status', {
        status: response.status,
      });
    }
  } catch (err) {
    apiLogger.warn('SiteFeedback', 'Optional Web3Forms email delivery failed', {
      reason: err instanceof Error ? err.message : String(err),
    });
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

export const siteFeedbackService = {
  async submitSiteRequest(params: {
    userId: string;
    provider: AuthProviderType;
    username?: string | null;
    category: 'idea' | 'bug';
    description: string;
    mediaUrl?: string | null;
    mediaType?: 'image' | 'video' | null;
    isOwnerActor?: boolean;
  }): Promise<SiteRequestRecord> {
    const validated = siteRequestSchema.parse({
      category: params.category,
      description: params.description,
    });

    const supabase = getSupabaseClient();
    const insertPayload: Record<string, unknown> = {
      user_id: params.userId,
      provider: params.provider,
      category: validated.category,
      description: validated.description,
      status: 'pending',
    };

    if (params.mediaUrl && params.mediaType) {
      insertPayload.media_url = params.mediaUrl;
      insertPayload.media_type = params.mediaType;
    }

    let {data, error} = await supabase
      .from('site_requests')
      .insert(insertPayload)
      .select()
      .single();

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const retry = await supabase
        .from('site_requests')
        .insert({
          user_id: params.userId,
          provider: params.provider,
          category: validated.category,
          description: validated.description,
          status: 'pending',
        })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to enable Ideas & Bug Reports.',
        );
      }
      throw new Error(error.message || 'Could not submit report.');
    }

    const record = data as SiteRequestRecord;

    try {
      const {data: owners} = await supabase
        .from('profiles')
        .select('id, provider')
        .eq('is_owner', true);

      for (const owner of owners ?? []) {
        await notificationService.createNotification({
          recipientId: owner.id,
          recipientProvider: (owner.provider ?? 'google') as AuthProviderType,
          actorId: params.userId,
          actorProvider: params.provider,
          type: 'site_request',
          isOwnerActor: params.isOwnerActor,
          metadata: {
            siteRequestId: record.id,
            siteRequestCategory: validated.category,
            preview: validated.description.slice(0, 140),
          },
        });
      }
    } catch (notifyErr) {
      apiLogger.warn('SiteFeedback', 'Optional owner notification skipped', {
        reason: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
      });
    }

    await sendFeedbackEmailViaWeb3Forms({
      requestId: record.id,
      category: validated.category,
      username: params.username,
      provider: params.provider,
      description: validated.description,
      mediaUrl: params.mediaUrl,
      mediaType: params.mediaType,
    });

    return record;
  },

  async fetchSiteRequests(): Promise<SiteRequestRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('site_requests')
      .select('*')
      .order('created_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error)) return [];
      throw new Error(error.message || 'Could not load site requests.');
    }

    const rows = (data as SiteRequestRecord[] | null) ?? [];
    if (rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const {data: profilesData} = await supabase
      .from('profiles')
      .select('id, provider, username, display_name, avatar_url, is_owner')
      .in('id', userIds);

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), p);
    }

    return rows.map((row) => ({
      ...row,
      requesterProfile: profileMap.get(profileKey(row.user_id, row.provider)) ?? {
        id: row.user_id,
        provider: row.provider,
        username: null,
        display_name: null,
        avatar_url: null,
      },
    }));
  },

  async updateSiteRequestStatus(
    requestId: string,
    status: SiteRequestStatus,
  ): Promise<SiteRequestRecord> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase.rpc('owner_update_site_request_status', {
      target_id: requestId,
      new_status: status,
    });

    if (error) {
      throw new Error(error.message || 'Could not update request status.');
    }
    const rows = (data as SiteRequestRecord[] | null) ?? [];
    if (rows.length === 0) {
      throw new Error('Could not update request status. Ensure you are logged in as owner.');
    }
    return rows[0];
  },

  async deleteSiteRequests(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const supabase = getSupabaseClient();
    const {error} = await supabase.from('site_requests').delete().in('id', ids);
    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not delete site requests.');
    }
  },

  subscribeToSiteRequestsRealtime(onEvent: () => void): () => void {
    if (!canConnectRealtime()) return () => {};

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel('site-requests-live')
        .on(
          'postgres_changes',
          {event: '*', schema: 'public', table: 'site_requests'},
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
