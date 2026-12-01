import type {Session} from '@supabase/supabase-js';
import {useCallback, useEffect, useState} from 'react';
import {MissingEnvScreen} from './components/MissingEnvScreen';
import {OnboardingModal} from './components/OnboardingModal';
import {AudioPlayerProvider} from './context/AudioPlayerContext';
import {ThemeProvider} from './context/ThemeContext';
import {ToastProvider, useToast} from './context/ToastContext';
import {isSupabaseConfigured} from './lib/supabase';
import {LandingPage} from './pages/LandingPage';
import {TradezPage} from './pages/TradezPage';
import {authService} from './services/authService';
import type {Profile} from './types/database';

function AFTLOZShell() {
  const {showError} = useToast();

  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const loadUserProfile = useCallback(
    async (userId: string) => {
      setLoadingProfile(true);
      try {
        const fetched = await authService.getProfile(userId);
        setProfile(fetched);
      } catch (err) {
        showError('Profile load failed', err);
      } finally {
        setLoadingProfile(false);
      }
    },
    [showError],
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setInitializing(false);
      return;
    }

    let mounted = true;

    const bootstrap = async () => {
      try {
        const currentSession = await authService.getSession();
        if (!mounted) return;
        setSession(currentSession);
        if (currentSession?.user) {
          await loadUserProfile(currentSession.user.id);
        }
      } catch (err) {
        if (mounted) {
          showError('Authentication check failed', err);
        }
      } finally {
        if (mounted) {
          setInitializing(false);
        }
      }
    };

    void bootstrap();

    const unsubscribe = authService.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        void loadUserProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [loadUserProfile, showError]);

  const handleSignOut = async () => {
    await authService.signOut();
    setSession(null);
    setProfile(null);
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
    return <LandingPage />;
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
