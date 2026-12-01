import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {crewRequestSchema} from '../lib/validation';
import type {AuthProviderType, CrewRequestRecord} from '../types/database';
import {authService} from './authService';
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

export const crewService = {
  async submitCrewRequest(params: {
    userId: string;
    provider: AuthProviderType;
    crewName: string;
    crewLocation: string;
    description: string;
  }): Promise<CrewRequestRecord> {
    const validated = crewRequestSchema.parse({
      crewName: params.crewName,
      crewLocation: params.crewLocation,
      description: params.description,
    });

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('crew_requests')
      .insert({
        requester_id: params.userId,
        requester_provider: params.provider,
        crew_name: validated.crewName,
        crew_location: validated.crewLocation,
        description: validated.description,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error('Run supabase/schema_updates.sql to enable Crew Requests.');
      }
      apiLogger.error('Crew', 'Failed to submit crew request', error);
      throw new Error(error.message || 'Could not submit crew request.');
    }

    // Best-effort alert to @usrsipi mailbox (notification + DM)
    try {
      const creatorProfile = await authService.getProfileByUsername('usrsipi');
      if (creatorProfile) {
        const targetProvider = (creatorProfile.provider ?? 'google') as AuthProviderType;
        await notificationService.createNotification({
          recipientId: creatorProfile.id,
          recipientProvider: targetProvider,
          actorId: params.userId,
          actorProvider: params.provider,
          type: 'crew_request',
          metadata: {
            crewName: validated.crewName,
            crewLocation: validated.crewLocation,
            preview: validated.description,
          },
        });

        // Also send a DM alert if requester is not sending to the exact same profile row
        if (
          creatorProfile.id !== params.userId ||
          targetProvider !== params.provider
        ) {
          await dmService.sendMessage(
            params.userId,
            params.provider,
            creatorProfile.id,
            targetProvider,
            `Crew Request: "${validated.crewName}" (${validated.crewLocation})\n${validated.description}`,
          );
        }
      }
    } catch (notifyErr) {
      apiLogger.warn('Crew', 'Optional @usrsipi alert failed', {
        reason: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
      });
    }

    return data as CrewRequestRecord;
  },
};
