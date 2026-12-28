import {CornerDownRight, Crown, ThumbsUp, Trash2} from 'lucide-react';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {formatRelativeTime} from '../../lib/formatters';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import type {AuthProviderType, CommentWithProfile} from '../../types/database';
import {CrewInlineBadge} from '../crew/CrewInlineBadge';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {OgFoundingBadge} from '../og/OgFoundingBadge';
import {CountryFlag} from '../profile/CountryFlag';
import {RichMediaAttachment} from './RichMediaAttachment';

interface CommentItemProps {
  comment: CommentWithProfile;
  rootParentId: string;
  isReply: boolean;
  trackOwnerId: string;
  trackOwnerProvider?: string;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isOwner?: boolean;
  isTimedOut?: boolean;
  allowCommentLikes?: boolean;
  onReply: (comment: CommentWithProfile, rootParentId: string) => void;
  onDelete: (commentId: string) => Promise<void>;
  onToggleLike?: (commentId: string) => void;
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
  isOwner = false,
  isTimedOut = false,
  allowCommentLikes = false,
  onReply,
  onDelete,
  onToggleLike,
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

  const isOwnComment = Boolean(
    currentUserId &&
      comment.user_id === currentUserId &&
      (!comment.provider || !currentProvider || comment.provider === currentProvider),
  );

  const canDeleteComment = isOwnComment || isOwner;
  const likeCount = comment.likeCount ?? 0;
  const likedByMe = Boolean(comment.likedByMe);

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
      className={`aftloz-chat-enter flex items-start gap-2.5 rounded-xl p-3 ${
        isReply
          ? 'ml-6 border border-zinc-200/70 bg-zinc-50/70 sm:ml-9 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]'
          : 'border border-transparent bg-zinc-50 dark:border-white/[0.05] dark:bg-white/[0.03]'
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
            isOwner={isVipFounder}
            size={isReply ? 'xs' : 'sm'}
          />
        </button>
      ) : (
        <UserAvatar
          username={commentUsername}
          avatarUrl={comment.profile?.avatar_url}
          isOwner={isVipFounder}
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
                isVipFounder
                  ? 'text-[#7A613E] dark:text-[#DFCFAF]'
                  : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              <span className={isVipFounder ? 'aftloz-owner-rainbow' : undefined}>
                {commentDisplayName}
              </span>
              {showHandleInline ? (
                <span className="font-mono text-[10px] font-normal text-zinc-400">
                  {commentHandle}
                </span>
              ) : null}
              {isVipFounder ? (
                <Crown
                  className="h-3 w-3 text-[#DFCFAF]"
                  aria-label="Owner"
                />
              ) : null}
            </button>
          ) : (
            <span
              className={`font-semibold ${
                isVipFounder
                  ? 'text-[#7A613E] dark:text-[#DFCFAF]'
                  : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {commentDisplayName}
            </span>
          )}

          <CountryFlag code={comment.profile?.country_code} size="xs" />
          <ProviderBadge provider={comment.profile?.provider ?? comment.provider} compact />
          <CrewInlineBadge crew={comment.profile?.crew} />
          <OgFoundingBadge ogNumber={comment.profile?.og_number} />

          {isVipFounder ? (
            <span className="aftloz-owner-badge-rainbow inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold tracking-tight text-[#7A613E] dark:text-[#DFCFAF]">
              Owner
            </span>
          ) : null}

          {isPostOwner && !isVipFounder ? (
            <span className="inline-flex items-center rounded-md border border-zinc-300/80 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-zinc-600 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-zinc-300">
              Creator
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
          <p className="aftloz-accent-text mt-1 flex items-center gap-1 text-[11px] font-medium">
            <CornerDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Replying to @{comment.reply_to_username}</span>
          </p>
        ) : null}

        {comment.body ? (
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
            {comment.body}
          </p>
        ) : null}

        <RichMediaAttachment
          mediaUrl={comment.media_url}
          mediaType={comment.media_type}
          compact
        />

        {!isTimedOut || allowCommentLikes ? (
          <div className="mt-1.5 flex items-center gap-2">
            {!isTimedOut ? (
              <button
                type="button"
                onClick={() => onReply(comment, rootParentId)}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 -ml-2 text-xs font-semibold text-zinc-500 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <CornerDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reply</span>
              </button>
            ) : null}

            {allowCommentLikes && onToggleLike ? (
              <button
                type="button"
                disabled={isTimedOut}
                onClick={() => onToggleLike(comment.id)}
                aria-pressed={likedByMe}
                aria-label={likeCount > 0 ? `Like comment (${likeCount})` : 'Like comment'}
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 ${
                  likedByMe
                    ? 'border-[#8BA695]/45 bg-[#8BA695]/12 text-[#5F7C6A] dark:text-[#A9C2B2]'
                    : 'border-transparent text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                {likeCount > 0 ? (
                  <span className="font-mono text-[11px] font-bold tabular-nums">
                    {likeCount}
                  </span>
                ) : null}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {canDeleteComment ? (
        <button
          type="button"
          onClick={() => void onDelete(comment.id)}
          aria-label="Delete comment"
          className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-[#B87A70]/15 hover:text-[#B87A70]"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}
