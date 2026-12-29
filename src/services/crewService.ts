import {apiLogger} from '../lib/logger';
import {canConnectRealtime, getSupabaseClient} from '../lib/supabase';
import {crewEditRequestSchema, crewRequestSchema} from '../lib/validation';
import type {
  AuthProviderType,
  CrewEditField,
  CrewEditRequestRecord,
  CrewNameStatus,
  CrewRequestRecord,
  CrewSummary,
  CrewType,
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

export function formatCrewEditFieldLabel(field: CrewEditField): string {
  switch (field) {
    case 'crew_name':
      return 'Crew Name';
    case 'crew_tag':
      return 'Crew Tag';
    case 'crew_logo':
      return 'Crew Logo';
    case 'crew_type':
      return 'Crew Type';
    case 'crew_location':
      return 'Location';
    case 'description':
      return 'Bio';
    case 'other':
      return 'Other';
  }
}

const APPROVED_CREWS_CACHE_TTL_MS = 30_000;
let approvedCrewsCache: {map: Map<string, CrewSummary>; expiresAt: number} | null = null;
let approvedCrewsInFlight: Promise<Map<string, CrewSummary>> | null = null;
let crewTagColumnMissing = false;

function invalidateApprovedCrewsCache(): void {
  approvedCrewsCache = null;
  approvedCrewsInFlight = null;
}

export const crewService = {
  invalidateApprovedCrewsCache,

  async fetchApprovedCrewsSummaryMap(): Promise<Map<string, CrewSummary>> {
    const now = Date.now();
    if (approvedCrewsCache && approvedCrewsCache.expiresAt > now) {
      return new Map(approvedCrewsCache.map);
    }
    if (approvedCrewsInFlight) {
      const result = await approvedCrewsInFlight;
      return new Map(result);
    }

    approvedCrewsInFlight = (async () => {
      const supabase = getSupabaseClient();
      const selectCols = crewTagColumnMissing
        ? 'id, crew_name, logo_url, crew_type'
        : 'id, crew_name, crew_tag, logo_url, crew_type';

      const initialRes = await supabase
        .from('crew_requests')
        .select(selectCols)
        .eq('status', 'approved');

      let rowsData: unknown[] | null = (initialRes.data as unknown[] | null) ?? null;
      let queryError = initialRes.error;

      if (
        queryError &&
        isMissingColumnError(queryError) &&
        !crewTagColumnMissing &&
        (queryError.message ?? '').includes('crew_tag')
      ) {
        crewTagColumnMissing = true;
        const retry = await supabase
          .from('crew_requests')
          .select('id, crew_name, logo_url, crew_type')
          .eq('status', 'approved');
        rowsData = (retry.data as unknown[] | null) ?? null;
        queryError = retry.error;
      }

      const map = new Map<string, CrewSummary>();
      if (queryError || !rowsData) {
        return map;
      }

      for (const row of rowsData as Array<{
        id: string;
        crew_name: string;
        crew_tag?: string | null;
        logo_url?: string | null;
        crew_type?: CrewType;
      }>) {
        map.set(row.id, {
          id: row.id,
          crew_name: row.crew_name,
          crew_tag: row.crew_tag ?? null,
          logo_url: row.logo_url ?? null,
          crew_type: row.crew_type ?? 'both',
        });
      }
      approvedCrewsCache = {
        map,
        expiresAt: Date.now() + APPROVED_CREWS_CACHE_TTL_MS,
      };
      return map;
    })();

    try {
      const result = await approvedCrewsInFlight;
      return new Map(result);
    } finally {
      approvedCrewsInFlight = null;
    }
  },

  async fetchApprovedCrewsList(): Promise<CrewSummary[]> {
    const map = await this.fetchApprovedCrewsSummaryMap();
    return Array.from(map.values()).sort((a, b) =>
      a.crew_name.localeCompare(b.crew_name),
    );
  },

  async fetchCrewMemberCounts(): Promise<Record<string, number>> {
    const supabase = getSupabaseClient();
    const counts: Record<string, number> = {};

    const {data, error} = await supabase
      .from('crew_memberships')
      .select('crew_id');

    if (!error && Array.isArray(data)) {
      for (const row of data as Array<{crew_id: string}>) {
        counts[row.crew_id] = (counts[row.crew_id] ?? 0) + 1;
      }
      return counts;
    }

    // Fallback to profiles.crew_id if crew_memberships hasn't been migrated yet
    const {data: profileRows, error: profErr} = await supabase
      .from('profiles')
      .select('crew_id')
      .not('crew_id', 'is', null);

    if (!profErr && Array.isArray(profileRows)) {
      for (const row of profileRows as Array<{crew_id: string | null}>) {
        if (row.crew_id) {
          counts[row.crew_id] = (counts[row.crew_id] ?? 0) + 1;
        }
      }
    }

    return counts;
  },

  async fetchCrewMembers(crewId: string): Promise<ProfileSummary[]> {
    const supabase = getSupabaseClient();
    const results: ProfileSummary[] = [];
    const seen = new Set<string>();

    const pushRow = (p: ProfileSummary) => {
      const key = profileKey(p.id, p.provider ?? 'google');
      if (seen.has(key)) return;
      seen.add(key);
      results.push(p);
    };

    try {
      const {data: memberships, error: memErr} = await supabase
        .from('crew_memberships')
        .select('user_id, provider')
        .eq('crew_id', crewId)
        .limit(100);

      if (!memErr && Array.isArray(memberships) && memberships.length > 0) {
        const userIds = Array.from(
          new Set((memberships as Array<{user_id: string; provider?: string}>).map((m) => m.user_id)),
        );
        const {data: profilesData} = await supabase
          .from('profiles')
          .select('id, provider, username, display_name, avatar_url, is_owner')
          .in('id', userIds);

        const validKeys = new Set(
          (memberships as Array<{user_id: string; provider?: string}>).map((m) =>
            profileKey(m.user_id, m.provider ?? 'google'),
          ),
        );
        for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
          if (validKeys.has(profileKey(p.id, p.provider ?? 'google'))) {
            pushRow(p);
          }
        }
      }
    } catch {
      // Fallback below handles profiles.crew_id directly
    }

    if (results.length === 0) {
      const {data: fallbackProfiles} = await supabase
        .from('profiles')
        .select('id, provider, username, display_name, avatar_url, is_owner')
        .eq('crew_id', crewId)
        .limit(100);

      for (const p of (fallbackProfiles as ProfileSummary[] | null) ?? []) {
        pushRow(p);
      }
    }

    return results.sort((a, b) => {
      if (Boolean(a.is_owner) !== Boolean(b.is_owner)) {
        return a.is_owner ? -1 : 1;
      }
      const nameA = (a.display_name || a.username || '').toLowerCase();
      const nameB = (b.display_name || b.username || '').toLowerCase();
      return nameA.localeCompare(nameB);
    });
  },

  async joinCrew(params: {
    userId: string;
    provider: AuthProviderType;
    crewId: string;
  }): Promise<CrewSummary | null> {
    const supabase = getSupabaseClient();

    const {error: memErr} = await supabase
      .from('crew_memberships')
      .upsert(
        {
          user_id: params.userId,
          provider: params.provider,
          crew_id: params.crewId,
        },
        {onConflict: 'user_id,provider'},
      );

    if (memErr && !isMissingTableError(memErr)) {
      throw new Error(memErr.message || 'Could not join crew.');
    }

    const {error: profErr} = await supabase
      .from('profiles')
      .update({crew_id: params.crewId})
      .eq('id', params.userId)
      .eq('provider', params.provider);

    if (profErr && !isMissingColumnError(profErr)) {
      throw new Error(profErr.message || 'Could not save crew to your profile.');
    }

    if (memErr && isMissingTableError(memErr) && profErr && isMissingColumnError(profErr)) {
      throw new Error(
        'Run supabase/schema.sql to enable joining crews.',
      );
    }

    const map = await this.fetchApprovedCrewsSummaryMap();
    return map.get(params.crewId) ?? null;
  },

  async leaveCrew(params: {
    userId: string;
    provider: AuthProviderType;
  }): Promise<void> {
    const supabase = getSupabaseClient();

    const {error: memErr} = await supabase
      .from('crew_memberships')
      .delete()
      .eq('user_id', params.userId)
      .eq('provider', params.provider);

    if (memErr && !isMissingTableError(memErr)) {
      throw new Error(memErr.message || 'Could not leave crew.');
    }

    const {error: profErr} = await supabase
      .from('profiles')
      .update({crew_id: null})
      .eq('id', params.userId)
      .eq('provider', params.provider);

    if (profErr && !isMissingColumnError(profErr)) {
      throw new Error(profErr.message || 'Could not clear crew from your profile.');
    }
  },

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
      .select('id, provider, username, display_name, avatar_url, is_owner')
      .in('id', requesterIds);

    const profileMap = new Map<string, ProfileSummary>();
    for (const p of (profilesData as ProfileSummary[] | null) ?? []) {
      profileMap.set(profileKey(p.id, p.provider ?? 'google'), p);
    }

    return rows.map((row) => ({
      ...row,
      crew_location: row.crew_location ?? '',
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
    crewTag?: string | null;
    crewLocation?: string;
    crewType: CrewType;
    description: string;
    logoUrl: string;
    logoPublicId: string;
  }): Promise<CrewRequestRecord> {
    const validated = crewRequestSchema.parse({
      crewName: params.crewName,
      crewTag: params.crewTag ?? '',
      crewLocation: params.crewLocation ?? '',
      crewType: params.crewType,
      description: params.description,
    });

    if (!params.logoUrl) {
      throw new Error('Upload a Crew Logo image.');
    }

    const supabase = getSupabaseClient();
    const basePayload = {
      requester_id: params.userId,
      requester_provider: params.provider,
      crew_name: validated.crewName,
      crew_location: validated.crewLocation,
      description: validated.description,
      logo_url: params.logoUrl,
      logo_public_id: params.logoPublicId,
      status: 'pending',
    };

    const insertPayload: Record<string, unknown> = {
      ...basePayload,
      crew_type: validated.crewType,
      ...(crewTagColumnMissing ? {} : {crew_tag: validated.crewTag}),
    };

    let {data, error} = await supabase
      .from('crew_requests')
      .insert(insertPayload)
      .select()
      .single();

    if (error && isMissingColumnError(error) && (error.message ?? '').includes('crew_tag')) {
      crewTagColumnMissing = true;
      const withoutTag = {...insertPayload};
      delete withoutTag.crew_tag;
      const retryTag = await supabase
        .from('crew_requests')
        .insert(withoutTag)
        .select()
        .single();
      data = retryTag.data;
      error = retryTag.error;
    }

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
        'Run supabase/schema.sql in Supabase SQL Editor.',
      );
    }

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error('Run supabase/schema.sql to enable Crew Requests.');
      }
      if ((error.message ?? '').includes('crew_location')) {
        throw new Error(
          'Run supabase/schema.sql so Crew Location can be left optional.',
        );
      }
      apiLogger.error('Crew', 'Failed to submit crew request', error);
      throw new Error(error.message || 'Could not submit crew request.');
    }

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
            crewLocation: validated.crewLocation || undefined,
            preview: validated.description || 'New crew application submitted',
          },
        });
      }
    } catch (notifyErr) {
      apiLogger.warn('Crew', 'Optional owner notification failed', {
        reason: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
      });
    }

    const created = data as CrewRequestRecord;
    return {
      ...created,
      crew_location: created.crew_location ?? '',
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
    crewLocation?: string | null;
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

    invalidateApprovedCrewsCache();

    await notificationService.createNotification({
      recipientId: params.requesterId,
      recipientProvider: params.requesterProvider,
      actorId: params.reviewerId,
      actorProvider: params.reviewerProvider,
      type: params.status === 'approved' ? 'crew_approved' : 'crew_rejected',
      metadata: {
        crewName: params.crewName,
        crewLocation: params.crewLocation ?? undefined,
        status: params.status,
      },
    });

    return data as CrewRequestRecord;
  },

  async updateCrewDirect(params: {
    crewId: string;
    crewName: string;
    crewTag?: string | null;
    crewLocation?: string;
    crewType: CrewType;
    description: string;
    logoUrl?: string | null;
    logoPublicId?: string | null;
  }): Promise<CrewRequestRecord> {
    const validated = crewRequestSchema.parse({
      crewName: params.crewName,
      crewTag: params.crewTag ?? '',
      crewLocation: params.crewLocation ?? '',
      crewType: params.crewType,
      description: params.description,
    });

    const supabase = getSupabaseClient();
    const patch: Record<string, unknown> = {
      crew_name: validated.crewName,
      crew_location: validated.crewLocation,
      crew_type: validated.crewType,
      description: validated.description,
      ...(crewTagColumnMissing ? {} : {crew_tag: validated.crewTag}),
    };

    if (params.logoUrl) {
      patch.logo_url = params.logoUrl;
      patch.logo_public_id = params.logoPublicId ?? null;
    }

    let {data, error} = await supabase
      .from('crew_requests')
      .update(patch)
      .eq('id', params.crewId)
      .select()
      .single();

    if (error && isMissingColumnError(error) && (error.message ?? '').includes('crew_tag')) {
      crewTagColumnMissing = true;
      const withoutTag = {...patch};
      delete withoutTag.crew_tag;
      const retry = await supabase
        .from('crew_requests')
        .update(withoutTag)
        .eq('id', params.crewId)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(error.message || 'Could not update crew details.');
    }

    invalidateApprovedCrewsCache();

    return {
      ...(data as CrewRequestRecord),
      crew_location: (data as CrewRequestRecord).crew_location ?? '',
      crew_type: (data as CrewRequestRecord).crew_type ?? validated.crewType,
    };
  },

  async createCrewDirect(params: {
    userId: string;
    provider: AuthProviderType;
    crewName: string;
    crewTag?: string | null;
    crewLocation?: string;
    crewType: CrewType;
    description: string;
    logoUrl: string;
    logoPublicId: string;
  }): Promise<CrewRequestRecord> {
    const validated = crewRequestSchema.parse({
      crewName: params.crewName,
      crewTag: params.crewTag ?? '',
      crewLocation: params.crewLocation ?? '',
      crewType: params.crewType,
      description: params.description,
    });

    if (!params.logoUrl) {
      throw new Error('Upload a Crew Logo image.');
    }

    const supabase = getSupabaseClient();
    const nowIso = new Date().toISOString();
    const basePayload = {
      requester_id: params.userId,
      requester_provider: params.provider,
      crew_name: validated.crewName,
      crew_location: validated.crewLocation,
      description: validated.description,
      logo_url: params.logoUrl,
      logo_public_id: params.logoPublicId,
      status: 'approved',
      reviewed_at: nowIso,
    };

    const insertPayload: Record<string, unknown> = {
      ...basePayload,
      crew_type: validated.crewType,
      ...(crewTagColumnMissing ? {} : {crew_tag: validated.crewTag}),
    };

    let {data, error} = await supabase
      .from('crew_requests')
      .insert(insertPayload)
      .select()
      .single();

    if (error && isMissingColumnError(error) && (error.message ?? '').includes('crew_tag')) {
      crewTagColumnMissing = true;
      const withoutTag = {...insertPayload};
      delete withoutTag.crew_tag;
      const retryTag = await supabase
        .from('crew_requests')
        .insert(withoutTag)
        .select()
        .single();
      data = retryTag.data;
      error = retryTag.error;
    }

    if (error && isMissingColumnError(error) && (error.message ?? '').includes('crew_type')) {
      const retry = await supabase
        .from('crew_requests')
        .insert(basePayload)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(error.message || 'Could not create crew.');
    }

    invalidateApprovedCrewsCache();

    const created = data as CrewRequestRecord;
    return {
      ...created,
      crew_location: created.crew_location ?? '',
      crew_type: created.crew_type ?? validated.crewType,
    };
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
          'Could not delete crew records. Ensure supabase/schema.sql is applied.',
      );
    }

    invalidateApprovedCrewsCache();
  },

  async fetchCrewEditRequests(): Promise<CrewEditRequestRecord[]> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('crew_edit_requests')
      .select('*')
      .order('created_at', {ascending: false});

    if (error) {
      if (isMissingTableError(error)) {
        return [];
      }
      throw new Error(error.message || 'Could not load crew edit requests.');
    }

    const rows = (data as CrewEditRequestRecord[] | null) ?? [];
    if (rows.length === 0) return [];

    const requesterIds = Array.from(new Set(rows.map((r) => r.requester_id)));
    const {data: profilesData} = await supabase
      .from('profiles')
      .select('id, provider, username, display_name, avatar_url, is_owner')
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

  async submitCrewEditRequest(params: {
    crewId: string;
    crewName: string;
    userId: string;
    provider: AuthProviderType;
    editField: CrewEditField;
    proposedValue: string;
    proposedLogoUrl?: string | null;
    proposedLogoPublicId?: string | null;
    reasonNote: string;
  }): Promise<CrewEditRequestRecord> {
    const validated = crewEditRequestSchema.parse({
      editField: params.editField,
      proposedValue: params.proposedValue,
      reasonNote: params.reasonNote,
    });

    if (validated.editField === 'crew_logo' && !params.proposedLogoUrl) {
      throw new Error('Upload the proposed new Crew Logo image.');
    }
    if (validated.editField !== 'crew_logo' && !validated.proposedValue) {
      throw new Error('Enter the proposed new value or details.');
    }

    const supabase = getSupabaseClient();
    const {data, error} = await supabase
      .from('crew_edit_requests')
      .insert({
        crew_id: params.crewId,
        crew_name: params.crewName,
        requester_id: params.userId,
        requester_provider: params.provider,
        edit_field: validated.editField,
        proposed_value: validated.proposedValue,
        proposed_logo_url: params.proposedLogoUrl ?? null,
        proposed_logo_public_id: params.proposedLogoPublicId ?? null,
        reason_note: validated.reasonNote,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to enable Crew Edit Requests.',
        );
      }
      throw new Error(error.message || 'Could not submit crew edit request.');
    }

    try {
      const {data: ownerProfiles} = await supabase
        .from('profiles')
        .select('id, provider')
        .eq('is_owner', true);

      const fieldLabel = formatCrewEditFieldLabel(validated.editField);
      for (const owner of ownerProfiles ?? []) {
        const targetProvider = (owner.provider ?? 'google') as AuthProviderType;
        await notificationService.createNotification({
          recipientId: owner.id,
          recipientProvider: targetProvider,
          actorId: params.userId,
          actorProvider: params.provider,
          type: 'crew_edit',
          metadata: {
            crewId: params.crewId,
            crewName: params.crewName,
            crewEditField: validated.editField,
            preview: `${fieldLabel}: ${validated.reasonNote.slice(0, 120)}`,
          },
        });
      }
    } catch (notifyErr) {
      apiLogger.warn('Crew', 'Optional owner edit-request notification failed', {
        reason: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
      });
    }

    return data as CrewEditRequestRecord;
  },

  async reviewCrewEditRequest(params: {
    editRequest: CrewEditRequestRecord;
    status: 'approved' | 'rejected';
    reviewerId: string;
    reviewerProvider: AuthProviderType;
  }): Promise<CrewEditRequestRecord> {
    const supabase = getSupabaseClient();
    const req = params.editRequest;

    if (params.status === 'approved') {
      const crewPatch: Record<string, unknown> = {};
      if (req.edit_field === 'crew_name' && req.proposed_value.trim().length >= 2) {
        crewPatch.crew_name = req.proposed_value.trim().slice(0, 80);
      } else if (req.edit_field === 'crew_tag') {
        const cleanTag = req.proposed_value
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 5);
        if (!crewTagColumnMissing && cleanTag.length >= 2) {
          crewPatch.crew_tag = cleanTag;
        }
      } else if (req.edit_field === 'crew_location') {
        crewPatch.crew_location = req.proposed_value.trim().slice(0, 80);
      } else if (
        req.edit_field === 'crew_type' &&
        (req.proposed_value === 'bass' ||
          req.proposed_value === 'siren' ||
          req.proposed_value === 'both')
      ) {
        crewPatch.crew_type = req.proposed_value;
      } else if (req.edit_field === 'description') {
        crewPatch.description = req.proposed_value.trim().slice(0, 500);
      } else if (req.edit_field === 'crew_logo' && req.proposed_logo_url) {
        crewPatch.logo_url = req.proposed_logo_url;
        crewPatch.logo_public_id = req.proposed_logo_public_id ?? null;
      }

      if (Object.keys(crewPatch).length > 0) {
        const {error: crewUpdateErr} = await supabase
          .from('crew_requests')
          .update(crewPatch)
          .eq('id', req.crew_id);

        if (crewUpdateErr && isMissingColumnError(crewUpdateErr) && (crewUpdateErr.message ?? '').includes('crew_tag')) {
          crewTagColumnMissing = true;
        } else if (crewUpdateErr) {
          throw new Error(
            crewUpdateErr.message || 'Could not apply approved edit to crew.',
          );
        }

        invalidateApprovedCrewsCache();
      }
    }

    const {data, error} = await supabase
      .from('crew_edit_requests')
      .update({
        status: params.status,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', req.id)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'Could not update crew edit request.');
    }

    await notificationService.createNotification({
      recipientId: req.requester_id,
      recipientProvider: req.requester_provider,
      actorId: params.reviewerId,
      actorProvider: params.reviewerProvider,
      type: 'crew_edit',
      metadata: {
        crewId: req.crew_id,
        crewName: req.crew_name,
        crewEditField: req.edit_field,
        status: params.status,
        preview:
          params.status === 'approved'
            ? `${formatCrewEditFieldLabel(req.edit_field)} update applied.`
            : `${formatCrewEditFieldLabel(req.edit_field)} edit request declined.`,
      },
    });

    return data as CrewEditRequestRecord;
  },

  async deleteCrewEditRequests(editIds: string[]): Promise<void> {
    if (editIds.length === 0) return;
    const supabase = getSupabaseClient();
    const {error} = await supabase
      .from('crew_edit_requests')
      .delete()
      .in('id', editIds);

    if (error && !isMissingTableError(error)) {
      throw new Error(error.message || 'Could not delete edit requests.');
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
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'crew_edit_requests',
          },
          () => {
            onEvent();
          },
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'crew_memberships',
          },
          () => {
            onEvent();
          },
        )
        .subscribe(() => {
          // Realtime status updates handled quietly
        });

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
