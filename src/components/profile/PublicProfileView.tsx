import type {Session, User} from '@supabase/supabase-js';
import {ArrowLeft, UserX} from 'lucide-react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {useToast} from '../../context/ToastContext';
import {useDebouncedReactions} from '../../hooks/useDebouncedReactions';
import {authService} from '../../services/authService';
import {klipyAnalytics} from '../../services/klipyService';
import {tradezService} from '../../services/tradezService';
import type {
  AuthProviderType,
  CommentWithProfile,
  KlipyMediaType,
  Profile,
  ProfileSummary,
  TrackWithDetails,
} from '../../types/database';
import {ProfileView} from './ProfileView';

interface PublicProfileViewProps {
  username: string;
  currentUser: User | null;
  currentSession?: Session | null;
  currentProfile: Profile | null;
  currentProvider: AuthProviderType | null;
  onProfileUpdated?: (profile: Profile) => void;
  onSignOut?: () => Promise<void>;
  onOpenDMWithProfile?: (target: ProfileSummary) => void;
  onEditTrack?: (track: TrackWithDetails) => void;
  onSuggestGenre?: (track: TrackWithDetails) => void;
  onOfferTrade?: (track: TrackWithDetails) => void;
  onOpenFullPlayer?: (track: TrackWithDetails) => void;
  onRequestTradeWithProfile?: (target: ProfileSummary) => void;
  onModerateUser?: (target: Profile) => void;
  onNavigateToProfile: (username: string) => void;
  onBackHome: () => void;
  onRequireSignIn?: (reason: string) => void;
}

export function PublicProfileView({
  username,
  currentUser,
  currentSession,
  currentProfile,
  currentProvider,
  onProfileUpdated,
  onSignOut,
  onOpenDMWithProfile,
  onEditTrack,
  onSuggestGenre,
  onOfferTrade,
  onOpenFullPlayer,
  onRequestTradeWithProfile,
  onModerateUser,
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

  const tracksRef = useRef<TrackWithDetails[]>([]);
  tracksRef.current = tracks;

  const {toggleReaction, shouldIgnoreRealtimeReaction} = useDebouncedReactions({
    userId: currentUser?.id ?? null,
    provider: currentProvider,
    isOwnerActor: currentProfile?.is_owner === true,
    tracksRef,
    setTracks,
    onRequireSignIn: (reason) => onRequireSignIn?.(reason),
    onError: showError,
  });

  const loadPublicProfile = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setLoadError(null);

    try {
      const fetched = await authService.getProfileByUsername(username);
      if (!fetched) {
        setTargetProfile(null);
        setTracks([]);
        setNotFound(true);
        return;
      }

      setTargetProfile(fetched);
      const userTracks = await tradezService.fetchUserTracks(
        fetched.id,
        currentUser?.id ?? null,
        fetched.provider ?? null,
        currentProvider,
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
  }, [username, currentUser?.id, currentProvider, showError]);

  useEffect(() => {
    void loadPublicProfile();
  }, [loadPublicProfile]);

  useEffect(() => {
    if (!targetProfile) return;
    const unsub = tradezService.subscribeToTradezRealtime({
      onTrackInsert: (trackId) => {
        void tradezService
          .fetchTrackById(trackId, currentUser?.id ?? null, currentProvider)
          .then((fetched) => {
            if (!fetched) return;
            if (
              fetched.user_id !== targetProfile.id ||
              (targetProfile.provider &&
                fetched.provider &&
                fetched.provider !== targetProfile.provider)
            ) {
              return;
            }
            setTracks((prev) =>
              prev.some((t) => t.id === fetched.id) ? prev : [fetched, ...prev],
            );
          })
          .catch(() => undefined);
      },
      onTrackUpdate: (partial) => {
        if (partial.is_hidden) {
          setTracks((prev) => prev.filter((t) => t.id !== partial.id));
          return;
        }
        setTracks((prev) =>
          prev.map((t) =>
            t.id === partial.id
              ? {...t, ...partial, genre: partial.genre ?? t.genre}
              : t,
          ),
        );
      },
      onTrackDelete: (trackId) => {
        setTracks((prev) => prev.filter((t) => t.id !== trackId));
      },
      onReactionChange: (trackId) => {
        if (!trackId) return;
        if (shouldIgnoreRealtimeReaction(trackId)) return;
        if (!tracksRef.current.some((t) => t.id === trackId)) return;
        void tradezService
          .fetchTrackReactions(trackId, currentUser?.id ?? null, currentProvider)
          .then((fresh) => {
            if (!fresh || shouldIgnoreRealtimeReaction(trackId)) return;
            setTracks((curr) =>
              curr.map((t) => (t.id === trackId ? {...t, reactions: fresh} : t)),
            );
          })
          .catch(() => undefined);
      },
      onCommentInsert: (commentId, trackId) => {
        void tradezService
          .fetchCommentById(commentId)
          .then((fetched) => {
            if (!fetched) return;
            setTracks((prev) =>
              prev.map((t) => {
                if (t.id !== trackId) return t;
                if (t.comments.some((c) => c.id === fetched.id)) return t;
                return {...t, comments: [...t.comments, fetched]};
              }),
            );
          })
          .catch(() => undefined);
      },
      onCommentDelete: (commentId, trackId) => {
        setTracks((prev) =>
          prev.map((t) => {
            if (trackId && t.id !== trackId) return t;
            return {
              ...t,
              comments: t.comments.filter((c) => c.id !== commentId),
            };
          }),
        );
      },
    });
    return unsub;
  }, [targetProfile, currentUser?.id, currentProvider, shouldIgnoreRealtimeReaction]);

  const handleAddComment = async (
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
  ) => {
    if (!currentUser || !currentProvider) {
      onRequireSignIn?.('Sign in with Discord or Google to comment.');
      return;
    }

    const targetTrack = tracks.find((t) => t.id === trackId);
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimisticComment: CommentWithProfile = {
      id: tempId,
      track_id: trackId,
      user_id: currentUser.id,
      provider: currentProvider,
      parent_id: replyTarget?.parentId ?? null,
      reply_to_username: replyTarget?.username ?? null,
      body,
      media_url: media?.url ?? null,
      media_type: media?.type ?? null,
      created_at: new Date().toISOString(),
      profile: {
        id: currentUser.id,
        provider: currentProvider,
        username: currentProfile?.username ?? null,
        avatar_url: currentProfile?.avatar_url ?? null,
        is_owner: currentProfile?.is_owner,
      },
    };

    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId ? {...t, comments: [...t.comments, optimisticComment]} : t,
      ),
    );

    try {
      const created = await tradezService.addComment(
        trackId,
        currentUser.id,
        currentProvider,
        body,
        replyTarget,
        targetTrack
          ? {
              ownerId: targetTrack.user_id,
              ownerProvider: (targetTrack.provider ??
                targetTrack.profile?.provider ??
                'google') as AuthProviderType,
              trackTitle: targetTrack.title,
              mediaType: targetTrack.media_type,
              isOwnerActor: currentProfile?.is_owner === true,
            }
          : undefined,
        media,
      );
      klipyAnalytics.trackEngagement('comment', {
        trackId,
        hasMedia: Boolean(media?.url),
      });
      const finalComment: CommentWithProfile = {
        ...created,
        profile: created.profile ?? optimisticComment.profile,
      };
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          const withoutTemp = t.comments.filter((c) => c.id !== tempId);
          if (withoutTemp.some((c) => c.id === finalComment.id)) {
            return {...t, comments: withoutTemp};
          }
          return {...t, comments: [...withoutTemp, finalComment]};
        }),
      );
    } catch (err) {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {...t, comments: t.comments.filter((c) => c.id !== tempId)}
            : t,
        ),
      );
      showError('Could not post comment', err);
      throw err;
    }
  };

  const handleDeleteComment = async (trackId: string, commentId: string) => {
    if (!currentUser || !currentProvider) return;
    const previous = tracks;
    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId
          ? {...t, comments: t.comments.filter((c) => c.id !== commentId)}
          : t,
      ),
    );

    try {
      await tradezService.deleteComment(
        commentId,
        currentUser.id,
        currentProvider,
        currentProfile?.is_owner === true,
      );
      showSuccess('Comment deleted');
    } catch (err) {
      setTracks(previous);
      showError('Could not delete comment', err);
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (!currentUser || !currentProvider) return;
    const previous = tracks;
    setTracks((prev) => prev.filter((t) => t.id !== trackId));

    try {
      await tradezService.deleteTrack(
        trackId,
        currentUser.id,
        currentProvider,
        currentProfile?.is_owner === true,
      );
      showSuccess('Demo removed');
    } catch (err) {
      setTracks(previous);
      showError('Could not delete demo', err);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <div className="h-9 w-28 animate-pulse rounded-xl bg-zinc-200/70 dark:bg-white/[0.06]" />
        <div className="w-full animate-pulse overflow-hidden rounded-2xl border border-zinc-200/80 bg-white dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
          <div className="aspect-[3.4/1] w-full max-h-56 bg-zinc-200/80 dark:bg-white/[0.06]" />
          <div className="px-5 pb-6 pt-4 sm:px-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex items-end gap-4">
                <div className="-mt-11 h-16 w-16 shrink-0 rounded-full bg-zinc-300/80 ring-4 ring-white sm:-mt-12 sm:h-20 sm:w-20 dark:bg-zinc-800 dark:ring-[var(--aftloz-surface)]" />
                <div className="space-y-2 pb-1">
                  <div className="h-6 w-44 rounded-lg bg-zinc-200 dark:bg-white/[0.08]" />
                  <div className="h-3.5 w-60 rounded bg-zinc-200/70 dark:bg-white/[0.05]" />
                </div>
              </div>
              <div className="flex gap-2">
                <div className="h-10 w-24 rounded-lg bg-zinc-200/70 dark:bg-white/[0.06]" />
                <div className="h-10 w-24 rounded-lg bg-zinc-200/70 dark:bg-white/[0.06]" />
                <div className="h-10 w-24 rounded-lg bg-zinc-200/70 dark:bg-white/[0.06]" />
              </div>
            </div>
            <div className="mt-5 h-3.5 w-72 max-w-full rounded bg-zinc-200/60 dark:bg-white/[0.04]" />
            <div className="mt-5 flex items-center justify-between border-t border-zinc-200/70 pt-4 dark:border-white/[0.06]">
              <div className="h-3.5 w-64 rounded bg-zinc-200/60 dark:bg-white/[0.05]" />
              <div className="h-2 w-24 rounded-full bg-zinc-200/70 dark:bg-white/[0.06]" />
            </div>
          </div>
        </div>
        <div className="flex gap-4 border-b border-zinc-200/80 pb-3 dark:border-white/[0.07]">
          <div className="h-8 w-20 animate-pulse rounded-lg bg-zinc-200/70 dark:bg-white/[0.06]" />
          <div className="h-8 w-20 animate-pulse rounded-lg bg-zinc-200/60 dark:bg-white/[0.05]" />
          <div className="h-8 w-20 animate-pulse rounded-lg bg-zinc-200/60 dark:bg-white/[0.05]" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="h-32 animate-pulse rounded-2xl border border-zinc-200/70 bg-white dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]" />
          <div className="h-32 animate-pulse rounded-2xl border border-zinc-200/70 bg-white dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-[#B87A70]/30 bg-white p-8 text-center dark:bg-[var(--aftloz-surface)]">
        <p className="font-display text-lg font-bold text-zinc-900 dark:text-white">
          Could not load @{username}
        </p>
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{loadError}</p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => void loadPublicProfile()}
            className="aftloz-accent-bg min-h-[44px] rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="min-h-[44px] rounded-xl border border-zinc-200/80 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.05]"
          >
            Back to AFTLOZ
          </button>
        </div>
      </div>
    );
  }

  if (notFound || !targetProfile) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
          <UserX className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-xl font-bold text-zinc-900 dark:text-white">
          @{username} not found
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          This handle hasn&apos;t been claimed on AFTLOZ yet.
        </p>
        <button
          type="button"
          onClick={onBackHome}
          className="aftloz-accent-bg mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold hover:brightness-110"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Tradez</span>
        </button>
      </div>
    );
  }

  const isOwnProfile = Boolean(
    currentUser &&
      currentUser.id === targetProfile.id &&
      (!targetProfile.provider ||
        !currentProvider ||
        targetProfile.provider === currentProvider),
  );

  return (
    <div className="space-y-4">
      <div className="mx-auto max-w-5xl">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Demos</span>
        </button>
      </div>

      <ProfileView
        profile={targetProfile}
        tracks={tracks}
        currentUser={currentUser}
        currentSession={currentSession}
        currentProvider={currentProvider}
        isOwnProfile={isOwnProfile}
        isOwner={currentProfile?.is_owner === true}
        onProfileUpdated={(updated) => {
          setTargetProfile(updated);
          onProfileUpdated?.(updated);
        }}
        onSignOut={isOwnProfile ? onSignOut : undefined}
        onOpenDMWithProfile={onOpenDMWithProfile}
        onToggleReaction={toggleReaction}
        onAddComment={handleAddComment}
        onDeleteComment={handleDeleteComment}
        onEditTrack={onEditTrack}
        onDeleteTrack={handleDeleteTrack}
        onSuggestGenre={onSuggestGenre}
        onOfferTrade={onOfferTrade}
        onOpenFullPlayer={onOpenFullPlayer}
        onRequestTrade={
          onRequestTradeWithProfile && targetProfile
            ? () => {
                const tradeableTrack = tracks.find(
                  (t) => t.media_type !== 'spotify',
                );
                if (tradeableTrack && onOfferTrade) {
                  onOfferTrade(tradeableTrack);
                } else {
                  onRequestTradeWithProfile({
                    id: targetProfile.id,
                    provider: (targetProfile.provider ?? 'google') as AuthProviderType,
                    username: targetProfile.username,
                    display_name: targetProfile.display_name,
                    avatar_url: targetProfile.avatar_url,
                    is_owner: targetProfile.is_owner,
                    discord_accent_color: targetProfile.discord_accent_color,
                  });
                }
              }
            : undefined
        }
        onModerateUser={onModerateUser}
        onNavigateToProfile={onNavigateToProfile}
        onRequireSignIn={onRequireSignIn}
      />
    </div>
  );
}
