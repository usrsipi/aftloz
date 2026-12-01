import type {Session} from '@supabase/supabase-js';
import {useCallback, useEffect, useRef, useState} from 'react';
import {MissingEnvScreen} from './components/MissingEnvScreen';
import {OnboardingModal} from './components/OnboardingModal';
import {AudioPlayerProvider} from './context/AudioPlayerContext';
import {ThemeProvider} from './context/ThemeContext';
import {ToastProvider, useToast} from './context/ToastContext';
import {buildPathForRoute, parsePathname, type AppRoute} from './lib/routing';
import {isSupabaseConfigured} from './lib/supabase';
import {TradezPage} from './pages/TradezPage';
import {authService} from './services/authService';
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
  const [loadingProfile, setLoadingProfile] = useState(false);

  const inFlightProfileRef = useRef<{
    userId: string;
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

  const loadUserProfile = useCallback(
    async (user: Session['user']) => {
      const userId = user.id;
      if (inFlightProfileRef.current?.userId === userId) {
        return inFlightProfileRef.current.promise;
      }

      const promise = (async () => {
        setLoadingProfile(true);
        try {
          const fetched = await authService.getProfile(user);
          setProfile(fetched);
        } catch (err) {
          showError('Profile load failed', err);
        } finally {
          setLoadingProfile(false);
          if (inFlightProfileRef.current?.userId === userId) {
            inFlightProfileRef.current = null;
          }
        }
      })();

      inFlightProfileRef.current = {userId, promise};
      return promise;
    },
    [showError],
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setInitializing(false);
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
          void loadUserProfile(nextSession.user);
        }
      } else if (event === 'SIGNED_OUT') {
        inFlightProfileRef.current = null;
        setSession(null);
        setProfile(null);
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
        if (activeSession?.user) {
          setAuthError(null);
          await loadUserProfile(activeSession.user);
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
    setSession(null);
    setProfile(null);
    navigate({kind: 'tradez'});
  };

  if (!isSupabaseConfigured) {
    return <MissingEnvScreen />;
  }

  if (initializing || (session?.user && loadingProfile)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 dark:bg-[#0B0D10]">
        <p className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          AFTLOZ
        </p>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Loading...
        </p>
      </div>
    );
  }

  if (session?.user && (!profile || !profile.username)) {
    return (
      <OnboardingModal
        user={session.user}
        onComplete={(saved) => setProfile(saved)}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <TradezPage
      user={session?.user ?? null}
      profile={profile}
      route={route}
      authError={authError}
      onDismissAuthError={() => setAuthError(null)}
      onNavigate={navigate}
      onProfileUpdated={(updated) => setProfile(updated)}
      onSignOut={handleSignOut}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AudioPlayerProvider>
          <AFTLOZShell />
        </AudioPlayerProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
