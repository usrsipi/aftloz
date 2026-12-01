import type {User} from '@supabase/supabase-js';
import {ArrowLeft, UserX} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {useToast} from '../context/ToastContext';
import {authService} from '../services/authService';
import {tradezService} from '../services/tradezService';
import type {Profile, ReactionEmoji, TrackWithDetails} from '../types/database';
import {ProfileView} from './ProfileView';

interface PublicProfileViewProps {
  username: string;
  currentUser: User | null;
  currentProfile: Profile | null;
  onProfileUpdated?: (profile: Profile) => void;
  onSignOut?: () => Promise<void>;
  onNavigateToProfile: (username: string) => void;
  onBackHome: () => void;
  onRequireSignIn?: (reason: string) => void;
}

export function PublicProfileView({
  username,
  currentUser,
  currentProfile,
  onProfileUpdated,
  onSignOut,
  onNavigateToProfile,
  onBackHome,
  onRequireSignIn,
}: PublicProfileViewProps) {
  const {showError, showSuccess} = useToast();

  const [targetProfile, setTargetProfile] = useState<Profile | null>(null);
  const [tracks, setTracks] = useState<TrackWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadPublicProfile = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setLoadError(null);

    try {
      const fetchedProfile = await authService.getProfileByUsername(username);
      if (!fetchedProfile) {
        setTargetProfile(null);
        setTracks([]);
        setNotFound(true);
        return;
      }

      setTargetProfile(fetchedProfile);
      const userTracks = await tradezService.fetchUserTracks(
        fetchedProfile.id,
        currentUser?.id ?? null,
      );
      setTracks(userTracks);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not load this creator profile.';
      setLoadError(msg);
      showError('Profile load failed', msg);
    } finally {
      setLoading(false);
    }
  }, [username, currentUser?.id, showError]);

  useEffect(() => {
    void loadPublicProfile();
  }, [loadPublicProfile]);

  const handleToggleReaction = async (trackId: string, emoji: ReactionEmoji) => {
    if (!currentUser) {
      if (onRequireSignIn) {
        onRequireSignIn('Sign in with Discord or Google to react.');
      } else {
        showError('Sign in required', 'Sign in with Discord or Google to react.');
      }
      return;
    }

    const previous = tracks;
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        return {
          ...t,
          reactions: t.reactions.map((r) => {
            if (r.emoji !== emoji) return r;
            const nextReacted = !r.reactedByMe;
            return {
              ...r,
              reactedByMe: nextReacted,
              count: Math.max(0, r.count + (nextReacted ? 1 : -1)),
            };
          }),
        };
      }),
    );

    try {
      await tradezService.toggleReaction(trackId, currentUser.id, emoji);
    } catch (err) {
      setTracks(previous);
      showError('Reaction failed', err);
    }
  };

  const handleAddComment = async (
    trackId: string,
    body: string,
    replyTarget?: {parentId: string; username: string} | null,
  ) => {
    if (!currentUser) {
      if (onRequireSignIn) {
        onRequireSignIn('Sign in with Discord or Google to comment.');
      } else {
        showError('Sign in required', 'Sign in with Discord or Google to comment.');
      }
      return;
    }

    try {
      const created = await tradezService.addComment(
        trackId,
        currentUser.id,
        body,
        replyTarget,
      );
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {
                ...t,
                comments: [
                  ...t.comments,
                  {
                    ...created,
                    profile: created.profile ?? {
                      id: currentUser.id,
                      username: currentProfile?.username ?? null,
                      avatar_url: currentProfile?.avatar_url ?? null,
                    },
                  },
                ],
              }
            : t,
        ),
      );
    } catch (err) {
      showError('Could not post comment', err);
      throw err;
    }
  };

  const handleDeleteComment = async (trackId: string, commentId: string) => {
    if (!currentUser) return;
    const previous = tracks;
    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId
          ? {...t, comments: t.comments.filter((c) => c.id !== commentId)}
          : t,
      ),
    );

    try {
      await tradezService.deleteComment(commentId, currentUser.id);
      showSuccess('Comment deleted');
    } catch (err) {
      setTracks(previous);
      showError('Could not delete comment', err);
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (!currentUser) return;
    const previous = tracks;
    setTracks((prev) => prev.filter((t) => t.id !== trackId));

    try {
      await tradezService.deleteTrack(trackId, currentUser.id);
      showSuccess('Demo removed');
    } catch (err) {
      setTracks(previous);
      showError('Could not delete demo', err);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="animate-pulse overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#14181F]">
          <div className="h-44 bg-zinc-200 dark:bg-zinc-800" />
          <div className="space-y-3 p-6">
            <div className="h-6 w-48 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-4 w-72 rounded bg-zinc-100 dark:bg-zinc-800/70" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-500/30 bg-white p-8 text-center dark:bg-[#14181F]">
        <p className="font-display text-lg font-bold text-zinc-900 dark:text-white">
          Could not load @{username}
        </p>
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          {loadError}
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => void loadPublicProfile()}
            className="min-h-[44px] rounded-xl bg-teal-500 px-4 text-xs font-bold text-zinc-950 hover:bg-teal-400"
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="min-h-[44px] rounded-xl border border-zinc-200 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Back to AFTLOZ
          </button>
        </div>
      </div>
    );
  }

  if (notFound || !targetProfile) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-[#14181F]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
          <UserX className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-xl font-bold text-zinc-900 dark:text-white">
          @{username} not found
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          This creator handle hasn&apos;t been claimed on AFTLOZ yet, or the URL
          may have changed.
        </p>
        <button
          type="button"
          onClick={onBackHome}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-500 px-5 text-xs font-bold text-zinc-950 transition-colors hover:bg-teal-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{currentUser ? 'Back to Tradez' : 'Go to AFTLOZ Home'}</span>
        </button>
      </div>
    );
  }

  const isOwnProfile = Boolean(currentUser && currentUser.id === targetProfile.id);

  return (
    <div className="space-y-4">
      <div className="mx-auto max-w-4xl">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{currentUser ? 'Back to Tradez Feed' : 'Back to AFTLOZ'}</span>
        </button>
      </div>

      <ProfileView
        profile={targetProfile}
        tracks={tracks}
        currentUser={currentUser}
        isOwnProfile={isOwnProfile}
        onProfileUpdated={(updated) => {
          setTargetProfile(updated);
          onProfileUpdated?.(updated);
        }}
        onSignOut={isOwnProfile ? onSignOut : undefined}
        onToggleReaction={handleToggleReaction}
        onAddComment={handleAddComment}
        onDeleteComment={handleDeleteComment}
        onDeleteTrack={handleDeleteTrack}
        onNavigateToProfile={onNavigateToProfile}
        onRequireSignIn={onRequireSignIn}
      />
    </div>
  );
}
