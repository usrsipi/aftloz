import {CornerDownRight, Send, X} from 'lucide-react';
import {useMemo, useRef, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {commentSchema} from '../../lib/validation';
import type {
  AuthProviderType,
  CommentWithProfile,
} from '../../types/database';
import {CommentItem} from './CommentItem';
import {UniversalEmojiPicker} from './UniversalEmojiPicker';

interface CommentSectionProps {
  trackId: string;
  trackOwnerId: string;
  trackOwnerProvider?: string;
  comments: CommentWithProfile[];
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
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
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

export function CommentSection({
  trackId,
  trackOwnerId,
  trackOwnerProvider,
  comments,
  currentUserId,
  currentProvider,
  onAddComment,
  onDeleteComment,
  onNavigateToProfile,
  onRequireSignIn,
}: CommentSectionProps) {
  const {showError} = useToast();
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{
    parentId: string;
    username: string;
    recipientId?: string;
    recipientProvider?: AuthProviderType;
  } | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const threadedComments = useMemo(() => {
    const commentIds = new Set(comments.map((c) => c.id));
    const rootComments: CommentWithProfile[] = [];
    const repliesByParent = new Map<string, CommentWithProfile[]>();

    for (const c of comments) {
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
  }, [comments]);

  const handleStartReply = (comment: CommentWithProfile, rootParentId: string) => {
    if (!currentUserId) {
      if (onRequireSignIn) {
        onRequireSignIn('Sign in with Discord or Google to reply.');
      } else {
        showError('Sign in required', 'Sign in with Discord or Google to reply.');
      }
      return;
    }

    setReplyTarget({
      parentId: rootParentId,
      username: comment.profile?.username ?? 'member',
      recipientId: comment.user_id,
      recipientProvider: (comment.provider ?? comment.profile?.provider ?? 'google') as AuthProviderType,
    });
    window.setTimeout(() => {
      commentInputRef.current?.focus();
    }, 30);
  };

  const handleInsertEmoji = (emoji: string) => {
    const input = commentInputRef.current;
    if (input && typeof input.selectionStart === 'number') {
      const start = input.selectionStart;
      const end = input.selectionEnd ?? start;
      const next = commentText.slice(0, start) + emoji + commentText.slice(end);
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUserId) {
      if (onRequireSignIn) {
        onRequireSignIn('Sign in with Discord or Google to comment.');
      } else {
        showError('Sign in required', 'Sign in to post a comment.');
      }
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
      await onAddComment(trackId, parsed.data.body, replyTarget);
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

  return (
    <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
      {threadedComments.length === 0 ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          No comments yet.
        </p>
      ) : (
        <div className="space-y-2.5">
          {threadedComments.map(({root, replies}) => (
            <div key={root.id} className="space-y-2">
              <CommentItem
                comment={root}
                rootParentId={root.id}
                isReply={false}
                trackOwnerId={trackOwnerId}
                trackOwnerProvider={trackOwnerProvider}
                currentUserId={currentUserId}
                currentProvider={currentProvider}
                onReply={handleStartReply}
                onDelete={(commentId) => onDeleteComment(trackId, commentId)}
                onNavigateToProfile={onNavigateToProfile}
              />
              {replies.map((reply) => (
                <CommentItem
                  key={reply.id}
                  comment={reply}
                  rootParentId={root.id}
                  isReply
                  trackOwnerId={trackOwnerId}
                  trackOwnerProvider={trackOwnerProvider}
                  currentUserId={currentUserId}
                  currentProvider={currentProvider}
                  onReply={handleStartReply}
                  onDelete={(commentId) => onDeleteComment(trackId, commentId)}
                  onNavigateToProfile={onNavigateToProfile}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {currentUserId ? (
        <form onSubmit={handleSubmit} className="relative mt-3.5">
          {replyTarget ? (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 px-3 py-1.5 text-xs text-cyan-700 dark:text-[#00F0FF]">
              <span className="flex items-center gap-1.5 font-medium">
                <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
                Replying to <strong className="font-bold">@{replyTarget.username}</strong>
              </span>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                aria-label="Cancel reply"
                className="flex min-h-[28px] min-w-[28px] items-center justify-center rounded-lg hover:bg-[#00F0FF]/15"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <UniversalEmojiPicker
              isOpen={showEmojiPicker}
              onToggle={() => setShowEmojiPicker((prev) => !prev)}
              onClose={() => setShowEmojiPicker(false)}
              onSelectEmoji={handleInsertEmoji}
            />

            <div className="min-w-0 flex-1">
              <label htmlFor={`comment-input-${trackId}`} className="sr-only">
                Add a comment
              </label>
              <input
                ref={commentInputRef}
                id={`comment-input-${trackId}`}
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
                className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <button
              type="submit"
              disabled={submittingComment || commentText.trim().length === 0}
              aria-label="Post comment"
              className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#00F0FF] px-4 text-xs font-extrabold text-[#05080d] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submittingComment ? 'Sending...' : 'Post'}</span>
            </button>
          </div>

          {commentError ? (
            <p className="mt-1.5 text-xs text-[#FF4D5A]">{commentError}</p>
          ) : null}
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-[#090a0f]">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Sign in to drop a comment or reply.
          </span>
          {onRequireSignIn ? (
            <button
              type="button"
              onClick={() =>
                onRequireSignIn('Sign in with Discord or Google to comment.')
              }
              className="min-h-[36px] rounded-lg bg-[#00F0FF] px-3 text-xs font-extrabold text-[#05080d] transition-all hover:brightness-110"
            >
              Sign In
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
