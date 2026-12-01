import type {AuthChangeEvent, Session, User} from '@supabase/supabase-js';
import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {profileUpdateSchema, usernameSchema} from '../lib/validation';
import type {AuthProviderType, Profile} from '../types/database';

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
}

const OAUTH_INTENT_KEY = 'aftloz_active_oauth_provider';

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

function isMissingColumnOrConstraint(err: {code?: string; message?: string} | null): boolean {
  if (!err) return false;
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === '42P10' ||
    (err.message ?? '').includes('provider')
  );
}

export const authService = {
  /**
   * Resolves the active OAuth provider + provider user ID so Discord and Google
   * logins remain completely isolated even when sharing the same email in Supabase Auth.
   */
  getAuthIdentity(user: User): AuthIdentityInfo {
    const stored = getStoredProvider();
    const metaProvider =
      user.app_metadata?.provider === 'discord' || user.app_metadata?.provider === 'google'
        ? user.app_metadata.provider
        : null;

    const identities = Array.isArray(user.identities) ? user.identities : [];

    // Sort identities by most recent sign-in if available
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

    setStoredProvider(preferredProvider);

    return {
      provider: preferredProvider,
      providerUserId,
      identityKey: `${preferredProvider}:${providerUserId}`,
      avatarUrl: providerAvatar,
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

    const profile = data as Profile | null;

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
        endTimer();
        return synced as Profile;
      }
    }

    endTimer();
    return profile;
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

    endTimer();
    return data as Profile | null;
  },

  async saveOnboardingUsername(
    user: User,
    rawUsername: string,
  ): Promise<Profile> {
    const parsedUsername = usernameSchema.parse(rawUsername);
    return this.upsertProfile(user, {
      username: parsedUsername,
      bio: null,
      youtubeUrl: '',
      tiktokUrl: '',
      discordHandle: '',
      instagramUrl: '',
      robloxUrl: '',
    });
  },

  async upsertProfile(
    user: User,
    input: {
      username: string;
      bio?: string | null;
      bannerUrl?: string | null;
      bannerPositionY?: number | null;
      youtubeUrl?: string | null;
      tiktokUrl?: string | null;
      discordHandle?: string | null;
      instagramUrl?: string | null;
      robloxUrl?: string | null;
    },
  ): Promise<Profile> {
    const validated = profileUpdateSchema.parse({
      username: input.username,
      bio: input.bio ?? '',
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

    const coreProviderPayload: Record<string, unknown> = {
      id: user.id,
      provider: identity.provider,
      username: validated.username,
      bio: validated.bio,
      avatar_url: identity.avatarUrl,
      auth_provider: identity.provider,
      provider_user_id: identity.providerUserId,
    };

    const fullPayload: Record<string, unknown> = {
      ...coreProviderPayload,
    };

    if (input.bannerUrl !== undefined) {
      fullPayload.banner_url = input.bannerUrl;
      coreProviderPayload.banner_url = input.bannerUrl;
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

    let {data, error} = await supabase
      .from('profiles')
      .upsert(fullPayload, {onConflict: 'id,provider'})
      .select('*')
      .single();

    // If newer columns (like banner_position_y/instagram_url/roblox_url) are not yet migrated, retry (id, provider) upsert without them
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

    // Only if composite PK (id, provider) does not exist yet in DB (42P10)
    if (error && error.code === '42P10') {
      apiLogger.warn(
        'Profiles',
        'Composite (id, provider) primary key missing; falling back to id upsert',
      );
      const legacyPayload: Record<string, unknown> = {
        id: user.id,
        username: validated.username,
        bio: validated.bio,
        avatar_url: identity.avatarUrl,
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

      if (error.code === '42703' || error.code === 'PGRST204') {
        throw new Error(
          'Run supabase/schema_updates.sql in Supabase SQL Editor to enable all profile fields.',
        );
      }

      throw new Error(error.message || 'Could not save profile.');
    }

    endTimer();
    return data as Profile;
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
          'Could not delete profile. Make sure the delete policy from supabase/schema_updates.sql is applied.',
      );
    }

    await this.signOut();
    endTimer();
  },
};
