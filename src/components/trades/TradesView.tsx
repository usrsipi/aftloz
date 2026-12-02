import {
  ArrowLeftRight,
  Check,
  Clock,
  FileAudio,
  FileVideo,
  Handshake,
  Inbox,
  LogIn,
  Send,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {tradeService} from '../../services/tradeService';
import type {
  AuthProviderType,
  TradeOfferWithDetails,
  TradeRoomWithDetails,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {VideoSnippetPlayer} from '../tradez/VideoSnippetPlayer';
import {WaveformPlayer} from '../tradez/WaveformPlayer';
import {TradeDuelArena} from './TradeDuelArena';

interface TradesViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  initialRoomId?: string | null;
  onClearInitialRoomId?: () => void;
  onTradeCompleted?: () => void;
  onNavigateToProfile: (username: string) => void;
  onOpenSignIn: (reason: string) => void;
  embedded?: boolean;
}

type TradesSubTab = 'duels' | 'incoming' | 'sent' | 'finished';

export function TradesView({
  userId,
  provider,
  isOwnerActor = false,
  initialRoomId = null,
  onClearInitialRoomId,
  onTradeCompleted,
  onNavigateToProfile,
  onOpenSignIn,
  embedded = false,
}: TradesViewProps) {
  const {showError, showSuccess} = useToast();
  const [subTab, setSubTab] = useState<TradesSubTab>('duels');
  const [offers, setOffers] = useState<TradeOfferWithDetails[]>([]);
  const [rooms, setRooms] = useState<TradeRoomWithDetails[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialRoomId);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadTrades = useCallback(
    async (silent = false) => {
      if (!userId || !provider) {
        setOffers([]);
        setRooms([]);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const [offerList, roomList] = await Promise.all([
          tradeService.fetchTradesForUser(userId, provider),
          tradeService.fetchTradeRoomsForUser(userId, provider),
        ]);
        setOffers(offerList);
        setRooms(roomList);
      } catch (err) {
        if (!silent) showError('Could not load trades', err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [userId, provider, showError],
  );

  useEffect(() => {
    void tradeService.purgeExpiredTradeRooms();
  }, []);

  useEffect(() => {
    void loadTrades(false);
  }, [loadTrades]);

  useEffect(() => {
    if (initialRoomId) {
      setActiveRoomId(initialRoomId);
      onClearInitialRoomId?.();
    }
  }, [initialRoomId, onClearInitialRoomId]);

  useEffect(() => {
    if (!userId || !provider) return;
    return tradeService.subscribeToTradesRealtime(userId, provider, () => {
      void loadTrades(true);
    });
  }, [userId, provider, loadTrades]);

  const activeDuels = useMemo(
    () => rooms.filter((r) => r.status === 'active'),
    [rooms],
  );

  const finishedDuels = useMemo(
    () => rooms.filter((r) => r.status === 'completed' || r.status === 'cancelled'),
    [rooms],
  );

  const incomingOffers = useMemo(
    () =>
      offers.filter(
        (o) =>
          o.recipient_id === userId &&
          o.recipient_provider === provider &&
          o.status === 'pending',
      ),
    [offers, userId, provider],
  );

  const sentOffers = useMemo(
    () =>
      offers.filter(
        (o) =>
          o.sender_id === userId &&
          o.sender_provider === provider &&
          o.status !== 'accepted',
      ),
    [offers, userId, provider],
  );

  // Default cleanly to incoming if there are pending invites and no active duels yet
  useEffect(() => {
    if (!loading && activeDuels.length === 0 && incomingOffers.length > 0) {
      setSubTab((prev) => (prev === 'duels' ? 'incoming' : prev));
    }
  }, [loading, activeDuels.length, incomingOffers.length]);

  const selectedRoom = useMemo(
    () => (activeRoomId ? rooms.find((r) => r.id === activeRoomId) ?? null : null),
    [rooms, activeRoomId],
  );

  const handleOpenRoomById = async (roomId: string) => {
    setActiveRoomId(roomId);
    if (!rooms.some((r) => r.id === roomId)) {
      try {
        const fetched = await tradeService.fetchTradeRoomById(
          roomId,
          userId ?? undefined,
          provider ?? undefined,
        );
        if (fetched) {
          setRooms((prev) => [fetched, ...prev.filter((r) => r.id !== fetched.id)]);
        }
      } catch {
        // Non-fatal
      }
    }
  };

  const handleRespond = async (
    offer: TradeOfferWithDetails,
    status: 'accepted' | 'declined',
  ) => {
    if (!userId || !provider) return;
    setBusyId(offer.id);
    try {
      const result = await tradeService.respondToTradeOffer({
        offer,
        status,
        responderId: userId,
        responderProvider: provider,
        isOwnerActor,
      });
      setOffers((prev) =>
        prev.map((o) =>
          o.id === offer.id ? {...o, status, roomId: result.roomId} : o,
        ),
      );
      if (status === 'accepted' && result.roomId) {
        showSuccess('1v1 Trade Duel opened!', 'Entering the Trade Arena now.');
        await loadTrades(true);
        await handleOpenRoomById(result.roomId);
      } else {
        showSuccess('Trade request declined');
      }
    } catch (err) {
      showError('Could not update trade request', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOffer = async (offerId: string) => {
    setBusyId(offerId);
    try {
      await tradeService.deleteTradeOffer(offerId);
      setOffers((prev) => prev.filter((o) => o.id !== offerId));
      showSuccess('Trade request removed');
    } catch (err) {
      showError('Could not remove request', err);
    } finally {
      setBusyId(null);
    }
  };

  if (!userId || !provider) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
        <div className="aftloz-accent-soft mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border">
          <Swords className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-xl font-extrabold text-zinc-900 dark:text-white">
          Sign in to enter 1v1 Trade Duels
        </h2>
        <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
          Sample demos first, then swap full-length tracks privately inside the sealed Vault.
        </p>
        <button
          type="button"
          onClick={() => onOpenSignIn('Sign in to send and manage 1v1 Trade Duels.')}
          className="aftloz-accent-bg mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-sm font-extrabold hover:brightness-110"
        >
          <LogIn className="h-4 w-4" />
          <span>Sign In</span>
        </button>
      </section>
    );
  }

  if (selectedRoom) {
    return (
      <TradeDuelArena
        room={selectedRoom}
        userId={userId}
        provider={provider}
        isOwnerActor={isOwnerActor}
        onBack={() => {
          setActiveRoomId(null);
          void loadTrades(true);
        }}
        onNavigateToProfile={onNavigateToProfile}
        onRoomUpdated={(updated) => {
          setRooms((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        }}
        onTradeCompleted={onTradeCompleted}
      />
    );
  }

  return (
    <section
      aria-label="Trades"
      className={embedded ? 'space-y-4' : 'mx-auto max-w-5xl space-y-5'}
    >
      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
          <div className="flex items-center gap-3">
            <div className="aftloz-accent-soft flex h-11 w-11 items-center justify-center rounded-xl border">
              <Swords className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold text-zinc-900 dark:text-white">
                1v1 Trade Duels
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Sample 1:00 demos, approve together, then reveal full tracks simultaneously.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Trade categories"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200/80 bg-zinc-100 p-1.5 sm:grid-cols-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'duels'}
          onClick={() => setSubTab('duels')}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'duels'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[var(--aftloz-accent-border)] dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Swords className="aftloz-accent-text h-4 w-4 shrink-0" />
          <span>Active Duels</span>
          {activeDuels.length > 0 ? (
            <span className="aftloz-accent-bg rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold">
              {activeDuels.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'incoming'}
          onClick={() => setSubTab('incoming')}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'incoming'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-amber-500/40 dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Inbox className="h-4 w-4 shrink-0 text-amber-400" />
          <span>Incoming</span>
          {incomingOffers.length > 0 ? (
            <span className="rounded-md bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#0a090b]">
              {incomingOffers.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'sent'}
          onClick={() => setSubTab('sent')}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'sent'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-white/[0.14] dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Send className="h-4 w-4 shrink-0 text-zinc-400" />
          <span>Sent ({sentOffers.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'finished'}
          onClick={() => setSubTab('finished')}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'finished'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-emerald-400/40 dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Handshake className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>Finished ({finishedDuels.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl border border-zinc-200/80 bg-white dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
            />
          ))}
        </div>
      ) : subTab === 'duels' || subTab === 'finished' ? (
        (() => {
          const roomList = subTab === 'duels' ? activeDuels : finishedDuels;
          if (roomList.length === 0) {
            return (
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                  {subTab === 'duels'
                    ? 'No active 1v1 Trade Duels'
                    : 'No finished duels yet'}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Hit the Trade button on any Audio or Video Demo to challenge a creator.
                </p>
              </div>
            );
          }

          return (
            <div className="space-y-3">
              {roomList.map((room) => {
                const amRequester =
                  room.requester_id === userId && room.requester_provider === provider;
                const partner = amRequester ? room.ownerProfile : room.requesterProfile;
                const stage =
                  room.stage ??
                  (room.status === 'completed'
                    ? 'revealed'
                    : room.status === 'cancelled'
                      ? 'cancelled'
                      : room.requester_lock_in &&
                          room.owner_lock_in &&
                          Boolean(room.accepted_offer_id)
                        ? 'vault'
                        : 'sampling');
                return (
                  <article
                    key={room.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-200/80 bg-white p-4 sm:flex-row sm:items-center sm:p-5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        username={partner?.username}
                        avatarUrl={partner?.avatar_url}
                        isOwner={partner?.is_owner === true}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
                            {getDisplayName(partner)}
                          </span>
                          <ProviderBadge provider={partner?.provider} compact />
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              stage === 'revealed' || room.status === 'completed'
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : stage === 'cancelled' || room.status === 'cancelled'
                                  ? 'border-[#FF4D5A]/40 bg-[#FF4D5A]/15 text-[#FF4D5A]'
                                  : stage === 'vault'
                                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'aftloz-accent-soft'
                            }`}
                          >
                            {stage === 'revealed' || room.status === 'completed'
                              ? 'Full Tracks Unlocked'
                              : stage === 'cancelled' || room.status === 'cancelled'
                                ? 'Cancelled'
                                : stage === 'vault'
                                  ? 'Stage 2 · Full-Track Vault'
                                  : `Stage 1 · ${room.attempts_used}/10 Offers`}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-300">
                          Target:{' '}
                          <span className="font-bold">
                            {room.targetTrack?.title ?? 'Demo'}
                          </span>
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
                          {room.expires_at
                            ? `Closes ${formatRelativeTime(room.expires_at)}`
                            : `Opened ${formatRelativeTime(room.created_at)}`}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleOpenRoomById(room.id)}
                      className="aftloz-accent-bg inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
                    >
                      <Swords className="h-4 w-4" />
                      <span>
                        {room.status === 'active'
                          ? stage === 'vault'
                            ? 'Open Full-Track Vault'
                            : 'Enter Duel Arena'
                          : 'View & Download'}
                      </span>
                    </button>
                  </article>
                );
              })}
            </div>
          );
        })()
      ) : (() => {
          const displayed = subTab === 'incoming' ? incomingOffers : sentOffers;
          if (displayed.length === 0) {
            return (
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                  {subTab === 'incoming'
                    ? 'No incoming duel requests'
                    : 'No pending sent requests'}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Hit the Trade button on any demo in the feed to start a 1v1 Trade Duel.
                </p>
              </div>
            );
          }

          return (
            <div className="space-y-3">
              {displayed.map((offer) => {
                const isIncoming =
                  offer.recipient_id === userId && offer.recipient_provider === provider;
                const otherProfile = isIncoming
                  ? offer.senderProfile
                  : offer.recipientProfile;
                const otherUsername = otherProfile?.username;
                const busy = busyId === offer.id;
                const hasAttachedMedia = Boolean(offer.offered_audio_url);

                return (
                  <article
                    key={offer.id}
                    className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => otherUsername && onNavigateToProfile(otherUsername)}
                        className="flex min-w-0 items-center gap-3 text-left hover:opacity-85"
                      >
                        <UserAvatar
                          username={otherUsername}
                          avatarUrl={otherProfile?.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                              {isIncoming ? 'From ' : 'To '}
                              {getDisplayName(otherProfile)}
                            </span>
                            <ProviderBadge provider={otherProfile?.provider} compact />
                          </div>
                          <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {formatRelativeTime(offer.created_at)}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                            offer.status === 'accepted'
                              ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                              : offer.status === 'declined'
                                ? 'border-[#FF4D5A]/45 bg-[#FF4D5A]/12 text-[#FF4D5A]'
                                : 'border-amber-500/45 bg-amber-500/12 text-amber-700 dark:text-[#FFB800]'
                          }`}
                        >
                          {offer.status}
                        </span>

                        {offer.status !== 'pending' || !isIncoming ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteOffer(offer.id)}
                            aria-label="Delete trade request"
                            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-400 hover:bg-[#FF4D5A]/12 hover:text-[#FF4D5A] disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          {hasAttachedMedia ? 'Initial Offer' : 'Duel Request'}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          {hasAttachedMedia ? (
                            offer.offered_media_type === 'video' ? (
                              <FileVideo className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                            ) : (
                              <FileAudio className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
                            )
                          ) : (
                            <Swords className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
                          )}
                          <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                            {offer.offered_title}
                          </p>
                        </div>

                        {hasAttachedMedia && isIncoming ? (
                          <div className="mt-2.5">
                            {offer.offered_media_type === 'video' ? (
                              <VideoSnippetPlayer
                                trackId={`offer-vid-${offer.id}`}
                                videoUrl={offer.offered_audio_url!}
                                initialDurationSeconds={null}
                                title={offer.offered_title}
                              />
                            ) : (
                              <WaveformPlayer
                                trackId={`offer-aud-${offer.id}`}
                                audioUrl={offer.offered_audio_url!}
                                initialDurationSeconds={null}
                                trackTitle={offer.offered_title}
                              />
                            )}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                            {hasAttachedMedia
                              ? 'Previewed inside the 1v1 Trade Arena.'
                              : 'Accept to open the 1v1 Duel Arena.'}
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          Requested Demo
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          {offer.targetTrack?.media_type === 'video' ? (
                            <FileVideo className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          ) : (
                            <FileAudio className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
                          )}
                          <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                            {offer.targetTrack?.title ?? 'Demo'}
                          </p>
                        </div>
                        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span>
                            {offer.status === 'pending'
                              ? 'Full tracks exchange inside the Stage 2 Vault.'
                              : 'Request declined.'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {offer.message ? (
                      <p className="mt-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-700 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300">
                        {offer.message}
                      </p>
                    ) : null}

                    {isIncoming && offer.status === 'pending' ? (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespond(offer, 'accepted')}
                          className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" />
                          <span>Accept & Open Duel</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespond(offer, 'declined')}
                          className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-700 hover:border-[#FF4D5A]/45 hover:bg-[#FF4D5A]/10 hover:text-[#FF4D5A] disabled:opacity-50 dark:border-zinc-700 dark:bg-[#090a0f] dark:text-zinc-200"
                        >
                          <X className="h-4 w-4" />
                          <span>Decline</span>
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          );
        })()}
    </section>
  );
}
