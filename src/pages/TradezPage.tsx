import type {User} from '@supabase/supabase-js';
import {
  FileAudio,
  FileVideo,
  Info,
  LogIn,
  LogOut,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {CreditsView} from '../components/CreditsView';
import {DropTrackModal} from '../components/DropTrackModal';
import {ProfileView} from '../components/ProfileView';
import {PublicProfileView} from '../components/PublicProfileView';
import {SignInModal} from '../components/SignInModal';
import {TapaPatternDivider} from '../components/TapaPatternDivider';
import {TrackCard} from '../components/TrackCard';
import {UserAvatar} from '../components/UserAvatar';
import {UPLOAD_COOLDOWN_CONFIG} from '../config/rateLimits';
import {useTheme} from '../context/ThemeContext';
import {useToast} from '../context/ToastContext';
import type {AppRoute} from '../lib/routing';
import {tradezService} from '../services/tradezService';
import type {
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
  onSignOut,
}: TradezPageProps) {
  const {theme, toggleTheme} = useTheme();
  const {showError, showSuccess} = useToast();

  const [activeMediaTab, setActiveMediaTab] = useState<MediaType>('audio');
  const [tracks, setTracks] = useState<TrackWithDetails[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [dropModalOpen, setDropModalOpen] = useState(false);

  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [signInReason, setSignInReason] = useState<string | null>(null);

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

  const activeNavTab =
    route.kind === 'profile' && user
      ? 'profile'
      : route.kind === 'credits'
        ? 'credits'
        : route.kind === 'public-profile'
          ? 'public-profile'
          : 'tradez';

  const navigateToProfile = useCallback(
    (username: string) => {
      onNavigate({kind: 'public-profile', username});
    },
    [onNavigate],
  );

  const handleOpenDrop = () => {
    if (!user) {
      openSignInModal('Sign in with Discord or Google to drop an audio or video demo.');
      return;
    }
    setDropModalOpen(true);
  };

  const handleOpenOwnProfile = () => {
    if (!user) {
      openSignInModal('Sign in with Discord or Google to open your profile.');
      return;
    }
    onNavigate({kind: 'profile'});
  };

  const loadFeed = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoadingFeed(true);
      }
      setFeedError(null);

      try {
        const data = await tradezService.fetchTracksFeed(user?.id ?? null);
        setTracks(data);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to load Tradez feed.';
        setFeedError(msg);
        if (isManualRefresh) {
          showError('Could not load Tradez', msg);
        }
      } finally {
        setLoadingFeed(false);
        setRefreshing(false);
      }
    },
    [user?.id, showError],
  );

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  const counts = useMemo(() => {
    let audio = 0;
    let video = 0;
    for (const item of tracks) {
      if (item.media_type === 'video') {
        video += 1;
      } else {
        audio += 1;
      }
    }
    return {audio, video};
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tracks.filter((t) => {
      if (t.media_type !== activeMediaTab) return false;
      if (!q) return true;
      const titleMatch = t.title.toLowerCase().includes(q);
      const descMatch = t.description?.toLowerCase().includes(q) ?? false;
      const userMatch = t.profile?.username?.toLowerCase().includes(q) ?? false;
      return titleMatch || descMatch || userMatch;
    });
  }, [tracks, activeMediaTab, searchQuery]);

  const ownTracks = useMemo(
    () => (user ? tracks.filter((t) => t.user_id === user.id) : []),
    [tracks, user],
  );

  const userStats = useMemo(() => {
    const totalReactions = ownTracks.reduce(
      (sum, t) => sum + t.reactions.reduce((rSum, r) => rSum + r.count, 0),
      0,
    );
    return {
      trackCount: ownTracks.length,
      reactionTotal: totalReactions,
    };
  }, [ownTracks]);

  const handleToggleReaction = async (trackId: string, emoji: ReactionEmoji) => {
    if (!user) {
      openSignInModal('Sign in with Discord or Google to react.');
      return;
    }

    const previousTracks = tracks;

    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        return {
          ...t,
          reactions: t.reactions.map((r) => {
            if (r.emoji !== emoji) return r;
            const nextReacted = !r.reactedByMe;
            return {
              ...r,
              reactedByMe: nextReacted,
              count: Math.max(0, r.count + (nextReacted ? 1 : -1)),
            };
          }),
        };
      }),
    );

    try {
      await tradezService.toggleReaction(trackId, user.id, emoji);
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
    if (!user || !profile) {
      openSignInModal('Sign in with Discord or Google to comment.');
      return;
    }

    try {
      const created = await tradezService.addComment(
        trackId,
        user.id,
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
    if (!user) return;
    const previousTracks = tracks;
    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId
          ? {...t, comments: t.comments.filter((c) => c.id !== commentId)}
          : t,
      ),
    );

    try {
      await tradezService.deleteComment(commentId, user.id);
      showSuccess('Comment deleted');
    } catch (err) {
      setTracks(previousTracks);
      showError('Could not delete comment', err);
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (!user) return;
    const previousTracks = tracks;
    setTracks((prev) => prev.filter((t) => t.id !== trackId));

    try {
      await tradezService.deleteTrack(trackId, user.id);
      showSuccess('Demo removed');
    } catch (err) {
      setTracks(previousTracks);
      showError('Could not delete demo', err);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 pb-24 text-zinc-900 md:pb-12 dark:bg-[#0B0D10] dark:text-zinc-100">
      {/* Top Bar: Clean 3-Zone Contract */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-zinc-50/90 backdrop-blur-md dark:border-zinc-800/90 dark:bg-[#0B0D10]/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:gap-6 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez'})}
            className="font-display text-xl font-extrabold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            AFTLOZ
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 md:flex"
          >
            <button
              type="button"
              onClick={() => onNavigate({kind: 'tradez'})}
              className={`min-h-[44px] border-b-2 px-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeNavTab === 'tradez'
                  ? 'border-teal-500 text-zinc-900 dark:text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              Tradez
            </button>

            <button
              type="button"
              onClick={handleOpenOwnProfile}
              className={`min-h-[44px] border-b-2 px-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeNavTab === 'profile'
                  ? 'border-teal-500 text-zinc-900 dark:text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              Profile
            </button>

            <button
              type="button"
              onClick={() => onNavigate({kind: 'credits'})}
              className={`min-h-[44px] border-b-2 px-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeNavTab === 'credits'
                  ? 'border-amber-500 text-zinc-900 dark:text-white'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              Credits
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleOpenDrop}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400 active:scale-[0.98] whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Drop a Demo</span>
              </button>
            ) : (
              <>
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
                  onClick={() => openSignInModal()}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400 active:scale-[0.98] whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>Sign In</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        {route.kind === 'public-profile' ? (
          <PublicProfileView
            username={route.username}
            currentUser={user}
            currentProfile={profile}
            onProfileUpdated={onProfileUpdated}
            onSignOut={user ? onSignOut : undefined}
            onNavigateToProfile={navigateToProfile}
            onBackHome={() => onNavigate({kind: 'tradez'})}
            onRequireSignIn={openSignInModal}
          />
        ) : activeNavTab === 'credits' ? (
          <CreditsView onNavigateToProfile={navigateToProfile} />
        ) : activeNavTab === 'profile' && user && profile ? (
          <ProfileView
            profile={profile}
            tracks={ownTracks}
            loadingTracks={loadingFeed}
            currentUser={user}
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
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left Feed Column */}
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
                  <div className="relative flex-1 sm:w-56 sm:flex-initial">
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
                      className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#14181F] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => loadFeed(true)}
                    disabled={refreshing}
                    aria-label="Refresh feed"
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:border-zinc-800 dark:bg-[#14181F] dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </div>

              {/* Subcategory Switcher: Audio Demo Trades vs Video Demo Snippets */}
              <div
                role="tablist"
                aria-label="Tradez categories"
                className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-zinc-800 dark:bg-[#14181F]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMediaTab === 'audio'}
                  onClick={() => setActiveMediaTab('audio')}
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
                    activeMediaTab === 'audio'
                      ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#1E2530] dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <FileAudio className="h-4 w-4 shrink-0 text-teal-500" aria-hidden="true" />
                  <span className="truncate">Audio Demo Trades</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-70">
                    ({counts.audio})
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMediaTab === 'video'}
                  onClick={() => setActiveMediaTab('video')}
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
                    activeMediaTab === 'video'
                      ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#1E2530] dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <FileVideo className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                  <span className="truncate">Video Demo Snippets</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-70">
                    ({counts.video})
                  </span>
                </button>
              </div>

              {loadingFeed ? (
                <div className="space-y-4" aria-label="Loading demos">
                  {[1, 2, 3].map((item) => (
                    <div
                      key={item}
                      className="animate-pulse rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#14181F]"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-zinc-200 dark:bg-zinc-800" />
                        <div className="h-3.5 w-36 rounded bg-zinc-200 dark:bg-zinc-800" />
                      </div>
                      <div className="mt-4 h-5 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="mt-4 h-16 rounded-xl bg-zinc-100 dark:bg-[#0E1116]" />
                    </div>
                  ))}
                </div>
              ) : feedError ? (
                <div className="rounded-2xl border border-rose-500/30 bg-white p-6 text-center dark:bg-[#14181F]">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Could not load Tradez
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {feedError}
                  </p>
                  <button
                    type="button"
                    onClick={() => loadFeed(false)}
                    className="mt-4 min-h-[44px] rounded-xl bg-teal-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400"
                  >
                    Try Again
                  </button>
                </div>
              ) : filteredTracks.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-[#14181F]">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-600 dark:text-teal-400">
                    {activeMediaTab === 'video' ? (
                      <FileVideo className="h-6 w-6" />
                    ) : (
                      <Radio className="h-6 w-6" />
                    )}
                  </div>
                  <h2 className="mt-4 font-display text-lg font-bold text-zinc-900 dark:text-white">
                    {searchQuery.trim()
                      ? 'No matches'
                      : activeMediaTab === 'video'
                        ? 'No video snippets yet'
                        : 'No audio demos yet'}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {searchQuery.trim()
                      ? 'Clear your search to see everything.'
                      : 'Be the first to drop one.'}
                  </p>
                  {!searchQuery.trim() ? (
                    <button
                      type="button"
                      onClick={handleOpenDrop}
                      className="mt-5 min-h-[44px] rounded-xl bg-teal-500 px-5 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400"
                    >
                      {activeMediaTab === 'video'
                        ? 'Drop a Video Snippet'
                        : 'Drop an Audio Demo'}
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredTracks.map((track) => (
                    <TrackCard
                      key={track.id}
                      track={track}
                      currentUserId={user?.id ?? null}
                      onToggleReaction={handleToggleReaction}
                      onAddComment={handleAddComment}
                      onDeleteComment={handleDeleteComment}
                      onDeleteTrack={handleDeleteTrack}
                      onNavigateToProfile={navigateToProfile}
                      onRequireSignIn={openSignInModal}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Right Desktop Sidebar */}
            <aside className="hidden lg:block">
              <div className="sticky top-20 space-y-5">
                {user && profile ? (
                  <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#14181F]">
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        username={profile.username}
                        avatarUrl={profile.avatar_url}
                        size="md"
                        className="h-11 w-11"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-base font-bold text-zinc-900 dark:text-white">
                          @{profile.username ?? 'member'}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          {userStats.trackCount} drops · {userStats.reactionTotal} reactions
                        </p>
                      </div>
                    </div>

                    {profile.bio ? (
                      <p className="mt-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                        {profile.bio}
                      </p>
                    ) : null}

                    <TapaPatternDivider className="my-4" />

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={handleOpenOwnProfile}
                        className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        <span>My Profile &amp; Links</span>
                        <UserIcon className="h-4 w-4 text-zinc-400" />
                      </button>

                      <button
                        type="button"
                        onClick={toggleTheme}
                        className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                        {theme === 'dark' ? (
                          <Sun className="h-4 w-4 text-amber-400" />
                        ) : (
                          <Moon className="h-4 w-4 text-teal-600" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={onSignOut}
                        className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-500/10 dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-rose-400 dark:hover:bg-rose-500/10"
                      >
                        <span>Sign Out</span>
                        <LogOut className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#14181F]">
                    <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                      Join AFTLOZ
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Sign in with Discord or Google to drop tracks, react, and comment.
                    </p>

                    <TapaPatternDivider className="my-4" />

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => openSignInModal()}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400"
                      >
                        <LogIn className="h-4 w-4" />
                        <span>Sign In</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleOpenDrop}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        <Plus className="h-4 w-4 text-teal-500" />
                        <span>Drop a Demo</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#14181F]">
                  <h2 className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                    Drop Rules
                  </h2>
                  <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    <li>Audio: .mp3, .m4a, .aac, .ogg, .wav</li>
                    <li>Video: .mp4, .mov, .webm, .m4v</li>
                    <li>Max size: 35 MB</li>
                    <li>
                      Wait {UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES}m between drops (
                      {UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_PER_WINDOW}/hr max)
                    </li>
                  </ul>
                  <button
                    type="button"
                    onClick={() => onNavigate({kind: 'credits'})}
                    className="mt-3.5 flex min-h-[40px] w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <span>Site Limits &amp; Credits</span>
                    <Info className="h-3.5 w-3.5 text-teal-500" />
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 backdrop-blur-md md:hidden dark:border-zinc-800 dark:bg-[#0B0D10]/95"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez'})}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              activeNavTab === 'tradez'
                ? 'text-teal-600 dark:text-teal-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Radio className="h-5 w-5" aria-hidden="true" />
            <span>Tradez</span>
          </button>

          <button
            type="button"
            onClick={handleOpenDrop}
            className="flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            <span>Drop</span>
          </button>

          <button
            type="button"
            onClick={handleOpenOwnProfile}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              activeNavTab === 'profile'
                ? 'text-teal-600 dark:text-teal-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <UserIcon className="h-5 w-5" aria-hidden="true" />
            <span>Profile</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'credits'})}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              activeNavTab === 'credits'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Sparkles className="h-5 w-5" aria-hidden="true" />
            <span>Credits</span>
          </button>
        </div>
      </nav>

      {user ? (
        <DropTrackModal
          isOpen={dropModalOpen}
          userId={user.id}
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
