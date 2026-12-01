import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {crewRequestSchema} from '../lib/validation';
import type {
  AuthProviderType,
  CrewRequestRecord,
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

function profileKey(id: string, provider: string): string {
  return `${id}:${provider}`;
}

export const crewService = {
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
    description: string;
    logoUrl: string;
    logoPublicId: string;
    proofVideoUrl: string;
    proofVideoPublicId: string;
  }): Promise<CrewRequestRecord> {
    const validated = crewRequestSchema.parse({
      crewName: params.crewName,
      crewLocation: params.crewLocation,
      description: params.description,
    });

    const supabase = getSupabaseClient();
    const fullPayload = {
      requester_id: params.userId,
      requester_provider: params.provider,
      crew_name: validated.crewName,
      crew_location: validated.crewLocation,
      description: validated.description,
      logo_url: params.logoUrl,
      logo_public_id: params.logoPublicId,
      proof_video_url: params.proofVideoUrl,
      proof_video_public_id: params.proofVideoPublicId,
      status: 'pending',
    };

    let {data, error} = await supabase
      .from('crew_requests')
      .insert(fullPayload)
      .select()
      .single();

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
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
          await dmService.sendMessage(
            params.userId,
            params.provider,
            owner.id,
            targetProvider,
            `Crew Application: "${validated.crewName}" (${validated.crewLocation})${validated.description ? `\n${validated.description}` : ''}`,
          );
        }
      }
    } catch (notifyErr) {
      apiLogger.warn('Crew', 'Optional owner alert failed', {
        reason: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
      });
    }

    return data as CrewRequestRecord;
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
};
