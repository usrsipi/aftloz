import {
  ArrowLeftRight,
  ArrowRight,
  Disc3,
  Film,
  Flame,
  Music2,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Trophy,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {useAudioPlayer, type ActiveTrackMeta} from '../../context/AudioPlayerContext';
import {optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import type {AppRoute} from '../../lib/routing';
import {isSafeHttpUrl} from '../../lib/validation';
import {communityService} from '../../services/communityService';
import {tradeService} from '../../services/tradeService';
import type {
  AuthProviderType,
  CrewLeaderboardEntry,
  MemberProfile,
  Profile,
  TrackWithDetails,
  TradeRoomWithDetails,
} from '../../types/database';
import {LobbyChatPanel} from '../community/LobbyChatPanel';
import {EqualizerBars} from '../layout/MotionPrimitives';
import {LeaderboardSkeleton} from '../layout/SkeletonLoaders';
import {UserAvatar} from '../layout/UserAvatar';

interface HomeViewProps {
  isSignedIn: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  tracks: TrackWithDetails[];
  members: MemberProfile[];
  isTimedOut?: boolean;
  onNavigate: (route: AppRoute) => void;
  onOpenSignIn: (reason?: string) => void;
  onJumpToTrack: (trackId: string) => void;
  onOpenTrade: (roomId: string) => void;
  onNavigateToProfile: (username: string) => void;
}

function HomeTrendingCard({
  track,
  index,
  onJumpToTrack,
}: {
  track: TrackWithDetails;
  index: number;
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
    <motion.div
      initial={{opacity: 0, y: 10}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.24, delay: index * 0.04, ease: [0.22, 1, 0.36, 1]}}
      whileHover={{y: -3}}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border p-2.5 transition-all duration-200 ${
        isActive
          ? 'border-[var(--aftloz-accent)] bg-gradient-to-b from-amber-500/[0.14] via-[var(--aftloz-surface)] to-[var(--aftloz-surface)] shadow-[0_0_32px_-8px_rgba(245,158,11,0.55)] ring-1 ring-[#F59E0B]/40'
          : 'border-zinc-200/80 bg-zinc-50/85 hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]/85 dark:hover:border-white/[0.16]'
      }`}
    >
      {isActive ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-[#FBBF24] to-transparent opacity-90"
        />
      ) : null}

      {/* Cover Thumbnail Instant Play/Pause */}
      <motion.button
        type="button"
        whileTap={{scale: 0.97}}
        onClick={() => void handleTogglePlay()}
        aria-label={isPlayingHere ? `Pause ${track.title}` : `Play ${track.title}`}
        className={`relative aspect-[4/3] w-full overflow-hidden rounded-xl border transition-all ${
          isActive
            ? 'border-[var(--aftloz-accent)] shadow-[0_0_24px_-6px_rgba(245,158,11,0.65)]'
            : 'border-white/10 group-hover:border-[var(--aftloz-accent-border)]'
        }`}
        style={
          safeCover
            ? undefined
            : {
                background: themeOpt.gradient,
                boxShadow: isActive
                  ? '0 8px 28px -6px rgba(245, 158, 11, 0.65)'
                  : `0 6px 20px -6px ${themeOpt.glow}`,
              }
        }
      >
        {safeCover ? (
          <img
            src={safeCover}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Disc3
              className={`h-10 w-10 text-white/95 drop-shadow ${
                isPlayingHere ? 'animate-spin' : ''
              }`}
              style={{animationDuration: '4s'}}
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
                : 'bg-black/40 opacity-0 group-hover:opacity-100'
          }`}
        >
          <span
            className={`flex h-11 w-11 items-center justify-center rounded-full shadow-lg backdrop-blur-sm transition-transform group-hover:scale-105 ${
              isActive
                ? 'aftloz-accent-bg shadow-[0_0_20px_rgba(245,158,11,0.65)]'
                : 'bg-black/70 text-white border border-white/20'
            }`}
          >
            {isPlayingHere ? (
              <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
            )}
          </span>
        </span>

        {likes > 0 ? (
          <span className="aftloz-glass absolute left-2 top-2 inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-black/65 px-2 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-emerald-300">
            <ThumbsUp className="h-3 w-3" aria-hidden="true" />
            <span>{likes}</span>
          </span>
        ) : null}

        {isPlayingHere ? (
          <span className="aftloz-glass absolute bottom-2 right-2 flex items-center gap-1.5 rounded-lg border border-[#F59E0B]/50 bg-black/75 px-2 py-1">
            <EqualizerBars playing />
            <span className="font-mono text-[9px] font-extrabold uppercase tracking-wider text-[#FBBF24]">
              Live
            </span>
          </span>
        ) : null}
      </motion.button>

      {/* Track Title + Producer -> opens track in Feed */}
      <button
        type="button"
        onClick={() => onJumpToTrack(track.id)}
        className="mt-2.5 flex min-w-0 flex-1 flex-col text-left"
      >
        <p
          className={`truncate text-sm font-extrabold transition-colors ${
            isActive
              ? 'text-[var(--aftloz-accent)]'
              : 'text-zinc-900 group-hover:text-[var(--aftloz-accent)] dark:text-white'
          }`}
        >
          {track.title}
        </p>
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          <span className="truncate">{authorName}</span>
          <span className="shrink-0 font-mono text-[10px] opacity-80">{track.genre}</span>
        </div>
      </button>
    </motion.div>
  );
}

export function HomeView({
  isSignedIn,
  userId,
  provider,
  profile,
  tracks,
  members,
  isTimedOut = false,
  onNavigate,
  onOpenSignIn,
  onJumpToTrack,
  onOpenTrade,
  onNavigateToProfile,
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

  const trendingDemos = useMemo(() => {
    const score = (t: TrackWithDetails) =>
      t.reactions.reduce((acc, r) => acc + r.count, 0) * 3 + t.comments.length * 2;
    return [...tracks]
      .filter((t) => t.media_type === 'audio')
      .sort((a, b) => score(b) - score(a))
      .slice(0, 8);
  }, [tracks]);

  useEffect(() => {
    setTrackOrder(trendingDemos.map((t) => t.id));
  }, [trendingDemos, setTrackOrder]);

  const recentVideos = useMemo(
    () => tracks.filter((t) => t.media_type === 'video').slice(0, 4),
    [tracks],
  );

  const recentlyJoinedMembers = useMemo(() => {
    return [...members]
      .filter((m) => Boolean(m.username))
      .sort(
        (a, b) =>
          new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
      )
      .slice(0, 5);
  }, [members]);

  const myOwnTracksCount = useMemo(
    () =>
      userId
        ? tracks.filter(
            (t) => t.user_id === userId && (!t.provider || !provider || t.provider === provider),
          ).length
        : 0,
    [tracks, userId, provider],
  );

  const myRank = useMemo(() => {
    if (!profile) return null;
    return getRankInfo(
      calculateMemberPoints({
        dropsCount: myOwnTracksCount,
        tradeWinsCount: profile.successful_trades_count ?? 0,
        streakDays: profile.streak_days ?? 0,
      }),
    );
  }, [profile, myOwnTracksCount]);

  return (
    <section aria-label="AFTLOZ Live Home" className="mx-auto max-w-6xl space-y-5">
      {/* Studio Grid Header + Trending Demos */}
      <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.07]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="aftloz-accent-soft flex h-8 w-8 items-center justify-center rounded-xl border">
              <Flame className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-base font-extrabold tracking-tight text-zinc-900 sm:text-lg dark:text-white">
                Trending Demos
              </h1>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Tap any cover to stream live in the bottom bar.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSignedIn && profile && myRank ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/90 px-3 py-1.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]/90">
                <div className="flex items-center gap-1 text-xs font-extrabold text-amber-600 dark:text-amber-400">
                  <Flame className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    {Math.max(1, profile.streak_days ?? 1)}d
                  </span>
                </div>
                <span className="h-3.5 w-px bg-zinc-200 dark:bg-white/10" />
                <span className="text-[11px] font-bold text-zinc-800 dark:text-zinc-100">
                  {myRank.title}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                  {myRank.points}pt
                </span>
              </div>
            ) : null}

            <motion.button
              type="button"
              whileHover={{y: -1}}
              whileTap={{scale: 0.96}}
              onClick={() => onNavigate({kind: 'tradez', mediaTab: 'all'})}
              className="aftloz-accent-bg inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold shadow-[0_8px_22px_-6px_var(--aftloz-glow)] transition-all hover:brightness-110"
            >
              <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Live Feed</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </motion.button>
          </div>
        </div>

        {trendingDemos.length === 0 ? (
          <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">
            No audio demos dropped yet — be the first to drop a track.
          </p>
        ) : (
          <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {trendingDemos.map((track, idx) => (
              <HomeTrendingCard
                key={track.id}
                track={track}
                index={idx}
                onJumpToTrack={onJumpToTrack}
              />
            ))}
          </div>
        )}
      </div>

      {/* Secondary Studio Bento — balanced 2x2 studio grid beside Lobby Chat */}
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        {/* Left 7 Cols: 2x2 Studio Activity Cards */}
        <div className="grid gap-5 sm:grid-cols-2 lg:col-span-7">
          {/* Recent Video Clips */}
          <div className="aftloz-card flex flex-col rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.07]">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200/60 pb-2.5 dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <Film className="aftloz-accent-text h-4 w-4" aria-hidden="true" />
                <h2 className="font-display text-xs font-extrabold uppercase tracking-[0.12em] text-zinc-900 dark:text-white">
                  Recent Video Clips
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({kind: 'tradez', mediaTab: 'video'})}
                className="text-[11px] font-bold text-[var(--aftloz-accent)] hover:underline"
              >
                Watch all
              </button>
            </div>

            {recentVideos.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                No video clips uploaded yet.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.05]">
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
                    <span className="min-w-0 flex-1 truncate text-xs font-bold text-zinc-800 transition-colors group-hover:text-[var(--aftloz-accent)] dark:text-zinc-100">
                      {vid.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {getDisplayName(vid.profile, 'Producer')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Live Trades */}
          <div className="aftloz-card flex flex-col rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.07]">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200/60 pb-2.5 dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                <h2 className="font-display text-xs font-extrabold uppercase tracking-[0.12em] text-zinc-900 dark:text-white">
                  Live Trades
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({kind: 'trades', initialSubTab: 'trades'})}
                className="text-[11px] font-bold text-[var(--aftloz-accent)] hover:underline"
              >
                All Trades
              </button>
            </div>

            {publicTrades.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                No active trades right now.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.05]">
                {publicTrades.slice(0, 4).map((trade) => (
                  <button
                    key={trade.id}
                    type="button"
                    onClick={() => onOpenTrade(trade.id)}
                    className="group flex w-full items-center justify-between gap-2 py-2.5 text-left"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-zinc-800 transition-colors group-hover:text-emerald-400 dark:text-zinc-100">
                        {getDisplayName(trade.ownerProfile)} ↔{' '}
                        {getDisplayName(trade.requesterProfile)}
                      </p>
                      <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                        {trade.targetTrack?.title ?? 'Track Swap'}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] font-bold text-emerald-500 transition-transform group-hover:translate-x-0.5 dark:text-emerald-300">
                      Open →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Top Crews */}
          <div className="aftloz-card flex flex-col rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.07]">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200/60 pb-2.5 dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <h2 className="font-display text-xs font-extrabold uppercase tracking-[0.12em] text-zinc-900 dark:text-white">
                  Top Crews
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({kind: 'crews'})}
                className="text-[11px] font-bold text-amber-500 hover:underline"
              >
                All Crews
              </button>
            </div>

            {loadingWidgets ? (
              <div className="mt-3">
                <LeaderboardSkeleton />
              </div>
            ) : crewLeaders.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                No crews ranked yet.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.05]">
                {crewLeaders.slice(0, 4).map((crew, idx) => (
                  <button
                    key={crew.crewId}
                    type="button"
                    onClick={() => onNavigate({kind: 'crews'})}
                    className="group flex w-full items-center gap-2.5 py-2.5 text-left"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-extrabold ${
                        idx === 0
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    {isSafeHttpUrl(crew.logoUrl) ? (
                      <img
                        src={crew.logoUrl!}
                        alt=""
                        className="h-6 w-6 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-xs font-bold text-zinc-800 transition-colors group-hover:text-amber-400 dark:text-zinc-100">
                      {crew.crewName}
                    </span>
                    <span className="font-mono text-[11px] font-extrabold tabular-nums text-amber-500">
                      {crew.points}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* New Members */}
          <div className="aftloz-card flex flex-col rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.07]">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200/60 pb-2.5 dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <Sparkles className="aftloz-accent-text h-4 w-4" aria-hidden="true" />
                <h2 className="font-display text-xs font-extrabold uppercase tracking-[0.12em] text-zinc-900 dark:text-white">
                  New Members
                </h2>
              </div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Recent
              </span>
            </div>

            {recentlyJoinedMembers.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                No members yet.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-zinc-200/60 dark:divide-white/[0.05]">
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
                        className={`min-w-0 flex-1 truncate text-xs font-bold transition-colors group-hover:text-[var(--aftloz-accent)] ${
                          isOwnerMember
                            ? 'aftloz-owner-rainbow font-extrabold'
                            : 'text-zinc-800 dark:text-zinc-100'
                        }`}
                      >
                        {getDisplayName(member)}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
                        {formatRelativeTime(member.created_at)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right 5 Cols: Full-Height Lobby Chat */}
        <div className="lg:col-span-5">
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
      </div>
    </section>
  );
}
