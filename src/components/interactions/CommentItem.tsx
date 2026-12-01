import {CornerDownRight, Crown, Trash2} from 'lucide-react';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {formatRelativeTime} from '../../lib/formatters';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import type {AuthProviderType, CommentWithProfile} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';

interface CommentItemProps {
  comment: CommentWithProfile;
  rootParentId: string;
  isReply: boolean;
  trackOwnerId: string;
  trackOwnerProvider?: string;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  onReply: (comment: CommentWithProfile, rootParentId: string) => void;
  onDelete: (commentId: string) => Promise<void>;
  onNavigateToProfile?: (username: string) => void;
}

export function CommentItem({
  comment,
  rootParentId,
  isReply,
  trackOwnerId,
  trackOwnerProvider,
  currentUserId,
  currentProvider,
  onReply,
  onDelete,
  onNavigateToProfile,
}: CommentItemProps) {
  const popover = useProfilePopover();
  const commentUsername = comment.profile?.username;
  const commentDisplayName = getDisplayName(comment.profile, '@member');
  const commentHandle = getHandleTag(comment.profile);
  const showHandleInline = hasDistinctDisplayName(comment.profile) && commentHandle;
  const isVipFounder = comment.profile?.is_owner === true;

  const isPostOwner =
    comment.user_id === trackOwnerId &&
    (!comment.provider ||
      !trackOwnerProvider ||
      comment.provider === trackOwnerProvider);

  const canDeleteComment = Boolean(
    currentUserId &&
      comment.user_id === currentUserId &&
      (!comment.provider || !currentProvider || comment.provider === currentProvider),
  );

  const handleOpenAuthor = (el: HTMLElement) => {
    if (popover && comment.profile) {
      popover.openPopover(comment.profile, el);
      return;
    }
    if (commentUsername && onNavigateToProfile) {
      onNavigateToProfile(commentUsername);
    }
  };

  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl p-3 ${
        isReply
          ? 'ml-6 border border-zinc-200/70 bg-zinc-50/70 sm:ml-9 dark:border-zinc-800/80 dark:bg-[#090a0f]'
          : 'bg-zinc-50 dark:bg-[#0c0f16]'
      }`}
    >
      {commentUsername ? (
        <button
          type="button"
          onClick={(e) => handleOpenAuthor(e.currentTarget)}
          aria-label={`Preview ${commentDisplayName}`}
          className="mt-0.5 shrink-0 rounded-full transition-opacity hover:opacity-85"
        >
          <UserAvatar
            username={commentUsername}
            avatarUrl={comment.profile?.avatar_url}
            size={isReply ? 'xs' : 'sm'}
            className={isVipFounder ? 'border-[#FFB800]' : ''}
          />
        </button>
      ) : (
        <UserAvatar
          username={commentUsername}
          avatarUrl={comment.profile?.avatar_url}
          size={isReply ? 'xs' : 'sm'}
          className="mt-0.5"
        />
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
          {commentUsername ? (
            <button
              type="button"
              onClick={(e) => handleOpenAuthor(e.currentTarget)}
              className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                isVipFounder || isPostOwner
                  ? 'text-amber-600 dark:text-[#FFB800]'
                  : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              <span>{commentDisplayName}</span>
              {showHandleInline ? (
                <span className="font-mono text-[10px] font-normal text-zinc-400">
                  {commentHandle}
                </span>
              ) : null}
              {isVipFounder ? (
                <Crown
                  className="h-3 w-3 text-[#FFB800] drop-shadow-[0_0_5px_rgba(255,184,0,0.8)]"
                  aria-label="Founder"
                />
              ) : null}
            </button>
          ) : (
            <span
              className={`font-semibold ${
                isPostOwner
                  ? 'text-amber-600 dark:text-[#FFB800]'
                  : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {commentDisplayName}
            </span>
          )}

          <ProviderBadge provider={comment.profile?.provider ?? comment.provider} compact />

          {isVipFounder ? (
            <span className="inline-flex items-center rounded-md border border-[#FFB800]/50 bg-[#FFB800]/15 px-1.5 py-0.5 text-[10px] font-extrabold tracking-tight text-amber-700 dark:text-[#FFB800]">
              FOUNDER / VIP
            </span>
          ) : null}

          {isPostOwner ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-[#FFB800]/40 bg-[#FFB800]/12 px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-amber-700 dark:text-[#FFB800]">
              <Crown className="h-2.5 w-2.5" aria-hidden="true" />
              Author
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
          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-cyan-600 dark:text-[#00F0FF]">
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
            onClick={() => onReply(comment, rootParentId)}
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
          onClick={() => onDelete(comment.id)}
          aria-label="Delete your comment"
          className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A]"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}
