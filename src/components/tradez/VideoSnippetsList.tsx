import {FileVideo, Loader2} from 'lucide-react';
import type {
  AuthProviderType,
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
  onDeleteTrack: (trackId: string) => Promise<void>;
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
  onDeleteTrack,
  onNavigateToProfile,
  onRequireSignIn,
}: VideoSnippetsListProps) {
  if (loading) {
    return (
      <div className="space-y-4" aria-label="Loading video snippets">
        {[1, 2].map((item) => (
          <div
            key={item}
            className="animate-pulse rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#1f2432] dark:bg-[#11141c]"
          >
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-3.5 w-36 rounded bg-zinc-200 dark:bg-zinc-800" />
            </div>
            <div className="mt-4 h-5 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="mt-4 aspect-video rounded-xl bg-zinc-100 dark:bg-[#090a0f]" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#FF4D5A]/30 bg-white p-6 text-center dark:bg-[#11141c]">
        <p className="text-sm font-semibold text-zinc-900 dark:text-white">
          Could not load Video Snippets
        </p>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 min-h-[44px] rounded-xl bg-[#00F0FF] px-4 text-xs font-extrabold text-[#05080d] transition-all hover:brightness-110"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (tracks.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[#11141c]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFB800]/15 text-amber-600 dark:text-[#FFB800]">
          <FileVideo className="h-6 w-6" />
        </div>
        <h2 className="mt-4 font-display text-lg font-bold text-zinc-900 dark:text-white">
          {searchQuery.trim() ? 'No matches' : 'No video snippets yet'}
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          {searchQuery.trim()
            ? 'Clear your search to see everything.'
            : 'Be the first to drop a clip.'}
        </p>
        {!searchQuery.trim() ? (
          <button
            type="button"
            onClick={onOpenDrop}
            className="mt-5 min-h-[44px] rounded-xl bg-[#FFB800] px-5 text-xs font-extrabold text-[#05080d] transition-all hover:brightness-110"
          >
            Drop a Video Snippet
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {tracks.map((track) => (
        <TrackCard
          key={track.id}
          track={track}
          currentUserId={currentUserId}
          currentProvider={currentProvider}
          isHighlighted={highlightedTrackId === track.id}
          autoExpandComments={expandCommentsTrackId === track.id}
          onToggleReaction={onToggleReaction}
          onAddComment={onAddComment}
          onDeleteComment={onDeleteComment}
          onDeleteTrack={onDeleteTrack}
          onNavigateToProfile={onNavigateToProfile}
          onRequireSignIn={onRequireSignIn}
        />
      ))}

      {hasMore && onLoadMore ? (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="aftloz-touch inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-200 bg-white px-6 text-xs font-extrabold text-zinc-800 transition-colors hover:border-[#FFB800]/55 hover:text-amber-700 disabled:opacity-50 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:text-[#FFB800]"
          >
            {loadingMore ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#FFB800]" />
                <span>Loading more...</span>
              </>
            ) : (
              <span>Load More Video Snippets</span>
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}
