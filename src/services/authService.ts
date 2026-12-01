import type {AuthChangeEvent, Session, User} from '@supabase/supabase-js';
import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {profileUpdateSchema, usernameSchema} from '../lib/validation';
import type {Profile} from '../types/database';

export type OAuthProvider = 'discord' | 'google';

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
      authenticated: Boolean(data.session?.user),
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
        userId: session?.user?.id ?? null,
      });
      callback(event, session);
    });

    return () => {
      subscription.unsubscribe();
    };
  },

  async getProfile(userId: string): Promise<Profile | null> {
    const endTimer = apiLogger.startTimer('Profiles', 'getProfile', {userId});
    const supabase = getSupabaseClient();

    const {data, error} = await supabase
      .from('profiles')
      .select('id, username, avatar_url, bio, created_at')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      apiLogger.error('Profiles', 'Failed to fetch profile', error, {userId});
      throw new Error(error.message || 'Could not load your profile.');
    }

    apiLogger.info('Profiles', 'Fetched user profile', {
      userId,
      found: Boolean(data),
      hasUsername: Boolean(data?.username),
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
    });
  },

  async upsertProfile(
    user: User,
    input: {username: string; bio?: string | null},
  ): Promise<Profile> {
    const validated = profileUpdateSchema.parse({
      username: input.username,
      bio: input.bio ?? '',
    });

    const endTimer = apiLogger.startTimer('Profiles', 'upsertProfile', {
      userId: user.id,
      username: validated.username,
    });
    const supabase = getSupabaseClient();

    const avatarUrl =
      typeof user.user_metadata?.avatar_url === 'string'
        ? user.user_metadata.avatar_url
        : typeof user.user_metadata?.picture === 'string'
          ? user.user_metadata.picture
          : null;

    const payload = {
      id: user.id,
      username: validated.username,
      bio: validated.bio,
      avatar_url: avatarUrl,
    };

    const {data, error} = await supabase
      .from('profiles')
      .upsert(payload, {onConflict: 'id'})
      .select('id, username, avatar_url, bio, created_at')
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
