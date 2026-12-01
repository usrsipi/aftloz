import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {crewRequestSchema} from '../lib/validation';
import type {
  AuthProviderType,
  CrewNameStatus,
  CrewRequestRecord,
  CrewType,
  ProfileSummary,
} from '../types/database';
import {dmService} from './dmService';
import {notificationService} from './notificationService';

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

function profileKey(id: string, provider: string): string {
  return `${id}:${provider}`;
}

function isMissingFunctionError(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    (err.message ?? '').toLowerCase().includes('could not find the function')
  );
}

export const crewService = {
  async checkCrewNameStatus(crewName: string): Promise<CrewNameStatus> {
    const trimmed = crewName.trim();
    if (trimmed.length < 2) {
      return {hasPending: false, hasApproved: false};
    }

    const supabase = getSupabaseClient();
    const {data, error} = await supabase.rpc('check_crew_name_status', {
      input_name: trimmed,
    });

    if (!error && data) {
      const row = (Array.isArray(data) ? data[0] : data) as
        | {has_pending?: boolean; has_approved?: boolean}
        | undefined;
      return {
        hasPending: Boolean(row?.has_pending),
        hasApproved: Boolean(row?.has_approved),
      };
    }

    if (error && !isMissingFunctionError(error)) {
      return {hasPending: false, hasApproved: false};
    }

    // Fallback: inspect visible rows when RPC hasn't been deployed yet
    const {data: visibleRows} = await supabase
      .from('crew_requests')
      .select('crew_name, status')
      .in('status', ['pending', 'approved']);

    const normalized = trimmed.toLowerCase();
    let hasPending = false;
    let hasApproved = false;
    for (const r of (visibleRows as Array<{crew_name: string; status: string}> | null) ?? []) {
      if ((r.crew_name ?? '').trim().toLowerCase() === normalized) {
        if (r.status === 'pending') hasPending = true;
        if (r.status === 'approved') hasApproved = true;
      }
    }
    return {hasPending, hasApproved};
  },

  async fetchCrewRequests(): Promise<CrewRequestRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('crew_requests')
      .select('*')
      .order('created_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error)) {
        apiLogger.warn('Crew', 'crew_requests table missing in Supabase');
        return [];
      }
      throw new Error(error.message || 'Could not load crew applications.');
    }

    const rows = (data as CrewRequestRecord[] | null) ?? [];
    if (rows.length === 0) return [];

    const requesterIds = Array.from(new Set(rows.map((r) => r.requester_id)));
    const {data: profilesData} = await supabase
      .from('profiles')
      .select('id, provider, username, avatar_url, is_owner')
      .in('id', requesterIds);

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), p);
    }

    return rows.map((row) => ({
      ...row,
      crew_type: row.crew_type ?? 'both',
      requesterProfile: profileMap.get(
        profileKey(row.requester_id, row.requester_provider),
      ) ?? {
        id: row.requester_id,
        provider: row.requester_provider,
        username: null,
        avatar_url: null,
      },
    }));
  },

  async submitCrewRequest(params: {
    userId: string;
    provider: AuthProviderType;
    crewName: string;
    crewLocation: string;
    crewType: CrewType;
    description: string;
    logoUrl?: string | null;
    logoPublicId?: string | null;
    proofVideoUrl?: string | null;
    proofVideoPublicId?: string | null;
  }): Promise<CrewRequestRecord> {
    const validated = crewRequestSchema.parse({
      crewName: params.crewName,
      crewLocation: params.crewLocation,
      crewType: params.crewType,
      description: params.description,
    });

    if (!params.logoUrl && !params.proofVideoUrl) {
      throw new Error('Upload either a Crew Logo or a Video Demo of Crew.');
    }

    const supabase = getSupabaseClient();
    const basePayload = {
      requester_id: params.userId,
      requester_provider: params.provider,
      crew_name: validated.crewName,
      crew_location: validated.crewLocation,
      description: validated.description,
      logo_url: params.logoUrl ?? null,
      logo_public_id: params.logoPublicId ?? null,
      proof_video_url: params.proofVideoUrl ?? null,
      proof_video_public_id: params.proofVideoPublicId ?? null,
      status: 'pending',
    };

    let {data, error} = await supabase
      .from('crew_requests')
      .insert({
        ...basePayload,
        crew_type: validated.crewType,
      })
      .select()
      .single();

    if (error && isMissingColumnError(error) && (error.message ?? '').includes('crew_type')) {
      const retry = await supabase
        .from('crew_requests')
        .insert(basePayload)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error && isMissingColumnError(error)) {
      throw new Error(
        'Run supabase/schema_updates.sql in Supabase SQL Editor to enable Crew logo and proof video columns.',
      );
    }

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error('Run supabase/schema_updates.sql to enable Crew Requests.');
      }
      apiLogger.error('Crew', 'Failed to submit crew request', error);
      throw new Error(error.message || 'Could not submit crew request.');
    }

    // Role-based lookup for all platform owners (is_owner = true)
    try {
      const {data: ownerProfiles} = await supabase
        .from('profiles')
        .select('id, provider')
        .eq('is_owner', true);

      for (const owner of ownerProfiles ?? []) {
        const targetProvider = (owner.provider ?? 'google') as AuthProviderType;
        await notificationService.createNotification({
          recipientId: owner.id,
          recipientProvider: targetProvider,
          actorId: params.userId,
          actorProvider: params.provider,
          type: 'crew_request',
          metadata: {
            crewName: validated.crewName,
            crewLocation: validated.crewLocation,
            preview: validated.description || 'New crew application submitted',
          },
        });

        if (owner.id !== params.userId || targetProvider !== params.provider) {
          const crewTypeLabel =
            validated.crewType === 'bass'
              ? 'Bass Crew'
              : validated.crewType === 'siren'
                ? 'Siren Crew'
                : 'Bass / Siren Crew';
          await dmService.sendMessage(
            params.userId,
            params.provider,
            owner.id,
            targetProvider,
            `Crew Application (${crewTypeLabel}): "${validated.crewName}" (${validated.crewLocation})${validated.description ? `\n${validated.description}` : ''}`,
          );
        }
      }
    } catch (notifyErr) {
      apiLogger.warn('Crew', 'Optional owner alert failed', {
        reason: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
      });
    }

    const created = data as CrewRequestRecord;
    return {
      ...created,
      crew_type: created.crew_type ?? validated.crewType,
    };
  },

  async reviewCrewRequest(params: {
    requestId: string;
    status: 'approved' | 'rejected';
    reviewerId: string;
    reviewerProvider: AuthProviderType;
    requesterId: string;
    requesterProvider: AuthProviderType;
    crewName: string;
    crewLocation: string;
  }): Promise<CrewRequestRecord> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('crew_requests')
      .update({
        status: params.status,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', params.requestId)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not update crew application.');
    }

    await notificationService.createNotification({
      recipientId: params.requesterId,
      recipientProvider: params.requesterProvider,
      actorId: params.reviewerId,
      actorProvider: params.reviewerProvider,
      type: params.status === 'approved' ? 'crew_approved' : 'crew_rejected',
      metadata: {
        crewName: params.crewName,
        crewLocation: params.crewLocation,
      },
    });

    return data as CrewRequestRecord;
  },

  async deleteCrewRequests(requestIds: string[]): Promise<void> {
    if (requestIds.length === 0) return;
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('crew_requests')
      .delete()
      .in('id', requestIds);

    if (error) {
      throw new Error(
        error.message ||
          'Could not delete crew records. Ensure supabase/schema_updates.sql is applied.',
      );
    }
  },

  subscribeToCrewRequests(onEvent: () => void): () => void {
    if (!canConnectRealtime()) {
      return () => {};
    }

    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel('crew-requests-live')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'crew_requests',
          },
          () => {
            onEvent();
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
      apiLogger.warn('Crew', 'Could not start crew Realtime subscription', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return () => {};
    }
  },
};
