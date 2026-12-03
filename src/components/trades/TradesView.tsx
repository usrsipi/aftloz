import {
  ArrowLeftRight,
  Check,
  Clock,
  Eye,
  FileAudio,
  FileVideo,
  Flame,
  Handshake,
  Inbox,
  ListMusic,
  Loader2,
  LogIn,
  Plus,
  Send,
  Swords,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {communityService} from '../../services/communityService';
import {tradeService} from '../../services/tradeService';
import {tradezService} from '../../services/tradezService';
import {
  DEFAULT_GENRES,
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type ClashEntryRecord,
  type TrackWithDetails,
  type TradeBountyRecord,
  type TradeOfferWithDetails,
  type TradeRoomWithDetails,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';
import {VideoSnippetPlayer} from '../tradez/VideoSnippetPlayer';
import {WaveformPlayer} from '../tradez/WaveformPlayer';
import {TradeDuelArena} from './TradeDuelArena';
import {TradeOfferModal} from './TradeOfferModal';

interface TradesViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  isTimedOut?: boolean;
  approvedGenres?: string[];
  initialSubTab?: 'duels' | 'bounties' | 'clash';
  initialRoomId?: string | null;
  onClearInitialRoomId?: () => void;
  onTradeCompleted?: () => void;
  onNavigateToProfile: (username: string) => void;
  onOpenSignIn: (reason: string) => void;
  embedded?: boolean;
}

type TradesSubTab =
  | 'duels'
  | 'bounties'
  | 'clash'
  | 'incoming'
  | 'sent'
  | 'finished';

export function TradesView({
  userId,
  provider,
  isOwnerActor = false,
  isTimedOut = false,
  approvedGenres = [...DEFAULT_GENRES],
  initialSubTab,
  initialRoomId = null,
  onClearInitialRoomId,
  onTradeCompleted,
  onNavigateToProfile,
  onOpenSignIn,
  embedded = false,
}: TradesViewProps) {
  const {showError, showSuccess} = useToast();
  const [subTab, setSubTab] = useState<TradesSubTab>(initialSubTab ?? 'duels');
  const [offers, setOffers] = useState<TradeOfferWithDetails[]>([]);
  const [rooms, setRooms] = useState<TradeRoomWithDetails[]>([]);
  const [publicDuels, setPublicDuels] = useState<TradeRoomWithDetails[]>([]);
  const [bounties, setBounties] = useState<TradeBountyRecord[]>([]);
  const [clashWeekKey, setClashWeekKey] = useState('');
  const [clashEntries, setClashEntries] = useState<ClashEntryRecord[]>([]);
  const [myTracks, setMyTracks] = useState<TrackWithDetails[]>([]);

  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialRoomId);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Bounty form state
  const [showBountyForm, setShowBountyForm] = useState(false);
  const [lookingFor, setLookingFor] = useState('');
  const [offeringSummary, setOfferingSummary] = useState('');
  const [bountyGenre, setBountyGenre] = useState<string>(UNDETERMINED_GENRE);
  const [bountyTrackId, setBountyTrackId] = useState<string>('');
  const [postingBounty, setPostingBounty] = useState(false);
  const [bountyOfferTarget, setBountyOfferTarget] =
    useState<TrackWithDetails | null>(null);

  // Clash submission state
  const [selectedClashTrackId, setSelectedClashTrackId] = useState<string>('');
  const [submittingClash, setSubmittingClash] = useState(false);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const loadTrades = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [
          publicList,
          bountyList,
          clashData,
          offerList,
          roomList,
          ownTrackList,
        ] = await Promise.all([
          tradeService.fetchPublicDuels(12).catch(() => []),
          tradeService.fetchBounties().catch(() => []),
          communityService
            .fetchClashEntries(userId, provider)
            .catch(() => ({weekKey: '', entries: []})),
          userId && provider
            ? tradeService.fetchTradesForUser(userId, provider)
            : Promise.resolve([]),
          userId && provider
            ? tradeService.fetchTradeRoomsForUser(userId, provider)
            : Promise.resolve([]),
          userId && provider
            ? tradezService
                .fetchUserTracks(userId, userId, provider, provider)
                .catch(() => [])
            : Promise.resolve([]),
        ]);

        setPublicDuels(publicList);
        setBounties(bountyList);
        setClashWeekKey(clashData.weekKey);
        setClashEntries(clashData.entries);
        setOffers(offerList);
        setRooms(roomList);
        setMyTracks(ownTrackList);
        if (ownTrackList.length > 0 && !selectedClashTrackId) {
          setSelectedClashTrackId(ownTrackList[0].id);
        }
      } catch (err) {
        if (!silent) showError('Could not load trades', err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [userId, provider, showError, selectedClashTrackId],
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
      if (!rooms.some((r) => r.id === initialRoomId)) {
        void tradeService
          .fetchTradeRoomById(
            initialRoomId,
            userId ?? undefined,
            provider ?? undefined,
          )
          .then((fetched) => {
            if (fetched) {
              setRooms((prev) => [
                fetched,
                ...prev.filter((r) => r.id !== fetched.id),
              ]);
            }
          })
          .catch(() => undefined);
      }
      onClearInitialRoomId?.();
    }
  }, [initialRoomId, onClearInitialRoomId, rooms, userId, provider]);

  useEffect(() => {
    const unsubClash = communityService.subscribeToClashRealtime(() => {
      void communityService
        .fetchClashEntries(userId, provider)
        .then((res) => {
          setClashWeekKey(res.weekKey);
          setClashEntries(res.entries);
        })
        .catch(() => undefined);
    });

    if (!userId || !provider) {
      return () => {
        unsubClash();
      };
    }

    const unsubTrades = tradeService.subscribeToTradesRealtime(
      userId,
      provider,
      () => {
        void loadTrades(true);
      },
    );

    return () => {
      unsubClash();
      unsubTrades();
    };
  }, [userId, provider, loadTrades]);

  const activeDuels = useMemo(
    () => rooms.filter((r) => r.status === 'active'),
    [rooms],
  );

  const spectatableDuels = useMemo(() => {
    const myIds = new Set(rooms.map((r) => r.id));
    return publicDuels.filter((r) => r.status === 'active' && !myIds.has(r.id));
  }, [publicDuels, rooms]);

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

  // Default cleanly to incoming if signed in with pending invites and no active duels yet (unless explicit initialSubTab)
  useEffect(() => {
    if (
      !initialSubTab &&
      userId &&
      !loading &&
      activeDuels.length === 0 &&
      incomingOffers.length > 0
    ) {
      setSubTab((prev) => (prev === 'duels' ? 'incoming' : prev));
    }
  }, [initialSubTab, userId, loading, activeDuels.length, incomingOffers.length]);

  const selectedRoom = useMemo(
    () =>
      activeRoomId
        ? rooms.find((r) => r.id === activeRoomId) ??
          publicDuels.find((r) => r.id === activeRoomId) ??
          null
        : null,
    [rooms, publicDuels, activeRoomId],
  );

  const handleOpenRoomById = async (roomId: string) => {
    setActiveRoomId(roomId);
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
  };

  const handleRespond = async (
    offer: TradeOfferWithDetails,
    status: 'accepted' | 'declined',
  ) => {
    if (!userId || !provider) return;
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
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

  const handleCreateBounty = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !provider) {
      onOpenSignIn('Sign in to post to the Want List.');
      return;
    }
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    if (postingBounty) return;

    setPostingBounty(true);
    try {
      await tradeService.createBounty({
        userId,
        provider,
        lookingFor,
        offeringSummary,
        offeringTrackId: bountyTrackId || null,
        genre: bountyGenre,
      });
      setLookingFor('');
      setOfferingSummary('');
      setBountyTrackId('');
      setShowBountyForm(false);
      showSuccess('Posted to Want List');
      await loadTrades(true);
    } catch (err) {
      showError('Could not post bounty', err);
    } finally {
      setPostingBounty(false);
    }
  };

  const handleDeleteBounty = async (bountyId: string) => {
    setBusyId(bountyId);
    try {
      await tradeService.deleteBounty(bountyId);
      setBounties((prev) => prev.filter((b) => b.id !== bountyId));
      showSuccess('Bounty removed');
    } catch (err) {
      showError('Could not remove bounty', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleOfferBountyTrade = (bounty: TradeBountyRecord) => {
    if (!userId || !provider) {
      onOpenSignIn('Sign in to offer a trade.');
      return;
    }
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    if (!bounty.offeringTrack) {
      if (bounty.profile?.username) {
        onNavigateToProfile(bounty.profile.username);
      }
      return;
    }
    setBountyOfferTarget({
      id: bounty.offeringTrack.id,
      user_id: bounty.user_id,
      provider: bounty.provider,
      title: bounty.offeringTrack.title,
      description: `Want List: ${bounty.looking_for}`,
      genre: bounty.genre || UNDETERMINED_GENRE,
      audio_url: bounty.offeringTrack.audio_url,
      cloudinary_public_id: '',
      duration_seconds: null,
      file_size_bytes: null,
      media_type: bounty.offeringTrack.media_type,
      is_hidden: false,
      created_at: bounty.created_at,
      profile: bounty.profile
        ? {...bounty.profile, bio: null}
        : null,
      reactions: [],
      comments: [],
    });
  };

  const handleSubmitClashEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !provider) {
      onOpenSignIn('Sign in to enter the Friday Sound Clash.');
      return;
    }
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    if (!selectedClashTrackId || submittingClash) return;

    setSubmittingClash(true);
    try {
      await communityService.submitClashEntry({
        trackId: selectedClashTrackId,
        userId,
        provider,
      });
      showSuccess('Entered Friday Sound Clash!');
      await loadTrades(true);
    } catch (err) {
      showError('Could not submit entry', err);
    } finally {
      setSubmittingClash(false);
    }
  };

  const handleToggleClashVote = async (entry: ClashEntryRecord) => {
    if (!userId || !provider) {
      onOpenSignIn('Sign in to vote in the Friday Sound Clash.');
      return;
    }
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    setBusyId(entry.id);
    try {
      await communityService.toggleClashVote({
        entryId: entry.id,
        voterId: userId,
        voterProvider: provider,
        currentlyVoted: entry.votedByMe,
      });
      await loadTrades(true);
    } catch (err) {
      showError('Could not update vote', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteClashEntry = async (entryId: string) => {
    setBusyId(entryId);
    try {
      await communityService.deleteClashEntry(entryId);
      setClashEntries((prev) => prev.filter((e) => e.id !== entryId));
      showSuccess('Clash entry removed');
    } catch (err) {
      showError('Could not remove entry', err);
    } finally {
      setBusyId(null);
    }
  };

  if (selectedRoom) {
    return (
      <TradeDuelArena
        room={selectedRoom}
        userId={userId}
        provider={provider}
        isOwnerActor={isOwnerActor}
        isTimedOut={isTimedOut}
        onRequireSignIn={onOpenSignIn}
        onBack={() => {
          setActiveRoomId(null);
          void loadTrades(true);
        }}
        onNavigateToProfile={onNavigateToProfile}
        onRoomUpdated={(updated) => {
          setRooms((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          setPublicDuels((prev) =>
            prev.map((r) => (r.id === updated.id ? updated : r)),
          );
        }}
        onTradeCompleted={onTradeCompleted}
      />
    );
  }

  const renderDuelCard = (room: TradeRoomWithDetails, isSpectateOnly = false) => {
    const amRequester = Boolean(
      userId &&
        provider &&
        room.requester_id === userId &&
        room.requester_provider === provider,
    );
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
                {isSpectateOnly
                  ? `${getDisplayName(room.requesterProfile)} vs ${getDisplayName(room.ownerProfile)}`
                  : getDisplayName(partner)}
              </span>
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
                    ? 'Ended'
                    : stage === 'vault'
                      ? 'Stage 2 · Vault'
                      : `Stage 1 · ${room.attempts_used}/10`}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-300">
              Target:{' '}
              <span className="font-bold">{room.targetTrack?.title ?? 'Demo'}</span>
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
          className="aftloz-accent-bg inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
        >
          {isSpectateOnly ? (
            <Eye className="h-4 w-4" />
          ) : (
            <Swords className="h-4 w-4" />
          )}
          <span>
            {isSpectateOnly
              ? 'Spectate Duel'
              : room.status === 'active'
                ? stage === 'vault'
                  ? 'Open Vault'
                  : 'Enter Duel Arena'
                : 'View & Download'}
          </span>
        </button>
      </article>
    );
  };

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
                Trade Arena & Community
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                1v1 Trade Duels, Want List bounties, and Friday Sound Clash.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Trade categories"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-zinc-200/80 bg-zinc-100 p-1.5 sm:grid-cols-6 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'duels'}
          onClick={() => setSubTab('duels')}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'duels'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[var(--aftloz-accent-border)] dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Swords className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
          <span>Duels</span>
          {activeDuels.length > 0 ? (
            <span className="aftloz-accent-bg rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold">
              {activeDuels.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'bounties'}
          onClick={() => setSubTab('bounties')}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'bounties'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[var(--aftloz-accent-border)] dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <ListMusic className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>Want List</span>
          {bounties.length > 0 ? (
            <span className="rounded-md bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-zinc-800 dark:bg-white/[0.1] dark:text-zinc-200">
              {bounties.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'clash'}
          onClick={() => setSubTab('clash')}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'clash'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-amber-500/40 dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>Friday Clash</span>
          {clashEntries.length > 0 ? (
            <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-600 dark:text-amber-300">
              {clashEntries.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'incoming'}
          onClick={() => setSubTab('incoming')}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'incoming'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-amber-500/40 dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Inbox className="h-3.5 w-3.5 shrink-0 text-amber-400" />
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
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'sent'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-white/[0.14] dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Send className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span>Sent{sentOffers.length > 0 ? ` (${sentOffers.length})` : ''}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'finished'}
          onClick={() => setSubTab('finished')}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'finished'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-emerald-400/40 dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Handshake className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
          <span>
            Finished{finishedDuels.length > 0 ? ` (${finishedDuels.length})` : ''}
          </span>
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
      ) : subTab === 'duels' ? (
        <div className="space-y-4">
          {userId && provider && activeDuels.length > 0 ? (
            <div className="space-y-3">
              <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Your Active Duels
              </h2>
              {activeDuels.map((room) => renderDuelCard(room, false))}
            </div>
          ) : null}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Live Public Duels
              </h2>
              {!userId ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenSignIn('Sign in to challenge creators to 1v1 Trade Duels.')
                  }
                  className="text-xs font-bold text-[var(--aftloz-accent)] hover:underline"
                >
                  Sign in to challenge
                </button>
              ) : null}
            </div>

            {spectatableDuels.length === 0 && activeDuels.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                  No active 1v1 Trade Duels right now
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Hit Trade on any demo in the feed to start a 1v1 Duel.
                </p>
              </div>
            ) : spectatableDuels.length === 0 ? null : (
              <div className="space-y-3">
                {spectatableDuels.map((room) => renderDuelCard(room, true))}
              </div>
            )}
          </div>
        </div>
      ) : subTab === 'bounties' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
            <div>
              <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                Trade Want List
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Post what sound or stem you&apos;re hunting and what you&apos;ll swap.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!userId || !provider) {
                  onOpenSignIn('Sign in to post a Want List request.');
                  return;
                }
                if (isTimedOut && !isOwnerActor) {
                  showError('Timed out', 'You are currently muted.');
                  return;
                }
                setShowBountyForm((prev) => !prev);
              }}
              className="aftloz-accent-bg inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{showBountyForm ? 'Close' : 'Post Bounty'}</span>
            </button>
          </div>

          {showBountyForm && userId && provider ? (
            <form
              onSubmit={handleCreateBounty}
              className="space-y-3 rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Looking For
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={160}
                    value={lookingFor}
                    onChange={(e) => setLookingFor(e.target.value)}
                    placeholder="e.g. 2014 Deck snare or heavy 808 stem..."
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Offering in Return
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={160}
                    value={offeringSummary}
                    onChange={(e) => setOfferingSummary(e.target.value)}
                    placeholder="e.g. Custom siren pack or unreleased ID..."
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-white"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Genre
                  </label>
                  <select
                    value={bountyGenre}
                    onChange={(e) => setBountyGenre(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-white"
                  >
                    <option value={UNDETERMINED_GENRE}>{UNDETERMINED_GENRE}</option>
                    {approvedGenres.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Attach Demo for 1-Click Trade{' '}
                    <span className="font-normal text-zinc-400">(optional)</span>
                  </label>
                  <select
                    value={bountyTrackId}
                    onChange={(e) => setBountyTrackId(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-white"
                  >
                    <option value="">No attached demo</option>
                    {myTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.genre})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={postingBounty}
                className="aftloz-accent-bg inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
              >
                {postingBounty ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Post Want List Bounty</span>
              </button>
            </form>
          ) : null}

          {bounties.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
              <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                Want List is empty
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Post the first sound bounty to kick off swaps.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {bounties.map((bounty) => {
                const isOwn = Boolean(
                  userId &&
                    provider &&
                    bounty.user_id === userId &&
                    bounty.provider === provider,
                );
                const canDelete = isOwn || isOwnerActor;

                return (
                  <article
                    key={bounty.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            bounty.profile?.username &&
                            onNavigateToProfile(bounty.profile.username)
                          }
                          className="flex min-w-0 items-center gap-2.5 text-left hover:opacity-85"
                        >
                          <UserAvatar
                            username={bounty.profile?.username}
                            avatarUrl={bounty.profile?.avatar_url}
                            isOwner={bounty.profile?.is_owner === true}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                              {getDisplayName(bounty.profile)}
                            </p>
                            <p className="font-mono text-[10px] text-zinc-500">
                              {formatRelativeTime(bounty.created_at)}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md border border-zinc-200/80 bg-zinc-50 px-2 py-0.5 text-[10px] font-bold text-zinc-600 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300">
                            {bounty.genre}
                          </span>
                          {canDelete ? (
                            <button
                              type="button"
                              disabled={busyId === bounty.id}
                              onClick={() => void handleDeleteBounty(bounty.id)}
                              aria-label="Remove bounty"
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/12 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-3 space-y-2 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
                        <div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                            Looking For
                          </span>
                          <p className="text-xs font-bold text-zinc-900 dark:text-white">
                            {bounty.looking_for}
                          </p>
                        </div>
                        <div className="border-t border-zinc-200/70 pt-2 dark:border-white/[0.06]">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                            Offering
                          </span>
                          <p className="text-xs text-zinc-700 dark:text-zinc-300">
                            {bounty.offering_summary}
                          </p>
                        </div>
                      </div>
                    </div>

                    {!isOwn ? (
                      <button
                        type="button"
                        onClick={() => handleOfferBountyTrade(bounty)}
                        className="aftloz-accent-bg flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold hover:brightness-110"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        <span>
                          {bounty.offeringTrack ? 'Offer Trade' : 'View Creator'}
                        </span>
                      </button>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : subTab === 'clash' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-white p-4 sm:p-5 dark:bg-[var(--aftloz-surface)]">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
                <Trophy className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                    Friday Sound Clash
                  </h2>
                  {clashWeekKey ? (
                    <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-600 dark:text-amber-300">
                      {clashWeekKey}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  1 entry & 1 vote per creator each week. Top demo takes the crown.
                </p>
              </div>
            </div>

            {userId && provider ? (
              myTracks.length > 0 ? (
                <form
                  onSubmit={handleSubmitClashEntry}
                  className="flex flex-wrap items-center gap-2"
                >
                  <select
                    value={selectedClashTrackId}
                    onChange={(e) => setSelectedClashTrackId(e.target.value)}
                    disabled={submittingClash || (isTimedOut && !isOwnerActor)}
                    className="min-h-[38px] max-w-[220px] rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-white"
                  >
                    {myTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={
                      submittingClash ||
                      !selectedClashTrackId ||
                      (isTimedOut && !isOwnerActor)
                    }
                    className="aftloz-accent-bg inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                  >
                    {submittingClash ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Flame className="h-3.5 w-3.5" />
                    )}
                    <span>Enter Clash</span>
                  </button>
                </form>
              ) : (
                <span className="text-xs font-semibold text-zinc-500">
                  Drop a demo first to enter.
                </span>
              )
            ) : (
              <button
                type="button"
                onClick={() => onOpenSignIn('Sign in to enter or vote in Friday Clash.')}
                className="aftloz-accent-bg inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>

          {clashEntries.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
              <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                No Friday Clash entries this week yet
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Submit one of your demos above to claim the #1 spot.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {clashEntries.map((entry, idx) => {
                const isOwn = Boolean(
                  userId &&
                    provider &&
                    entry.user_id === userId &&
                    entry.provider === provider,
                );
                const canDelete = isOwn || isOwnerActor;

                return (
                  <article
                    key={entry.id}
                    className={`rounded-2xl border bg-white p-4 dark:bg-[var(--aftloz-surface)] ${
                      idx === 0
                        ? 'border-amber-500/50 shadow-sm'
                        : 'border-zinc-200/80 dark:border-white/[0.07]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-black ${
                            idx === 0
                              ? 'bg-amber-500 text-[#0a090b]'
                              : idx === 1
                                ? 'bg-zinc-300 text-zinc-900'
                                : idx === 2
                                  ? 'bg-amber-700/80 text-white'
                                  : 'bg-zinc-100 text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-300'
                          }`}
                        >
                          #{idx + 1}
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            entry.profile?.username &&
                            onNavigateToProfile(entry.profile.username)
                          }
                          className="flex min-w-0 items-center gap-2 text-left hover:opacity-85"
                        >
                          <UserAvatar
                            username={entry.profile?.username}
                            avatarUrl={entry.profile?.avatar_url}
                            isOwner={entry.profile?.is_owner === true}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
                              {entry.track?.title ?? 'Clash Demo'}
                            </p>
                            <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {getDisplayName(entry.profile)} ·{' '}
                              {entry.track?.genre ?? UNDETERMINED_GENRE}
                            </p>
                          </div>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === entry.id}
                          onClick={() => void handleToggleClashVote(entry)}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition-all disabled:opacity-50 ${
                            entry.votedByMe
                              ? 'border-amber-500 bg-amber-500/20 text-amber-700 dark:text-amber-300'
                              : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:border-amber-500/50 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200'
                          }`}
                        >
                          <Flame
                            className={`h-3.5 w-3.5 ${
                              entry.votedByMe ? 'text-amber-400' : 'text-zinc-400'
                            }`}
                          />
                          <span>{entry.votedByMe ? 'Voted' : 'Vote'}</span>
                          {entry.voteCount > 0 ? (
                            <span className="font-mono tabular-nums">
                              {entry.voteCount}
                            </span>
                          ) : null}
                        </button>

                        {canDelete ? (
                          <button
                            type="button"
                            disabled={busyId === entry.id}
                            onClick={() => void handleDeleteClashEntry(entry.id)}
                            aria-label="Remove clash entry"
                            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-red-500/12 hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {entry.track?.audio_url ? (
                      <div className="mt-3">
                        {entry.track.media_type === 'video' ? (
                          <VideoSnippetPlayer
                            trackId={`clash-${entry.id}`}
                            videoUrl={entry.track.audio_url}
                            initialDurationSeconds={entry.track.duration_seconds}
                            title={entry.track.title}
                            authorName={getDisplayName(entry.profile)}
                          />
                        ) : (
                          <WaveformPlayer
                            trackId={`clash-${entry.id}`}
                            audioUrl={entry.track.audio_url}
                            initialDurationSeconds={entry.track.duration_seconds}
                            trackTitle={entry.track.title}
                            authorName={getDisplayName(entry.profile)}
                            coverUrl={entry.track.cover_url}
                            coverTheme={entry.track.cover_theme}
                          />
                        )}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : !userId || !provider ? (
        <section className="mx-auto max-w-xl rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
          <div className="aftloz-accent-soft mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border">
            <Swords className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-extrabold text-zinc-900 dark:text-white">
            Sign in to view your Trade Inbox
          </h2>
          <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            Accept requests, send demos, and unlock full-length swaps in the Vault.
          </p>
          <button
            type="button"
            onClick={() => onOpenSignIn('Sign in to manage your 1v1 Trade Duels.')}
            className="aftloz-accent-bg mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold hover:brightness-110"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign In</span>
          </button>
        </section>
      ) : subTab === 'finished' ? (
        finishedDuels.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
            <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
              No finished duels yet
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Completed and ended duels appear here until they auto-expire.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {finishedDuels.map((room) => renderDuelCard(room, false))}
          </div>
        )
      ) : (
        (() => {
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
                  Hit Trade on any demo in the feed to start a 1v1 Duel.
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
                          isOwner={otherProfile?.is_owner === true}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                            {isIncoming ? 'From ' : 'To '}
                            {getDisplayName(otherProfile)}
                          </span>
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
                          disabled={busy || (isTimedOut && !isOwnerActor)}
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
        })()
      )}

      {userId && provider && bountyOfferTarget ? (
        <TradeOfferModal
          isOpen={Boolean(bountyOfferTarget)}
          targetTrack={bountyOfferTarget}
          userId={userId}
          provider={provider}
          isOwnerActor={isOwnerActor}
          isTimedOut={isTimedOut}
          onClose={() => setBountyOfferTarget(null)}
          onTradeSent={() => {
            void loadTrades(true);
          }}
        />
      ) : null}
    </section>
  );
}
