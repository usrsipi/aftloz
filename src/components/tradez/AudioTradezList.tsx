import {Loader2, Radio} from 'lucide-react';
import type {FeedMediaFilter} from '../../lib/routing';
import type {
  AuthProviderType,
  FeedViewMode,
  KlipyMediaType,
  ReactionEmoji,
  TrackWithDetails,
} from '../../types/database';
import {FeedSkeletonList} from '../layout/SkeletonLoaders';
import {TrackCard} from './TrackCard';

interface AudioTradezListProps {
  tracks: TrackWithDetails[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isOwner?: boolean;
  isTimedOut?: boolean;
  mediaFilter?: FeedMediaFilter;
  viewMode?: FeedViewMode;
  highlightedTrackId?: string | null;
  expandCommentsTrackId?: string | null;
  allowCommentLikes?: boolean;
  emptyTitle?: string;
  emptySubtitle?: string;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onRetry: () => void;
  onOpenDrop: () => void;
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
  onNavigateToProfile: (username: string) => void;
  onRequireSignIn: (reason: string) => void;
}

export function AudioTradezList({
  tracks,
  loading,
  error,
  searchQuery,
  currentUserId,
  currentProvider,
  isOwner = false,
  isTimedOut = false,
  mediaFilter = 'all',
  viewMode = 'list',
  highlightedTrackId,
  expandCommentsTrackId,
  allowCommentLikes = false,
  emptyTitle,
  emptySubtitle,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onRetry,
  onOpenDrop,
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
}: AudioTradezListProps) {
  const labelPlural =
    mediaFilter === 'video'
      ? 'Video Demos'
      : mediaFilter === 'youtube'
        ? 'YouTube Drops'
        : mediaFilter === 'spotify'
          ? 'Spotify Shares'
          : mediaFilter === 'tiktok'
            ? 'TikTok Clips'
            : mediaFilter === 'audio'
              ? 'Audio Demos'
              : 'Demos';
  const labelSingular =
    mediaFilter === 'video'
      ? 'Video Demo'
      : mediaFilter === 'youtube'
        ? 'YouTube Drop'
        : mediaFilter === 'spotify'
          ? 'Spotify Share'
          : mediaFilter === 'tiktok'
            ? 'TikTok Clip'
            : mediaFilter === 'audio'
              ? 'Audio Demo'
              : 'Demo';
  const isVisualMediaTab =
    mediaFilter === 'video' ||
    mediaFilter === 'youtube' ||
    mediaFilter === 'spotify' ||
    mediaFilter === 'tiktok';

  if (loading) {
    return <FeedSkeletonList count={3} />;
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#FF4D5A]/30 bg-white p-6 text-center dark:bg-[var(--aftloz-surface)]">
        <p className="text-sm font-semibold text-zinc-900 dark:text-white">
          Could not load {labelPlural}
        </p>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="aftloz-accent-bg mt-4 min-h-[44px] rounded-xl px-4 text-xs font-extrabold transition-all hover:brightness-110"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (tracks.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
        <div className="aftloz-accent-soft mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border">
          <Radio className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-zinc-900 dark:text-white">
          {emptyTitle ?? (searchQuery.trim() ? 'No matches' : `No ${labelPlural.toLowerCase()} yet`)}
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {emptySubtitle ??
            (searchQuery.trim()
              ? 'Clear your filters or search to see everything.'
              : `Be the first to drop a ${labelSingular}.`)}
        </p>
        {!searchQuery.trim() && !emptyTitle ? (
          <button
            type="button"
            disabled={isTimedOut}
            onClick={onOpenDrop}
            className="aftloz-accent-bg mt-5 min-h-[44px] rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110 disabled:opacity-45"
          >
            Drop a {labelSingular}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div
        className={
          viewMode === 'grid'
            ? isVisualMediaTab
              ? 'grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4'
              : 'grid grid-cols-1 gap-4 md:grid-cols-2'
            : viewMode === 'compact'
              ? 'space-y-2'
              : 'space-y-4'
        }
      >
        {tracks.map((track) => (
          <TrackCard
            key={track.id}
            track={track}
            currentUserId={currentUserId}
            currentProvider={currentProvider}
            isOwner={isOwner}
            isTimedOut={isTimedOut}
            viewMode={viewMode}
            isHighlighted={highlightedTrackId === track.id}
            autoExpandComments={expandCommentsTrackId === track.id}
            allowCommentLikes={allowCommentLikes}
            onToggleReaction={onToggleReaction}
            onAddComment={onAddComment}
            onDeleteComment={onDeleteComment}
            onToggleCommentLike={onToggleCommentLike}
            onEditTrack={onEditTrack}
            onDeleteTrack={onDeleteTrack}
            onSuggestGenre={onSuggestGenre}
            onOfferTrade={onOfferTrade}
            onNavigateToProfile={onNavigateToProfile}
            onRequireSignIn={onRequireSignIn}
          />
        ))}
      </div>

      {hasMore && onLoadMore ? (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="aftloz-touch inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-200/80 bg-white px-6 text-xs font-extrabold text-zinc-800 transition-colors hover:border-[var(--aftloz-accent)] hover:text-[var(--aftloz-accent)] disabled:opacity-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
          >
            {loadingMore ? (
              <>
                <Loader2 className="aftloz-accent-text h-4 w-4 animate-spin" />
                <span>Loading more...</span>
              </>
            ) : (
              <span>Load More {labelPlural}</span>
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}
