import type {Session} from '@supabase/supabase-js';
import {LogIn, Moon, Sun} from 'lucide-react';
import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {CreditsView} from './components/CreditsView';
import {MissingEnvScreen} from './components/MissingEnvScreen';
import {OnboardingModal} from './components/OnboardingModal';
import {PublicProfileView} from './components/PublicProfileView';
import {AudioPlayerProvider} from './context/AudioPlayerContext';
import {ThemeProvider, useTheme} from './context/ThemeContext';
import {ToastProvider, useToast} from './context/ToastContext';
import {buildPathForRoute, parsePathname, type AppRoute} from './lib/routing';
import {isSupabaseConfigured} from './lib/supabase';
import {LandingPage} from './pages/LandingPage';
import {TradezPage} from './pages/TradezPage';
import {authService} from './services/authService';
import type {Profile} from './types/database';

function GuestShell({
  route,
  onNavigate,
  children,
}: {
  route: AppRoute;
  onNavigate: (next: AppRoute) => void;
  children: ReactNode;
}) {
  const {theme, toggleTheme} = useTheme();

  return (
    <div className="min-h-screen bg-zinc-50 pb-12 text-zinc-900 dark:bg-[#0B0D10] dark:text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-zinc-50/90 backdrop-blur-md dark:border-zinc-800/90 dark:bg-[#0B0D10]/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'home'})}
            className="font-display text-xl font-extrabold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            AFTLOZ
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate({kind: 'credits'})}
              className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
                route.kind === 'credits'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white'
              }`}
            >
              Credits
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#14181F] dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-teal-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate({kind: 'home'})}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400 whitespace-nowrap shrink-0 sm:text-sm"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">{children}</main>
    </div>
  );
}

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
    navigate({kind: 'home'});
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
          Loading your session...
        </p>
      </div>
    );
  }

  if (!session?.user) {
    if (route.kind === 'credits') {
      return (
        <GuestShell route={route} onNavigate={navigate}>
          <CreditsView
            onNavigateToProfile={(username) =>
              navigate({kind: 'public-profile', username})
            }
          />
        </GuestShell>
      );
    }

    if (route.kind === 'public-profile') {
      return (
        <GuestShell route={route} onNavigate={navigate}>
          <PublicProfileView
            username={route.username}
            currentUser={null}
            currentProfile={null}
            onNavigateToProfile={(username) =>
              navigate({kind: 'public-profile', username})
            }
            onBackHome={() => navigate({kind: 'home'})}
          />
        </GuestShell>
      );
    }

    return (
      <LandingPage
        authError={authError}
        onDismissAuthError={() => setAuthError(null)}
        onOpenCredits={() => navigate({kind: 'credits'})}
      />
    );
  }

  if (!profile || !profile.username) {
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
      user={session.user}
      profile={profile}
      route={route}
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
