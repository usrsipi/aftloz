import {FileVideo, Loader2} from 'lucide-react';
import type {
  AuthProviderType,
  FeedViewMode,
  ReactionEmoji,
  TrackWithDetails,
} from '../../types/database';
import {TrackCard} from './TrackCard';

interface VideoSnippetsListProps {
  tracks: TrackWithDetails[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isOwner?: boolean;
  viewMode?: FeedViewMode;
  highlightedTrackId?: string | null;
  expandCommentsTrackId?: string | null;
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
  ) => Promise<void>;
  onDeleteComment: (trackId: string, commentId: string) => Promise<void>;
  onEditTrack?: (track: TrackWithDetails) => void;
  onDeleteTrack: (trackId: string) => Promise<void>;
  onSuggestGenre?: (track: TrackWithDetails) => void;
  onOfferTrade?: (track: TrackWithDetails) => void;
  onNavigateToProfile: (username: string) => void;
  onRequireSignIn: (reason: string) => void;
}

export function VideoSnippetsList({
  tracks,
  loading,
  error,
  searchQuery,
  currentUserId,
  currentProvider,
  isOwner = false,
  viewMode = 'list',
  highlightedTrackId,
  expandCommentsTrackId,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onRetry,
  onOpenDrop,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onEditTrack,
  onDeleteTrack,
  onSuggestGenre,
  onOfferTrade,
  onNavigateToProfile,
  onRequireSignIn,
}: VideoSnippetsListProps) {
  if (loading) {
    return (
      <div className="space-y-4" aria-label="Loading video demos">
        {[1, 2].map((item) => (
          <div
            key={item}
            className="animate-pulse rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
          >
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-3.5 w-36 rounded bg-zinc-200 dark:bg-zinc-800" />
            </div>
            <div className="mt-4 h-5 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="mt-4 aspect-video rounded-xl bg-zinc-100 dark:bg-[var(--aftloz-bg)]" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#FF4D5A]/30 bg-white p-6 text-center dark:bg-[var(--aftloz-surface)]">
        <p className="text-sm font-semibold text-zinc-900 dark:text-white">
          Could not load Video Demos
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
          <FileVideo className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-zinc-900 dark:text-white">
          {searchQuery.trim() ? 'No matches' : 'No video demos yet'}
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {searchQuery.trim()
            ? 'Clear your filters or search to see everything.'
            : 'Be the first to drop a Video Demo.'}
        </p>
        {!searchQuery.trim() ? (
          <button
            type="button"
            onClick={onOpenDrop}
            className="aftloz-accent-bg mt-5 min-h-[44px] rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110"
          >
            Drop a Video Demo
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
            ? 'grid grid-cols-1 gap-4 md:grid-cols-2'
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
            viewMode={viewMode}
            isHighlighted={highlightedTrackId === track.id}
            autoExpandComments={expandCommentsTrackId === track.id}
            onToggleReaction={onToggleReaction}
            onAddComment={onAddComment}
            onDeleteComment={onDeleteComment}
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
              <span>Load More Video Demos</span>
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}
