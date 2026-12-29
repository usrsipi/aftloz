import {
  ArrowLeftRight,
  Bookmark,
  Check,
  Crown,
  Disc3,
  Film,
  Link2,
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
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {shareOrCopyTrackLink, useSavedTracks} from '../../context/SavedTracksContext';
import {useToast} from '../../context/ToastContext';
import {optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {isEmbedMediaType} from '../../lib/embedMedia';
import {getSupabaseClient} from '../../lib/supabase';
import {cleanDisplayTitle, formatAudioTime, formatRelativeTime} from '../../lib/formatters';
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
import {
  SpotifyBrandIcon,
  TikTokLogoIcon,
  YouTubeBrandIcon,
} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {OgFoundingBadge} from '../og/OgFoundingBadge';
import {CountryFlag} from '../profile/CountryFlag';
import {EmbedPlayerCard} from './EmbedPlayerCard';
import {VideoSnippetPlayer} from './VideoSnippetPlayer';
import {WaveformPlayer} from './WaveformPlayer';

const persistedCoverIds = new Set<string>();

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
  onOpenFullPlayer?: (track: TrackWithDetails) => void;
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

export function TrackCard({
  track,
  currentUserId,
  currentProvider,
  isOwner = false,
  isTimedOut = false,
  viewMode = 'grid',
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
  onOpenFullPlayer,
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
  const playsCount = Math.max(0, Number(track.plays_count ?? 0));
  const safeCoverUrl = isSafeHttpUrl(track.cover_url) ? track.cover_url! : null;
  const coverThemeMeta = getCoverThemeOption(track.cover_theme);
  const isSpotifyShare = track.media_type === 'spotify';

  const mediaBrandIcon =
    track.media_type === 'youtube' ? (
      <span title="YouTube" className="inline-flex shrink-0 items-center text-[#C2847C]">
        <YouTubeBrandIcon className="h-3.5 w-3.5" />
      </span>
    ) : track.media_type === 'spotify' ? (
      <span title="Spotify" className="inline-flex shrink-0 items-center text-[#739F82]">
        <SpotifyBrandIcon className="h-3.5 w-3.5" />
      </span>
    ) : track.media_type === 'tiktok' ? (
      <span title="TikTok" className="inline-flex shrink-0 items-center text-zinc-700 dark:text-zinc-300">
        <TikTokLogoIcon className="h-3 w-3" />
      </span>
    ) : null;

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
        onClick={onOpenFullPlayer ? () => onOpenFullPlayer(track) : undefined}
        className={`aftloz-card aftloz-feed-item min-w-0 rounded-xl border px-3.5 py-3 transition-colors ${
          onOpenFullPlayer ? 'cursor-pointer' : ''
        } ${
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
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenAuthor(e.currentTarget);
                  }}
                  className={`inline-flex min-w-0 items-center gap-1.5 text-xs font-medium hover:underline ${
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
                  <CountryFlag code={track.profile?.country_code} size="xs" />
                  {isVipFounder ? (
                    <Crown className="h-3 w-3 shrink-0 text-[var(--aftloz-accent)]" aria-label="Owner" />
                  ) : null}
                </button>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  <span className="truncate">{displayName}</span>
                  <CountryFlag code={track.profile?.country_code} size="xs" />
                </span>
              )}

              <CrewInlineBadge crew={track.profile?.crew} />
              <OgFoundingBadge ogNumber={track.profile?.og_number} />

              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">·</span>
              {mediaBrandIcon}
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

          <div
            className="flex shrink-0 items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <span
              className="inline-flex min-h-[32px] items-center gap-1 px-1.5 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400"
              title={`${playsCount} plays`}
              aria-label={`${playsCount} plays`}
            >
              <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              <span>{playsCount.toLocaleString()}</span>
            </span>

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
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/[0.09] dark:hover:text-white'
              }`}
            >
              <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
              {likeCount > 0 ? (
                <span className="font-mono text-[11px] tabular-nums">{likeCount}</span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenFullPlayer) {
                  onOpenFullPlayer(track);
                } else {
                  setCommentsExpanded((prev) => !prev);
                }
              }}
              aria-expanded={onOpenFullPlayer ? undefined : commentsExpanded}
              aria-label={
                track.comments.length > 0
                  ? `Comments (${track.comments.length})`
                  : 'Comments'
              }
              className={`flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors ${
                commentsExpanded && !onOpenFullPlayer
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/[0.09] dark:hover:text-white'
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
                  ? 'aftloz-accent-soft hover:brightness-110'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:bg-white/[0.09] dark:hover:text-white'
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
              className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:bg-white/[0.09] dark:hover:text-white"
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
                    className="min-h-[30px] rounded-lg bg-[#8C5249] px-2 text-[11px] font-bold text-white"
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
                    className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-400 hover:bg-[#B87A70]/12 hover:text-[#B87A70]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )
            ) : null}
          </div>
        </div>

        {/* Slim Interactive Waveform (Audio) or Toggle Strip (Video) */}
        <div className="mt-2.5" onClick={(e) => e.stopPropagation()}>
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

  const platformCardClass =
    track.media_type === 'youtube'
      ? 'border-red-500/20 bg-red-500/[0.02] hover:border-red-500/35 dark:border-red-400/20 dark:bg-red-500/[0.025] dark:hover:border-red-400/35'
      : track.media_type === 'spotify'
        ? 'border-emerald-500/20 bg-emerald-500/[0.02] hover:border-emerald-500/35 dark:border-emerald-400/20 dark:bg-emerald-500/[0.025] dark:hover:border-emerald-400/35'
        : track.media_type === 'tiktok'
          ? 'border-[#25F4EE]/25 bg-gradient-to-br from-[#25F4EE]/[0.03] via-transparent to-[#FE2C55]/[0.03] shadow-[inset_0_0_0_1px_rgba(254,44,85,0.1)] hover:border-[#25F4EE]/40 dark:border-[#25F4EE]/22 dark:hover:border-[#25F4EE]/40'
          : 'border-zinc-200/75 hover:border-zinc-300 dark:border-white/[0.06] dark:hover:border-white/[0.14]';

  return (
    <motion.article
      id={`track-${track.id}`}
      initial={{opacity: 0, y: 10}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.2, ease: [0.22, 1, 0.36, 1]}}
      onClick={onOpenFullPlayer ? () => onOpenFullPlayer(track) : undefined}
      className={`aftloz-card aftloz-feed-item flex h-full min-w-0 flex-col justify-between rounded-2xl border p-3.5 transition-colors duration-150 ${
        onOpenFullPlayer ? 'cursor-pointer' : ''
      } ${
        isHighlighted
          ? 'border-[var(--aftloz-accent)] ring-1 ring-[var(--aftloz-accent)]/30'
          : isPlayingHere
            ? 'border-[var(--aftloz-accent-border)]'
            : platformCardClass
      }`}
    >
      <div className="min-w-0">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {handleUsername ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenAuthor(e.currentTarget);
                }}
                aria-label={`Preview ${displayName} profile`}
                className="shrink-0 rounded-full transition-opacity hover:opacity-85"
              >
                <UserAvatar
                  username={handleUsername}
                  avatarUrl={track.profile?.avatar_url}
                  isOwner={isVipFounder}
                  rankRingClass={authorRank.ringClass}
                  size="xs"
                />
              </button>
            ) : (
              <UserAvatar
                username={handleUsername}
                avatarUrl={track.profile?.avatar_url}
                isOwner={isVipFounder}
                rankRingClass={authorRank.ringClass}
                size="xs"
              />
            )}

            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-1 text-xs">
                {handleUsername ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenAuthor(e.currentTarget);
                    }}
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
                <CountryFlag code={track.profile?.country_code} size="xs" />
                <CrewInlineBadge crew={track.profile?.crew} />
                <OgFoundingBadge ogNumber={track.profile?.og_number} />
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="whitespace-nowrap">{formatRelativeTime(track.created_at)}</span>
                {!isUndeterminedGenre ? (
                  <>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
                    <span className="truncate">{genreLabel}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div
            className="flex shrink-0 items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {mediaBrandIcon}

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
                  className="flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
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
                            className="flex-1 rounded-lg bg-[#8C5249] px-2 py-1.5 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-50"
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
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#B87A70] hover:bg-[#B87A70]/12"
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

        {/* Cover Artwork + Title & Notes (fixed compact height for uniform row alignment) */}
        <div className="mt-3 flex min-h-[44px] min-w-0 items-center gap-2.5">
          {safeCoverUrl || track.cover_theme || isEmbedMediaType(track.media_type) ? (
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border transition-colors ${
                isPlayingHere
                  ? 'border-[var(--aftloz-accent)]'
                  : safeCoverUrl
                    ? 'border-zinc-200/70 dark:border-white/[0.08]'
                    : track.media_type === 'youtube'
                      ? 'border-red-500/25 bg-red-500/12 text-[#E06C62]'
                      : track.media_type === 'spotify'
                        ? 'border-emerald-500/25 bg-emerald-500/12 text-[#64B883]'
                        : track.media_type === 'tiktok'
                          ? 'border-[#25F4EE]/30 bg-gradient-to-br from-[#25F4EE]/15 via-zinc-900 to-[#FE2C55]/15 text-white'
                          : 'border-zinc-200/70 dark:border-white/[0.08]'
              }`}
              style={{
                background:
                  safeCoverUrl || isEmbedMediaType(track.media_type)
                    ? undefined
                    : coverThemeMeta.gradient,
              }}
            >
              {safeCoverUrl ? (
                <img
                  src={safeCoverUrl}
                  alt={track.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : track.media_type === 'youtube' ? (
                <YouTubeBrandIcon className="h-5 w-5" />
              ) : track.media_type === 'spotify' ? (
                <SpotifyBrandIcon className="h-5 w-5" />
              ) : track.media_type === 'tiktok' ? (
                <TikTokLogoIcon className="h-5 w-5" />
              ) : track.media_type === 'video' ? (
                <Film className="h-4.5 w-4.5" style={{color: coverThemeMeta.accentText}} />
              ) : (
                <Disc3
                  className={`h-4.5 w-4.5 ${isPlayingLive ? 'animate-spin' : ''}`}
                  style={{color: coverThemeMeta.accentText, animationDuration: '4s'}}
                />
              )}
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="truncate font-display text-[14px] font-bold leading-snug tracking-tight text-zinc-900 dark:text-[#F4F2EE]">
                {cleanDisplayTitle(track.title)}
              </h2>
              {isPlayingLive ? <EqualizerBars playing className="shrink-0" /> : null}
            </div>

            {track.description ? (
              <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                {track.description}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                {isEmbedMediaType(track.media_type)
                  ? track.media_type === 'spotify'
                    ? 'Spotify listen'
                    : track.media_type === 'tiktok'
                      ? 'TikTok clip'
                      : 'YouTube drop'
                  : track.media_type === 'video'
                    ? 'Video demo'
                    : 'Audio demo'}
              </p>
            )}
          </div>
        </div>

        {/* Fixed-height uniform Media Stage (156px) so ALL 4-col rows align horizontally */}
        <div
          className="mt-3 h-[156px] w-full overflow-hidden rounded-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {isEmbedMediaType(track.media_type) ? (
            <EmbedPlayerCard
              trackId={track.id}
              url={track.audio_url}
              title={track.title}
              coverUrl={safeCoverUrl}
              gridFacade
              onActivateFacade={
                onOpenFullPlayer ? () => onOpenFullPlayer(track) : undefined
              }
              onCoverResolved={
                canManagePost && !safeCoverUrl
                  ? (thumbUrl) => {
                      if (persistedCoverIds.has(track.id)) return;
                      persistedCoverIds.add(track.id);
                      try {
                        void getSupabaseClient()
                          .from('tracks')
                          .update({cover_url: thumbUrl})
                          .eq('id', track.id);
                      } catch {
                        // Non-critical thumbnail backfill
                      }
                    }
                  : undefined
              }
            />
          ) : track.media_type === 'video' ? (
            <div className="flex h-full flex-col justify-center overflow-hidden rounded-xl bg-[#09090A]">
              <VideoSnippetPlayer
                trackId={track.id}
                videoUrl={track.audio_url}
                initialDurationSeconds={track.duration_seconds}
                title={track.title}
                authorName={displayName}
                compactStage
              />
            </div>
          ) : (
            <div className="flex h-full flex-col justify-center rounded-xl border border-zinc-200/75 bg-zinc-50/70 p-2.5 dark:border-white/[0.06] dark:bg-[#0D0D10]">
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
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions — Strictly sidebar-proof */}
      <div className="min-w-0" onClick={(e) => e.stopPropagation()}>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 border-t border-zinc-100 pt-2.5 dark:border-white/[0.05]">
          <div className="flex min-w-0 items-center gap-1.5">
            <ReactionBar
              compact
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

            <span
              className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400"
              title={`${playsCount} plays`}
              aria-label={`${playsCount} plays`}
            >
              <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              <span>{playsCount.toLocaleString()}</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {!isOwnPost && !isSpotifyShare && onOfferTrade ? (
              <button
                type="button"
                disabled={isTimedOut}
                onClick={handleTradeClick}
                title="Offer trade"
                aria-label="Offer trade"
                className="aftloz-accent-soft inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition-colors hover:brightness-105 disabled:opacity-50"
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                <span>Trade</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                if (onOpenFullPlayer) {
                  onOpenFullPlayer(track);
                } else {
                  setCommentsExpanded((prev) => !prev);
                }
              }}
              aria-expanded={onOpenFullPlayer ? undefined : commentsExpanded}
              aria-label={
                track.comments.length > 0
                  ? `Comments (${track.comments.length})`
                  : 'Comments'
              }
              title="Comments & details"
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                commentsExpanded && !onOpenFullPlayer
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300 dark:hover:bg-white/[0.05] dark:hover:text-white'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono tabular-nums">{track.comments.length}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleSave}
              aria-pressed={saved}
              aria-label={saved ? 'Remove from saved' : 'Save demo'}
              title={saved ? 'Saved' : 'Save demo'}
              className={`inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border transition-colors ${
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
              className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-white"
            >
              {copiedLink ? (
                <Check className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {!onOpenFullPlayer && commentsExpanded ? (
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
