import {MessageSquare, Send, Trash2} from 'lucide-react';
import {useState, type FormEvent} from 'react';
import {formatFileSize, formatRelativeTime} from '../lib/formatters';
import {commentSchema, isSafeHttpUrl} from '../lib/validation';
import type {ReactionEmoji, TrackWithDetails} from '../types/database';
import {AudioPlayer} from './AudioPlayer';

interface TrackCardProps {
  track: TrackWithDetails;
  currentUserId: string;
  onToggleReaction: (trackId: string, emoji: ReactionEmoji) => Promise<void>;
  onAddComment: (trackId: string, body: string) => Promise<void>;
  onDeleteComment: (trackId: string, commentId: string) => Promise<void>;
  onDeleteTrack: (trackId: string) => Promise<void>;
}

export function TrackCard({
  track,
  currentUserId,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onDeleteTrack,
}: TrackCardProps) {
  const [commentsExpanded, setCommentsExpanded] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [togglingEmoji, setTogglingEmoji] = useState<string | null>(null);
  const [confirmDeleteTrack, setConfirmDeleteTrack] = useState(false);
  const [deletingTrack, setDeletingTrack] = useState(false);

  const isOwner = track.user_id === currentUserId;
  const handleDisplay = track.profile?.username ? `@${track.profile.username}` : '@member';
  const avatarInitial = (track.profile?.username?.[0] ?? 'A').toUpperCase();
  const safeAvatarUrl = isSafeHttpUrl(track.profile?.avatar_url)
    ? track.profile?.avatar_url
    : null;

  const handleReactionClick = async (emoji: ReactionEmoji) => {
    if (togglingEmoji) return;
    setTogglingEmoji(emoji);
    try {
      await onToggleReaction(track.id, emoji);
    } finally {
      setTogglingEmoji(null);
    }
  };

  const handleCommentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCommentError(null);

    const parsed = commentSchema.safeParse({body: commentText});
    if (!parsed.success) {
      setCommentError(parsed.error.issues[0]?.message ?? 'Invalid message.');
      return;
    }

    setSubmittingComment(true);
    try {
      await onAddComment(track.id, parsed.data.body);
      setCommentText('');
    } catch (err) {
      setCommentError(
        err instanceof Error ? err.message : 'Could not post comment.',
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleConfirmDeleteTrack = async () => {
    setDeletingTrack(true);
    try {
      await onDeleteTrack(track.id);
    } finally {
      setDeletingTrack(false);
      setConfirmDeleteTrack(false);
    }
  };

  return (
    <article className="rounded-2xl border border-zinc-200 bg-white p-4 transition-colors sm:p-5 dark:border-zinc-800/90 dark:bg-[#14181F]">
      {/* Uploader header & unboxed metadata */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {safeAvatarUrl ? (
            <img
              src={safeAvatarUrl}
              alt={`${handleDisplay} avatar`}
              referrerPolicy="no-referrer"
              className="h-9 w-9 shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-700"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-teal-500/30 bg-teal-500/10 font-display text-sm font-bold text-teal-700 dark:text-teal-300">
              {avatarInitial}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {handleDisplay}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(track.created_at)}</span>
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
            {confirmDeleteTrack ? (
              <>
                <button
                  type="button"
                  onClick={handleConfirmDeleteTrack}
                  disabled={deletingTrack}
                  className="min-h-[36px] rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
                >
                  {deletingTrack ? 'Deleting...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteTrack(false)}
                  disabled={deletingTrack}
                  className="min-h-[36px] rounded-lg px-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteTrack(true)}
                aria-label="Delete track"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Title & Note */}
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

      {/* Custom HTML5 Audio Player */}
      <div className="mt-4">
        <AudioPlayer
          trackId={track.id}
          audioUrl={track.audio_url}
          initialDurationSeconds={track.duration_seconds}
          trackTitle={track.title}
        />
      </div>

      {/* Reactions & Comments Toggle */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Track reactions">
          {track.reactions.map((item) => (
            <button
              key={item.emoji}
              type="button"
              onClick={() => handleReactionClick(item.emoji)}
              disabled={togglingEmoji === item.emoji}
              aria-pressed={item.reactedByMe}
              aria-label={`React with ${item.emoji}, ${item.count} reactions`}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold tabular-nums transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 ${
                item.reactedByMe
                  ? 'border-teal-500/60 bg-teal-500/15 text-teal-700 dark:text-teal-300'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0E1116] dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/70'
              }`}
            >
              <span className="text-sm leading-none" aria-hidden="true">
                {item.emoji}
              </span>
              <span>{item.count}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setCommentsExpanded((prev) => !prev)}
          aria-expanded={commentsExpanded}
          className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            commentsExpanded
              ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#0E1116] dark:text-zinc-300 dark:hover:bg-zinc-800/70'
          }`}
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">
            Comments ({track.comments.length})
          </span>
        </button>
      </div>

      {/* Expandable Comments Section */}
      {commentsExpanded ? (
        <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          {track.comments.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              No comments yet. Ask about the rig setup or request a trade below.
            </p>
          ) : (
            <ul className="space-y-3">
              {track.comments.map((comment) => {
                const commentHandle = comment.profile?.username
                  ? `@${comment.profile.username}`
                  : '@member';
                const canDeleteComment = comment.user_id === currentUserId;
                return (
                  <li
                    key={comment.id}
                    className="flex items-start justify-between gap-3 rounded-xl bg-zinc-50 p-3 dark:bg-[#0E1116]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {commentHandle}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(comment.created_at)}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-zinc-700 dark:text-zinc-200">
                        {comment.body}
                      </p>
                    </div>
                    {canDeleteComment ? (
                      <button
                        type="button"
                        onClick={() => onDeleteComment(track.id, comment.id)}
                        aria-label="Delete your comment"
                        className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          <form onSubmit={handleCommentSubmit} className="mt-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor={`comment-input-${track.id}`} className="sr-only">
                  Add a comment
                </label>
                <input
                  id={`comment-input-${track.id}`}
                  type="text"
                  maxLength={500}
                  value={commentText}
                  onChange={(e) => {
                    setCommentText(e.target.value);
                    if (commentError) setCommentError(null);
                  }}
                  placeholder="Ask about rig specs or request a trade..."
                  className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
              <button
                type="submit"
                disabled={submittingComment || commentText.trim().length === 0}
                aria-label="Post comment"
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-teal-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{submittingComment ? 'Sending...' : 'Post'}</span>
              </button>
            </div>
            {commentError ? (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                {commentError}
              </p>
            ) : null}
          </form>
        </div>
      ) : null}
    </article>
  );
}
