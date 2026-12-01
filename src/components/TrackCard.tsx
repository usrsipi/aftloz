import EmojiPicker, {EmojiStyle, Theme, type EmojiClickData} from 'emoji-picker-react';
import {
  CornerDownRight,
  Crown,
  MessageSquare,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {useTheme} from '../context/ThemeContext';
import {useToast} from '../context/ToastContext';
import {formatFileSize, formatRelativeTime} from '../lib/formatters';
import {commentSchema} from '../lib/validation';
import type {
  CommentWithProfile,
  ReactionEmoji,
  TrackWithDetails,
} from '../types/database';
import {AudioPlayer} from './AudioPlayer';
import {ReactionBar} from './ReactionBar';
import {UserAvatar} from './UserAvatar';
import {VideoPlayer} from './VideoPlayer';

interface TrackCardProps {
  track: TrackWithDetails;
  currentUserId: string | null;
  onToggleReaction: (trackId: string, emoji: ReactionEmoji) => Promise<void>;
  onAddComment: (
    trackId: string,
    body: string,
    replyTarget?: {parentId: string; username: string} | null,
  ) => Promise<void>;
  onDeleteComment: (trackId: string, commentId: string) => Promise<void>;
  onDeleteTrack: (trackId: string) => Promise<void>;
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

interface ReplyDraftTarget {
  parentId: string;
  username: string;
}

export function TrackCard({
  track,
  currentUserId,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onDeleteTrack,
  onNavigateToProfile,
  onRequireSignIn,
}: TrackCardProps) {
  const {theme} = useTheme();
  const {showError} = useToast();
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const emojiPopoverRef = useRef<HTMLDivElement | null>(null);

  const [commentsExpanded, setCommentsExpanded] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ReplyDraftTarget | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [confirmDeleteTrack, setConfirmDeleteTrack] = useState(false);
  const [deletingTrack, setDeletingTrack] = useState(false);

  const isOwner = Boolean(currentUserId && track.user_id === currentUserId);
  const handleUsername = track.profile?.username;
  const handleDisplay = handleUsername ? `@${handleUsername}` : '@member';

  useEffect(() => {
    if (!showEmojiPicker) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (
        emojiPopoverRef.current &&
        !emojiPopoverRef.current.contains(e.target as Node)
      ) {
        setShowEmojiPicker(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowEmojiPicker(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showEmojiPicker]);

  const threadedComments = useMemo(() => {
    const commentIds = new Set(track.comments.map((c) => c.id));
    const rootComments: CommentWithProfile[] = [];
    const repliesByParent = new Map<string, CommentWithProfile[]>();

    for (const c of track.comments) {
      if (c.parent_id && commentIds.has(c.parent_id)) {
        const list = repliesByParent.get(c.parent_id) ?? [];
        list.push(c);
        repliesByParent.set(c.parent_id, list);
      } else {
        rootComments.push(c);
      }
    }

    return rootComments.map((root) => ({
      root,
      replies: repliesByParent.get(root.id) ?? [],
    }));
  }, [track.comments]);

  const handleStartReply = (comment: CommentWithProfile, rootParentId: string) => {
    if (!currentUserId) {
      if (onRequireSignIn) {
        onRequireSignIn('Sign in with Discord or Google to reply.');
      } else {
        showError('Sign in required', 'Sign in with Discord or Google to reply.');
      }
      return;
    }
    const targetUsername = comment.profile?.username ?? 'member';
    setReplyTarget({
      parentId: rootParentId,
      username: targetUsername,
    });
    setCommentsExpanded(true);
    window.setTimeout(() => {
      commentInputRef.current?.focus();
    }, 30);
  };

  const handleEmojiSelect = (emojiData: EmojiClickData) => {
    const input = commentInputRef.current;
    const emoji = emojiData.emoji;

    if (input && typeof input.selectionStart === 'number') {
      const start = input.selectionStart;
      const end = input.selectionEnd ?? start;
      const next =
        commentText.slice(0, start) + emoji + commentText.slice(end);
      if (next.length <= 500) {
        setCommentText(next);
        window.requestAnimationFrame(() => {
          input.focus();
          const pos = start + emoji.length;
          input.setSelectionRange(pos, pos);
        });
      }
    } else if (commentText.length + emoji.length <= 500) {
      setCommentText((prev) => prev + emoji);
    }

    if (commentError) setCommentError(null);
  };

  const handleCommentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUserId) {
      showError('Sign in required', 'Sign in to post a comment.');
      return;
    }
    setCommentError(null);

    const parsed = commentSchema.safeParse({body: commentText});
    if (!parsed.success) {
      setCommentError(parsed.error.issues[0]?.message ?? 'Invalid message.');
      return;
    }

    setSubmittingComment(true);
    setShowEmojiPicker(false);
    try {
      await onAddComment(track.id, parsed.data.body, replyTarget);
      setCommentText('');
      setReplyTarget(null);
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

  const renderCommentItem = (
    comment: CommentWithProfile,
    rootParentId: string,
    isReply: boolean,
  ) => {
    const commentUsername = comment.profile?.username;
    const commentHandle = commentUsername ? `@${commentUsername}` : '@member';
    const isPostOwner = comment.user_id === track.user_id;
    const canDeleteComment = Boolean(
      currentUserId && comment.user_id === currentUserId,
    );

    return (
      <div
        key={comment.id}
        className={`flex items-start gap-2.5 rounded-xl p-3 ${
          isReply
            ? 'ml-6 border border-zinc-200/70 bg-zinc-50/70 sm:ml-9 dark:border-zinc-800/80 dark:bg-[#0B0D10]'
            : 'bg-zinc-50 dark:bg-[#0E1116]'
        }`}
      >
        <UserAvatar
          username={commentUsername}
          avatarUrl={comment.profile?.avatar_url}
          size={isReply ? 'xs' : 'sm'}
          className="mt-0.5"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {commentUsername && onNavigateToProfile ? (
              <button
                type="button"
                onClick={() => onNavigateToProfile(commentUsername)}
                className={`font-semibold hover:underline ${
                  isPostOwner
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-zinc-900 dark:text-zinc-100'
                }`}
              >
                {commentHandle}
              </button>
            ) : (
              <span
                className={`font-semibold ${
                  isPostOwner
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-zinc-900 dark:text-zinc-100'
                }`}
              >
                {commentHandle}
              </span>
            )}

            {isPostOwner ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-amber-700 dark:text-amber-300">
                <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                Owner
              </span>
            ) : null}

            <span aria-hidden="true" className="text-zinc-400">
              ·
            </span>
            <span className="text-zinc-500 dark:text-zinc-400">
              {formatRelativeTime(comment.created_at)}
            </span>
          </div>

          {isReply && comment.reply_to_username ? (
            <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-teal-600 dark:text-teal-400">
              <CornerDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Replying to @{comment.reply_to_username}</span>
            </p>
          ) : null}

          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
            {comment.body}
          </p>

          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleStartReply(comment, rootParentId)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 -ml-2 text-xs font-semibold text-zinc-500 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <CornerDownRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reply</span>
            </button>
          </div>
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
      </div>
    );
  };

  return (
    <article className="rounded-2xl border border-zinc-200 bg-white p-4 transition-colors sm:p-5 dark:border-zinc-800/90 dark:bg-[#14181F]">
      {/* Uploader header & unboxed metadata */}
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
                  className="font-semibold text-zinc-900 hover:text-teal-600 hover:underline dark:text-zinc-100 dark:hover:text-teal-400"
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
              <span>
                {track.media_type === 'video' ? 'Video Demo' : 'Audio Demo'}
              </span>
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
                aria-label="Delete post"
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

      {/* Media Player */}
      <div className="mt-4">
        {track.media_type === 'video' ? (
          <VideoPlayer
            trackId={track.id}
            videoUrl={track.audio_url}
            initialDurationSeconds={track.duration_seconds}
            title={track.title}
          />
        ) : (
          <AudioPlayer
            trackId={track.id}
            audioUrl={track.audio_url}
            initialDurationSeconds={track.duration_seconds}
            trackTitle={track.title}
          />
        )}
      </div>

      {/* 4 Animated Post Reactions + Comments Toggle */}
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
          {threadedComments.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              No comments yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {threadedComments.map(({root, replies}) => (
                <div key={root.id} className="space-y-2">
                  {renderCommentItem(root, root.id, false)}
                  {replies.map((reply) =>
                    renderCommentItem(reply, root.id, true),
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Comment & Reply Composer */}
          {currentUserId ? (
            <form onSubmit={handleCommentSubmit} className="relative mt-3.5">
              {replyTarget ? (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-teal-500/30 bg-teal-500/10 px-3 py-1.5 text-xs text-teal-700 dark:text-teal-300">
                  <span className="flex items-center gap-1.5 font-medium">
                    <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
                    Replying to <strong className="font-bold">@{replyTarget.username}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    aria-label="Cancel reply"
                    className="flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg hover:bg-teal-500/15"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}

              <div ref={emojiPopoverRef} className="relative">
                {showEmojiPicker ? (
                  <div className="absolute bottom-14 left-0 z-30 max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-zinc-200 shadow-2xl dark:border-zinc-700">
                    <EmojiPicker
                      onEmojiClick={handleEmojiSelect}
                      theme={theme === 'dark' ? Theme.DARK : Theme.LIGHT}
                      emojiStyle={EmojiStyle.GOOGLE}
                      lazyLoadEmojis
                      width={310}
                      height={360}
                      searchPlaceHolder="Search emojis..."
                      previewConfig={{showPreview: false}}
                    />
                  </div>
                ) : null}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((prev) => !prev)}
                    aria-label="Open emoji picker"
                    aria-expanded={showEmojiPicker}
                    className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      showEmojiPicker
                        ? 'border-teal-500/60 bg-teal-500/15 text-teal-600 dark:text-teal-300'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Smile className="h-5 w-5" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <label htmlFor={`comment-input-${track.id}`} className="sr-only">
                      Add a comment
                    </label>
                    <input
                      ref={commentInputRef}
                      id={`comment-input-${track.id}`}
                      type="text"
                      maxLength={500}
                      value={commentText}
                      onChange={(e) => {
                        setCommentText(e.target.value);
                        if (commentError) setCommentError(null);
                      }}
                      placeholder={
                        replyTarget
                          ? `Reply to @${replyTarget.username}...`
                          : 'Drop a comment or trade ask...'
                      }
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
              </div>

              {commentError ? (
                <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                  {commentError}
                </p>
              ) : null}
            </form>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-[#0B0D10]">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Sign in to drop a comment or reply.
              </span>
              {onRequireSignIn ? (
                <button
                  type="button"
                  onClick={() =>
                    onRequireSignIn('Sign in with Discord or Google to comment.')
                  }
                  className="min-h-[36px] rounded-lg bg-teal-500 px-3 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400"
                >
                  Sign In
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </article>
  );
}
