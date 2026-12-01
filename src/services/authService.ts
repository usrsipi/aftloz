import type {AuthChangeEvent, Session, User} from '@supabase/supabase-js';
import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {profileUpdateSchema, usernameSchema} from '../lib/validation';
import type {Profile} from '../types/database';

export type OAuthProvider = 'discord' | 'google';

export interface OAuthCallbackResult {
  session: Session | null;
  oauthError: string | null;
}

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

export const authService = {
  async signInWithOAuth(provider: OAuthProvider): Promise<void> {
    const endTimer = apiLogger.startTimer('Auth', `signInWithOAuth:${provider}`);
    const supabase = getSupabaseClient();

    const {data, error} = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: window.location.origin,
      },
    });

    if (error) {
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
    const endTimer = apiLogger.startTimer('Profiles', 'getProfile', {userId});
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
    // Sync avatar_url from OAuth provider if profile exists without one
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
      hasAvatar: Boolean(profile?.avatar_url),
      hasBanner: Boolean(profile?.banner_url),
    });
    endTimer();
    return profile;
  },

  async saveOnboardingUsername(
    user: User,
    rawUsername: string,
  ): Promise<Profile> {
    const parsedUsername = usernameSchema.parse(rawUsername);
    return this.upsertProfile(user, {
      username: parsedUsername,
      bio: null,
    });
  },

  async upsertProfile(
    user: User,
    input: {
      username: string;
      bio?: string | null;
      bannerUrl?: string | null;
    },
  ): Promise<Profile> {
    const validated = profileUpdateSchema.parse({
      username: input.username,
      bio: input.bio ?? '',
    });

    const endTimer = apiLogger.startTimer('Profiles', 'upsertProfile', {
      userId: user.id,
      username: validated.username,
      updatingBanner: input.bannerUrl !== undefined,
    });
    const supabase = getSupabaseClient();

    const avatarUrl = extractUserAvatar(user);

    const payload: Record<string, unknown> = {
      id: user.id,
      username: validated.username,
      bio: validated.bio,
      avatar_url: avatarUrl,
    };

    if (input.bannerUrl !== undefined) {
      payload.banner_url = input.bannerUrl;
    }

    const {data, error} = await supabase
      .from('profiles')
      .upsert(payload, {onConflict: 'id'})
      .select('*')
      .single();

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
          'Your Supabase profiles table needs a banner_url text column. Run: ALTER TABLE profiles ADD COLUMN IF NOT EXISTS banner_url text;',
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
