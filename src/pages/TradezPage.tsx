import type {User} from '@supabase/supabase-js';
import {RefreshCw, Search} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {SignInModal} from '../components/auth/SignInModal';
import {CreditsView} from '../components/layout/CreditsView';
import {
  DiscordSidebar,
  type FeedSortOrder,
} from '../components/layout/DiscordSidebar';
import {Navbar} from '../components/layout/Navbar';
import {ProfileView} from '../components/profile/ProfileView';
import {PublicProfileView} from '../components/profile/PublicProfileView';
import {SettingsView} from '../components/settings/SettingsView';
import {AudioTradezList} from '../components/tradez/AudioTradezList';
import {DropMediaModal} from '../components/tradez/DropMediaModal';
import {TradezTabs} from '../components/tradez/TradezTabs';
import {VideoSnippetsList} from '../components/tradez/VideoSnippetsList';
import {useAudioPlayer} from '../context/AudioPlayerContext';
import {useToast} from '../context/ToastContext';
import type {AppRoute} from '../lib/routing';
import {authService} from '../services/authService';
import {tradezService} from '../services/tradezService';
import type {
  AuthProviderType,
  MediaType,
  Profile,
  ReactionEmoji,
  TrackWithDetails,
} from '../types/database';

interface TradezPageProps {
  user: User | null;
  profile: Profile | null;
  route: AppRoute;
  authError?: string | null;
  onDismissAuthError?: () => void;
  onNavigate: (route: AppRoute) => void;
  onProfileUpdated: (profile: Profile) => void;
  onAccountDeleted: () => void;
  onSignOut: () => Promise<void>;
}

export function TradezPage({
  user,
  profile,
  route,
  authError,
  onDismissAuthError,
  onNavigate,
  onProfileUpdated,
  onAccountDeleted,
  onSignOut,
}: TradezPageProps) {
  const {showError, showSuccess} = useToast();
  const {setTrackOrder} = useAudioPlayer();

  const [activeMediaTab, setActiveMediaTab] = useState<MediaType>('audio');
  const [sortBy, setSortBy] = useState<FeedSortOrder>('newest');
  const [tracks, setTracks] = useState<TrackWithDetails[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [dropModalOpen, setDropModalOpen] = useState(false);

  const [desktopPanelOpen, setDesktopPanelOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [signInReason, setSignInReason] = useState<string | null>(null);

  const activeProvider: AuthProviderType | null = useMemo(
    () => (user ? authService.getAuthIdentity(user).provider : null),
    [user],
  );

  const openSignInModal = useCallback((reason?: string) => {
    setSignInReason(reason ?? null);
    setSignInModalOpen(true);
  }, []);

  useEffect(() => {
    if (authError && !user) {
      setSignInReason(null);
      setSignInModalOpen(true);
    }
  }, [authError, user]);

  useEffect(() => {
    if (!user && route.kind === 'profile') {
      setSignInReason('Sign in with Discord or Google to view and edit your profile.');
      setSignInModalOpen(true);
    }
  }, [user, route.kind]);

  const navigateToProfile = useCallback(
    (username: string) => {
      onNavigate({kind: 'public-profile', username});
    },
    [onNavigate],
  );

  const handleOpenDrop = useCallback(() => {
    if (!user) {
      openSignInModal('Sign in with Discord or Google to drop an audio or video demo.');
      return;
    }
    setDropModalOpen(true);
  }, [user, openSignInModal]);

  const handleOpenOwnProfile = useCallback(() => {
    if (!user) {
      openSignInModal('Sign in with Discord or Google to open your profile.');
      return;
    }
    onNavigate({kind: 'profile'});
  }, [user, onNavigate, openSignInModal]);

  const handleSelectChannel = useCallback(
    (channel: 'audio' | 'video' | 'profile' | 'settings' | 'credits') => {
      if (channel === 'audio') {
        setActiveMediaTab('audio');
        onNavigate({kind: 'tradez'});
      } else if (channel === 'video') {
        setActiveMediaTab('video');
        onNavigate({kind: 'tradez'});
      } else if (channel === 'profile') {
        handleOpenOwnProfile();
      } else if (channel === 'settings') {
        onNavigate({kind: 'settings'});
      } else if (channel === 'credits') {
        onNavigate({kind: 'credits'});
      }
    },
    [handleOpenOwnProfile, onNavigate],
  );

  const loadFeed = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoadingFeed(true);
      setFeedError(null);

      try {
        const data = await tradezService.fetchTracksFeed(
          user?.id ?? null,
          activeProvider,
        );
        setTracks(data);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to load Tradez feed.';
        setFeedError(msg);
        if (isManualRefresh) showError('Could not load Tradez', msg);
      } finally {
        setLoadingFeed(false);
        setRefreshing(false);
      }
    },
    [user?.id, activeProvider, showError],
  );

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  const counts = useMemo(() => {
    let audio = 0;
    let video = 0;
    let totalReactions = 0;
    const creators = new Set<string>();

    for (const item of tracks) {
      if (item.media_type === 'video') video += 1;
      else audio += 1;
      totalReactions += item.reactions.reduce((acc, r) => acc + r.count, 0);
      creators.add(`${item.user_id}:${item.provider ?? ''}`);
    }

    return {
      audio,
      video,
      totalReactions,
      creatorCount: creators.size,
    };
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tracks.filter((t) => {
      if (t.media_type !== activeMediaTab) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description?.toLowerCase().includes(q) ?? false) ||
        (t.profile?.username?.toLowerCase().includes(q) ?? false)
      );
    });

    if (sortBy === 'top') {
      return [...list].sort((a, b) => {
        const aTotal = a.reactions.reduce((acc, r) => acc + r.count, 0);
        const bTotal = b.reactions.reduce((acc, r) => acc + r.count, 0);
        if (bTotal !== aTotal) return bTotal - aTotal;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    }

    return list;
  }, [tracks, activeMediaTab, searchQuery, sortBy]);

  const ownTracks = useMemo(
    () =>
      user
        ? tracks.filter(
            (t) =>
              t.user_id === user.id &&
              (!t.provider || !activeProvider || t.provider === activeProvider),
          )
        : [],
    [tracks, user, activeProvider],
  );

  useEffect(() => {
    if (route.kind === 'profile') {
      setTrackOrder(ownTracks.map((t) => t.id));
    } else {
      setTrackOrder(filteredTracks.map((t) => t.id));
    }
  }, [route.kind, filteredTracks, ownTracks, setTrackOrder]);

  const handleToggleReaction = async (trackId: string, emoji: ReactionEmoji) => {
    if (!user || !activeProvider) {
      openSignInModal('Sign in with Discord or Google to react.');
      return;
    }

    const previousTracks = tracks;
    setTracks((prev) =>
      prev.map((t) =>
        t.id !== trackId
          ? t
          : {
              ...t,
              reactions: t.reactions.map((r) => {
                if (r.emoji !== emoji) return r;
                const next = !r.reactedByMe;
                return {
                  ...r,
                  reactedByMe: next,
                  count: Math.max(0, r.count + (next ? 1 : -1)),
                };
              }),
            },
      ),
    );

    try {
      await tradezService.toggleReaction(trackId, user.id, activeProvider, emoji);
    } catch (err) {
      setTracks(previousTracks);
      showError('Reaction failed', err);
    }
  };

  const handleAddComment = async (
    trackId: string,
    body: string,
    replyTarget?: {parentId: string; username: string} | null,
  ) => {
    if (!user || !profile || !activeProvider) {
      openSignInModal('Sign in with Discord or Google to comment.');
      return;
    }

    try {
      const created = await tradezService.addComment(
        trackId,
        user.id,
        activeProvider,
        body,
        replyTarget,
      );
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {
                ...t,
                comments: [
                  ...t.comments,
                  {
                    ...created,
                    profile: created.profile ?? {
                      id: profile.id,
                      provider: activeProvider,
                      username: profile.username,
                      avatar_url: profile.avatar_url,
                    },
                  },
                ],
              }
            : t,
        ),
      );
    } catch (err) {
      showError('Could not post comment', err);
      throw err;
    }
  };

  const handleDeleteComment = async (trackId: string, commentId: string) => {
    if (!user || !activeProvider) return;
    const previousTracks = tracks;
    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId
          ? {...t, comments: t.comments.filter((c) => c.id !== commentId)}
          : t,
      ),
    );

    try {
      await tradezService.deleteComment(commentId, user.id, activeProvider);
      showSuccess('Comment deleted');
    } catch (err) {
      setTracks(previousTracks);
      showError('Could not delete comment', err);
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (!user || !activeProvider) return;
    const previousTracks = tracks;
    setTracks((prev) => prev.filter((t) => t.id !== trackId));

    try {
      await tradezService.deleteTrack(trackId, user.id, activeProvider);
      showSuccess('Demo removed');
    } catch (err) {
      setTracks(previousTracks);
      showError('Could not delete demo', err);
    }
  };

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100">
      <DiscordSidebar
        user={user}
        profile={profile}
        provider={activeProvider}
        route={route}
        activeMediaTab={activeMediaTab}
        sortBy={sortBy}
        audioCount={counts.audio}
        videoCount={counts.video}
        totalReactions={counts.totalReactions}
        creatorCount={counts.creatorCount}
        desktopPanelOpen={desktopPanelOpen}
        mobileDrawerOpen={mobileDrawerOpen}
        onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
        onSelectChannel={handleSelectChannel}
        onChangeSort={setSortBy}
        onOpenDrop={handleOpenDrop}
        onOpenSignIn={openSignInModal}
        onSignOut={onSignOut}
      />

      <div className="flex min-w-0 flex-1 flex-col pb-24 md:pb-12">
        <Navbar
          isSignedIn={Boolean(user)}
          route={route}
          activeMediaTab={activeMediaTab}
          desktopPanelOpen={desktopPanelOpen}
          onToggleDesktopPanel={() => setDesktopPanelOpen((prev) => !prev)}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          onNavigate={onNavigate}
          onOpenDrop={handleOpenDrop}
          onOpenProfile={handleOpenOwnProfile}
          onOpenSignIn={() => openSignInModal()}
        />

        <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-6 sm:px-6">
          {route.kind === 'public-profile' ? (
            <PublicProfileView
              username={route.username}
              currentUser={user}
              currentProfile={profile}
              currentProvider={activeProvider}
              onProfileUpdated={onProfileUpdated}
              onSignOut={user ? onSignOut : undefined}
              onNavigateToProfile={navigateToProfile}
              onBackHome={() => onNavigate({kind: 'tradez'})}
              onRequireSignIn={openSignInModal}
            />
          ) : route.kind === 'credits' ? (
            <CreditsView onNavigateToProfile={navigateToProfile} />
          ) : route.kind === 'settings' ? (
            <SettingsView
              user={user}
              profile={profile}
              provider={activeProvider}
              onAccountDeleted={onAccountDeleted}
              onOpenSignIn={openSignInModal}
            />
          ) : route.kind === 'profile' && user && profile ? (
            <ProfileView
              profile={profile}
              tracks={ownTracks}
              loadingTracks={loadingFeed}
              currentUser={user}
              currentProvider={activeProvider}
              isOwnProfile
              onProfileUpdated={onProfileUpdated}
              onSignOut={onSignOut}
              onToggleReaction={handleToggleReaction}
              onAddComment={handleAddComment}
              onDeleteComment={handleDeleteComment}
              onDeleteTrack={handleDeleteTrack}
              onNavigateToProfile={navigateToProfile}
              onRequireSignIn={openSignInModal}
            />
          ) : (
            <section aria-label="Tradez demo feed" className="min-w-0 space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
                    Tradez
                  </h1>
                  <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    All For The Love Of Zounds
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-60 sm:flex-initial">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search title or @handle..."
                      aria-label="Search title or handle"
                      className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => loadFeed(true)}
                    disabled={refreshing}
                    aria-label="Refresh feed"
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              <TradezTabs
                activeTab={activeMediaTab}
                audioCount={counts.audio}
                videoCount={counts.video}
                onChangeTab={setActiveMediaTab}
              />

              {activeMediaTab === 'audio' ? (
                <AudioTradezList
                  tracks={filteredTracks}
                  loading={loadingFeed}
                  error={feedError}
                  searchQuery={searchQuery}
                  currentUserId={user?.id ?? null}
                  currentProvider={activeProvider}
                  onRetry={() => void loadFeed(false)}
                  onOpenDrop={handleOpenDrop}
                  onToggleReaction={handleToggleReaction}
                  onAddComment={handleAddComment}
                  onDeleteComment={handleDeleteComment}
                  onDeleteTrack={handleDeleteTrack}
                  onNavigateToProfile={navigateToProfile}
                  onRequireSignIn={openSignInModal}
                />
              ) : (
                <VideoSnippetsList
                  tracks={filteredTracks}
                  loading={loadingFeed}
                  error={feedError}
                  searchQuery={searchQuery}
                  currentUserId={user?.id ?? null}
                  currentProvider={activeProvider}
                  onRetry={() => void loadFeed(false)}
                  onOpenDrop={handleOpenDrop}
                  onToggleReaction={handleToggleReaction}
                  onAddComment={handleAddComment}
                  onDeleteComment={handleDeleteComment}
                  onDeleteTrack={handleDeleteTrack}
                  onNavigateToProfile={navigateToProfile}
                  onRequireSignIn={openSignInModal}
                />
              )}
            </section>
          )}
        </main>
      </div>

      {user && activeProvider ? (
        <DropMediaModal
          isOpen={dropModalOpen}
          userId={user.id}
          provider={activeProvider}
          defaultMediaType={activeMediaTab}
          onClose={() => setDropModalOpen(false)}
          onTrackCreated={async (createdMediaType) => {
            setActiveMediaTab(createdMediaType);
            onNavigate({kind: 'tradez'});
            await loadFeed(true);
          }}
        />
      ) : null}

      <SignInModal
        isOpen={!user && signInModalOpen}
        reason={signInReason}
        authError={authError}
        onDismissAuthError={onDismissAuthError}
        onClose={() => setSignInModalOpen(false)}
      />
    </div>
  );
}
