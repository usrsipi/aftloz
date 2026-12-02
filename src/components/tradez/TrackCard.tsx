import {
  ArrowLeftRight,
  Crown,
  Flame,
  MessageSquare,
  Pause,
  Pencil,
  Play,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {useToast} from '../../context/ToastContext';
import {formatAudioTime, formatFileSize, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type FeedViewMode,
  type ReactionEmoji,
  type TrackWithDetails,
} from '../../types/database';
import {CommentSection} from '../interactions/CommentSection';
import {ReactionBar} from '../interactions/ReactionBar';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {VideoSnippetPlayer} from './VideoSnippetPlayer';
import {WaveformPlayer} from './WaveformPlayer';

interface TrackCardProps {
  track: TrackWithDetails;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isOwner?: boolean;
  viewMode?: FeedViewMode;
  isHighlighted?: boolean;
  autoExpandComments?: boolean;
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

function CompactAudioPlayButton({
  trackId,
  audioUrl,
}: {
  trackId: string;
  audioUrl: string;
}) {
  const {
    activeTrackId,
    registerAudio,
    requestPlay,
    notifyPaused,
    handleTrackEnded,
  } = useAudioPlayer();
  const {showError} = useToast();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = audioRef.current;
    registerAudio(trackId, el);
    return () => {
      registerAudio(trackId, null);
    };
  }, [trackId, registerAudio]);

  const isActive = activeTrackId === trackId && playing;

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      notifyPaused(trackId);
      setPlaying(false);
      return;
    }
    requestPlay(trackId);
    try {
      await el.play();
      setPlaying(true);
    } catch {
      notifyPaused(trackId);
      setPlaying(false);
      showError('Playback failed', 'Could not stream this audio.');
    }
  };

  return (
    <>
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onPause={() => {
          setPlaying(false);
          notifyPaused(trackId);
        }}
        onEnded={() => {
          setPlaying(false);
          handleTrackEnded(trackId);
        }}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => void togglePlay()}
        aria-label={isActive ? 'Pause demo' : 'Play demo'}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all ${
          isActive
            ? 'bg-[#00F0FF] text-[#05080d] shadow-md shadow-[#00F0FF]/25'
            : 'border border-zinc-200 bg-zinc-50 text-zinc-800 hover:border-[#00F0FF]/60 hover:text-cyan-700 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100 dark:hover:text-[#00F0FF]'
        }`}
      >
        {isActive ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="ml-0.5 h-4 w-4 fill-current" />
        )}
      </button>
    </>
  );
}

export function TrackCard({
  track,
  currentUserId,
  currentProvider,
  isOwner = false,
  viewMode = 'list',
  isHighlighted = false,
  autoExpandComments = false,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onEditTrack,
  onDeleteTrack,
  onSuggestGenre,
  onOfferTrade,
  onNavigateToProfile,
  onRequireSignIn,
}: TrackCardProps) {
  const {activeTrackId} = useAudioPlayer();
  const popover = useProfilePopover();
  const {showError} = useToast();

  const [commentsExpanded, setCommentsExpanded] = useState(autoExpandComments);
  const [compactVideoOpen, setCompactVideoOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (autoExpandComments) {
      setCommentsExpanded(true);
    }
  }, [autoExpandComments]);

  const isPlayingHere = activeTrackId === track.id;
  const isOwnPost = Boolean(
    currentUserId &&
      track.user_id === currentUserId &&
      (!track.provider || !currentProvider || track.provider === currentProvider),
  );
  const canManagePost = isOwnPost || isOwner;
  const isVipFounder = track.profile?.is_owner === true;
  const crewSummary = track.profile?.crew ?? null;

  const handleUsername = track.profile?.username;
  const displayName = getDisplayName(track.profile, '@member');
  const handleTag = getHandleTag(track.profile);
  const showHandleInline = hasDistinctDisplayName(track.profile) && handleTag;

  const genreLabel = track.genre?.trim() || UNDETERMINED_GENRE;
  const isUndeterminedGenre = genreLabel === UNDETERMINED_GENRE;

  const totalReactions = track.reactions.reduce((sum, r) => sum + r.count, 0);
  const fireReaction = track.reactions.find((r) => r.emoji === '🔥');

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
    }
  };

  const handleTradeClick = () => {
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
      <article
        id={`track-${track.id}`}
        className={`rounded-xl border bg-white px-3.5 py-2.5 transition-all dark:bg-[var(--aftloz-surface)] ${
          isHighlighted
            ? 'border-[#FFB800] ring-2 ring-[#FFB800]/30'
            : isPlayingHere
              ? 'border-[#00F0FF]/55 shadow-[0_0_20px_-10px_rgba(0,240,255,0.45)]'
              : 'border-zinc-200 hover:border-zinc-300 dark:border-[#1f2432] dark:hover:border-zinc-700'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {track.media_type === 'audio' ? (
              <CompactAudioPlayButton trackId={track.id} audioUrl={track.audio_url} />
            ) : (
              <button
                type="button"
                onClick={() => setCompactVideoOpen((prev) => !prev)}
                aria-label={compactVideoOpen ? 'Hide video player' : 'Watch video demo'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all ${
                  compactVideoOpen
                    ? 'bg-[#FFB800] text-[#05080d]'
                    : 'border border-zinc-200 bg-zinc-50 text-zinc-800 hover:border-[#FFB800]/60 hover:text-amber-600 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100 dark:hover:text-[#FFB800]'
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
                      ? 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                      : 'border-[#00F0FF]/35 bg-[#00F0FF]/10 text-cyan-800 dark:text-[#00F0FF]'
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

              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                {handleUsername ? (
                  <button
                    type="button"
                    onClick={(e) => handleOpenAuthor(e.currentTarget)}
                    className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                      isVipFounder
                        ? 'text-amber-700 dark:text-[#FFB800]'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <UserAvatar
                      username={handleUsername}
                      avatarUrl={track.profile?.avatar_url}
                      size="xs"
                    />
                    <span className="truncate">{displayName}</span>
                    {isVipFounder ? (
                      <Crown className="h-3 w-3 text-[#FFB800]" aria-label="Founder" />
                    ) : null}
                  </button>
                ) : (
                  <span>{displayName}</span>
                )}

                {crewSummary ? (
                  <span className="inline-flex items-center gap-1 rounded bg-[#00F0FF]/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-[#00F0FF]">
                    {crewSummary.crew_name}
                  </span>
                ) : null}

                <span>·</span>
                <span>{formatRelativeTime(track.created_at)}</span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (!currentUserId) {
                  onRequireSignIn?.('Sign in with Discord or Google to react.');
                  return;
                }
                void onToggleReaction(track.id, '🔥');
              }}
              aria-label="Fire reaction"
              className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2 text-xs font-bold transition-colors ${
                fireReaction?.reactedByMe
                  ? 'border-[#FFB800]/60 bg-[#FFB800]/15 text-amber-700 dark:text-[#FFB800]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300'
              }`}
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono text-[11px] tabular-nums">{totalReactions}</span>
            </button>

            <button
              type="button"
              onClick={() => setCommentsExpanded((prev) => !prev)}
              aria-expanded={commentsExpanded}
              aria-label={`Comments (${track.comments.length})`}
              className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2 text-xs font-bold transition-colors ${
                commentsExpanded
                  ? 'border-[#FFB800]/55 bg-[#FFB800]/12 text-amber-700 dark:text-[#FFB800]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono text-[11px] tabular-nums">
                {track.comments.length}
              </span>
            </button>

            {!isOwnPost && track.media_type === 'audio' && onOfferTrade ? (
              <button
                type="button"
                onClick={handleTradeClick}
                className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[#00F0FF]/45 bg-[#00F0FF]/10 px-2.5 text-[11px] font-extrabold text-cyan-700 transition-colors hover:bg-[#00F0FF]/20 dark:text-[#00F0FF]"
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
                      className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-400 hover:bg-[#00F0FF]/12 hover:text-[#00F0FF]"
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
              onAddComment={onAddComment}
              onDeleteComment={onDeleteComment}
              onNavigateToProfile={onNavigateToProfile}
              onRequireSignIn={onRequireSignIn}
            />
          </div>
        ) : null}
      </article>
    );
  }

  return (
    <article
      id={`track-${track.id}`}
      className={`rounded-2xl border bg-white transition-all duration-150 dark:bg-[var(--aftloz-surface)] ${
        viewMode === 'grid' ? 'flex flex-col justify-between p-4' : 'p-4 sm:p-5'
      } ${
        isHighlighted
          ? 'border-[#FFB800] ring-2 ring-[#FFB800]/35 shadow-[0_0_32px_-10px_rgba(255,184,0,0.45)]'
          : isPlayingHere
            ? 'border-[#00F0FF]/55 shadow-[0_0_28px_-12px_rgba(0,240,255,0.45)]'
            : isVipFounder
              ? 'border-[#FFB800]/45 shadow-[0_0_26px_-14px_rgba(255,184,0,0.4)]'
              : 'border-zinc-200 dark:border-[#1f2432]'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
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
                  size={viewMode === 'grid' ? 'sm' : 'md'}
                  className={isVipFounder ? 'border-[#FFB800] ring-1 ring-[#FFB800]/45' : ''}
                />
              </button>
            ) : (
              <UserAvatar
                username={handleUsername}
                avatarUrl={track.profile?.avatar_url}
                size={viewMode === 'grid' ? 'sm' : 'md'}
              />
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {handleUsername ? (
                  <button
                    type="button"
                    onClick={(e) => handleOpenAuthor(e.currentTarget)}
                    className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                      isVipFounder
                        ? 'text-amber-700 dark:text-[#FFB800]'
                        : 'text-zinc-900 hover:text-cyan-600 dark:text-zinc-100 dark:hover:text-[#00F0FF]'
                    }`}
                  >
                    <span>{displayName}</span>
                    {showHandleInline ? (
                      <span className="font-mono text-[10px] font-normal text-zinc-400">
                        {handleTag}
                      </span>
                    ) : null}
                    {isVipFounder ? (
                      <Crown
                        className="h-3.5 w-3.5 text-[#FFB800] drop-shadow-[0_0_6px_rgba(255,184,0,0.85)]"
                        aria-label="Founder"
                      />
                    ) : null}
                  </button>
                ) : (
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {displayName}
                  </span>
                )}

                <ProviderBadge provider={track.profile?.provider ?? track.provider} compact />

                {isVipFounder ? (
                  <span className="inline-flex items-center rounded-md border border-[#FFB800]/50 bg-[#FFB800]/15 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-amber-700 dark:text-[#FFB800]">
                    FOUNDER
                  </span>
                ) : null}

                {crewSummary ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#00F0FF]/35 bg-[#00F0FF]/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-[#00F0FF]">
                    <Users className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>{crewSummary.crew_name}</span>
                  </span>
                ) : null}

                <span aria-hidden="true">·</span>
                <span>{formatRelativeTime(track.created_at)}</span>
                <span aria-hidden="true">·</span>
                <span>{track.media_type === 'video' ? 'Video Demo' : 'Audio Demo'}</span>
                {track.file_size_bytes && viewMode !== 'grid' ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatFileSize(track.file_size_bytes)}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {canManagePost ? (
            <div className="flex shrink-0 items-center gap-1">
              {confirmDelete ? (
                <>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={deleting}
                    className="min-h-[34px] rounded-lg bg-[#FF4D5A] px-2.5 text-xs font-semibold text-white transition-colors hover:brightness-110 disabled:opacity-50"
                  >
                    {deleting ? 'Deleting...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                    className="min-h-[34px] rounded-lg px-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  {onEditTrack ? (
                    <button
                      type="button"
                      onClick={() => onEditTrack(track)}
                      aria-label="Edit post"
                      title={isOwner && !isOwnPost ? 'Owner Edit' : 'Edit post'}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-[#00F0FF]/12 hover:text-cyan-700 dark:hover:text-[#00F0FF]"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete post"
                    title={isOwner && !isOwnPost ? 'Owner Delete' : 'Delete post'}
                    className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          ) : null}
        </div>

        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              className={`font-display font-bold leading-snug tracking-tight text-zinc-900 dark:text-white ${
                viewMode === 'grid' ? 'text-base' : 'text-lg'
              }`}
            >
              {track.title}
            </h2>

            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                isUndeterminedGenre
                  ? 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                  : 'border-[#00F0FF]/40 bg-[#00F0FF]/10 text-cyan-800 dark:text-[#00F0FF]'
              }`}
            >
              <Tag className="h-2.5 w-2.5" aria-hidden="true" />
              <span>{genreLabel}</span>
            </span>

            {isUndeterminedGenre && onSuggestGenre ? (
              <button
                type="button"
                onClick={() => {
                  if (!currentUserId) {
                    onRequireSignIn?.('Sign in with Discord or Google to suggest a genre.');
                    return;
                  }
                  onSuggestGenre(track);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#FFB800]/50 bg-[#FFB800]/12 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 transition-colors hover:bg-[#FFB800]/22 dark:text-[#FFB800]"
              >
                Suggest Genre
              </button>
            ) : null}
          </div>

          {track.description ? (
            <p
              className={`mt-1.5 whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 ${
                viewMode === 'grid' ? 'line-clamp-2' : ''
              }`}
            >
              {track.description}
            </p>
          ) : null}
        </div>

        <div className="mt-3.5">
          {track.media_type === 'video' ? (
            <VideoSnippetPlayer
              trackId={track.id}
              videoUrl={track.audio_url}
              initialDurationSeconds={track.duration_seconds}
              title={track.title}
            />
          ) : (
            <WaveformPlayer
              trackId={track.id}
              audioUrl={track.audio_url}
              initialDurationSeconds={track.duration_seconds}
              trackTitle={track.title}
            />
          )}
        </div>
      </div>

      <div>
        <div className="mt-4 flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <ReactionBar
            reactions={track.reactions}
            onToggleReaction={(emoji) => {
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

          <div className="flex flex-wrap items-center gap-2">
            {!isOwnPost && track.media_type === 'audio' && onOfferTrade ? (
              <button
                type="button"
                onClick={handleTradeClick}
                className="aftloz-touch flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#00F0FF]/45 bg-[#00F0FF]/10 px-3.5 text-xs font-extrabold text-cyan-700 transition-colors hover:bg-[#00F0FF]/20 dark:text-[#00F0FF] whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                <span>Trade</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setCommentsExpanded((prev) => !prev)}
              aria-expanded={commentsExpanded}
              className={`aftloz-touch flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                commentsExpanded
                  ? 'border-[#FFB800]/55 bg-[#FFB800]/12 text-amber-700 dark:text-[#FFB800]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:bg-zinc-800/70'
              }`}
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <span className="tabular-nums">Comments ({track.comments.length})</span>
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
            onAddComment={onAddComment}
            onDeleteComment={onDeleteComment}
            onNavigateToProfile={onNavigateToProfile}
            onRequireSignIn={onRequireSignIn}
          />
        ) : null}
      </div>
    </article>
  );
}
