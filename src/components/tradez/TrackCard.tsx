import {
  ArrowLeftRight,
  Bookmark,
  Check,
  Crown,
  Disc3,
  Film,
  Gamepad2,
  Instagram,
  Link2,
  MessageSquare,
  MoreHorizontal,
  Music2,
  Pause,
  Pencil,
  Play,
  Radio,
  Tag,
  ThumbsUp,
  Trash2,
  Tv2,
  Youtube,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {shareOrCopyTrackLink, useSavedTracks} from '../../context/SavedTracksContext';
import {useToast} from '../../context/ToastContext';
import {optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {isEmbedMediaType} from '../../lib/embedMedia';
import {formatAudioTime, formatRelativeTime} from '../../lib/formatters';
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
import {CrewInlineBadge} from '../crew/CrewInlineBadge';
import {CommentSection} from '../interactions/CommentSection';
import {ReactionBar} from '../interactions/ReactionBar';
import {EqualizerBars} from '../layout/MotionPrimitives';
import {UserAvatar} from '../layout/UserAvatar';
import {EmbedPlayerCard} from './EmbedPlayerCard';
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
  const {showError, showSuccess} = useToast();
  const {isSaved, toggleSaved} = useSavedTracks();
  const isPlayingLive = activeTrackId === track.id && isPlaying;
  const saved = isSaved(track.id);

  const [commentsExpanded, setCommentsExpanded] = useState(autoExpandComments);
  const [compactVideoOpen, setCompactVideoOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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
  const isSpotifyShare = track.media_type === 'spotify';

  const socialLinks = useMemo(() => {
    const p = track.profile;
    if (!p) return [];
    const items: Array<{key: string; label: string; href: string; kind: 'yt' | 'tt' | 'ig' | 'rb'}> = [];
    if (isSafeHttpUrl(p.youtube_url)) {
      items.push({key: 'yt', label: 'YouTube', href: p.youtube_url!, kind: 'yt'});
    }
    if (isSafeHttpUrl(p.tiktok_url)) {
      items.push({key: 'tt', label: 'TikTok', href: p.tiktok_url!, kind: 'tt'});
    }
    if (isSafeHttpUrl(p.instagram_url)) {
      items.push({key: 'ig', label: 'Instagram', href: p.instagram_url!, kind: 'ig'});
    }
    if (isSafeHttpUrl(p.roblox_url)) {
      items.push({key: 'rb', label: 'Roblox', href: p.roblox_url!, kind: 'rb'});
    }
    return items;
  }, [track.profile]);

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

  const optimizedAudioUrl = useMemo(
    () => (track.media_type === 'audio' ? optimizeAudioStreamUrl(track.audio_url) : ''),
    [track.media_type, track.audio_url],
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

  const handleToggleSave = () => {
    const added = toggleSaved(track.id);
    showSuccess(added ? 'Saved to bookmarks' : 'Removed from saved');
  };

  const handleShareLink = async () => {
    const result = await shareOrCopyTrackLink(track.id, track.title);
    if (result === 'copied') {
      setCopiedLink(true);
      showSuccess('Link copied', 'Share this demo anywhere.');
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedLink(false), 1800);
    } else if (result === 'shared') {
      showSuccess('Shared demo link');
    } else {
      showError('Could not copy link');
    }
  };

  if (viewMode === 'compact') {
    return (
      <motion.article
        id={`track-${track.id}`}
        initial={{opacity: 0, y: 6}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.18, ease: [0.22, 1, 0.36, 1]}}
        className={`aftloz-card aftloz-feed-item rounded-xl border px-3.5 py-3 transition-colors ${
          isHighlighted
            ? 'border-[var(--aftloz-accent)] ring-1 ring-[var(--aftloz-accent)]/35'
            : isPlayingHere
              ? 'border-[var(--aftloz-accent-border)]'
              : 'border-zinc-200/80 hover:border-zinc-300 dark:border-white/[0.07] dark:hover:border-white/[0.14]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {handleUsername ? (
                <button
                  type="button"
                  onClick={(e) => handleOpenAuthor(e.currentTarget)}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium hover:underline ${
                    isVipFounder
                      ? 'text-[var(--aftloz-accent)]'
                      : 'text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  <UserAvatar
                    username={handleUsername}
                    avatarUrl={track.profile?.avatar_url}
                    isOwner={isVipFounder}
                    rankRingClass={authorRank.ringClass}
                    size="xs"
                  />
                  <span className="truncate">{displayName}</span>
                  {isVipFounder ? (
                    <Crown className="h-3 w-3 shrink-0 text-[var(--aftloz-accent)]" aria-label="Owner" />
                  ) : null}
                </button>
              ) : (
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  {displayName}
                </span>
              )}

              <CrewInlineBadge crew={track.profile?.crew} />

              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">·</span>
              <h2 className="truncate font-display text-sm font-bold text-zinc-900 dark:text-white">
                {track.title}
              </h2>
              {!isUndeterminedGenre ? (
                <>
                  <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">·</span>
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    {genreLabel}
                  </span>
                </>
              ) : null}
              <span className="hidden text-[11px] text-zinc-400 sm:inline">
                · {formatRelativeTime(track.created_at)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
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
              className={`flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-transform duration-150 active:scale-90 disabled:opacity-50 ${
                likeReaction?.reactedByMe
                  ? 'aftloz-accent-soft'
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
              className={`flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors ${
                commentsExpanded
                  ? 'aftloz-accent-soft'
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

            <button
              type="button"
              onClick={handleToggleSave}
              aria-pressed={saved}
              aria-label={saved ? 'Remove from saved' : 'Save demo'}
              title={saved ? 'Saved' : 'Save demo'}
              className={`flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border transition-colors ${
                saved
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => void handleShareLink()}
              aria-label="Copy link to demo"
              title={copiedLink ? 'Copied!' : 'Copy link'}
              className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:text-white"
            >
              {copiedLink ? (
                <Check className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            {!isOwnPost && !isSpotifyShare && onOfferTrade ? (
              <button
                type="button"
                disabled={isTimedOut}
                onClick={handleTradeClick}
                className="aftloz-accent-soft flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-colors hover:brightness-105 disabled:opacity-50"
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
                    className="min-h-[30px] rounded-lg bg-rose-600 px-2 text-[11px] font-bold text-white"
                  >
                    {deleting ? '...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[30px] px-1.5 text-[11px] text-zinc-500"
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
                      className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete post"
                    className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/12 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )
            ) : null}
          </div>
        </div>

        {/* Slim Interactive Waveform (Audio) or Toggle Strip (Video) */}
        <div className="mt-2.5">
          {isEmbedMediaType(track.media_type) ? (
            <EmbedPlayerCard
              trackId={track.id}
              url={track.audio_url}
              title={track.title}
              coverUrl={safeCoverUrl}
              compact
            />
          ) : track.media_type === 'audio' ? (
            <WaveformPlayer
              variant="compact"
              trackId={track.id}
              audioUrl={optimizedAudioUrl || track.audio_url}
              initialDurationSeconds={track.duration_seconds}
              trackTitle={track.title}
              authorName={displayName}
              coverUrl={safeCoverUrl}
              coverTheme={track.cover_theme ?? coverThemeMeta.id}
              waveformPeaks={track.waveform_peaks ?? null}
            />
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setCompactVideoOpen((prev) => !prev)}
                className="flex w-full items-center justify-between rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300"
              >
                <span className="flex items-center gap-2">
                  {compactVideoOpen ? (
                    <Pause className="aftloz-accent-text h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="aftloz-accent-text h-3.5 w-3.5 fill-current" />
                  )}
                  <span>{compactVideoOpen ? 'Hide video player' : 'Watch video demo'}</span>
                </span>
                {track.duration_seconds ? (
                  <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                    {formatAudioTime(track.duration_seconds)}
                  </span>
                ) : null}
              </button>

              {compactVideoOpen ? (
                <VideoSnippetPlayer
                  trackId={track.id}
                  videoUrl={track.audio_url}
                  initialDurationSeconds={track.duration_seconds}
                  title={track.title}
                  authorName={displayName}
                />
              ) : null}
            </div>
          )}
        </div>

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
      initial={{opacity: 0, y: 10}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.2, ease: [0.22, 1, 0.36, 1]}}
      className={`aftloz-card aftloz-feed-item rounded-2xl border transition-colors duration-150 ${
        viewMode === 'grid' ? 'flex flex-col justify-between p-4' : 'p-4 sm:p-5'
      } ${
        isHighlighted
          ? 'border-[var(--aftloz-accent)] ring-1 ring-[var(--aftloz-accent)]/35'
          : isPlayingHere
            ? 'border-[var(--aftloz-accent-border)]'
            : 'border-zinc-200/75 hover:border-zinc-300 dark:border-white/[0.06] dark:hover:border-white/[0.12]'
      }`}
    >
      <div>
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
                      ? 'text-[var(--aftloz-accent)]'
                      : 'text-zinc-900 hover:text-[var(--aftloz-accent)] dark:text-zinc-100'
                  }`}
                >
                  <span className={`truncate ${isVipFounder ? 'aftloz-owner-rainbow' : ''}`}>
                    {displayName}
                  </span>
                  {isVipFounder ? (
                    <Crown
                      className="h-3 w-3 shrink-0 text-[var(--aftloz-accent)]"
                      aria-label="Owner"
                    />
                  ) : null}
                </button>
              ) : (
                <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                  {displayName}
                </span>
              )}

              <CrewInlineBadge crew={track.profile?.crew} />

              {socialLinks.length > 0 && viewMode !== 'grid' ? (
                <span className="hidden items-center gap-1 sm:inline-flex">
                  {socialLinks.map((s) => (
                    <a
                      key={s.key}
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={s.label}
                      aria-label={`${displayName} on ${s.label}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex h-5 w-5 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-500 dark:hover:bg-white/[0.08] dark:hover:text-zinc-200"
                    >
                      {s.kind === 'yt' ? (
                        <Youtube className="h-3 w-3" aria-hidden="true" />
                      ) : s.kind === 'tt' ? (
                        <Music2 className="h-3 w-3" aria-hidden="true" />
                      ) : s.kind === 'ig' ? (
                        <Instagram className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Gamepad2 className="h-3 w-3" aria-hidden="true" />
                      )}
                    </a>
                  ))}
                </span>
              ) : null}

              {authorRank.level > 1 && !isVipFounder ? (
                <>
                  <span aria-hidden="true" className="hidden sm:inline text-zinc-300 dark:text-zinc-700">·</span>
                  <span className="hidden sm:inline shrink-0 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    {authorRank.title}
                  </span>
                </>
              ) : null}

              <span aria-hidden="true" className="shrink-0 text-zinc-300 dark:text-zinc-700">
                ·
              </span>
              <span className="shrink-0 whitespace-nowrap text-[11px]">
                {formatRelativeTime(track.created_at)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!isUndeterminedGenre ? (
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {genreLabel}
              </span>
            ) : null}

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
                    className="aftloz-card absolute right-0 top-full z-20 mt-1 w-44 rounded-xl border border-zinc-200/80 p-1 shadow-xl dark:border-white/[0.08]"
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
                        className="aftloz-accent-text flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold hover:bg-zinc-100 disabled:opacity-50 dark:hover:bg-white/[0.06]"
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
                            className="flex-1 rounded-lg bg-rose-600 px-2 py-1.5 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-50"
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
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-rose-500 hover:bg-rose-500/12"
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
          {(safeCoverUrl || track.cover_theme) &&
          !(viewMode === 'grid' && isEmbedMediaType(track.media_type)) ? (
            <div
              className={`flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-xl border transition-colors ${
                isPlayingHere
                  ? 'border-[var(--aftloz-accent)]'
                  : 'border-zinc-200/70 dark:border-white/[0.08]'
              }`}
              style={{
                background: safeCoverUrl ? undefined : coverThemeMeta.gradient,
              }}
            >
              {safeCoverUrl ? (
                <img
                  src={safeCoverUrl}
                  alt={track.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : track.media_type === 'spotify' ? (
                <Radio className="h-5 w-5" style={{color: coverThemeMeta.accentText}} />
              ) : track.media_type === 'youtube' || track.media_type === 'tiktok' ? (
                <Tv2 className="h-5 w-5" style={{color: coverThemeMeta.accentText}} />
              ) : track.media_type === 'video' ? (
                <Film className="h-5 w-5" style={{color: coverThemeMeta.accentText}} />
              ) : (
                <Disc3
                  className={`h-5 w-5 ${isPlayingLive ? 'animate-spin' : ''}`}
                  style={{color: coverThemeMeta.accentText, animationDuration: '4s'}}
                />
              )}
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2
                className={`font-display font-bold leading-snug tracking-tight text-zinc-900 dark:text-white ${
                  viewMode === 'grid' ? 'text-base' : 'text-[17px]'
                }`}
              >
                {track.title}
              </h2>
              {isPlayingLive ? <EqualizerBars playing className="shrink-0" /> : null}
            </div>

            {track.description ? (
              <p
                className={`mt-1 whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 ${
                  viewMode === 'grid' ? 'md:line-clamp-2' : ''
                }`}
              >
                {track.description}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-3.5">
          {isEmbedMediaType(track.media_type) ? (
            <EmbedPlayerCard
              trackId={track.id}
              url={track.audio_url}
              title={track.title}
              coverUrl={safeCoverUrl}
              gridFacade={viewMode === 'grid' && !isSpotifyShare}
            />
          ) : track.media_type === 'video' ? (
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
              waveformPeaks={track.waveform_peaks ?? null}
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isOwnPost && !isSpotifyShare && onOfferTrade ? (
              <button
                type="button"
                disabled={isTimedOut}
                onClick={handleTradeClick}
                className="aftloz-touch aftloz-accent-soft flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition-colors hover:brightness-105 disabled:opacity-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Trade</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setCommentsExpanded((prev) => !prev)}
              aria-expanded={commentsExpanded}
              className={`aftloz-touch flex min-h-[38px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                commentsExpanded
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300 dark:hover:bg-white/[0.05]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">
                {track.comments.length > 0
                  ? `Comments (${track.comments.length})`
                  : 'Comments'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleSave}
              aria-pressed={saved}
              aria-label={saved ? 'Remove from saved' : 'Save demo'}
              title={saved ? 'Saved' : 'Save demo'}
              className={`aftloz-touch flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl border transition-colors ${
                saved
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-white'
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => void handleShareLink()}
              aria-label="Copy link to demo"
              title={copiedLink ? 'Copied!' : 'Copy link'}
              className="aftloz-touch flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-white"
            >
              {copiedLink ? (
                <Check className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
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
