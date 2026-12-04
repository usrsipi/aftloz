import {
  ArrowLeftRight,
  Check,
  Clock,
  FileAudio,
  FileVideo,
  MessageCircle,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {getDisplayName} from '../../lib/profileDisplay';
import type {
  AuthProviderType,
  FriendshipRecord,
  MediaType,
  ProfileSummary,
  ReactionEmoji,
  TrackWithDetails,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {SlidingTabPill} from '../layout/MotionPrimitives';
import {UserAvatar} from '../layout/UserAvatar';
import {TradesView} from '../trades/TradesView';
import {TrackCard} from '../tradez/TrackCard';

type ProfileTab = MediaType | 'trades' | 'friends';

interface ProfileMediaTabsProps {
  username: string | null;
  tracks: TrackWithDetails[];
  loadingTracks?: boolean;
  isOwnProfile: boolean;
  isOwner?: boolean;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  audioCount: number;
  videoCount: number;
  completedTradesCount?: number | null;
  friendships?: FriendshipRecord[];
  loadingFriendships?: boolean;
  onAcceptFriendship?: (
    friendshipId: string,
    requesterId: string,
    requesterProvider: AuthProviderType,
  ) => Promise<void>;
  onRemoveFriendship?: (friendshipId: string) => Promise<void>;
  onOpenDMWithProfile?: (target: ProfileSummary) => void;
  onToggleReaction: (trackId: string, emoji: ReactionEmoji) => Promise<void> | void;
  onAddComment: (
    trackId: string,
    body: string,
    replyTarget?: {
      parentId: string;
      username: string;
      recipientId?: string;
      recipientProvider?: AuthProviderType;
    } | null,
  ) => Promise<void>;
  onDeleteComment: (trackId: string, commentId: string) => Promise<void>;
  onEditTrack?: (track: TrackWithDetails) => void;
  onDeleteTrack: (trackId: string) => Promise<void>;
  onSuggestGenre?: (track: TrackWithDetails) => void;
  onOfferTrade?: (track: TrackWithDetails) => void;
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

export function ProfileMediaTabs({
  username,
  tracks,
  loadingTracks = false,
  isOwnProfile,
  isOwner = false,
  currentUserId,
  currentProvider,
  audioCount,
  videoCount,
  completedTradesCount = 0,
  friendships = [],
  loadingFriendships = false,
  onAcceptFriendship,
  onRemoveFriendship,
  onOpenDMWithProfile,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onEditTrack,
  onDeleteTrack,
  onSuggestGenre,
  onOfferTrade,
  onNavigateToProfile,
  onRequireSignIn,
}: ProfileMediaTabsProps) {
  const [showcaseTab, setShowcaseTab] = useState<ProfileTab>('audio');
  const [busyFriendshipId, setBusyFriendshipId] = useState<string | null>(null);
  const [optimisticAcceptedIds, setOptimisticAcceptedIds] = useState<Set<string>>(
    () => new Set(),
  );

  const displayedTracks = useMemo(
    () =>
      showcaseTab === 'friends' || showcaseTab === 'trades'
        ? []
        : tracks.filter((t) => t.media_type === showcaseTab),
    [tracks, showcaseTab],
  );

  const incomingRequests = useMemo(
    () =>
      friendships.filter(
        (f) => f.status === 'pending' && f.direction === 'incoming',
      ),
    [friendships],
  );

  const acceptedFriends = useMemo(
    () => friendships.filter((f) => f.status === 'accepted'),
    [friendships],
  );

  const outgoingRequests = useMemo(
    () =>
      friendships.filter(
        (f) => f.status === 'pending' && f.direction === 'outgoing',
      ),
    [friendships],
  );

  const handleAccept = async (f: FriendshipRecord) => {
    if (!onAcceptFriendship || optimisticAcceptedIds.has(f.id) || busyFriendshipId === f.id) {
      return;
    }
    setOptimisticAcceptedIds((prev) => new Set(prev).add(f.id));
    setBusyFriendshipId(f.id);
    try {
      await onAcceptFriendship(f.id, f.requester_id, f.requester_provider);
    } catch {
      setOptimisticAcceptedIds((prev) => {
        const next = new Set(prev);
        next.delete(f.id);
        return next;
      });
    } finally {
      setBusyFriendshipId(null);
    }
  };

  const handleRemove = async (f: FriendshipRecord) => {
    if (!onRemoveFriendship) return;
    setBusyFriendshipId(f.id);
    try {
      await onRemoveFriendship(f.id);
    } finally {
      setBusyFriendshipId(null);
    }
  };

  return (
    <section aria-label="Creator drops" className="space-y-4">
      <div
        role="tablist"
        aria-label="Profile media categories"
        className={`aftloz-card grid gap-1 rounded-2xl border border-zinc-200/80 bg-zinc-100/90 p-1 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] ${
          isOwnProfile ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={showcaseTab === 'audio'}
          onClick={() => setShowcaseTab('audio')}
          className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors whitespace-nowrap sm:gap-2 sm:px-3 sm:text-sm ${
            showcaseTab === 'audio'
              ? 'text-zinc-900 dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          {showcaseTab === 'audio' ? (
            <SlidingTabPill
              layoutId="profile-media-tab"
              className="rounded-xl bg-white shadow-sm dark:border dark:border-[var(--aftloz-accent-border)] dark:bg-[var(--aftloz-bg)]"
            />
          ) : null}
          <span className="relative z-10 flex items-center gap-1.5 sm:gap-2">
            <FileAudio className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Audio Demos</span>
            <span className="font-mono text-[11px] tabular-nums opacity-70">({audioCount})</span>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={showcaseTab === 'video'}
          onClick={() => setShowcaseTab('video')}
          className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors whitespace-nowrap sm:gap-2 sm:px-3 sm:text-sm ${
            showcaseTab === 'video'
              ? 'text-zinc-900 dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          {showcaseTab === 'video' ? (
            <SlidingTabPill
              layoutId="profile-media-tab"
              className="rounded-xl bg-white shadow-sm dark:border dark:border-amber-500/45 dark:bg-[var(--aftloz-bg)]"
            />
          ) : null}
          <span className="relative z-10 flex items-center gap-1.5 sm:gap-2">
            <FileVideo className="h-4 w-4 shrink-0 text-amber-600 dark:text-[#FFB800]" aria-hidden="true" />
            <span className="truncate">Video Demos</span>
            <span className="font-mono text-[11px] tabular-nums opacity-70">({videoCount})</span>
          </span>
        </button>

        {isOwnProfile ? (
          <>
            <button
              type="button"
              role="tab"
              aria-selected={showcaseTab === 'trades'}
              onClick={() => setShowcaseTab('trades')}
              className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors whitespace-nowrap sm:gap-2 sm:px-3 sm:text-sm ${
                showcaseTab === 'trades'
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {showcaseTab === 'trades' ? (
                <SlidingTabPill
                  layoutId="profile-media-tab"
                  className="rounded-xl bg-white shadow-sm dark:border dark:border-[var(--aftloz-accent-border)] dark:bg-[var(--aftloz-bg)]"
                />
              ) : null}
              <span className="relative z-10 flex items-center gap-1.5 sm:gap-2">
                <ArrowLeftRight className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Trades</span>
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={showcaseTab === 'friends'}
              onClick={() => setShowcaseTab('friends')}
              className={`relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors whitespace-nowrap sm:gap-2 sm:px-3 sm:text-sm ${
                showcaseTab === 'friends'
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {showcaseTab === 'friends' ? (
                <SlidingTabPill
                  layoutId="profile-media-tab"
                  className="rounded-xl bg-white shadow-sm dark:border dark:border-emerald-400/40 dark:bg-[var(--aftloz-bg)]"
                />
              ) : null}
              <span className="relative z-10 flex items-center gap-1.5 sm:gap-2">
                <Users className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Friends</span>
                <span className="font-mono text-[11px] tabular-nums opacity-70">
                  ({acceptedFriends.length})
                </span>
                {incomingRequests.length > 0 ? (
                  <span className="rounded-md bg-[#FF4D5A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                    {incomingRequests.length}
                  </span>
                ) : null}
              </span>
            </button>
          </>
        ) : null}
      </div>

      {showcaseTab === 'trades' && isOwnProfile ? (
        <TradesView
          embedded
          userId={currentUserId}
          provider={currentProvider}
          isOwnerActor={isOwner}
          completedTradesCount={completedTradesCount ?? 0}
          onNavigateToProfile={(u) => onNavigateToProfile?.(u)}
          onOpenSignIn={(r) => onRequireSignIn?.(r)}
        />
      ) : showcaseTab === 'friends' && isOwnProfile ? (
        <div className="space-y-4">
          {loadingFriendships ? (
            <div className="aftloz-card animate-pulse rounded-2xl border border-zinc-200/80 p-6 dark:border-white/[0.08]">
              <div className="h-5 w-40 rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="mt-4 h-14 rounded-xl bg-zinc-100 dark:bg-[var(--aftloz-bg)]" />
            </div>
          ) : (
            <>
              {incomingRequests.length > 0 ? (
                <div className="aftloz-card rounded-2xl border border-[#FFB800]/40 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-[#FFB800]">
                    Incoming Requests ({incomingRequests.length})
                  </p>
                  <div className="mt-3 space-y-2.5">
                    {incomingRequests.map((req) => {
                      const other = req.otherProfile;
                      const uname = other?.username;
                      const busy = busyFriendshipId === req.id;
                      const isAccepted = optimisticAcceptedIds.has(req.id);
                      return (
                        <div
                          key={req.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]"
                        >
                          <button
                            type="button"
                            onClick={() => uname && onNavigateToProfile?.(uname)}
                            className="flex min-w-0 items-center gap-3 text-left hover:opacity-85"
                          >
                            <UserAvatar
                              username={uname}
                              avatarUrl={other?.avatar_url}
                              size="sm"
                            />
                            <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                              @{uname ?? 'member'}
                            </span>
                          </button>

                          <div className="flex items-center gap-2">
                            {isAccepted ? (
                              <button
                                type="button"
                                disabled
                                className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-extrabold text-emerald-700 dark:text-emerald-300"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Friends ✓</span>
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleAccept(req)}
                                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Accept</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRemove(req)}
                                  className="flex min-h-[38px] items-center gap-1 rounded-xl border border-zinc-200 px-3 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span>Decline</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-4 dark:border-white/[0.08]">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Friends ({acceptedFriends.length})
                </p>

                {acceptedFriends.length === 0 ? (
                  <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                    No friends added yet. Tap any creator&apos;s @handle in Tradez to add them!
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {acceptedFriends.map((f) => {
                      const other = f.otherProfile;
                      const uname = other?.username;
                      const busy = busyFriendshipId === f.id;
                      return (
                        <div
                          key={f.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]"
                        >
                          <button
                            type="button"
                            onClick={() => uname && onNavigateToProfile?.(uname)}
                            className="flex min-w-0 items-center gap-3 text-left hover:opacity-85"
                          >
                            <UserAvatar
                              username={uname}
                              avatarUrl={other?.avatar_url}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                                  {getDisplayName(other)}
                                </p>
                                <ProviderBadge provider={other?.provider} compact />
                              </div>
                              {uname ? (
                                <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                                  @{uname}
                                </p>
                              ) : null}
                            </div>
                          </button>

                          <div className="flex items-center gap-2">
                            {other && onOpenDMWithProfile ? (
                              <button
                                type="button"
                                onClick={() => onOpenDMWithProfile(other)}
                                className="aftloz-accent-bg flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold hover:brightness-110"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>Message</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemove(f)}
                              aria-label={`Remove @${uname ?? 'friend'}`}
                              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 hover:border-[#FF4D5A]/45 hover:bg-[#FF4D5A]/10 hover:text-[#FF4D5A] disabled:opacity-50 dark:border-white/[0.08] dark:text-zinc-400"
                            >
                              <UserMinus className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {outgoingRequests.length > 0 ? (
                <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-4 dark:border-white/[0.08]">
                  <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Sent Requests ({outgoingRequests.length})
                  </p>
                  <div className="mt-3 space-y-2">
                    {outgoingRequests.map((req) => {
                      const other = req.otherProfile;
                      const uname = other?.username;
                      const busy = busyFriendshipId === req.id;
                      return (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]"
                        >
                          <button
                            type="button"
                            onClick={() => uname && onNavigateToProfile?.(uname)}
                            className="flex min-w-0 items-center gap-2.5 text-left"
                          >
                            <UserAvatar
                              username={uname}
                              avatarUrl={other?.avatar_url}
                              size="sm"
                            />
                            <span className="truncate text-xs font-bold text-zinc-800 dark:text-zinc-200">
                              @{uname ?? 'member'}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-[#FFB800]">
                              <Clock className="h-3 w-3" />
                              Pending
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRemove(req)}
                            className="min-h-[34px] rounded-lg border border-zinc-200 px-2.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-white/[0.1] dark:text-zinc-300 dark:hover:bg-white/[0.05]"
                          >
                            Cancel
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : loadingTracks ? (
        <div className="aftloz-card animate-pulse rounded-2xl border border-zinc-200/80 p-6 dark:border-white/[0.08]">
          <div className="h-5 w-48 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="mt-4 h-20 rounded-xl bg-zinc-100 dark:bg-[var(--aftloz-bg)]" />
        </div>
      ) : displayedTracks.length === 0 ? (
        <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-8 text-center dark:border-white/[0.08]">
          <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
            {showcaseTab === 'video' ? 'No video demos yet' : 'No audio demos yet'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {isOwnProfile
              ? 'Hit Drop a Demo to post your first one.'
              : `@${username ?? 'member'} hasn't dropped any ${
                  showcaseTab === 'video' ? 'video demos' : 'audio demos'
                } yet.`}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {displayedTracks.map((track) => (
            <TrackCard
              key={track.id}
              track={track}
              currentUserId={currentUserId}
              currentProvider={currentProvider}
              isOwner={isOwner}
              onToggleReaction={onToggleReaction}
              onAddComment={onAddComment}
              onDeleteComment={onDeleteComment}
              onEditTrack={onEditTrack}
              onDeleteTrack={onDeleteTrack}
              onSuggestGenre={onSuggestGenre}
              onOfferTrade={onOfferTrade}
              onNavigateToProfile={onNavigateToProfile}
              onRequireSignIn={onRequireSignIn}
            />
          ))}
        </div>
      )}
    </section>
  );
}
