import type {AuthChangeEvent, Session, User} from '@supabase/supabase-js';
import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {
  deleteAccountCommentSchema,
  displayNameSchema,
  moderationActionSchema,
  profileUpdateSchema,
  usernameSchema,
} from '../lib/validation';
import type {
  AuthProviderType,
  CrewSummary,
  MemberProfile,
  ModerationDurationUnit,
  Profile,
} from '../types/database';
import {crewService} from './crewService';

export type OAuthProvider = AuthProviderType;

export interface OAuthCallbackResult {
  session: Session | null;
  oauthError: string | null;
}

export interface AuthIdentityInfo {
  provider: OAuthProvider;
  providerUserId: string;
  identityKey: string;
  avatarUrl: string | null;
  suggestedDisplayName: string | null;
  suggestedHandle: string | null;
}

export interface DiscordSyncedAssets {
  avatarUrl: string | null;
  bannerUrl: string | null;
  accentColor: string | null;
  globalName: string | null;
  username: string | null;
}

export interface HandleCooldownInfo {
  isLocked: boolean;
  remainingMs: number;
  remainingLabel: string | null;
  nextAvailableAt: Date | null;
}

const OAUTH_INTENT_KEY = 'aftloz_active_oauth_provider';
const DISCORD_ASSETS_CACHE_KEY = 'aftloz_discord_assets_cache';
const HANDLE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

let inFlightOAuthCallback: Promise<OAuthCallbackResult> | null = null;

function buildCleanUrl(searchParams: URLSearchParams, keepHash: boolean): string {
  const query = searchParams.toString();
  const hash = keepHash ? window.location.hash : '';
  return `${window.location.pathname}${query ? `?${query}` : ''}${hash}`;
}

function getStoredProvider(): OAuthProvider | null {
  try {
    const local = window.localStorage.getItem(OAUTH_INTENT_KEY);
    if (local === 'discord' || local === 'google') return local;
    const sess = window.sessionStorage.getItem(OAUTH_INTENT_KEY);
    if (sess === 'discord' || sess === 'google') return sess;
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function setStoredProvider(provider: OAuthProvider | null): void {
  try {
    if (provider) {
      window.localStorage.setItem(OAUTH_INTENT_KEY, provider);
      window.sessionStorage.setItem(OAUTH_INTENT_KEY, provider);
    } else {
      window.localStorage.removeItem(OAUTH_INTENT_KEY);
      window.sessionStorage.removeItem(OAUTH_INTENT_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

function cacheDiscordAssets(userId: string, assets: DiscordSyncedAssets): void {
  try {
    window.sessionStorage.setItem(
      `${DISCORD_ASSETS_CACHE_KEY}:${userId}`,
      JSON.stringify(assets),
    );
  } catch {
    // Ignore sessionStorage errors
  }
}

export function getCachedDiscordAssets(userId: string): DiscordSyncedAssets | null {
  try {
    const raw = window.sessionStorage.getItem(`${DISCORD_ASSETS_CACHE_KEY}:${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as DiscordSyncedAssets;
  } catch {
    return null;
  }
}

function isMissingColumnOrConstraint(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === '42P10' ||
    (err.message ?? '').includes('provider')
  );
}

function isMissingOptionalV2Column(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  const msg = err.message ?? '';
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('display_name') ||
    msg.includes('handle_changed_at') ||
    msg.includes('discord_accent_color')
  );
}

function sanitizeHandleCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .replace(/^\.+|\.+$/g, '')
    .replace(/\.{2,}/g, '.')
    .slice(0, 20);
  if (cleaned.length < 3) return null;
  const parsed = usernameSchema.safeParse(cleaned);
  return parsed.success ? parsed.data : null;
}

export function getHandleCooldownInfo(
  profile: Pick<Profile, 'username' | 'handle_changed_at' | 'is_owner'> | null | undefined,
): HandleCooldownInfo {
  if (!profile?.username || !profile.handle_changed_at || profile.is_owner === true) {
    return {
      isLocked: false,
      remainingMs: 0,
      remainingLabel: null,
      nextAvailableAt: null,
    };
  }

  const changedMs = new Date(profile.handle_changed_at).getTime();
  if (!Number.isFinite(changedMs)) {
    return {
      isLocked: false,
      remainingMs: 0,
      remainingLabel: null,
      nextAvailableAt: null,
    };
  }

  const nextMs = changedMs + HANDLE_COOLDOWN_MS;
  const remainingMs = nextMs - Date.now();
  if (remainingMs <= 0) {
    return {
      isLocked: false,
      remainingMs: 0,
      remainingLabel: null,
      nextAvailableAt: new Date(nextMs),
    };
  }

  const totalHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const remainingLabel = days > 0 ? `${days}d ${hours}h` : `${Math.max(1, hours)}h`;

  return {
    isLocked: true,
    remainingMs,
    remainingLabel,
    nextAvailableAt: new Date(nextMs),
  };
}

export function isProfileSuspended(
  profile: Pick<
    Profile | MemberProfile,
    'is_owner' | 'banned_until' | 'ban_reason'
  > | null
  | undefined,
): {
  suspended: boolean;
  until: string | null;
  reason: string | null;
} {
  if (!profile || profile.is_owner) {
    return {suspended: false, until: null, reason: null};
  }
  if (profile.banned_until) {
    const untilMs = new Date(profile.banned_until).getTime();
    if (Number.isFinite(untilMs) && untilMs > Date.now()) {
      return {
        suspended: true,
        until: profile.banned_until,
        reason: profile.ban_reason ?? null,
      };
    }
  }
  return {suspended: false, until: null, reason: null};
}

export function isProfileTimedOut(
  profile: Pick<
    Profile | MemberProfile,
    'is_owner' | 'timeout_until' | 'timeout_reason'
  > | null
  | undefined,
): {
  timedOut: boolean;
  until: string | null;
  reason: string | null;
} {
  if (!profile || profile.is_owner) {
    return {timedOut: false, until: null, reason: null};
  }
  if (profile.timeout_until) {
    const untilMs = new Date(profile.timeout_until).getTime();
    if (Number.isFinite(untilMs) && untilMs > Date.now()) {
      return {
        timedOut: true,
        until: profile.timeout_until,
        reason: profile.timeout_reason ?? null,
      };
    }
  }
  return {timedOut: false, until: null, reason: null};
}

async function attachCrewToProfile(profile: Profile | null): Promise<Profile | null> {
  if (!profile) return null;
  if (!profile.crew_id) return {...profile, crew: null};
  try {
    const crewMap = await crewService.fetchApprovedCrewsSummaryMap();
    return {
      ...profile,
      crew: crewMap.get(profile.crew_id) ?? null,
    };
  } catch {
    return profile;
  }
}

const PERMANENT_OWNER_EMAIL = 'aftlozofficial@gmail.com';
const ownerRoleCache = new Map<string, {value: boolean; ts: number}>();
const ownerRoleInFlight = new Map<string, Promise<boolean>>();
const OWNER_ROLE_CACHE_TTL_MS = 5 * 60 * 1000;

function isPermanentOwnerEmail(email: string | null | undefined): boolean {
  return (email ?? '').trim().toLowerCase() === PERMANENT_OWNER_EMAIL;
}

export const authService = {
  async syncOwnerRole(user: User | null | undefined, options?: {force?: boolean}): Promise<boolean> {
    if (!user) return false;
    const now = Date.now();
    if (!options?.force) {
      const cached = ownerRoleCache.get(user.id);
      if (cached && now - cached.ts < OWNER_ROLE_CACHE_TTL_MS) {
        return cached.value;
      }
      const existing = ownerRoleInFlight.get(user.id);
      if (existing) {
        return existing;
      }
    }

    const promise = (async () => {
      try {
        const supabase = getSupabaseClient();
        const {data, error} = await supabase.rpc('sync_owner_role');
        if (error) {
          if (
            error.code === '42883' ||
            error.code === 'PGRST202' ||
            (error.message ?? '').includes('sync_owner_role')
          ) {
            const val = isPermanentOwnerEmail(user.email);
            ownerRoleCache.set(user.id, {value: val, ts: Date.now()});
            return val;
          }
          apiLogger.warn('Auth', 'sync_owner_role RPC warning', {
            code: error.code,
            message: error.message,
          });
          return isPermanentOwnerEmail(user.email);
        }
        const val = Boolean(data) || isPermanentOwnerEmail(user.email);
        ownerRoleCache.set(user.id, {value: val, ts: Date.now()});
        return val;
      } catch {
        return isPermanentOwnerEmail(user.email);
      } finally {
        ownerRoleInFlight.delete(user.id);
      }
    })();

    ownerRoleInFlight.set(user.id, promise);
    return promise;
  },

  getAuthIdentity(user: User): AuthIdentityInfo {
    const stored = getStoredProvider();
    const metaProvider =
      user.app_metadata?.provider === 'discord' || user.app_metadata?.provider === 'google'
        ? user.app_metadata.provider
        : null;

    const identities = Array.isArray(user.identities) ? user.identities : [];

    const sortedIdentities = [...identities].sort((a, b) => {
      const aTime = a.last_sign_in_at ? new Date(a.last_sign_in_at).getTime() : 0;
      const bTime = b.last_sign_in_at ? new Date(b.last_sign_in_at).getTime() : 0;
      return bTime - aTime;
    });

    const mostRecentIdentityProvider =
      sortedIdentities[0]?.provider === 'discord' ||
      sortedIdentities[0]?.provider === 'google'
        ? (sortedIdentities[0].provider as OAuthProvider)
        : null;

    const preferredProvider: OAuthProvider =
      stored && (identities.length === 0 || identities.some((id) => id.provider === stored))
        ? stored
        : mostRecentIdentityProvider ?? metaProvider ?? 'google';

    const matchedIdentity =
      identities.find((id) => id.provider === preferredProvider) ?? sortedIdentities[0];

    const identityData = matchedIdentity?.identity_data as
      | Record<string, unknown>
      | undefined;

    const providerAvatar =
      (typeof identityData?.avatar_url === 'string' && identityData.avatar_url) ||
      (typeof identityData?.picture === 'string' && identityData.picture) ||
      (typeof user.user_metadata?.avatar_url === 'string' &&
        user.user_metadata.avatar_url) ||
      (typeof user.user_metadata?.picture === 'string' && user.user_metadata.picture) ||
      null;

    const providerUserId =
      matchedIdentity?.id ??
      (typeof identityData?.sub === 'string'
        ? identityData.sub
        : typeof user.user_metadata?.provider_id === 'string'
          ? user.user_metadata.provider_id
          : user.id);

    const rawDisplay =
      (typeof identityData?.global_name === 'string' && identityData.global_name) ||
      (typeof identityData?.full_name === 'string' && identityData.full_name) ||
      (typeof identityData?.name === 'string' && identityData.name) ||
      (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
      (typeof user.user_metadata?.name === 'string' && user.user_metadata.name) ||
      null;

    const rawHandle =
      (typeof identityData?.username === 'string' && identityData.username) ||
      (typeof identityData?.preferred_username === 'string' && identityData.preferred_username) ||
      (typeof user.user_metadata?.preferred_username === 'string' &&
        user.user_metadata.preferred_username) ||
      rawDisplay;

    setStoredProvider(preferredProvider);

    return {
      provider: preferredProvider,
      providerUserId,
      identityKey: `${preferredProvider}:${providerUserId}`,
      avatarUrl: providerAvatar,
      suggestedDisplayName: rawDisplay ? rawDisplay.trim().slice(0, 40) : null,
      suggestedHandle: sanitizeHandleCandidate(rawHandle),
    };
  },

  async fetchDiscordUserProfile(providerToken: string): Promise<DiscordSyncedAssets | null> {
    try {
      const response = await fetch('https://discord.com/api/users/@me', {
        headers: {
          Authorization: `Bearer ${providerToken}`,
        },
      });
      if (!response.ok) {
        apiLogger.warn('Auth', 'Discord @me lookup returned non-OK', {
          status: response.status,
        });
        return null;
      }

      const data = (await response.json()) as {
        id?: string;
        username?: string;
        global_name?: string | null;
        avatar?: string | null;
        banner?: string | null;
        accent_color?: number | null;
      };

      if (!data?.id) return null;

      const avatarUrl = data.avatar
        ? `https://cdn.discordapp.com/avatars/${data.id}/${data.avatar}.${
            data.avatar.startsWith('a_') ? 'gif' : 'png'
          }?size=256`
        : null;

      const bannerUrl = data.banner
        ? `https://cdn.discordapp.com/banners/${data.id}/${data.banner}.${
            data.banner.startsWith('a_') ? 'gif' : 'png'
          }?size=1024`
        : null;

      const accentColor =
        typeof data.accent_color === 'number' && data.accent_color >= 0
          ? `#${data.accent_color.toString(16).padStart(6, '0')}`
          : null;

      return {
        avatarUrl,
        bannerUrl,
        accentColor,
        globalName: data.global_name ?? null,
        username: data.username ?? null,
      };
    } catch (err) {
      apiLogger.warn('Auth', 'Could not reach Discord @me endpoint', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  },

  async syncProfileFromDiscord(
    user: User,
    session: Session | null,
    options?: {force?: boolean; currentProfile?: Profile | null},
  ): Promise<{
    synced: boolean;
    needsReauth: boolean;
    assets: DiscordSyncedAssets | null;
    profile: Profile | null;
  }> {
    const identity = this.getAuthIdentity(user);
    if (identity.provider !== 'discord') {
      return {
        synced: false,
        needsReauth: false,
        assets: null,
        profile: options?.currentProfile ?? null,
      };
    }

    const token = session?.provider_token;
    let assets: DiscordSyncedAssets | null = null;

    if (token) {
      assets = await this.fetchDiscordUserProfile(token);
      if (assets) {
        cacheDiscordAssets(user.id, assets);
      }
    } else if (!options?.force) {
      assets = getCachedDiscordAssets(user.id);
    }

    if (!assets) {
      return {
        synced: false,
        needsReauth: !token,
        assets: null,
        profile: options?.currentProfile ?? null,
      };
    }

    const existing = options?.currentProfile ?? (await this.getProfile(user));
    if (!existing) {
      return {synced: true, needsReauth: false, assets, profile: null};
    }

    const patch: Record<string, unknown> = {};
    if (assets.avatarUrl && (options?.force || !existing.avatar_url)) {
      patch.avatar_url = assets.avatarUrl;
    }
    if (assets.bannerUrl && (options?.force || !existing.banner_url)) {
      patch.banner_url = assets.bannerUrl;
    }
    if (assets.accentColor && (options?.force || !existing.discord_accent_color)) {
      patch.discord_accent_color = assets.accentColor;
    }

    if (Object.keys(patch).length === 0) {
      return {synced: true, needsReauth: false, assets, profile: existing};
    }

    const supabase = getSupabaseClient();
    let {data, error} = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', user.id)
      .eq('provider', 'discord')
      .select('*')
      .maybeSingle();

    if (error && isMissingOptionalV2Column(error)) {
      const safePatch = {...patch};
      delete safePatch.discord_accent_color;
      if (Object.keys(safePatch).length > 0) {
        const retry = await supabase
          .from('profiles')
          .update(safePatch)
          .eq('id', user.id)
          .eq('provider', 'discord')
          .select('*')
          .maybeSingle();
        data = retry.data;
        error = retry.error;
      }
    }

    if (error) {
      apiLogger.warn('Profiles', 'Discord asset sync update failed', {
        message: error.message,
      });
      return {synced: false, needsReauth: false, assets, profile: existing};
    }

    return {
      synced: true,
      needsReauth: false,
      assets,
      profile: (data as Profile | null) ?? existing,
    };
  },

  async signInWithOAuth(provider: OAuthProvider): Promise<void> {
    const endTimer = apiLogger.startTimer('Auth', `signInWithOAuth:${provider}`);
    const supabase = getSupabaseClient();

    setStoredProvider(provider);

    const {data, error} = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: window.location.origin,
        scopes: provider === 'discord' ? 'identify email' : undefined,
        queryParams:
          provider === 'google'
            ? {prompt: 'select_account'}
            : {prompt: 'consent'},
      },
    });

    if (error) {
      setStoredProvider(null);
      apiLogger.error('Auth', `OAuth sign-in failed for ${provider}`, error);
      throw new Error(error.message || `Could not sign in with ${provider}.`);
    }

    apiLogger.info('Auth', `OAuth redirect initiated for ${provider}`, {
      hasUrl: Boolean(data?.url),
    });
    endTimer();
  },

  async handleOAuthCallbackFromUrl(): Promise<OAuthCallbackResult> {
    if (inFlightOAuthCallback) {
      return inFlightOAuthCallback;
    }

    inFlightOAuthCallback = (async (): Promise<OAuthCallbackResult> => {
      const supabase = getSupabaseClient();
      const searchParams = new URLSearchParams(window.location.search);
      const rawHash = window.location.hash.startsWith('#')
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(rawHash);

      const urlError = searchParams.get('error') || hashParams.get('error');
      const urlErrorDesc =
        searchParams.get('error_description') ||
        hashParams.get('error_description');

      if (urlError || urlErrorDesc) {
        setStoredProvider(null);
        const readableMessage =
          urlErrorDesc ||
          (urlError === 'access_denied'
            ? 'Sign-in was cancelled before authorization completed.'
            : `Sign-in failed (${urlError}).`);

        searchParams.delete('error');
        searchParams.delete('error_description');
        searchParams.delete('error_code');
        const hadHashError =
          hashParams.has('error') || hashParams.has('error_description');
        window.history.replaceState(
          null,
          '',
          buildCleanUrl(searchParams, !hadHashError),
        );

        return {session: null, oauthError: readableMessage};
      }

      if (
        rawHash.includes('access_token=') &&
        rawHash.includes('refresh_token=')
      ) {
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');

        if (accessToken && refreshToken) {
          const {data: existingData} = await supabase.auth.getSession();

          if (existingData.session) {
            window.history.replaceState(
              null,
              '',
              window.location.pathname + window.location.search,
            );
            return {session: existingData.session, oauthError: null};
          }

          const {data, error} = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search,
          );

          if (error) {
            setStoredProvider(null);
            return {
              session: null,
              oauthError:
                error.message || 'Could not complete sign-in from redirect.',
            };
          }

          return {session: data.session, oauthError: null};
        }
      }

      const pkceCode = searchParams.get('code');
      if (pkceCode) {
        const {data: existingData} = await supabase.auth.getSession();
        searchParams.delete('code');
        searchParams.delete('state');
        const cleanedUrl = buildCleanUrl(searchParams, true);

        if (existingData.session) {
          window.history.replaceState(null, '', cleanedUrl);
          return {session: existingData.session, oauthError: null};
        }

        const {data, error} =
          await supabase.auth.exchangeCodeForSession(pkceCode);

        window.history.replaceState(null, '', cleanedUrl);

        if (error) {
          setStoredProvider(null);
          return {
            session: null,
            oauthError: error.message || 'Could not verify authorization code.',
          };
        }

        return {session: data.session, oauthError: null};
      }

      return {session: null, oauthError: null};
    })().finally(() => {
      inFlightOAuthCallback = null;
    });

    return inFlightOAuthCallback;
  },

  async signOut(): Promise<void> {
    const endTimer = apiLogger.startTimer('Auth', 'signOut');
    const supabase = getSupabaseClient();
    ownerRoleCache.clear();
    ownerRoleInFlight.clear();
    setStoredProvider(null);
    const {error} = await supabase.auth.signOut();

    if (error) {
      apiLogger.error('Auth', 'Sign out failed', error);
      throw new Error(error.message || 'Could not sign out.');
    }

    endTimer();
  },

  async getSession(): Promise<Session | null> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase.auth.getSession();
    if (error) {
      apiLogger.error('Auth', 'Failed to retrieve auth session', error);
      throw new Error(error.message);
    }
    return data.session;
  },

  onAuthStateChange(
    callback: (event: AuthChangeEvent, session: Session | null) => void,
  ): () => void {
    const supabase = getSupabaseClient();
    const {
      data: {subscription},
    } = supabase.auth.onAuthStateChange((event, session) => {
      apiLogger.info('Auth', `Auth state changed: ${event}`, {
        hasSession: Boolean(session),
        userId: session?.user?.id ?? null,
      });
      callback(event, session);
    });

    return () => {
      subscription.unsubscribe();
    };
  },

  async getProfile(user: User): Promise<Profile | null> {
    const identity = this.getAuthIdentity(user);
    const endTimer = apiLogger.startTimer('Profiles', 'getProfile', {
      userId: user.id,
      provider: identity.provider,
    });
    const supabase = getSupabaseClient();

    let {data, error} = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .eq('provider', identity.provider)
      .maybeSingle();

    if (error && isMissingColumnOrConstraint(error)) {
      apiLogger.warn(
        'Profiles',
        'profiles.provider column not found yet; falling back to id lookup',
      );
      const fallback = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      apiLogger.error('Profiles', 'Failed to fetch profile', error, {
        userId: user.id,
        provider: identity.provider,
      });
      throw new Error(error.message || 'Could not load your profile.');
    }

    let profile = data as Profile | null;

    if (profile) {
      const ownerSynced = await this.syncOwnerRole(user);
      if (ownerSynced && (!profile.is_owner || !profile.is_vip)) {
        profile = {...profile, is_owner: true, is_vip: true};
      }
    }

    if (profile && !profile.avatar_url && identity.avatarUrl) {
      const updateQuery = profile.provider
        ? supabase
            .from('profiles')
            .update({avatar_url: identity.avatarUrl})
            .eq('id', user.id)
            .eq('provider', identity.provider)
        : supabase
            .from('profiles')
            .update({avatar_url: identity.avatarUrl})
            .eq('id', user.id);

      const {data: synced} = await updateQuery.select('*').maybeSingle();
      if (synced) {
        let syncedProfile = synced as Profile;
        if (isPermanentOwnerEmail(user.email)) {
          syncedProfile = {...syncedProfile, is_owner: true, is_vip: true};
        }
        const hydrated = await attachCrewToProfile(syncedProfile);
        endTimer();
        return hydrated;
      }
    }

    const hydrated = await attachCrewToProfile(profile);
    endTimer();
    return hydrated;
  },

  async getProfileByUsername(rawUsername: string): Promise<Profile | null> {
    const clean = rawUsername.trim();
    if (!clean) return null;

    const endTimer = apiLogger.startTimer('Profiles', 'getProfileByUsername', {
      username: clean,
    });
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('profiles')
      .select('*')
      .ilike('username', clean)
      .maybeSingle();

    if (error) {
      apiLogger.error('Profiles', 'Failed to fetch public profile', error, {
        username: clean,
      });
      throw new Error(error.message || 'Could not load public profile.');
    }

    const hydrated = await attachCrewToProfile(data as Profile | null);
    endTimer();
    return hydrated;
  },

  async saveOnboardingUsername(
    user: User,
    rawUsername: string,
  ): Promise<Profile> {
    return this.saveOnboardingProfile(user, {username: rawUsername});
  },

  async saveOnboardingProfile(
    user: User,
    input: {
      username: string;
      displayName?: string | null;
      bio?: string | null;
      countryCode?: string | null;
      avatarUrl?: string | null;
      bannerUrl?: string | null;
      bannerPositionY?: number | null;
      discordAccentColor?: string | null;
      crewId?: string | null;
    },
  ): Promise<Profile> {
    const parsedUsername = usernameSchema.parse(input.username);
    const saved = await this.upsertProfile(user, {
      username: parsedUsername,
      displayName: input.displayName ?? '',
      bio: input.bio ?? '',
      countryCode: input.countryCode ?? null,
      avatarUrl: input.avatarUrl,
      bannerUrl: input.bannerUrl,
      bannerPositionY: input.bannerPositionY,
      discordAccentColor: input.discordAccentColor,
      youtubeUrl: '',
      tiktokUrl: '',
      discordHandle: '',
      instagramUrl: '',
      robloxUrl: '',
    });

    if (input.crewId) {
      const identity = this.getAuthIdentity(user);
      try {
        const crew: CrewSummary | null = await crewService.joinCrew({
          userId: user.id,
          provider: identity.provider,
          crewId: input.crewId,
        });
        return {
          ...saved,
          crew_id: input.crewId,
          crew,
        };
      } catch (err) {
        apiLogger.warn('Profiles', 'Optional onboarding crew join skipped', {
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return saved;
  },

  async updateAccountNames(
    user: User,
    currentProfile: Profile,
    input: {
      displayName: string | null;
      username?: string;
      avatarUrl?: string | null;
      countryCode?: string | null;
    },
  ): Promise<Profile> {
    const parsedDisplayName = displayNameSchema.parse(input.displayName ?? '');
    const nextUsername = input.username
      ? usernameSchema.parse(input.username)
      : currentProfile.username ?? '';

    const handleChanged =
      Boolean(nextUsername) &&
      (currentProfile.username ?? '').toLowerCase() !== nextUsername.toLowerCase();

    if (handleChanged && currentProfile.username && currentProfile.is_owner !== true) {
      const cooldown = getHandleCooldownInfo(currentProfile);
      if (cooldown.isLocked) {
        throw new Error(
          `Your @handle can only be changed once every 7 days. Next change available in ${cooldown.remainingLabel}.`,
        );
      }
    }

    return this.upsertProfile(user, {
      username: nextUsername,
      displayName: parsedDisplayName ?? '',
      bio: currentProfile.bio ?? '',
      countryCode:
        input.countryCode !== undefined
          ? input.countryCode
          : currentProfile.country_code ?? null,
      avatarUrl:
        input.avatarUrl !== undefined ? input.avatarUrl : currentProfile.avatar_url,
      bannerUrl: currentProfile.banner_url,
      bannerPositionY: currentProfile.banner_position_y,
      discordAccentColor: currentProfile.discord_accent_color,
      youtubeUrl: currentProfile.youtube_url ?? '',
      tiktokUrl: currentProfile.tiktok_url ?? '',
      discordHandle: currentProfile.discord_handle ?? '',
      instagramUrl: currentProfile.instagram_url ?? '',
      robloxUrl: currentProfile.roblox_url ?? '',
      currentProfile,
    });
  },

  async upsertProfile(
    user: User,
    input: {
      username: string;
      displayName?: string | null;
      bio?: string | null;
      countryCode?: string | null;
      avatarUrl?: string | null;
      bannerUrl?: string | null;
      bannerPositionY?: number | null;
      discordAccentColor?: string | null;
      youtubeUrl?: string | null;
      tiktokUrl?: string | null;
      discordHandle?: string | null;
      instagramUrl?: string | null;
      robloxUrl?: string | null;
      currentProfile?: Profile | null;
    },
  ): Promise<Profile> {
    const validated = profileUpdateSchema.parse({
      username: input.username,
      displayName: input.displayName ?? '',
      bio: input.bio ?? '',
      countryCode: input.countryCode ?? null,
      youtubeUrl: input.youtubeUrl ?? '',
      tiktokUrl: input.tiktokUrl ?? '',
      discordHandle: input.discordHandle ?? '',
      instagramUrl: input.instagramUrl ?? '',
      robloxUrl: input.robloxUrl ?? '',
    });

    const identity = this.getAuthIdentity(user);
    const endTimer = apiLogger.startTimer('Profiles', 'upsertProfile', {
      userId: user.id,
      username: validated.username,
      provider: identity.provider,
    });
    const supabase = getSupabaseClient();

    const existingProfile =
      input.currentProfile !== undefined
        ? input.currentProfile
        : await this.getProfile(user);

    const handleChanged =
      Boolean(existingProfile?.username) &&
      (existingProfile?.username ?? '').toLowerCase() !==
        validated.username.toLowerCase();

    if (handleChanged && existingProfile?.is_owner !== true) {
      const cooldown = getHandleCooldownInfo(existingProfile);
      if (cooldown.isLocked) {
        throw new Error(
          `@handle changes have a 7-day cooldown. Next change available in ${cooldown.remainingLabel}. You can update your Display Name anytime.`,
        );
      }
    }

    // Case-insensitive uniqueness check across ALL users and providers
    const {data: collisions, error: collisionErr} = await supabase
      .from('profiles')
      .select('id, provider, username')
      .ilike('username', validated.username);

    if (!collisionErr && Array.isArray(collisions)) {
      const takenByOther = collisions.some(
        (row: {id: string; provider?: string | null}) =>
          row.id !== user.id ||
          (row.provider ? row.provider !== identity.provider : false),
      );
      if (takenByOther) {
        throw new Error(`@${validated.username} is already taken.`);
      }
    }

    const resolvedAvatar =
      input.avatarUrl !== undefined
        ? input.avatarUrl
        : existingProfile?.avatar_url ?? identity.avatarUrl;

    const coreProviderPayload: Record<string, unknown> = {
      id: user.id,
      provider: identity.provider,
      username: validated.username,
      bio: validated.bio,
      avatar_url: resolvedAvatar,
      auth_provider: identity.provider,
      provider_user_id: identity.providerUserId,
    };

    const fullPayload: Record<string, unknown> = {
      ...coreProviderPayload,
      display_name: validated.displayName,
    };

    if (!existingProfile?.username || handleChanged) {
      fullPayload.handle_changed_at = new Date().toISOString();
    }

    if (input.bannerUrl !== undefined) {
      fullPayload.banner_url = input.bannerUrl;
      coreProviderPayload.banner_url = input.bannerUrl;
    }
    if (input.discordAccentColor !== undefined) {
      fullPayload.discord_accent_color = input.discordAccentColor;
    }
    if (typeof input.bannerPositionY === 'number' && Number.isFinite(input.bannerPositionY)) {
      fullPayload.banner_position_y = Math.min(100, Math.max(0, Math.round(input.bannerPositionY)));
    }
    if (input.youtubeUrl !== undefined) {
      fullPayload.youtube_url = validated.youtubeUrl;
    }
    if (input.tiktokUrl !== undefined) {
      fullPayload.tiktok_url = validated.tiktokUrl;
    }
    if (input.discordHandle !== undefined) {
      fullPayload.discord_handle = validated.discordHandle;
    }
    if (input.instagramUrl !== undefined) {
      fullPayload.instagram_url = validated.instagramUrl;
    }
    if (input.robloxUrl !== undefined) {
      fullPayload.roblox_url = validated.robloxUrl;
    }
    if (input.countryCode !== undefined) {
      fullPayload.country_code = validated.countryCode;
    }

    let {data, error} = await supabase
      .from('profiles')
      .upsert(fullPayload, {onConflict: 'id,provider'})
      .select('*')
      .single();

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const msg = error.message ?? '';
      if (msg.includes('country_code') && 'country_code' in fullPayload) {
        apiLogger.warn('Profiles', 'profiles.country_code column missing in DB; retrying without it');
        const withoutCountry = {...fullPayload};
        delete withoutCountry.country_code;
        const retryNoCountry = await supabase
          .from('profiles')
          .upsert(withoutCountry, {onConflict: 'id,provider'})
          .select('*')
          .single();
        data = retryNoCountry.data;
        error = retryNoCountry.error;
      }
    }

    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      apiLogger.warn(
        'Profiles',
        'Optional profile columns missing in DB; retrying (id, provider) upsert with core fields',
      );
      const retryCore = await supabase
        .from('profiles')
        .upsert(coreProviderPayload, {onConflict: 'id,provider'})
        .select('*')
        .single();
      data = retryCore.data;
      error = retryCore.error;
    }

    if (error && error.code === '42P10') {
      apiLogger.warn(
        'Profiles',
        'Composite (id, provider) primary key missing; falling back to id upsert',
      );
      const legacyPayload: Record<string, unknown> = {
        id: user.id,
        username: validated.username,
        bio: validated.bio,
        avatar_url: resolvedAvatar,
      };
      if (input.bannerUrl !== undefined) {
        legacyPayload.banner_url = input.bannerUrl;
      }
      const retryLegacy = await supabase
        .from('profiles')
        .upsert(legacyPayload, {onConflict: 'id'})
        .select('*')
        .single();
      data = retryLegacy.data;
      error = retryLegacy.error;
    }

    if (error) {
      apiLogger.error('Profiles', 'Profile upsert failed', error, {
        code: error.code,
        userId: user.id,
        provider: identity.provider,
      });

      if (error.code === '23505') {
        throw new Error(`@${validated.username} is already taken.`);
      }

      if (error.code === 'P0001') {
        throw new Error(error.message || 'Handle can only be changed once every 7 days.');
      }

      if (error.code === '42703' || error.code === 'PGRST204') {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor to enable all profile fields.',
        );
      }

      throw new Error(error.message || 'Could not save profile.');
    }

    let savedProfile = data as Profile;
    const ownerSynced = await this.syncOwnerRole(user);
    if (ownerSynced && (!savedProfile.is_owner || !savedProfile.is_vip)) {
      savedProfile = {...savedProfile, is_owner: true, is_vip: true};
    }

    const hydrated = await attachCrewToProfile(savedProfile);
    endTimer();
    return hydrated as Profile;
  },

  async recordDailyVisitStreak(provider: AuthProviderType): Promise<number> {
    try {
      const supabase = getSupabaseClient();
      const {data, error} = await supabase.rpc('record_daily_streak', {
        p_provider: provider,
      });
      if (error) return 0;
      return typeof data === 'number' ? data : 0;
    } catch {
      return 0;
    }
  },

  async applyModerationAction(params: {
    targetUserId: string;
    targetProvider: AuthProviderType;
    mode: 'warning' | 'timeout' | 'temp_ban' | 'perm_ban';
    amount?: number;
    unit?: ModerationDurationUnit;
    reason?: string | null;
    actorId?: string;
    actorProvider?: AuthProviderType;
  }): Promise<void> {
    const validated = moderationActionSchema.parse({
      mode: params.mode,
      amount: params.amount ?? 1,
      unit: params.unit ?? 'days',
      reason: params.reason ?? '',
    });

    if (validated.mode === 'warning') {
      const warningText =
        validated.reason ||
        'Official Trade Moderation Warning from Aftloz Admin. Follow honest demo & vault rules to avoid bans.';
      if (params.actorId && params.actorProvider) {
        const {notificationService} = await import('./notificationService');
        await notificationService.createNotification({
          recipientId: params.targetUserId,
          recipientProvider: params.targetProvider,
          actorId: params.actorId,
          actorProvider: params.actorProvider,
          type: 'announcement',
          isOwnerActor: true,
          metadata: {
            preview: `Official Admin Warning: ${warningText}`,
          },
        });
      }
      return;
    }

    const unitSecondsMap: Record<ModerationDurationUnit, number> = {
      seconds: 1,
      minutes: 60,
      hours: 3600,
      days: 86400,
      months: 2592000,
      years: 31536000,
    };

    const durationSeconds =
      validated.mode === 'perm_ban'
        ? 315360000
        : Math.min(
            315360000,
            Math.max(10, Math.round(validated.amount * unitSecondsMap[validated.unit])),
          );

    const supabase = getSupabaseClient();
    const {error: rpcErr} = await supabase.rpc('owner_moderate_user', {
      p_target_id: params.targetUserId,
      p_target_provider: params.targetProvider,
      p_mode: validated.mode,
      p_duration_seconds: durationSeconds,
      p_reason: validated.reason,
    });

    if (!rpcErr) return;

    const msg = (rpcErr.message ?? '').toLowerCase();
    const missingRpc =
      rpcErr.code === '42883' ||
      rpcErr.code === 'PGRST202' ||
      msg.includes('could not find the function');

    if (!missingRpc) {
      throw new Error(rpcErr.message || 'Could not apply moderation action.');
    }

    const untilIso =
      validated.mode === 'perm_ban'
        ? new Date(Date.now() + 100 * 365 * 86400 * 1000).toISOString()
        : new Date(Date.now() + durationSeconds * 1000).toISOString();
    const patch: Record<string, unknown> =
      validated.mode === 'timeout'
        ? {
            timeout_until: untilIso,
            timeout_reason: validated.reason,
          }
        : {
            banned_until: untilIso,
            is_banned_permanently: validated.mode === 'perm_ban',
            ban_reason: validated.reason,
          };

    const {error} = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', params.targetUserId)
      .eq('provider', params.targetProvider);

    if (error) {
      if (error.code === '42703' || error.code === 'PGRST204') {
        throw new Error(
          'Run supabase/schema.sql in Supabase SQL Editor first.',
        );
      }
      throw new Error(error.message || 'Could not apply moderation action.');
    }
  },

  async clearModerationAction(params: {
    targetUserId: string;
    targetProvider: AuthProviderType;
    scope: 'timeout' | 'ban' | 'all';
  }): Promise<void> {
    const supabase = getSupabaseClient();
    const patch: Record<string, unknown> = {};
    if (params.scope === 'timeout' || params.scope === 'all') {
      patch.timeout_until = null;
      patch.timeout_reason = null;
    }
    if (params.scope === 'ban' || params.scope === 'all') {
      patch.banned_until = null;
      patch.is_banned_permanently = false;
      patch.ban_reason = null;
    }

    const {error} = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', params.targetUserId)
      .eq('provider', params.targetProvider);

    if (error) {
      throw new Error(error.message || 'Could not clear moderation status.');
    }
  },

  async unbanUser(params: {
    targetUserId: string;
    targetProvider: AuthProviderType;
  }): Promise<void> {
    return this.clearModerationAction({...params, scope: 'all'});
  },

  async deleteUserAccountByOwner(params: {
    targetUserId: string;
    targetProvider: AuthProviderType;
    comment?: string | null;
  }): Promise<void> {
    const parsedComment = deleteAccountCommentSchema.parse({
      comment: params.comment ?? '',
    });
    const supabase = getSupabaseClient();

    const {error: rpcErr} = await supabase.rpc('owner_delete_account_with_reason', {
      p_target_id: params.targetUserId,
      p_target_provider: params.targetProvider,
      p_comment: parsedComment.comment,
    });

    if (!rpcErr) return;

    const msg = (rpcErr.message ?? '').toLowerCase();
    const missingRpc =
      rpcErr.code === '42883' ||
      rpcErr.code === 'PGRST202' ||
      msg.includes('could not find the function');

    if (!missingRpc) {
      throw new Error(rpcErr.message || 'Could not delete user account.');
    }

    // Fallback cleanup if migration 014 RPC is not deployed yet
    const cleanupPairs: Array<() => Promise<unknown>> = [
      async () =>
        supabase
          .from('reactions')
          .delete()
          .eq('user_id', params.targetUserId)
          .eq('provider', params.targetProvider),
      async () =>
        supabase
          .from('comments')
          .delete()
          .eq('user_id', params.targetUserId)
          .eq('provider', params.targetProvider),
      async () =>
        supabase
          .from('tracks')
          .delete()
          .eq('user_id', params.targetUserId)
          .eq('provider', params.targetProvider),
      async () =>
        supabase
          .from('crew_memberships')
          .delete()
          .eq('user_id', params.targetUserId)
          .eq('provider', params.targetProvider),
      async () =>
        supabase
          .from('trade_offers')
          .delete()
          .or(
            `and(sender_id.eq.${params.targetUserId},sender_provider.eq.${params.targetProvider}),and(recipient_id.eq.${params.targetUserId},recipient_provider.eq.${params.targetProvider})`,
          ),
    ];

    for (const run of cleanupPairs) {
      try {
        await run();
      } catch {
        // Continue toward profile deletion
      }
    }

    const {error} = await supabase
      .from('profiles')
      .delete()
      .eq('id', params.targetUserId)
      .eq('provider', params.targetProvider)
      .eq('is_owner', false);

    if (error) {
      throw new Error(
        error.message ||
          'Could not delete user. Ensure supabase/schema.sql is applied.',
      );
    }
  },

  async deleteAccount(user: User): Promise<void> {
    const identity = this.getAuthIdentity(user);
    const endTimer = apiLogger.startTimer('Profiles', 'deleteAccount', {
      userId: user.id,
      provider: identity.provider,
    });
    const supabase = getSupabaseClient();

    const deleteScoped = async (table: 'reactions' | 'comments' | 'tracks') => {
      const {error} = await supabase
        .from(table)
        .delete()
        .eq('user_id', user.id)
        .eq('provider', identity.provider);
      if (error && isMissingColumnOrConstraint(error)) {
        const legacy = await supabase
          .from(table)
          .delete()
          .eq('user_id', user.id);
        if (legacy.error) throw new Error(legacy.error.message);
      } else if (error) {
        throw new Error(error.message);
      }
    };

    await deleteScoped('reactions');
    await deleteScoped('comments');
    await deleteScoped('tracks');

    let {error: profileErr} = await supabase
      .from('profiles')
      .delete()
      .eq('id', user.id)
      .eq('provider', identity.provider);

    if (profileErr && isMissingColumnOrConstraint(profileErr)) {
      const legacyProfile = await supabase
        .from('profiles')
        .delete()
        .eq('id', user.id);
      profileErr = legacyProfile.error;
    }

    if (profileErr) {
      apiLogger.error('Profiles', 'Failed to delete profile', profileErr);
      throw new Error(
        profileErr.message ||
          'Could not delete profile. Make sure the delete policy from supabase/schema.sql is applied.',
      );
    }

    await this.signOut();
    endTimer();
  },
};
