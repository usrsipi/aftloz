import type {Session} from '@supabase/supabase-js';
import {useCallback, useEffect, useRef, useState} from 'react';
import {OnboardingModal} from './components/auth/OnboardingModal';
import {SuspendedScreen} from './components/auth/SuspendedScreen';
import {BassLoaderScreen} from './components/layout/BassLoaderScreen';
import {MissingEnvScreen} from './components/layout/MissingEnvScreen';
import {OfflineIndicator} from './components/pwa/OfflineIndicator';
import {AudioPlayerProvider} from './context/AudioPlayerContext';
import {SavedTracksProvider} from './context/SavedTracksContext';
import {ThemeProvider} from './context/ThemeContext';
import {ToastProvider, useToast} from './context/ToastContext';
import {buildPathForRoute, parsePathname, type AppRoute} from './lib/routing';
import {isSupabaseConfigured} from './lib/supabase';
import {TradezPage} from './pages/TradezPage';
import {authService, isProfileSuspended} from './services/authService';
import {klipyAnalytics} from './services/klipyService';
import type {Profile} from './types/database';

function AFTLOZShell() {
  const {showError} = useToast();

  const [route, setRoute] = useState<AppRoute>(() =>
    parsePathname(window.location.pathname),
  );
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [sessionReady, setSessionReady] = useState(!isSupabaseConfigured);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [resolvedProfileKey, setResolvedProfileKey] = useState<string | null>(null);

  const hasBootedOnceRef = useRef(false);
  const loadedIdentityKeyRef = useRef<string | null>(null);
  const recordedStreakKeyRef = useRef<string | null>(null);
  const inFlightProfileRef = useRef<{
    identityKey: string;
    promise: Promise<void>;
  } | null>(null);

  const navigate = useCallback((nextRoute: AppRoute) => {
    const nextPath = buildPathForRoute(nextRoute);
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    setRoute(nextRoute);
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parsePathname(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    klipyAnalytics.initKlipy(session?.user?.id ?? null);
  }, [session?.user?.id]);

  useEffect(() => {
    const viewName =
      route.kind === 'public-profile'
        ? `profile:${route.username}`
        : route.kind === 'tradez'
          ? `feed:${route.mediaTab ?? 'all'}`
          : route.kind === 'trades'
            ? `trades:${route.initialSubTab ?? 'trades'}`
            : route.kind;
    klipyAnalytics.trackPageView(viewName);
  }, [route]);

  useEffect(() => {
    if (route.kind === 'profile' && profile?.username) {
      const targetRoute: AppRoute = {
        kind: 'public-profile',
        username: profile.username,
      };
      const targetPath = buildPathForRoute(targetRoute);
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
      setRoute(targetRoute);
    }
  }, [route.kind, profile?.username]);

  const loadUserProfile = useCallback(
    async (activeSession: Session, options?: {silent?: boolean}) => {
      const user = activeSession.user;
      const identity = authService.getAuthIdentity(user);
      const cacheKey = `${user.id}:${identity.provider}`;
      const isSilent =
        Boolean(options?.silent) ||
        (hasBootedOnceRef.current && loadedIdentityKeyRef.current === cacheKey);

      if (inFlightProfileRef.current?.identityKey === cacheKey) {
        return inFlightProfileRef.current.promise;
      }

      const promise = (async () => {
        if (!isSilent) {
          setLoadingProfile(true);
        }
        try {
          let fetched = await authService.getProfile(user);
          if (identity.provider === 'discord' && activeSession.provider_token) {
            const syncRes = await authService.syncProfileFromDiscord(
              user,
              activeSession,
              {
                force: false,
                currentProfile: fetched,
              },
            );
            if (syncRes.profile) {
              fetched = syncRes.profile;
            }
          }

          if (fetched && recordedStreakKeyRef.current !== cacheKey) {
            recordedStreakKeyRef.current = cacheKey;
            void authService
              .recordDailyVisitStreak(identity.provider)
              .then((streakDays) => {
                if (streakDays > 0) {
                  setProfile((prev) =>
                    prev && prev.id === fetched?.id && prev.provider === fetched?.provider
                      ? {...prev, streak_days: streakDays}
                      : prev,
                  );
                }
              })
              .catch(() => undefined);
          }

          loadedIdentityKeyRef.current = cacheKey;
          setProfile(fetched);
          setResolvedProfileKey(cacheKey);
        } catch (err) {
          if (!isSilent) {
            showError('Profile load failed', err);
          }
        } finally {
          if (!isSilent) {
            setLoadingProfile(false);
          }
          if (inFlightProfileRef.current?.identityKey === cacheKey) {
            inFlightProfileRef.current = null;
          }
        }
      })();

      inFlightProfileRef.current = {identityKey: cacheKey, promise};
      return promise;
    },
    [showError],
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setInitializing(false);
      hasBootedOnceRef.current = true;
      return;
    }

    let mounted = true;

    const unsubscribe = authService.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED'
      ) {
        setAuthError(null);
        setSession(nextSession);
        if (nextSession?.user) {
          const identity = authService.getAuthIdentity(nextSession.user);
          const nextKey = `${nextSession.user.id}:${identity.provider}`;
          const sameIdentityAlreadyLoaded =
            hasBootedOnceRef.current && loadedIdentityKeyRef.current === nextKey;
          const isBackgroundRefresh =
            event === 'TOKEN_REFRESHED' ||
            event === 'USER_UPDATED' ||
            sameIdentityAlreadyLoaded;
          void loadUserProfile(nextSession, {silent: isBackgroundRefresh});
        }
      } else if (event === 'SIGNED_OUT') {
        inFlightProfileRef.current = null;
        loadedIdentityKeyRef.current = null;
        recordedStreakKeyRef.current = null;
        setSession(null);
        setProfile(null);
        setResolvedProfileKey(null);
        setRoute((curr) =>
          curr.kind === 'owner' || curr.kind === 'profile' || curr.kind === 'messages'
            ? {kind: 'home'}
            : curr,
        );
      } else if (event === 'INITIAL_SESSION' && nextSession?.user) {
        setSession(nextSession);
      }
    });

    const bootstrap = async () => {
      try {
        const callbackResult = await authService.handleOAuthCallbackFromUrl();
        if (!mounted) return;

        if (callbackResult.oauthError) {
          setAuthError(callbackResult.oauthError);
        }

        const activeSession =
          callbackResult.session ?? (await authService.getSession());
        if (!mounted) return;

        setSession(activeSession);
        setSessionReady(true);
        if (activeSession?.user) {
          setAuthError(null);
          await loadUserProfile(activeSession, {silent: false});
        }
      } catch (err) {
        if (mounted) {
          const msg =
            err instanceof Error ? err.message : 'Authentication check failed.';
          setAuthError(msg);
          showError('Authentication check failed', err);
        }
      } finally {
        if (mounted) {
          hasBootedOnceRef.current = true;
          setSessionReady(true);
          setInitializing(false);
        }
      }
    };

    void bootstrap();

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [loadUserProfile, showError]);

  const handleSignOut = async () => {
    await authService.signOut();
    inFlightProfileRef.current = null;
    loadedIdentityKeyRef.current = null;
    recordedStreakKeyRef.current = null;
    setSession(null);
    setProfile(null);
    setResolvedProfileKey(null);
    navigate({kind: 'home'});
  };

  const handleAccountDeleted = () => {
    inFlightProfileRef.current = null;
    loadedIdentityKeyRef.current = null;
    recordedStreakKeyRef.current = null;
    setSession(null);
    setProfile(null);
    setResolvedProfileKey(null);
    navigate({kind: 'home'});
  };

  if (!isSupabaseConfigured) {
    return <MissingEnvScreen />;
  }

  const isOAuthCallbackInUrl =
    typeof window !== 'undefined' &&
    (/[?&](code|error)=/.test(window.location.search) ||
      /#.*(access_token|error)=/.test(window.location.hash));

  const activeIdentityKey = session?.user
    ? `${session.user.id}:${authService.getAuthIdentity(session.user).provider}`
    : null;

  if (
    (!hasBootedOnceRef.current && isOAuthCallbackInUrl && initializing) ||
    (activeIdentityKey !== null &&
      (loadingProfile || resolvedProfileKey !== activeIdentityKey))
  ) {
    return <BassLoaderScreen />;
  }

  if (
    session?.user &&
    activeIdentityKey !== null &&
    resolvedProfileKey === activeIdentityKey &&
    !loadingProfile &&
    (!profile || !profile.username)
  ) {
    return (
      <OnboardingModal
        user={session.user}
        session={session}
        onComplete={(saved) => setProfile(saved)}
        onSignOut={handleSignOut}
      />
    );
  }

  if (session?.user && profile) {
    const suspension = isProfileSuspended(profile);
    if (suspension.suspended) {
      return (
        <SuspendedScreen
          profile={profile}
          until={suspension.until}
          reason={suspension.reason}
          onSignOut={handleSignOut}
        />
      );
    }
  }

  return (
    <TradezPage
      user={session?.user ?? null}
      session={session}
      sessionReady={sessionReady}
      profile={profile}
      route={route}
      authError={authError}
      onDismissAuthError={() => setAuthError(null)}
      onNavigate={navigate}
      onProfileUpdated={(updated) => setProfile(updated)}
      onAccountDeleted={handleAccountDeleted}
      onSignOut={handleSignOut}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <SavedTracksProvider>
          <AudioPlayerProvider>
            <OfflineIndicator />
            <AFTLOZShell />
          </AudioPlayerProvider>
        </SavedTracksProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
