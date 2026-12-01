import {FileAudio, FileVideo} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {
  AuthProviderType,
  MediaType,
  ReactionEmoji,
  TrackWithDetails,
} from '../../types/database';
import {TrackCard} from '../tradez/TrackCard';

interface ProfileMediaTabsProps {
  username: string | null;
  tracks: TrackWithDetails[];
  loadingTracks?: boolean;
  isOwnProfile: boolean;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  audioCount: number;
  videoCount: number;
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

export function ProfileMediaTabs({
  username,
  tracks,
  loadingTracks = false,
  isOwnProfile,
  currentUserId,
  currentProvider,
  audioCount,
  videoCount,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onDeleteTrack,
  onNavigateToProfile,
  onRequireSignIn,
}: ProfileMediaTabsProps) {
  const [showcaseTab, setShowcaseTab] = useState<MediaType>('audio');

  const displayedTracks = useMemo(
    () => tracks.filter((t) => t.media_type === showcaseTab),
    [tracks, showcaseTab],
  );

  return (
    <section aria-label="Creator drops" className="space-y-4">
      <div
        role="tablist"
        aria-label="Profile media categories"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-[#1f2432] dark:bg-[#11141c]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={showcaseTab === 'audio'}
          onClick={() => setShowcaseTab('audio')}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
            showcaseTab === 'audio'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#00F0FF]/40 dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <FileAudio className="h-4 w-4 shrink-0 text-cyan-600 dark:text-[#00F0FF]" aria-hidden="true" />
          <span>Audio Demo Trades</span>
          <span className="font-mono text-[11px] tabular-nums opacity-70">({audioCount})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={showcaseTab === 'video'}
          onClick={() => setShowcaseTab('video')}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
            showcaseTab === 'video'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#FFB800]/40 dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <FileVideo className="h-4 w-4 shrink-0 text-amber-600 dark:text-[#FFB800]" aria-hidden="true" />
          <span>Video Demo Snippets</span>
          <span className="font-mono text-[11px] tabular-nums opacity-70">({videoCount})</span>
        </button>
      </div>

      {loadingTracks ? (
        <div className="animate-pulse rounded-2xl border border-zinc-200 bg-white p-6 dark:border-[#1f2432] dark:bg-[#11141c]">
          <div className="h-5 w-48 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="mt-4 h-20 rounded-xl bg-zinc-100 dark:bg-[#090a0f]" />
        </div>
      ) : displayedTracks.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[#11141c]">
          <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
            {showcaseTab === 'video' ? 'No video snippets yet' : 'No audio demos yet'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {isOwnProfile
              ? 'Hit Drop a Demo to post your first one.'
              : `@${username ?? 'member'} hasn't dropped any ${
                  showcaseTab === 'video' ? 'video snippets' : 'audio demos'
                } yet.`}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {displayedTracks.map((track) => (
            <TrackCard
              key={track.id}
              track={track}
              currentUserId={currentUserId}
              currentProvider={currentProvider}
              onToggleReaction={onToggleReaction}
              onAddComment={onAddComment}
              onDeleteComment={onDeleteComment}
              onDeleteTrack={onDeleteTrack}
              onNavigateToProfile={onNavigateToProfile}
              onRequireSignIn={onRequireSignIn}
            />
          ))}
        </div>
      )}
    </section>
  );
}
