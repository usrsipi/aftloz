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
}

const OAUTH_INTENT_KEY = 'aftloz_oauth_provider_intent';

let inFlightOAuthCallback: Promise<OAuthCallbackResult> | null = null;

function buildCleanUrl(searchParams: URLSearchParams, keepHash: boolean): string {
  const query = searchParams.toString();
  const hash = keepHash ? window.location.hash : '';
  return `${window.location.pathname}${query ? `?${query}` : ''}${hash}`;
}

function extractUserAvatar(user: User): string | null {
  if (typeof user.user_metadata?.avatar_url === 'string' && user.user_metadata.avatar_url) {
    return user.user_metadata.avatar_url;
  }
  if (typeof user.user_metadata?.picture === 'string' && user.user_metadata.picture) {
    return user.user_metadata.picture;
  }
  return null;
}

function getIntendedProvider(): OAuthProvider | null {
  try {
    const raw = window.sessionStorage.getItem(OAUTH_INTENT_KEY);
    if (raw === 'discord' || raw === 'google') return raw;
  } catch {
    // Ignore sessionStorage errors
  }
  return null;
}

function setIntendedProvider(provider: OAuthProvider | null): void {
  try {
    if (provider) {
      window.sessionStorage.setItem(OAUTH_INTENT_KEY, provider);
    } else {
      window.sessionStorage.removeItem(OAUTH_INTENT_KEY);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export const authService = {
  /**
   * Resolves the active provider + provider_user_id identity cleanly.
   * Keeps Discord and Google accounts explicitly scoped by provider:provider_user_id.
   */
  getAuthIdentity(user: User): AuthIdentityInfo {
    const intended = getIntendedProvider();
    const metaProvider =
      user.app_metadata?.provider === 'discord' || user.app_metadata?.provider === 'google'
        ? user.app_metadata.provider
        : null;

    const identities = Array.isArray(user.identities) ? user.identities : [];
    const preferredProvider: OAuthProvider =
      intended && identities.some((id) => id.provider === intended)
        ? intended
        : metaProvider ??
          (identities[0]?.provider === 'discord' ? 'discord' : 'google');

    const matchedIdentity =
      identities.find((id) => id.provider === preferredProvider) ?? identities[0];

    const providerUserId =
      matchedIdentity?.id ??
      (typeof user.user_metadata?.provider_id === 'string'
        ? user.user_metadata.provider_id
        : typeof user.user_metadata?.sub === 'string'
          ? user.user_metadata.sub
          : user.id);

    return {
      provider: preferredProvider,
      providerUserId,
      identityKey: `${preferredProvider}:${providerUserId}`,
    };
  },

  async signInWithOAuth(provider: OAuthProvider): Promise<void> {
    const endTimer = apiLogger.startTimer('Auth', `signInWithOAuth:${provider}`);
    const supabase = getSupabaseClient();

    setIntendedProvider(provider);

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
      setIntendedProvider(null);
      apiLogger.error('Auth', `OAuth sign-in failed for ${provider}`, error);
      throw new Error(error.message || `Could not sign in with ${provider}.`);
    }

    apiLogger.info('Auth', `OAuth redirect initiated for ${provider}`, {
      hasUrl: Boolean(data?.url),
      redirectTo: window.location.origin,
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
        setIntendedProvider(null);
        const readableMessage =
          urlErrorDesc ||
          (urlError === 'access_denied'
            ? 'Sign-in was cancelled before authorization completed.'
            : `Sign-in failed (${urlError}).`);

        apiLogger.warn('Auth', 'OAuth callback returned an error in URL', {
          errorCode: urlError ?? 'unknown',
        });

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

        return {
          session: null,
          oauthError: readableMessage,
        };
      }

      if (
        rawHash.includes('access_token=') &&
        rawHash.includes('refresh_token=')
      ) {
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');

        if (accessToken && refreshToken) {
          const {data: existingData, error: existingErr} =
            await supabase.auth.getSession();

          if (existingErr) {
            apiLogger.error(
              'Auth',
              'Failed checking active session before hash hydration',
              existingErr,
            );
          }

          if (existingData.session) {
            apiLogger.info(
              'Auth',
              'Session already active; cleaning OAuth hash from URL',
              {userId: existingData.session.user.id},
            );
            window.history.replaceState(
              null,
              '',
              window.location.pathname + window.location.search,
            );
            return {session: existingData.session, oauthError: null};
          }

          apiLogger.info(
            'Auth',
            'Hydrating Supabase session from OAuth URL hash tokens',
          );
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
            setIntendedProvider(null);
            apiLogger.error('Auth', 'setSession from OAuth hash failed', error);
            return {
              session: null,
              oauthError:
                error.message ||
                'Could not complete sign-in from OAuth redirect.',
            };
          }

          apiLogger.info('Auth', 'Session established from URL hash', {
            hasSession: Boolean(data.session),
            userId: data.session?.user?.id ?? null,
          });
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

        apiLogger.info(
          'Auth',
          'Exchanging PKCE authorization code for Supabase session',
        );
        const {data, error} =
          await supabase.auth.exchangeCodeForSession(pkceCode);

        window.history.replaceState(null, '', cleanedUrl);

        if (error) {
          setIntendedProvider(null);
          apiLogger.error('Auth', 'PKCE exchangeCodeForSession failed', error);
          return {
            session: null,
            oauthError:
              error.message || 'Could not verify OAuth authorization code.',
          };
        }

        apiLogger.info('Auth', 'Session established via PKCE code exchange', {
          hasSession: Boolean(data.session),
          userId: data.session?.user?.id ?? null,
        });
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
    setIntendedProvider(null);
    const {error} = await supabase.auth.signOut();

    if (error) {
      apiLogger.error('Auth', 'Sign out failed', error);
      throw new Error(error.message || 'Could not sign out.');
    }

    apiLogger.info('Auth', 'User signed out successfully.');
    endTimer();
  },

  async getSession(): Promise<Session | null> {
    const endTimer = apiLogger.startTimer('Auth', 'getSession');
    const supabase = getSupabaseClient();
    const {data, error} = await supabase.auth.getSession();

    if (error) {
      apiLogger.error('Auth', 'Failed to retrieve auth session', error);
      throw new Error(error.message);
    }

    apiLogger.info('Auth', 'Session retrieved', {
      hasSession: Boolean(data.session),
      userId: data.session?.user?.id ?? null,
    });
    endTimer();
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
    const userId = user.id;
    const identity = this.getAuthIdentity(user);
    const endTimer = apiLogger.startTimer('Profiles', 'getProfile', {
      userId,
      identityKey: identity.identityKey,
    });
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      apiLogger.error('Profiles', 'Failed to fetch profile', error, {userId});
      throw new Error(error.message || 'Could not load your profile.');
    }

    const profile = data as Profile | null;

    // Enforce strict provider separation check if profile belongs to a different provider identity
    if (
      profile &&
      profile.auth_provider &&
      profile.provider_user_id &&
      (profile.auth_provider !== identity.provider ||
        profile.provider_user_id !== identity.providerUserId)
    ) {
      apiLogger.warn(
        'Auth',
        'Detected Supabase email auto-link across different OAuth providers',
        {
          existingProvider: profile.auth_provider,
          incomingProvider: identity.provider,
        },
      );
    }

    if (profile && !profile.avatar_url) {
      const oauthAvatar = extractUserAvatar(user);
      if (oauthAvatar) {
        const {data: synced} = await supabase
          .from('profiles')
          .update({avatar_url: oauthAvatar})
          .eq('id', userId)
          .select('*')
          .maybeSingle();
        if (synced) {
          endTimer();
          return synced as Profile;
        }
      }
    }

    apiLogger.info('Profiles', 'Fetched user profile', {
      userId,
      found: Boolean(profile),
      hasUsername: Boolean(profile?.username),
      provider: identity.provider,
    });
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

    apiLogger.info('Profiles', 'Fetched public profile', {
      username: clean,
      found: Boolean(data),
    });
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
    });
  },

  async upsertProfile(
    user: User,
    input: {
      username: string;
      bio?: string | null;
      bannerUrl?: string | null;
      youtubeUrl?: string | null;
      tiktokUrl?: string | null;
      discordHandle?: string | null;
    },
  ): Promise<Profile> {
    const validated = profileUpdateSchema.parse({
      username: input.username,
      bio: input.bio ?? '',
      youtubeUrl: input.youtubeUrl ?? '',
      tiktokUrl: input.tiktokUrl ?? '',
      discordHandle: input.discordHandle ?? '',
    });

    const identity = this.getAuthIdentity(user);
    const endTimer = apiLogger.startTimer('Profiles', 'upsertProfile', {
      userId: user.id,
      username: validated.username,
      provider: identity.provider,
    });
    const supabase = getSupabaseClient();

    // Case-insensitive uniqueness check before upserting
    const {data: collision, error: collisionErr} = await supabase
      .from('profiles')
      .select('id, username')
      .ilike('username', validated.username)
      .neq('id', user.id)
      .maybeSingle();

    if (collisionErr) {
      apiLogger.warn('Profiles', 'Case-insensitive handle pre-check failed', {
        message: collisionErr.message,
      });
    } else if (collision) {
      throw new Error(
        `Handle "@${validated.username}" is already taken (handles are case-insensitive).`,
      );
    }

    const avatarUrl = extractUserAvatar(user);

    const basePayload: Record<string, unknown> = {
      id: user.id,
      username: validated.username,
      bio: validated.bio,
      avatar_url: avatarUrl,
    };

    const extendedPayload: Record<string, unknown> = {
      ...basePayload,
      auth_provider: identity.provider,
      provider_user_id: identity.providerUserId,
    };

    if (input.bannerUrl !== undefined) {
      extendedPayload.banner_url = input.bannerUrl;
      basePayload.banner_url = input.bannerUrl;
    }

    if (input.youtubeUrl !== undefined) {
      extendedPayload.youtube_url = validated.youtubeUrl;
    }

    if (input.tiktokUrl !== undefined) {
      extendedPayload.tiktok_url = validated.tiktokUrl;
    }

    if (input.discordHandle !== undefined) {
      extendedPayload.discord_handle = validated.discordHandle;
    }

    let {data, error} = await supabase
      .from('profiles')
      .upsert(extendedPayload, {onConflict: 'id'})
      .select('*')
      .single();

    // If newer optional columns aren't migrated yet, retry cleanly
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      const msg = error.message ?? '';
      if (
        msg.includes('youtube_url') ||
        msg.includes('tiktok_url') ||
        msg.includes('discord_handle') ||
        msg.includes('auth_provider') ||
        msg.includes('provider_user_id')
      ) {
        apiLogger.warn(
          'Profiles',
          'Optional profile columns not migrated yet; falling back to base profile fields',
        );
        const retry = await supabase
          .from('profiles')
          .upsert(basePayload, {onConflict: 'id'})
          .select('*')
          .single();
        data = retry.data;
        error = retry.error;
      }
    }

    if (error) {
      apiLogger.error('Profiles', 'Profile upsert failed', error, {
        code: error.code,
        userId: user.id,
      });

      if (error.code === '23505') {
        throw new Error(
          `Handle "@${validated.username}" is already taken. Try another one.`,
        );
      }

      if (
        (error.code === '42703' || error.code === 'PGRST204') &&
        input.bannerUrl !== undefined
      ) {
        throw new Error(
          'Your Supabase profiles table needs the banner_url column. Run supabase/schema_updates.sql in Supabase SQL Editor.',
        );
      }

      throw new Error(error.message || 'Could not save profile changes.');
    }

    apiLogger.info('Profiles', 'Profile saved successfully', {
      userId: user.id,
      username: (data as Profile).username,
    });
    endTimer();
    return data as Profile;
  },
};
