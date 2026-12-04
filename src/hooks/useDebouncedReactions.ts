import {useCallback, useEffect, useRef} from 'react';
import {tradezService} from '../services/tradezService';
import type {
  AuthProviderType,
  ReactionEmoji,
  TrackWithDetails,
} from '../types/database';

interface UseDebouncedReactionsParams {
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  tracksRef: {current: TrackWithDetails[]};
  setTracks: React.Dispatch<React.SetStateAction<TrackWithDetails[]>>;
  onRequireSignIn?: (reason: string) => void;
  onError?: (title: string, err: unknown) => void;
}

export function useDebouncedReactions({
  userId,
  provider,
  isOwnerActor = false,
  tracksRef,
  setTracks,
  onRequireSignIn,
  onError,
}: UseDebouncedReactionsParams) {
  const timersRef = useRef<Map<string, number>>(new Map());
  const desiredStateRef = useRef<Map<string, boolean>>(new Map());
  const queuesRef = useRef<Map<string, Promise<void>>>(new Map());
  const ignoreRealtimeUntilRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const shouldIgnoreRealtimeReaction = useCallback((trackId: string): boolean => {
    const until = ignoreRealtimeUntilRef.current.get(trackId) ?? 0;
    return Date.now() < until;
  }, []);

  const toggleReaction = useCallback(
    async (trackId: string, emoji: ReactionEmoji) => {
      if (!userId || !provider) {
        onRequireSignIn?.('Sign in with Discord or Google to react.');
        return;
      }

      const targetTrack = tracksRef.current.find((t) => t.id === trackId);
      if (!targetTrack) return;

      const currentReaction = targetTrack.reactions.find((r) => r.emoji === emoji);
      const nextDesired = !(currentReaction?.reactedByMe ?? false);
      const oppositeEmoji: ReactionEmoji = emoji === 'like' ? 'dislike' : 'like';
      const key = `${trackId}:${emoji}`;
      const oppositeKey = `${trackId}:${oppositeEmoji}`;

      desiredStateRef.current.set(key, nextDesired);
      if (nextDesired) {
        desiredStateRef.current.set(oppositeKey, false);
        const oppTimer = timersRef.current.get(oppositeKey);
        if (oppTimer) {
          window.clearTimeout(oppTimer);
          timersRef.current.delete(oppositeKey);
        }
      }
      ignoreRealtimeUntilRef.current.set(trackId, Date.now() + 1500);

      // 0ms optimistic local state update with Like/Dislike mutual exclusion
      setTracks((prev) =>
        prev.map((t) =>
          t.id !== trackId
            ? t
            : {
                ...t,
                reactions: t.reactions.map((r) => {
                  if (r.emoji === emoji) {
                    if (r.reactedByMe === nextDesired) return r;
                    return {
                      ...r,
                      reactedByMe: nextDesired,
                      count: Math.max(0, r.count + (nextDesired ? 1 : -1)),
                    };
                  }
                  if (nextDesired && r.emoji === oppositeEmoji && r.reactedByMe) {
                    return {
                      ...r,
                      reactedByMe: false,
                      count: Math.max(0, r.count - 1),
                    };
                  }
                  return r;
                }),
              },
        ),
      );

      const existingTimer = timersRef.current.get(key);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
      }

      const notifyTarget = {
        recipientId: targetTrack.user_id,
        recipientProvider: (targetTrack.provider ??
          targetTrack.profile?.provider ??
          'google') as AuthProviderType,
        trackTitle: targetTrack.title,
        mediaType: targetTrack.media_type,
        isOwnerActor,
      };

      const timerId = window.setTimeout(() => {
        timersRef.current.delete(key);

        const prevQueue = queuesRef.current.get(key) ?? Promise.resolve();
        const nextQueue = prevQueue
          .catch(() => undefined)
          .then(async () => {
            const finalDesired = desiredStateRef.current.get(key);
            if (typeof finalDesired !== 'boolean') return;

            ignoreRealtimeUntilRef.current.set(trackId, Date.now() + 1500);

            try {
              await tradezService.setReactionState(
                trackId,
                userId,
                provider,
                emoji,
                finalDesired,
                finalDesired ? notifyTarget : undefined,
              );
              ignoreRealtimeUntilRef.current.set(trackId, Date.now() + 1500);
            } catch (err) {
              // Sync authoritative state from DB if network request failed
              const fresh = await tradezService
                .fetchTrackReactions(trackId, userId, provider)
                .catch(() => null);
              if (fresh) {
                setTracks((prev) =>
                  prev.map((t) =>
                    t.id === trackId ? {...t, reactions: fresh} : t,
                  ),
                );
              }
              onError?.('Reaction failed', err);
            }
          });

        queuesRef.current.set(key, nextQueue);
      }, 250);

      timersRef.current.set(key, timerId);
    },
    [userId, provider, isOwnerActor, tracksRef, setTracks, onRequireSignIn, onError],
  );

  return {
    toggleReaction,
    shouldIgnoreRealtimeReaction,
  };
}
