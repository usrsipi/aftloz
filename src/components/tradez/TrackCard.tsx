import {MessageSquare, Trash2} from 'lucide-react';
import {useEffect, useState} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {useToast} from '../../context/ToastContext';
import {formatFileSize, formatRelativeTime} from '../../lib/formatters';
import type {
  AuthProviderType,
  ReactionEmoji,
  TrackWithDetails,
} from '../../types/database';
import {CommentSection} from '../interactions/CommentSection';
import {ReactionBar} from '../interactions/ReactionBar';
import {UserAvatar} from '../layout/UserAvatar';
import {VideoSnippetPlayer} from './VideoSnippetPlayer';
import {WaveformPlayer} from './WaveformPlayer';

interface TrackCardProps {
  track: TrackWithDetails;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isHighlighted?: boolean;
  autoExpandComments?: boolean;
  onToggleReaction: (trackId: string, emoji: ReactionEmoji) => Promise<void>;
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
  onDeleteTrack: (trackId: string) => Promise<void>;
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

export function TrackCard({
  track,
  currentUserId,
  currentProvider,
  isHighlighted = false,
  autoExpandComments = false,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onDeleteTrack,
  onNavigateToProfile,
  onRequireSignIn,
}: TrackCardProps) {
  const {activeTrackId} = useAudioPlayer();
  const {showError} = useToast();

  const [commentsExpanded, setCommentsExpanded] = useState(autoExpandComments);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (autoExpandComments) {
      setCommentsExpanded(true);
    }
  }, [autoExpandComments]);

  const isPlayingHere = activeTrackId === track.id;
  const isOwner = Boolean(
    currentUserId &&
      track.user_id === currentUserId &&
      (!track.provider || !currentProvider || track.provider === currentProvider),
  );
  const handleUsername = track.profile?.username;
  const handleDisplay = handleUsername ? `@${handleUsername}` : '@member';

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDeleteTrack(track.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <article
      id={`track-${track.id}`}
      className={`rounded-2xl border bg-white p-4 transition-all duration-150 sm:p-5 dark:bg-[var(--aftloz-surface)] ${
        isHighlighted
          ? 'border-[#FFB800] ring-2 ring-[#FFB800]/35 shadow-[0_0_32px_-10px_rgba(255,184,0,0.45)]'
          : isPlayingHere
            ? 'border-[#00F0FF]/55 shadow-[0_0_28px_-12px_rgba(0,240,255,0.45)]'
            : 'border-zinc-200 dark:border-[#1f2432]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {handleUsername && onNavigateToProfile ? (
            <button
              type="button"
              onClick={() => onNavigateToProfile(handleUsername)}
              aria-label={`View ${handleDisplay} profile`}
              className="shrink-0 rounded-full transition-opacity hover:opacity-85"
            >
              <UserAvatar
                username={handleUsername}
                avatarUrl={track.profile?.avatar_url}
                size="md"
              />
            </button>
          ) : (
            <UserAvatar
              username={handleUsername}
              avatarUrl={track.profile?.avatar_url}
              size="md"
            />
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {handleUsername && onNavigateToProfile ? (
                <button
                  type="button"
                  onClick={() => onNavigateToProfile(handleUsername)}
                  className="font-semibold text-zinc-900 hover:text-cyan-600 hover:underline dark:text-zinc-100 dark:hover:text-[#00F0FF]"
                >
                  {handleDisplay}
                </button>
              ) : (
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {handleDisplay}
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(track.created_at)}</span>
              <span aria-hidden="true">·</span>
              <span>{track.media_type === 'video' ? 'Video Demo' : 'Audio Demo'}</span>
              {track.file_size_bytes ? (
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

        {isOwner ? (
          <div className="flex shrink-0 items-center gap-1">
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={deleting}
                  className="min-h-[36px] rounded-lg bg-[#FF4D5A] px-2.5 text-xs font-semibold text-white transition-colors hover:brightness-110 disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="min-h-[36px] rounded-lg px-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete post"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : null}
      </div>

      <div className="mt-3">
        <h2 className="font-display text-lg font-bold leading-snug tracking-tight text-zinc-900 dark:text-white">
          {track.title}
        </h2>
        {track.description ? (
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {track.description}
          </p>
        ) : null}
      </div>

      <div className="mt-4">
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

      <div className="mt-4 flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <ReactionBar
          reactions={track.reactions}
          onToggleReaction={async (emoji) => {
            if (!currentUserId) {
              if (onRequireSignIn) {
                onRequireSignIn('Sign in with Discord or Google to react.');
              } else {
                showError('Sign in required', 'Sign in to react to demos.');
              }
              return;
            }
            await onToggleReaction(track.id, emoji);
          }}
        />

        <button
          type="button"
          onClick={() => setCommentsExpanded((prev) => !prev)}
          aria-expanded={commentsExpanded}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            commentsExpanded
              ? 'border-[#FFB800]/55 bg-[#FFB800]/12 text-amber-700 dark:text-[#FFB800]'
              : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:bg-zinc-800/70'
          }`}
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">Comments ({track.comments.length})</span>
        </button>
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
    </article>
  );
}
