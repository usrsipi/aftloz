import {
  ArrowLeftRight,
  ArrowRight,
  Crown,
  Disc3,
  Eye,
  Film,
  Flame,
  LogIn,
  MessageSquare,
  Music2,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Trophy,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {getDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import type {AppRoute} from '../../lib/routing';
import {isSafeHttpUrl} from '../../lib/validation';
import {communityService} from '../../services/communityService';
import {tradeService} from '../../services/tradeService';
import type {
  AuthProviderType,
  ClashEntryRecord,
  CrewLeaderboardEntry,
  Profile,
  ShoutboxMessage,
  TrackWithDetails,
  TradeRoomWithDetails,
} from '../../types/database';
import {AftlozLogo} from '../layout/AftlozLogo';
import {LeaderboardSkeleton} from '../layout/SkeletonLoaders';
import {UserAvatar} from '../layout/UserAvatar';

interface HomeViewProps {
  isSignedIn: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  tracks: TrackWithDetails[];
  isTimedOut?: boolean;
  onNavigate: (route: AppRoute) => void;
  onOpenSignIn: (reason?: string) => void;
  onOpenDrop: () => void;
  onJumpToTrack: (trackId: string) => void;
  onSpectateDuel: (roomId: string) => void;
  onNavigateToProfile: (username: string) => void;
}

export function HomeView({
  isSignedIn,
  userId,
  provider,
  profile,
  tracks,
  isTimedOut = false,
  onNavigate,
  onOpenSignIn,
  onOpenDrop,
  onJumpToTrack,
  onSpectateDuel,
  onNavigateToProfile,
}: HomeViewProps) {
  const {showError, showSuccess} = useToast();

  const [publicDuels, setPublicDuels] = useState<TradeRoomWithDetails[]>([]);
  const [crewLeaders, setCrewLeaders] = useState<CrewLeaderboardEntry[]>([]);
  const [clashEntries, setClashEntries] = useState<ClashEntryRecord[]>([]);
  const [shoutbox, setShoutbox] = useState<ShoutboxMessage[]>([]);
  const [loadingWidgets, setLoadingWidgets] = useState(true);

  const [shoutInput, setShoutInput] = useState('');
  const [sendingShout, setSendingShout] = useState(false);

  const loadWidgets = useCallback(async () => {
    try {
      const [duels, crews, clash, shouts] = await Promise.all([
        tradeService.fetchPublicDuels(6).catch(() => []),
        communityService.fetchCrewLeaderboard(5).catch(() => []),
        communityService.fetchClashEntries(userId, provider).catch(() => ({
          weekKey: '',
          entries: [],
        })),
        communityService.fetchShoutboxMessages(30).catch(() => []),
      ]);
      setPublicDuels(duels);
      setCrewLeaders(crews);
      setClashEntries(clash.entries.slice(0, 3));
      setShoutbox(shouts);
    } finally {
      setLoadingWidgets(false);
    }
  }, [userId, provider]);

  useEffect(() => {
    void loadWidgets();
    const unsubShout = communityService.subscribeToShoutboxRealtime(() => {
      void communityService
        .fetchShoutboxMessages(30)
        .then(setShoutbox)
        .catch(() => undefined);
    });
    const unsubClash = communityService.subscribeToClashRealtime(() => {
      void communityService
        .fetchClashEntries(userId, provider)
        .then((res) => setClashEntries(res.entries.slice(0, 3)))
        .catch(() => undefined);
    });
    return () => {
      unsubShout();
      unsubClash();
    };
  }, [loadWidgets, userId, provider]);

  // Trending demos (audio & all sorted by reactions + recency)
  const trendingDemos = useMemo(() => {
    const score = (t: TrackWithDetails) =>
      t.reactions.reduce((acc, r) => acc + r.count, 0) * 3 + t.comments.length * 2;
    return [...tracks]
      .filter((t) => t.media_type === 'audio')
      .sort((a, b) => score(b) - score(a))
      .slice(0, 4);
  }, [tracks]);

  const recentVideos = useMemo(
    () => tracks.filter((t) => t.media_type === 'video').slice(0, 4),
    [tracks],
  );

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

  const handleSendShout = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || !userId || !provider) {
      onOpenSignIn('Sign in with Discord or Google to post in the lobby.');
      return;
    }
    if (isTimedOut) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    const clean = shoutInput.trim();
    if (!clean || sendingShout) return;

    setSendingShout(true);
    setShoutInput('');
    try {
      await communityService.sendShoutboxMessage({
        userId,
        provider,
        body: clean,
      });
      const fresh = await communityService.fetchShoutboxMessages(30);
      setShoutbox(fresh);
    } catch (err) {
      setShoutInput(clean);
      showError('Could not send message', err);
    } finally {
      setSendingShout(false);
    }
  };

  const handleDeleteShout = async (messageId: string) => {
    setShoutbox((prev) => prev.filter((m) => m.id !== messageId));
    try {
      await communityService.deleteShoutboxMessage(messageId);
    } catch (err) {
      showError('Could not delete shout', err);
    }
  };

  const handleToggleClashVote = async (entry: ClashEntryRecord) => {
    if (!isSignedIn || !userId || !provider) {
      onOpenSignIn('Sign in to vote in the Friday Sound Clash.');
      return;
    }
    if (isTimedOut) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    try {
      await communityService.toggleClashVote({
        entryId: entry.id,
        voterId: userId,
        voterProvider: provider,
        currentlyVoted: Boolean(entry.votedByMe),
      });
      const res = await communityService.fetchClashEntries(userId, provider);
      setClashEntries(res.entries.slice(0, 3));
      showSuccess(entry.votedByMe ? 'Vote removed' : 'Vote recorded!');
    } catch (err) {
      showError('Vote failed', err);
    }
  };

  return (
    <section aria-label="AFTLOZ Live Home" className="mx-auto max-w-6xl space-y-5">
      {/* Compact Live Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-[radial-gradient(circle,var(--aftloz-accent-soft)_0%,transparent_70%)] blur-2xl"
        />

        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-zinc-200/80 bg-zinc-50 shadow-sm dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
              <AftlozLogo size="md" showWordmark={false} />
            </div>
            <div>
              <span className="aftloz-accent-text font-mono text-[10px] font-extrabold uppercase tracking-[0.22em]">
                AFTLOZ LIVE
              </span>
              <h1 className="font-display text-xl font-extrabold tracking-tight text-zinc-900 sm:text-2xl dark:text-white">
                All For The Love Of Zounds
              </h1>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Siren &amp; bass demos, 1v1 track duels, rig clips, and crew clashes.
              </p>
            </div>
          </div>

          {/* Streak & Rank Card OR Sign-In + Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isSignedIn && profile && myRank ? (
              <div className="flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-600 dark:text-amber-400">
                  <Flame className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    {Math.max(1, profile.streak_days ?? 1)}d
                  </span>
                </div>
                <span className="h-4 w-px bg-zinc-200 dark:bg-white/10" />
                <div className="min-w-[100px]">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <span className="text-zinc-800 dark:text-zinc-100">{myRank.title}</span>
                    <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                      {myRank.points}pt
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[var(--aftloz-accent)] transition-all"
                      style={{width: `${myRank.progressPct}%`}}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => onNavigate({kind: 'tradez', mediaTab: 'all'})}
              className="aftloz-accent-bg inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold shadow-md hover:brightness-110"
            >
              <Music2 className="h-4 w-4" aria-hidden="true" />
              <span>Open Live Feed</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {isSignedIn ? (
              <button
                type="button"
                onClick={onOpenDrop}
                disabled={isTimedOut}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3.5 text-xs font-bold text-zinc-800 hover:border-[var(--aftloz-accent-border)] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Drop Demo</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenSignIn()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3.5 text-xs font-bold text-zinc-800 hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid: Trending + Rig Clips + Live Duels + Clash + Crews + Shoutbox */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left 8 Cols: Trending Demos, Recent Rig Clips, Live 1v1 Duels */}
        <div className="space-y-5 lg:col-span-8">
          {/* Trending Audio Demos */}
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="aftloz-accent-text h-4 w-4" aria-hidden="true" />
                <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-zinc-900 dark:text-white">
                  Trending Demos
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({kind: 'tradez', mediaTab: 'audio'})}
                className="text-xs font-bold text-[var(--aftloz-accent)] hover:underline"
              >
                See all
              </button>
            </div>

            {trendingDemos.length === 0 ? (
              <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">
                No audio demos dropped yet — be the first to drop a track.
              </p>
            ) : (
              <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                {trendingDemos.map((track) => {
                  const themeOpt = getCoverThemeOption(track.cover_theme);
                  const safeCover = isSafeHttpUrl(track.cover_url)
                    ? track.cover_url
                    : null;
                  const fires = track.reactions.find((r) => r.emoji === '🔥')?.count ?? 0;

                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onJumpToTrack(track.id)}
                      className="group flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/75 p-2.5 text-left transition-all hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
                    >
                      <div
                        className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15"
                        style={safeCover ? undefined : {background: themeOpt.gradient}}
                      >
                        {safeCover ? (
                          <img
                            src={safeCover}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Disc3 className="h-5 w-5 text-white/85" aria-hidden="true" />
                        )}
                        <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity group-hover:opacity-100">
                          <Play className="h-4 w-4 text-white" aria-hidden="true" />
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-extrabold text-zinc-900 group-hover:text-[var(--aftloz-accent)] dark:text-white">
                          {track.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          {getDisplayName(track.profile, 'Producer')} · {track.genre}
                        </p>
                      </div>
                      {fires > 0 ? (
                        <span className="shrink-0 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-600 dark:text-amber-300">
                          🔥 {fires}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Rig Videos */}
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Film className="aftloz-accent-text h-4 w-4" aria-hidden="true" />
                <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-zinc-900 dark:text-white">
                  Recent Rig Clips
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({kind: 'tradez', mediaTab: 'video'})}
                className="text-xs font-bold text-[var(--aftloz-accent)] hover:underline"
              >
                Watch all
              </button>
            </div>

            {recentVideos.length === 0 ? (
              <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">
                No rig video clips uploaded yet.
              </p>
            ) : (
              <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                {recentVideos.map((vid) => (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => onJumpToTrack(vid.id)}
                    className="group flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/75 p-2.5 text-left transition-all hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
                  >
                    <span className="aftloz-accent-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border">
                      <Film className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-extrabold text-zinc-900 group-hover:text-[var(--aftloz-accent)] dark:text-white">
                        {vid.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {getDisplayName(vid.profile, 'Producer')} · {vid.genre}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Live Spectatable 1v1 Duels + Friday Sound Clash */}
          <div className="grid gap-5 md:grid-cols-2">
            {/* Active 1v1 Duels */}
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-zinc-900 dark:text-white">
                    Live 1v1 Duels
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({kind: 'trades', initialSubTab: 'duels'})}
                  className="text-xs font-bold text-[var(--aftloz-accent)] hover:underline"
                >
                  Arena
                </button>
              </div>

              {publicDuels.length === 0 ? (
                <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                  No active 1v1 duels right now — challenge a track on the feed!
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {publicDuels.slice(0, 4).map((duel) => (
                    <button
                      key={duel.id}
                      type="button"
                      onClick={() => onSpectateDuel(duel.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/75 px-3 py-2 text-left transition-colors hover:border-emerald-400/50 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                          {getDisplayName(duel.ownerProfile)} vs{' '}
                          {getDisplayName(duel.requesterProfile)}
                        </p>
                        <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                          {duel.targetTrack?.title ?? 'Track Swap'}
                          {duel.is_mystery_trade ? ' · Mystery' : ''}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[10px] font-extrabold text-emerald-600 dark:text-emerald-300">
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        <span>Watch</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Friday Sound Clash Spotlight */}
            <div className="rounded-2xl border border-rose-500/30 bg-white p-4 sm:p-5 dark:bg-[var(--aftloz-surface)]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-rose-400" aria-hidden="true" />
                  <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-zinc-900 dark:text-white">
                    Friday Sound Clash
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({kind: 'trades', initialSubTab: 'clash'})}
                  className="text-xs font-bold text-rose-400 hover:underline"
                >
                  Enter / All
                </button>
              </div>

              {clashEntries.length === 0 ? (
                <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                  Submit a demo in the Friday Clash tab to kick off this week&apos;s battle.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {clashEntries.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/75 px-3 py-2 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToTrack(entry.track_id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                          #{idx + 1} {entry.track?.title ?? 'Clash Entry'}
                        </p>
                        <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                          {getDisplayName(entry.profile, 'Producer')}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleClashVote(entry)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                          entry.votedByMe
                            ? 'border-rose-500/60 bg-rose-500/20 text-rose-400'
                            : 'border-zinc-200 bg-white text-zinc-700 hover:border-rose-500/40 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200'
                        }`}
                      >
                        <Flame className="h-3 w-3" aria-hidden="true" />
                        {entry.voteCount > 0 ? <span>{entry.voteCount}</span> : <span>Vote</span>}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Top 5 Crews Leaderboard + Live Lobby Shoutbox */}
        <div className="space-y-5 lg:col-span-4">
          {/* Top 5 Crews Leaderboard */}
          <div className="rounded-2xl border border-amber-500/25 bg-white p-4 sm:p-5 dark:bg-[var(--aftloz-surface)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-zinc-900 dark:text-white">
                  Top Crews
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate({kind: 'crews'})}
                className="text-xs font-bold text-amber-500 hover:underline"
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
              <div className="mt-3 space-y-2">
                {crewLeaders.map((crew, idx) => (
                  <button
                    key={crew.crewId}
                    type="button"
                    onClick={() => onNavigate({kind: 'crews'})}
                    className="flex w-full items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/75 px-3 py-2 text-left transition-colors hover:border-amber-500/45 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-extrabold ${
                        idx === 0
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-zinc-200/70 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    {isSafeHttpUrl(crew.logoUrl) ? (
                      <img
                        src={crew.logoUrl!}
                        alt=""
                        className="h-7 w-7 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <ShieldCheck className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                        {crew.crewName}
                      </p>
                      <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                        {crew.dropsCount} drops · {crew.tradeWinsCount} wins
                      </p>
                    </div>
                    <span className="font-mono text-xs font-extrabold text-amber-500">
                      {crew.points}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Global Lobby Shoutbox */}
          <div className="flex flex-col rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
            <div className="flex items-center gap-2">
              <MessageSquare className="aftloz-accent-text h-4 w-4" aria-hidden="true" />
              <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-zinc-900 dark:text-white">
                Lobby Chat
              </h2>
            </div>

            <div className="mt-3 max-h-64 min-h-[160px] flex-1 space-y-2 overflow-y-auto pr-1">
              {shoutbox.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  Say wassup to the community!
                </p>
              ) : (
                shoutbox.map((msg) => {
                  const canDelete =
                    profile?.is_owner === true ||
                    (userId && provider && msg.user_id === userId && msg.provider === provider);
                  const senderHandle = msg.profile?.username;
                  return (
                    <div
                      key={msg.id}
                      className="group flex items-start gap-2 rounded-xl border border-zinc-200/60 bg-zinc-50/70 px-2.5 py-2 dark:border-white/[0.05] dark:bg-[var(--aftloz-bg)]"
                    >
                      <UserAvatar
                        username={msg.profile?.username}
                        avatarUrl={msg.profile?.avatar_url}
                        size="xs"
                        isOwner={msg.profile?.is_owner === true}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => senderHandle && onNavigateToProfile(senderHandle)}
                            className="truncate text-[11px] font-bold text-zinc-900 hover:underline dark:text-white"
                          >
                            {getDisplayName(msg.profile, 'Member')}
                          </button>
                          {msg.profile?.is_owner ? (
                            <Crown className="h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
                          ) : null}
                        </div>
                        <p className="break-words text-xs text-zinc-700 dark:text-zinc-300">
                          {msg.body}
                        </p>
                      </div>
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteShout(msg.id)}
                          aria-label="Delete message"
                          className="opacity-0 transition-opacity group-hover:opacity-100 text-zinc-400 hover:text-[#FF4D5A]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSendShout} className="mt-3 flex items-center gap-2">
              <input
                type="text"
                maxLength={240}
                value={shoutInput}
                disabled={isTimedOut || sendingShout}
                onChange={(e) => setShoutInput(e.target.value)}
                placeholder={
                  isTimedOut
                    ? 'You are timed out'
                    : isSignedIn
                      ? 'Drop a quick shout...'
                      : 'Sign in to chat'
                }
                className="min-h-[38px] flex-1 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={isTimedOut || sendingShout || !shoutInput.trim()}
                aria-label="Send lobby message"
                className="aftloz-accent-bg flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
