import {
  ArrowLeftRight,
  ArrowRight,
  Disc3,
  Film,
  Music2,
  Pause,
  Play,
  ShieldCheck,
  ThumbsUp,
  Trophy,
  Users,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {useAudioPlayer, type ActiveTrackMeta} from '../../context/AudioPlayerContext';
import {optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {
  cleanDisplayTitle,
  formatAudioTime,
  formatRelativeTime,
  isInternalTestLabel,
} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import type {AppRoute} from '../../lib/routing';
import {isSafeHttpUrl} from '../../lib/validation';
import {communityService} from '../../services/communityService';
import {tradeService} from '../../services/tradeService';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CrewLeaderboardEntry,
  type MemberProfile,
  type Profile,
  type TrackWithDetails,
  type TradeRoomWithDetails,
} from '../../types/database';
import {LobbyChatPanel} from '../community/LobbyChatPanel';
import {EqualizerBars} from '../layout/MotionPrimitives';
import {LeaderboardSkeleton} from '../layout/SkeletonLoaders';
import {UserAvatar} from '../layout/UserAvatar';
import {OgSpotsBanner} from '../og/OgSpotsBanner';
import {KofiGoalCard} from '../support/KofiGoalCard';

interface HomeViewProps {
  isSignedIn: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  tracks: TrackWithDetails[];
  members: MemberProfile[];
  loadingTracks?: boolean;
  loadingMembers?: boolean;
  isTimedOut?: boolean;
  hideLobbyCard?: boolean;
  onNavigate: (route: AppRoute) => void;
  onOpenSignIn: (reason?: string) => void;
  onJumpToTrack: (trackId: string) => void;
  onOpenTrade: (roomId: string) => void;
  onNavigateToProfile: (username: string) => void;
  onProfileUpdated?: (profile: Profile) => void;
}

function HomeTrendingCard({
  track,
  onJumpToTrack,
}: {
  track: TrackWithDetails;
  onJumpToTrack: (trackId: string) => void;
}) {
  const {
    activeTrackId,
    isPlaying,
    updateTrackMeta,
    requestPlay,
    togglePlayPause,
  } = useAudioPlayer();

  const authorName = getDisplayName(track.profile, 'Producer');
  const safeCover = isSafeHttpUrl(track.cover_url) ? track.cover_url! : null;
  const themeOpt = getCoverThemeOption(track.cover_theme);
  const likes = track.reactions.find((r) => r.emoji === 'like')?.count ?? 0;
  const genreLabel = track.genre?.trim();
  const showGenre = Boolean(genreLabel && genreLabel !== UNDETERMINED_GENRE);

  const optimizedAudioUrl = useMemo(
    () => (isSafeHttpUrl(track.audio_url) ? optimizeAudioStreamUrl(track.audio_url) : ''),
    [track.audio_url],
  );

  const meta = useMemo<ActiveTrackMeta>(
    () => ({
      id: track.id,
      title: track.title,
      author: authorName,
      mediaType: track.media_type,
      audioUrl: optimizedAudioUrl,
      coverUrl: safeCover,
      coverTheme: track.cover_theme ?? themeOpt.id,
      durationSeconds: track.duration_seconds,
    }),
    [
      track.id,
      track.title,
      track.media_type,
      track.cover_theme,
      track.duration_seconds,
      authorName,
      optimizedAudioUrl,
      safeCover,
      themeOpt.id,
    ],
  );

  useEffect(() => {
    if (!optimizedAudioUrl) return;
    updateTrackMeta(track.id, meta);
  }, [track.id, optimizedAudioUrl, meta, updateTrackMeta]);

  const isActive = activeTrackId === track.id;
  const isPlayingHere = isActive && isPlaying;

  const handleTogglePlay = () => {
    if (!optimizedAudioUrl) return;
    if (isActive) {
      togglePlayPause();
    } else {
      requestPlay(track.id, meta);
    }
  };

  return (
    <div
      className={`group flex flex-col overflow-hidden rounded-2xl border p-3 transition-colors duration-200 ${
        isActive
          ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
          : 'border-zinc-200/75 bg-white hover:border-zinc-300 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)] dark:hover:border-white/[0.12]'
      }`}
    >
      {/* Restrained Dark-Studio Vinyl / Album Cover */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-black/10 bg-[#09090b] dark:border-white/[0.06]">
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          aria-label={isPlayingHere ? `Pause ${track.title}` : `Play ${track.title}`}
          className="relative h-full w-full"
          style={
            safeCover
              ? undefined
              : {
                  background: themeOpt.gradient,
                }
          }
        >
          {safeCover ? (
            <img
              src={safeCover}
              alt=""
              width={320}
              height={240}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="relative flex h-full w-full items-center justify-center">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-20 w-20 rounded-full border border-white/[0.07] bg-black/30"
              />
              <Disc3
                className={`relative h-8 w-8 opacity-75 ${
                  isPlayingHere ? 'animate-spin' : ''
                }`}
                style={{color: themeOpt.accentText, animationDuration: '5s'}}
                aria-hidden="true"
              />
            </div>
          )}

          <span
            className={`absolute inset-0 flex items-center justify-center transition-opacity ${
              isPlayingHere
                ? 'bg-black/45 opacity-100'
                : isActive
                  ? 'bg-black/35 opacity-95'
                  : 'bg-black/35 opacity-0 group-hover:opacity-100'
            }`}
          >
            <span
              className={`flex h-10 w-10 items-center justify-center rounded-full shadow-md transition-transform group-hover:scale-105 ${
                isActive
                  ? 'aftloz-accent-bg'
                  : 'border border-white/20 bg-black/80 text-white'
              }`}
            >
              {isPlayingHere ? (
                <Pause className="h-4.5 w-4.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="ml-0.5 h-4.5 w-4.5 fill-current" aria-hidden="true" />
              )}
            </span>
          </span>
        </button>

        {likes > 0 ? (
          <span
            aria-label={`${likes} ${likes === 1 ? 'like' : 'likes'}`}
            className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-zinc-100"
          >
            <ThumbsUp className="h-2.5 w-2.5" aria-hidden="true" />
            <span>{likes}</span>
          </span>
        ) : null}

        {track.duration_seconds && track.duration_seconds > 0 && !isPlayingHere ? (
          <span className="pointer-events-none absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-zinc-100">
            {formatAudioTime(track.duration_seconds)}
          </span>
        ) : null}

        {isPlayingHere ? (
          <span className="pointer-events-none absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-md bg-black/80 px-2 py-1">
            <EqualizerBars playing />
            <span className="aftloz-accent-text font-mono text-[9px] font-bold uppercase tracking-wider">
              Playing
            </span>
          </span>
        ) : null}
      </div>

      {/* Track Title + Producer */}
      <button
        type="button"
        onClick={() => onJumpToTrack(track.id)}
        className="mt-3 flex min-w-0 flex-1 flex-col text-left"
      >
        <p
          className={`truncate text-sm font-bold tracking-tight transition-colors ${
            isActive
              ? 'text-[var(--aftloz-accent)]'
              : 'text-zinc-900 group-hover:text-[var(--aftloz-accent)] dark:text-white'
          }`}
        >
          {cleanDisplayTitle(track.title)}
        </p>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="truncate">{authorName}</span>
          {showGenre ? (
            <span className="shrink-0 text-[11px] text-zinc-600 dark:text-[#a1a1aa]">
              {genreLabel}
            </span>
          ) : null}
        </div>
      </button>
    </div>
  );
}

export function HomeView({
  isSignedIn,
  userId,
  provider,
  profile,
  tracks,
  members,
  loadingTracks = false,
  loadingMembers = false,
  isTimedOut = false,
  hideLobbyCard = false,
  onNavigate,
  onOpenSignIn,
  onJumpToTrack,
  onOpenTrade,
  onNavigateToProfile,
  onProfileUpdated,
}: HomeViewProps) {
  const {setTrackOrder} = useAudioPlayer();
  const [publicTrades, setPublicTrades] = useState<TradeRoomWithDetails[]>([]);
  const [crewLeaders, setCrewLeaders] = useState<CrewLeaderboardEntry[]>([]);
  const [loadingWidgets, setLoadingWidgets] = useState(true);

  const loadWidgets = useCallback(async () => {
    try {
      const [trades, crews] = await Promise.all([
        tradeService.fetchPublicDuels(6).catch(() => []),
        communityService.fetchCrewLeaderboard(5).catch(() => []),
      ]);
      setPublicTrades(trades);
      setCrewLeaders(crews);
    } finally {
      setLoadingWidgets(false);
    }
  }, []);

  useEffect(() => {
    void loadWidgets();
  }, [loadWidgets]);

  const dedupedTracks = useMemo(() => {
    const seen = new Set<string>();
    return tracks.filter((t) => {
      if (!t.id || seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }, [tracks]);

  const trendingDemos = useMemo(() => {
    const score = (t: TrackWithDetails) =>
      t.reactions.reduce((acc, r) => acc + r.count, 0) * 3 + t.comments.length * 2;
    return [...dedupedTracks]
      .filter((t) => t.media_type === 'audio' && !isInternalTestLabel(t.profile?.username))
      .sort((a, b) => score(b) - score(a))
      .slice(0, 8);
  }, [dedupedTracks]);

  useEffect(() => {
    setTrackOrder(trendingDemos.map((t) => t.id));
  }, [trendingDemos, setTrackOrder]);

  const recentVideos = useMemo(
    () =>
      dedupedTracks
        .filter((t) => t.media_type === 'video' && !isInternalTestLabel(t.profile?.username))
        .slice(0, 4),
    [dedupedTracks],
  );

  const visibleCrewLeaders = useMemo(
    () => crewLeaders.filter((c) => !isInternalTestLabel(c.crewName)),
    [crewLeaders],
  );

  const recentlyJoinedMembers = useMemo(() => {
    return [...members]
      .filter(
        (m) =>
          Boolean(m.username) &&
          !isInternalTestLabel(m.username) &&
          !isInternalTestLabel(m.display_name),
      )
      .sort(
        (a, b) =>
          new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
      )
      .slice(0, 5);
  }, [members]);

  // Only show secondary widgets when loading or populated — hide empty placeholders cleanly
  const showRecentVideos =
    (loadingTracks && recentVideos.length === 0) || recentVideos.length > 0;
  const showLiveTrades =
    (loadingWidgets && publicTrades.length === 0) || publicTrades.length > 0;
  const showTopCrews = loadingWidgets || visibleCrewLeaders.length > 0;
  const showNewMembers =
    (loadingMembers && recentlyJoinedMembers.length === 0) ||
    recentlyJoinedMembers.length > 0;

  const visibleWidgetsCount = [
    showRecentVideos,
    showLiveTrades,
    showTopCrews,
    showNewMembers,
  ].filter(Boolean).length;

  return (
    <section aria-label="AFTLOZ Live Home" className="mx-auto max-w-6xl space-y-6">
      <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2">
        <KofiGoalCard variant="compact" />
        <OgSpotsBanner
          isSignedIn={isSignedIn}
          userId={userId}
          provider={provider}
          profile={profile}
          onOpenSignIn={onOpenSignIn}
          onProfileUpdated={onProfileUpdated}
        />
      </div>

      {/* Trending Demos Showcase (Single elevation on canvas, no double-nested outer card) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            Trending Demos
          </h1>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez', mediaTab: 'all'})}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3.5 text-xs font-semibold text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:border-white/[0.14] dark:hover:text-white"
          >
            <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live Feed</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {loadingTracks && trendingDemos.length === 0 ? (
          <div
            aria-busy="true"
            aria-label="Loading trending demos"
            className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            {Array.from({length: 4}).map((_, idx) => (
              <div
                key={idx}
                className="aftloz-shimmer rounded-2xl border border-zinc-200/75 bg-white p-3 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]"
              >
                <div className="aspect-[4/3] w-full rounded-xl bg-zinc-200/70 dark:bg-white/[0.05]" />
                <div className="mt-3 space-y-1">
                  <div className="h-5 w-3/4 rounded bg-zinc-200/80 dark:bg-white/[0.07]" />
                  <div className="h-4 w-1/2 rounded bg-zinc-200/60 dark:bg-white/[0.04]" />
                </div>
              </div>
            ))}
          </div>
        ) : trendingDemos.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200/75 bg-white p-8 text-center dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]">
            <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
              No demos dropped yet.
            </p>
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {trendingDemos.map((track) => (
              <HomeTrendingCard
                key={track.id}
                track={track}
                onJumpToTrack={onJumpToTrack}
              />
            ))}
          </div>
        )}
      </div>

      {/* Populated Activity Widgets + Lobby Chat */}
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        {visibleWidgetsCount > 0 ? (
          <div
            className={`grid gap-5 ${
              hideLobbyCard ? 'lg:col-span-12' : 'lg:col-span-7'
            } ${
              visibleWidgetsCount === 1
                ? 'grid-cols-1'
                : hideLobbyCard
                  ? 'sm:grid-cols-2 lg:grid-cols-3'
                  : 'sm:grid-cols-2'
            }`}
          >
            {showRecentVideos ? (
              <div className="flex flex-col rounded-2xl border border-zinc-200/75 bg-white p-5 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-200/70 pb-3 dark:border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <Film className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                    <h2 className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                      Recent Videos
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate({kind: 'tradez', mediaTab: 'video'})}
                    className="text-xs font-medium text-zinc-500 transition-colors hover:text-[var(--aftloz-accent)] dark:text-zinc-400"
                  >
                    Watch all
                  </button>
                </div>

                {loadingTracks && recentVideos.length === 0 ? (
                  <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.06]" aria-busy="true" aria-label="Loading video clips">
                    {Array.from({length: 4}).map((_, idx) => (
                      <div key={idx} className="flex items-center gap-2.5 py-2.5">
                        <div className="aftloz-shimmer h-4 w-full rounded bg-zinc-100 dark:bg-white/[0.03]" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.06]">
                    {recentVideos.map((vid) => (
                      <button
                        key={vid.id}
                        type="button"
                        onClick={() => onJumpToTrack(vid.id)}
                        className="group flex w-full items-center gap-2.5 py-2.5 text-left transition-colors"
                      >
                        <Film
                          className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-colors group-hover:text-[var(--aftloz-accent)]"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-zinc-800 transition-colors group-hover:text-[var(--aftloz-accent)] dark:text-zinc-100">
                          {cleanDisplayTitle(vid.title, 'Video Clip')}
                        </span>
                        <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {getDisplayName(vid.profile, 'Producer')}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {showLiveTrades ? (
              <div className="flex flex-col rounded-2xl border border-zinc-200/75 bg-white p-5 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-200/70 pb-3 dark:border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <ArrowLeftRight className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                    <h2 className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                      Live Trades
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate({kind: 'trades', initialSubTab: 'trades'})}
                    className="text-xs font-medium text-zinc-500 transition-colors hover:text-[var(--aftloz-accent)] dark:text-zinc-400"
                  >
                    View all
                  </button>
                </div>

                {loadingWidgets && publicTrades.length === 0 ? (
                  <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.06]" aria-busy="true" aria-label="Loading live trades">
                    {Array.from({length: 3}).map((_, idx) => (
                      <div key={idx} className="space-y-1.5 py-2.5">
                        <div className="aftloz-shimmer h-3.5 w-3/4 rounded bg-zinc-100 dark:bg-white/[0.03]" />
                        <div className="aftloz-shimmer h-3 w-1/2 rounded bg-zinc-100 dark:bg-white/[0.03]" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.06]">
                    {publicTrades.slice(0, 4).map((trade) => (
                      <button
                        key={trade.id}
                        type="button"
                        onClick={() => onOpenTrade(trade.id)}
                        className="group flex w-full items-center justify-between gap-2 py-2.5 text-left"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-zinc-800 transition-colors group-hover:text-[var(--aftloz-accent)] dark:text-zinc-100">
                            {getDisplayName(trade.ownerProfile)} ↔{' '}
                            {getDisplayName(trade.requesterProfile)}
                          </p>
                          <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {trade.targetTrack?.title ?? 'Track Swap'}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-medium text-zinc-500 transition-all group-hover:translate-x-0.5 group-hover:text-[var(--aftloz-accent)] dark:text-zinc-400">
                          Open →
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {showTopCrews ? (
              <div className="flex flex-col rounded-2xl border border-zinc-200/75 bg-white p-5 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-200/70 pb-3 dark:border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                    <h2 className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                      Top Crews
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate({kind: 'crews'})}
                    className="text-xs font-medium text-zinc-500 transition-colors hover:text-[var(--aftloz-accent)] dark:text-zinc-400"
                  >
                    All crews
                  </button>
                </div>

                {loadingWidgets ? (
                  <div className="mt-3">
                    <LeaderboardSkeleton />
                  </div>
                ) : (
                  <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.06]">
                    {visibleCrewLeaders.slice(0, 4).map((crew, idx) => (
                      <button
                        key={crew.crewId}
                        type="button"
                        onClick={() => onNavigate({kind: 'crews'})}
                        className="group flex w-full items-center gap-2.5 py-2.5 text-left"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold tabular-nums ${
                            idx === 0
                              ? 'text-[var(--aftloz-accent)]'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        {isSafeHttpUrl(crew.logoUrl) ? (
                          <img
                            src={crew.logoUrl!}
                            alt=""
                            width={24}
                            height={24}
                            loading="lazy"
                            decoding="async"
                            className="h-6 w-6 shrink-0 rounded-md object-cover"
                          />
                        ) : (
                          <ShieldCheck className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                        )}
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-zinc-800 transition-colors group-hover:text-[var(--aftloz-accent)] dark:text-zinc-100">
                          {crew.crewName}
                        </span>
                        <span className="font-mono text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                          {crew.points}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {showNewMembers ? (
              <div
                className={`flex flex-col rounded-2xl border border-zinc-200/75 bg-white p-5 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)] ${
                  visibleWidgetsCount === 3 ? 'sm:col-span-2 lg:col-span-2' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-zinc-200/70 pb-3 dark:border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                    <h2 className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                      New Members
                    </h2>
                  </div>
                  <span className="text-[11px] text-zinc-500 dark:text-[#a1a1aa]">
                    Recent
                  </span>
                </div>

                {loadingMembers && recentlyJoinedMembers.length === 0 ? (
                  <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.06]" aria-busy="true" aria-label="Loading new members">
                    {Array.from({length: 4}).map((_, idx) => (
                      <div key={idx} className="flex items-center gap-2.5 py-2.5">
                        <div className="aftloz-shimmer h-7 w-7 shrink-0 rounded-full bg-zinc-100 dark:bg-white/[0.03]" />
                        <div className="aftloz-shimmer h-4 flex-1 rounded bg-zinc-100 dark:bg-white/[0.03]" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.06]">
                    {recentlyJoinedMembers.slice(0, 4).map((member) => {
                      const isOwnerMember = member.is_owner === true;
                      return (
                        <button
                          key={`${member.id}:${member.provider ?? 'google'}`}
                          type="button"
                          onClick={() =>
                            member.username && onNavigateToProfile(member.username)
                          }
                          className="group flex w-full items-center gap-2.5 py-2.5 text-left"
                        >
                          <UserAvatar
                            username={member.username}
                            avatarUrl={member.avatar_url}
                            size="xs"
                            isOwner={isOwnerMember}
                          />
                          <span
                            className={`min-w-0 flex-1 truncate text-xs font-semibold transition-colors group-hover:text-[var(--aftloz-accent)] ${
                              isOwnerMember
                                ? 'aftloz-owner-rainbow font-extrabold'
                                : 'text-zinc-800 dark:text-zinc-100'
                            }`}
                          >
                            {getDisplayName(member)}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-[#a1a1aa]">
                            {formatRelativeTime(member.created_at)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Lobby Chat (suppressed when already open in the right rail) */}
        {!hideLobbyCard ? (
          <div className={visibleWidgetsCount > 0 ? 'lg:col-span-5' : 'lg:col-span-12'}>
            <LobbyChatPanel
              isSignedIn={isSignedIn}
              userId={userId}
              provider={provider}
              profile={profile}
              isTimedOut={isTimedOut}
              variant="card"
              onOpenSignIn={onOpenSignIn}
              onNavigateToProfile={onNavigateToProfile}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
