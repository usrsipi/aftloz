import {
  ArrowLeftRight,
  Crown,
  Disc3,
  Film,
  MessageSquare,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Tag,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useAudioPlayer, type ActiveTrackMeta} from '../../context/AudioPlayerContext';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {useToast} from '../../context/ToastContext';
import {optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {formatAudioTime, formatFileSize, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import {isSafeHttpUrl} from '../../lib/validation';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type FeedViewMode,
  type KlipyMediaType,
  type ReactionEmoji,
  type TrackWithDetails,
} from '../../types/database';
import {CommentSection} from '../interactions/CommentSection';
import {ReactionBar} from '../interactions/ReactionBar';
import {EqualizerBars} from '../layout/MotionPrimitives';
import {UserAvatar} from '../layout/UserAvatar';
import {VideoSnippetPlayer} from './VideoSnippetPlayer';
import {WaveformPlayer} from './WaveformPlayer';

interface TrackCardProps {
  track: TrackWithDetails;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isOwner?: boolean;
  isTimedOut?: boolean;
  viewMode?: FeedViewMode;
  isHighlighted?: boolean;
  autoExpandComments?: boolean;
  allowCommentLikes?: boolean;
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
    media?: {
      url: string;
      type: KlipyMediaType;
    } | null,
  ) => Promise<void>;
  onDeleteComment: (trackId: string, commentId: string) => Promise<void>;
  onToggleCommentLike?: (trackId: string, commentId: string) => Promise<void> | void;
  onEditTrack?: (track: TrackWithDetails) => void;
  onDeleteTrack: (trackId: string) => Promise<void>;
  onSuggestGenre?: (track: TrackWithDetails) => void;
  onOfferTrade?: (track: TrackWithDetails) => void;
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

function CompactAudioPlayButton({
  trackId,
  audioUrl,
  meta,
}: {
  trackId: string;
  audioUrl: string;
  meta: ActiveTrackMeta;
}) {
  const {
    activeTrackId,
    isPlaying,
    requestPlay,
    togglePlayPause,
    updateTrackMeta,
  } = useAudioPlayer();

  const optimizedUrl = useMemo(() => optimizeAudioStreamUrl(audioUrl), [audioUrl]);
  const fullMeta = useMemo<ActiveTrackMeta>(
    () => ({
      ...meta,
      audioUrl: optimizedUrl,
    }),
    [meta, optimizedUrl],
  );

  useEffect(() => {
    updateTrackMeta(trackId, fullMeta);
  }, [trackId, fullMeta, updateTrackMeta]);

  const isActive = activeTrackId === trackId && isPlaying;

  const togglePlay = () => {
    if (activeTrackId === trackId) {
      togglePlayPause();
      return;
    }
    requestPlay(trackId, fullMeta);
  };

  return (
    <button
      type="button"
      onClick={togglePlay}
      aria-label={isActive ? 'Pause demo' : 'Play demo'}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95 ${
        isActive
          ? 'aftloz-accent-bg shadow-md ring-2 ring-[var(--aftloz-accent)]/40'
          : 'border border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:border-[var(--aftloz-accent)] hover:text-[var(--aftloz-accent)] dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100'
      }`}
    >
      {isActive ? (
        <Pause className="h-4 w-4 fill-current" />
      ) : (
        <Play className="ml-0.5 h-4 w-4 fill-current" />
      )}
    </button>
  );
}

export function TrackCard({
  track,
  currentUserId,
  currentProvider,
  isOwner = false,
  isTimedOut = false,
  viewMode = 'list',
  isHighlighted = false,
  autoExpandComments = false,
  allowCommentLikes = false,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onToggleCommentLike,
  onEditTrack,
  onDeleteTrack,
  onSuggestGenre,
  onOfferTrade,
  onNavigateToProfile,
  onRequireSignIn,
}: TrackCardProps) {
  const {activeTrackId, isPlaying} = useAudioPlayer();
  const popover = useProfilePopover();
  const {showError} = useToast();
  const isPlayingLive = activeTrackId === track.id && isPlaying;

  const [commentsExpanded, setCommentsExpanded] = useState(autoExpandComments);
  const [compactVideoOpen, setCompactVideoOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (autoExpandComments) {
      setCommentsExpanded(true);
    }
  }, [autoExpandComments]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const isPlayingHere = activeTrackId === track.id;
  const isOwnPost = Boolean(
    currentUserId &&
      track.user_id === currentUserId &&
      (!track.provider || !currentProvider || track.provider === currentProvider),
  );
  const canManagePost = isOwnPost || isOwner;
  const isVipFounder = track.profile?.is_owner === true;

  const handleUsername = track.profile?.username;
  const displayName = getDisplayName(track.profile, '@member');

  const genreLabel = track.genre?.trim() || UNDETERMINED_GENRE;
  const isUndeterminedGenre = genreLabel === UNDETERMINED_GENRE;

  const likeReaction = track.reactions.find((r) => r.emoji === 'like');
  const likeCount = likeReaction?.count ?? 0;
  const safeCoverUrl = isSafeHttpUrl(track.cover_url) ? track.cover_url! : null;
  const coverThemeMeta = getCoverThemeOption(track.cover_theme);

  const hasOverflowActions = Boolean(
    canManagePost || (onSuggestGenre && isUndeterminedGenre),
  );

  const authorRank = useMemo(
    () =>
      getRankInfo(
        calculateMemberPoints({
          dropsCount: 1,
          tradeWinsCount: track.profile?.successful_trades_count ?? 0,
          fireCount: likeCount,
          streakDays: track.profile?.streak_days ?? 0,
        }),
      ),
    [
      track.profile?.successful_trades_count,
      track.profile?.streak_days,
      likeCount,
    ],
  );

  const trackMeta = useMemo<ActiveTrackMeta>(
    () => ({
      id: track.id,
      title: track.title,
      author: displayName,
      mediaType: track.media_type,
      audioUrl:
        track.media_type === 'audio' ? optimizeAudioStreamUrl(track.audio_url) : undefined,
      coverUrl: safeCoverUrl,
      coverTheme: track.cover_theme ?? coverThemeMeta.id,
      durationSeconds: track.duration_seconds,
    }),
    [
      track.id,
      track.title,
      track.media_type,
      track.audio_url,
      track.cover_theme,
      track.duration_seconds,
      displayName,
      safeCoverUrl,
      coverThemeMeta.id,
    ],
  );

  const handleOpenAuthor = (el: HTMLElement) => {
    if (popover && track.profile) {
      popover.openPopover(track.profile, el);
      return;
    }
    if (handleUsername && onNavigateToProfile) {
      onNavigateToProfile(handleUsername);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDeleteTrack(track.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
      setMenuOpen(false);
    }
  };

  const handleTradeClick = () => {
    if (isTimedOut) {
      showError('Timed out', 'You cannot start trades while timed out.');
      return;
    }
    if (!currentUserId) {
      if (onRequireSignIn) {
        onRequireSignIn('Sign in with Discord or Google to send a trade offer.');
      } else {
        showError('Sign in required', 'Sign in to offer a trade.');
      }
      return;
    }
    onOfferTrade?.(track);
  };

  if (viewMode === 'compact') {
    return (
      <motion.article
        id={`track-${track.id}`}
        initial={{opacity: 0, y: 8}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.2, ease: [0.22, 1, 0.36, 1]}}
        className={`aftloz-card rounded-xl border px-3.5 py-2.5 transition-all ${
          isHighlighted
            ? 'border-amber-400 ring-2 ring-amber-400/30'
            : isPlayingHere
              ? 'border-[var(--aftloz-accent)] border-l-2 border-l-[var(--aftloz-accent)] shadow-[0_0_24px_-10px_var(--aftloz-glow)]'
              : 'border-zinc-200/80 hover:border-zinc-300 dark:border-white/[0.07] dark:hover:border-white/[0.15]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {track.media_type === 'audio' ? (
              <CompactAudioPlayButton
                trackId={track.id}
                audioUrl={track.audio_url}
                meta={trackMeta}
              />
            ) : (
              <button
                type="button"
                onClick={() => setCompactVideoOpen((prev) => !prev)}
                aria-label={compactVideoOpen ? 'Hide video player' : 'Watch video demo'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95 ${
                  compactVideoOpen
                    ? 'aftloz-accent-bg'
                    : 'border border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:border-[var(--aftloz-accent)] hover:text-[var(--aftloz-accent)] dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100'
                }`}
              >
                {compactVideoOpen ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                )}
              </button>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate font-display text-sm font-bold text-zinc-900 dark:text-white">
                  {track.title}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                    isUndeterminedGenre
                      ? 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-300'
                      : 'aftloz-accent-soft'
                  }`}
                >
                  {genreLabel}
                </span>
                {track.duration_seconds ? (
                  <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                    {formatAudioTime(track.duration_seconds)}
                  </span>
                ) : null}
              </div>

              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                {handleUsername ? (
                  <button
                    type="button"
                    onClick={(e) => handleOpenAuthor(e.currentTarget)}
                    className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                      isVipFounder
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <UserAvatar
                      username={handleUsername}
                      avatarUrl={track.profile?.avatar_url}
                      isOwner={isVipFounder}
                      rankRingClass={authorRank.ringClass}
                      size="xs"
                    />
                    <span className={`truncate ${isVipFounder ? 'aftloz-owner-rainbow' : ''}`}>
                      {displayName}
                    </span>
                    {isVipFounder ? (
                      <Crown className="h-3 w-3 text-amber-400" aria-label="Owner" />
                    ) : null}
                  </button>
                ) : (
                  <span>{displayName}</span>
                )}
                <span>·</span>
                <span>{formatRelativeTime(track.created_at)}</span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={isTimedOut}
              onClick={() => {
                if (isTimedOut) return;
                if (!currentUserId) {
                  onRequireSignIn?.('Sign in with Discord or Google to react.');
                  return;
                }
                void onToggleReaction(track.id, 'like');
              }}
              aria-pressed={Boolean(likeReaction?.reactedByMe)}
              aria-label="Like demo"
              className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2 text-xs font-bold transition-transform duration-150 active:scale-90 disabled:opacity-50 ${
                likeReaction?.reactedByMe
                  ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
              }`}
            >
              <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
              {likeCount > 0 ? (
                <span className="font-mono text-[11px] tabular-nums">{likeCount}</span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setCommentsExpanded((prev) => !prev)}
              aria-expanded={commentsExpanded}
              aria-label={
                track.comments.length > 0
                  ? `Comments (${track.comments.length})`
                  : 'Comments'
              }
              className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2 text-xs font-bold transition-colors ${
                commentsExpanded
                  ? 'border-amber-500/55 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              {track.comments.length > 0 ? (
                <span className="font-mono text-[11px] tabular-nums">
                  {track.comments.length}
                </span>
              ) : null}
            </button>

            {!isOwnPost && onOfferTrade ? (
              <button
                type="button"
                disabled={isTimedOut}
                onClick={handleTradeClick}
                className="aftloz-accent-soft flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-extrabold transition-colors hover:brightness-110 disabled:opacity-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Trade</span>
              </button>
            ) : null}

            {canManagePost ? (
              confirmDelete ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={deleting}
                    className="min-h-[32px] rounded-lg bg-[#FF4D5A] px-2 text-[11px] font-bold text-white"
                  >
                    {deleting ? '...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[32px] px-1.5 text-[11px] text-zinc-500"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <>
                  {onEditTrack ? (
                    <button
                      type="button"
                      onClick={() => onEditTrack(track)}
                      aria-label="Edit post"
                      className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-400 hover:bg-[var(--aftloz-accent-soft)] hover:text-[var(--aftloz-accent)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete post"
                    className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-400 hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )
            ) : null}
          </div>
        </div>

        {compactVideoOpen && track.media_type === 'video' ? (
          <div className="mt-3">
            <VideoSnippetPlayer
              trackId={track.id}
              videoUrl={track.audio_url}
              initialDurationSeconds={track.duration_seconds}
              title={track.title}
              authorName={displayName}
            />
          </div>
        ) : null}

        {commentsExpanded ? (
          <div className="mt-3">
            <CommentSection
              trackId={track.id}
              trackOwnerId={track.user_id}
              trackOwnerProvider={track.provider}
              comments={track.comments}
              currentUserId={currentUserId}
              currentProvider={currentProvider}
              isOwner={isOwner}
              isTimedOut={isTimedOut}
              allowCommentLikes={allowCommentLikes}
              onAddComment={onAddComment}
              onDeleteComment={onDeleteComment}
              onToggleCommentLike={onToggleCommentLike}
              onNavigateToProfile={onNavigateToProfile}
              onRequireSignIn={onRequireSignIn}
            />
          </div>
        ) : null}
      </motion.article>
    );
  }

  return (
    <motion.article
      id={`track-${track.id}`}
      initial={{opacity: 0, y: 12}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.24, ease: [0.22, 1, 0.36, 1]}}
      className={`aftloz-card rounded-2xl border transition-all duration-150 ${
        viewMode === 'grid' ? 'flex flex-col justify-between p-4' : 'p-4 sm:p-5'
      } ${
        isHighlighted
          ? 'border-amber-400 ring-2 ring-amber-400/35 shadow-[0_0_32px_-10px_rgba(245,158,11,0.45)]'
          : isPlayingHere
            ? 'border-[var(--aftloz-accent)] shadow-[0_0_32px_-10px_var(--aftloz-glow)]'
            : isVipFounder
              ? 'border-amber-500/35 shadow-[0_0_26px_-14px_rgba(245,158,11,0.32)]'
              : 'border-zinc-200/80 hover:border-zinc-300 dark:border-white/[0.07] dark:hover:border-white/[0.14]'
      }`}
    >
      <div>
        {/* Single Scannable Header Row: Avatar + Display Name + Rank/VIP + Time | Genre + ... Overflow */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {handleUsername ? (
              <button
                type="button"
                onClick={(e) => handleOpenAuthor(e.currentTarget)}
                aria-label={`Preview ${displayName} profile`}
                className="shrink-0 rounded-full transition-opacity hover:opacity-85"
              >
                <UserAvatar
                  username={handleUsername}
                  avatarUrl={track.profile?.avatar_url}
                  isOwner={isVipFounder}
                  rankRingClass={authorRank.ringClass}
                  size="sm"
                />
              </button>
            ) : (
              <UserAvatar
                username={handleUsername}
                avatarUrl={track.profile?.avatar_url}
                isOwner={isVipFounder}
                rankRingClass={authorRank.ringClass}
                size="sm"
              />
            )}

            <div className="flex min-w-0 items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              {handleUsername ? (
                <button
                  type="button"
                  onClick={(e) => handleOpenAuthor(e.currentTarget)}
                  className={`inline-flex min-w-0 items-center gap-1 truncate font-semibold hover:underline ${
                    isVipFounder
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-zinc-900 hover:text-[var(--aftloz-accent)] dark:text-zinc-100'
                  }`}
                >
                  <span className={`truncate ${isVipFounder ? 'aftloz-owner-rainbow' : ''}`}>
                    {displayName}
                  </span>
                  {isVipFounder ? (
                    <Crown
                      className="h-3 w-3 shrink-0 text-amber-400"
                      aria-label="Owner"
                    />
                  ) : null}
                </button>
              ) : (
                <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                  {displayName}
                </span>
              )}

              {isVipFounder ? (
                <span className="aftloz-owner-badge-rainbow hidden sm:inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-amber-800 dark:text-amber-300">
                  Owner
                </span>
              ) : authorRank.level > 1 ? (
                <span
                  className={`hidden sm:inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[9px] font-bold ${authorRank.badgeClass}`}
                >
                  {authorRank.title}
                </span>
              ) : null}

              <span aria-hidden="true" className="shrink-0">
                ·
              </span>
              <span className="shrink-0 whitespace-nowrap">
                {formatRelativeTime(track.created_at)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                isUndeterminedGenre
                  ? 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-300'
                  : 'aftloz-accent-soft'
              }`}
            >
              <Tag className="h-2.5 w-2.5" aria-hidden="true" />
              <span>{genreLabel}</span>
            </span>

            {hasOverflowActions ? (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen((prev) => !prev);
                    setConfirmDelete(false);
                  }}
                  aria-expanded={menuOpen}
                  aria-label="Post options"
                  className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>

                {menuOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-20 mt-1 w-44 rounded-xl border border-zinc-200/80 bg-white p-1 shadow-xl dark:border-white/[0.08] dark:bg-[#111015]"
                  >
                    {isUndeterminedGenre && onSuggestGenre ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={isTimedOut}
                        onClick={() => {
                          setMenuOpen(false);
                          if (isTimedOut) return;
                          if (!currentUserId) {
                            onRequireSignIn?.('Sign in with Discord or Google to suggest a genre.');
                            return;
                          }
                          onSuggestGenre(track);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-amber-700 hover:bg-amber-500/12 disabled:opacity-50 dark:text-amber-300"
                      >
                        <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Suggest Genre</span>
                      </button>
                    ) : null}

                    {canManagePost && onEditTrack ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onEditTrack(track);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/[0.06]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isOwner && !isOwnPost ? 'Owner Edit' : 'Edit Post'}</span>
                      </button>
                    ) : null}

                    {canManagePost ? (
                      confirmDelete ? (
                        <div className="flex items-center gap-1 px-1.5 py-1">
                          <button
                            type="button"
                            onClick={handleConfirmDelete}
                            disabled={deleting}
                            className="flex-1 rounded-lg bg-[#FF4D5A] px-2 py-1.5 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-50"
                          >
                            {deleting ? 'Deleting...' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            disabled={deleting}
                            className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => setConfirmDelete(true)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#FF4D5A] hover:bg-[#FF4D5A]/12"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isOwner && !isOwnPost ? 'Owner Delete' : 'Delete Post'}</span>
                        </button>
                      )
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Cover Artwork + Title & Notes */}
        <div className="mt-3.5 flex items-start gap-3.5">
          {safeCoverUrl || track.cover_theme ? (
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border transition-all ${
                isPlayingHere
                  ? 'border-[var(--aftloz-accent)] ring-2 ring-[var(--aftloz-accent)]/55'
                  : 'border-white/10'
              }`}
              style={{
                background: safeCoverUrl ? undefined : coverThemeMeta.gradient,
                boxShadow: isPlayingHere
                  ? `0 0 24px -4px var(--aftloz-glow)`
                  : `0 6px 20px -6px ${coverThemeMeta.glow}`,
              }}
            >
              {safeCoverUrl ? (
                <img
                  src={safeCoverUrl}
                  alt={track.title}
                  className="h-full w-full object-cover"
                />
              ) : track.media_type === 'video' ? (
                <Film className="h-5 w-5" style={{color: coverThemeMeta.accentText}} />
              ) : (
                <Disc3
                  className={`h-6 w-6 ${isPlayingLive ? 'animate-spin' : ''}`}
                  style={{color: coverThemeMeta.accentText, animationDuration: '4s'}}
                />
              )}
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2
                className={`font-display font-bold leading-snug tracking-tight text-zinc-900 dark:text-white ${
                  viewMode === 'grid' ? 'text-base' : 'text-lg'
                }`}
              >
                {track.title}
              </h2>
              {isPlayingLive ? <EqualizerBars playing className="shrink-0" /> : null}
            </div>

            {track.description ? (
              <p
                className={`mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 ${
                  viewMode === 'grid' ? 'line-clamp-2' : ''
                }`}
              >
                {track.description}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-3.5">
          {track.media_type === 'video' ? (
            <VideoSnippetPlayer
              trackId={track.id}
              videoUrl={track.audio_url}
              initialDurationSeconds={track.duration_seconds}
              title={track.title}
              authorName={displayName}
            />
          ) : (
            <WaveformPlayer
              trackId={track.id}
              audioUrl={track.audio_url}
              initialDurationSeconds={track.duration_seconds}
              trackTitle={track.title}
              authorName={displayName}
              coverUrl={safeCoverUrl}
              coverTheme={track.cover_theme ?? coverThemeMeta.id}
            />
          )}
        </div>
      </div>

      <div>
        <div className="mt-4 flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <ReactionBar
              reactions={track.reactions}
              disabled={isTimedOut}
              onToggleReaction={(emoji) => {
                if (isTimedOut) return;
                if (!currentUserId) {
                  if (onRequireSignIn) {
                    onRequireSignIn('Sign in with Discord or Google to react.');
                  } else {
                    showError('Sign in required', 'Sign in to react to demos.');
                  }
                  return;
                }
                void onToggleReaction(track.id, emoji);
              }}
            />

            {track.file_size_bytes ? (
              <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
                {track.media_type === 'video' ? 'Video' : 'Audio'} ·{' '}
                {formatFileSize(track.file_size_bytes)}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isOwnPost && onOfferTrade ? (
              <button
                type="button"
                disabled={isTimedOut}
                onClick={handleTradeClick}
                className="aftloz-touch aftloz-accent-soft flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-xs font-extrabold transition-colors hover:brightness-110 disabled:opacity-50"
              >
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                <span>Trade</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setCommentsExpanded((prev) => !prev)}
              aria-expanded={commentsExpanded}
              className={`aftloz-touch flex min-h-[40px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                commentsExpanded
                  ? 'border-amber-500/55 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300 dark:hover:bg-white/[0.05]'
              }`}
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <span className="tabular-nums">
                {track.comments.length > 0
                  ? `Comments (${track.comments.length})`
                  : 'Comments'}
              </span>
            </button>
          </div>
        </div>

        {commentsExpanded ? (
          <CommentSection
            trackId={track.id}
            trackOwnerId={track.user_id}
            trackOwnerProvider={track.provider}
            comments={track.comments}
            currentUserId={currentUserId}
            currentProvider={currentProvider}
            isOwner={isOwner}
            isTimedOut={isTimedOut}
            allowCommentLikes={allowCommentLikes}
            onAddComment={onAddComment}
            onDeleteComment={onDeleteComment}
            onToggleCommentLike={onToggleCommentLike}
            onNavigateToProfile={onNavigateToProfile}
            onRequireSignIn={onRequireSignIn}
          />
        ) : null}
      </div>
    </motion.article>
  );
}
